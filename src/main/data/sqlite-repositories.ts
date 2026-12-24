import type { Db } from '../db/database.js';
import type {
  IgnoredAppsRepository,
  MetaRepository,
  PlaylistRecord,
  ProfileRecord,
  ProfileRepository,
  SettingsRecord,
  SettingsRepository,
  Store,
} from './repositories.js';

/** The SQLite-backed Store. Validation with readable messages lives in the services, not here. */
export function createSqliteStore(db: Db): Store {
  return {
    profiles: new SqliteProfiles(db),
    ignoredApps: new SqliteIgnoredApps(db),
    settings: new SqliteSettings(db),
    meta: new SqliteMeta(db),
    transaction: (fn) => db.transaction(fn),
  };
}

type ProfileRow = { id: number; name: string; created_at: number };
type AppRow = { profile_id: number; process_name: string; display_name: string | null };
type PlaylistRow = { profile_id: number; uri: string; name: string | null };

class SqliteProfiles implements ProfileRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  list(): ProfileRecord[] {
    const rows = this.db.all<ProfileRow>('SELECT id, name, created_at FROM profiles ORDER BY id');
    const apps = this.db.all<AppRow>(
      'SELECT profile_id, process_name, display_name FROM profile_apps ORDER BY process_name COLLATE NOCASE',
    );
    const playlists = this.db.all<PlaylistRow>('SELECT profile_id, uri, name FROM profile_playlists');
    return rows.map((row) => toRecord(row, apps, playlists));
  }

  get(id: number): ProfileRecord | null {
    const row = this.db.get<ProfileRow>('SELECT id, name, created_at FROM profiles WHERE id = ?', id);
    if (row === undefined) return null;
    const apps = this.db.all<AppRow>(
      'SELECT profile_id, process_name, display_name FROM profile_apps WHERE profile_id = ? ORDER BY process_name COLLATE NOCASE',
      id,
    );
    const playlists = this.db.all<PlaylistRow>(
      'SELECT profile_id, uri, name FROM profile_playlists WHERE profile_id = ?',
      id,
    );
    return toRecord(row, apps, playlists);
  }

  create(name: string, createdAt: number): ProfileRecord {
    const { lastInsertRowid } = this.db.run(
      'INSERT INTO profiles (name, created_at) VALUES (?, ?)',
      name,
      createdAt,
    );
    return { id: lastInsertRowid, name, createdAt, apps: [], appNames: {}, playlist: null };
  }

  rename(id: number, name: string): boolean {
    return this.db.run('UPDATE profiles SET name = ? WHERE id = ?', name, id).changes > 0;
  }

  delete(id: number): boolean {
    return this.db.run('DELETE FROM profiles WHERE id = ?', id).changes > 0;
  }

  addApp(id: number, processName: string, name: string | null = null): void {
    this.db.run(
      'INSERT INTO profile_apps (process_name, profile_id, display_name) VALUES (?, ?, ?)',
      processName,
      id,
      name,
    );
  }

  nameApp(processName: string, name: string): boolean {
    return (
      this.db.run(
        'UPDATE profile_apps SET display_name = ? WHERE process_name = ? AND display_name IS NULL',
        name,
        processName,
      ).changes > 0
    );
  }

  removeApp(id: number, processName: string): boolean {
    return (
      this.db.run('DELETE FROM profile_apps WHERE process_name = ? AND profile_id = ?', processName, id)
        .changes > 0
    );
  }

  ownerOfApp(processName: string): number | null {
    const row = this.db.get<{ profile_id: number }>(
      'SELECT profile_id FROM profile_apps WHERE process_name = ?',
      processName,
    );
    return row?.profile_id ?? null;
  }

  setPlaylist(id: number, playlist: PlaylistRecord): void {
    this.db.run(
      `INSERT INTO profile_playlists (profile_id, uri, name) VALUES (?, ?, ?)
       ON CONFLICT (profile_id) DO UPDATE SET uri = excluded.uri, name = excluded.name`,
      id,
      playlist.uri,
      playlist.name,
    );
  }

  refreshPlaylistName(uri: string, name: string): number {
    return this.db.run(
      'UPDATE profile_playlists SET name = ? WHERE uri = ? AND name IS NOT ?',
      name,
      uri,
      name,
    ).changes;
  }
}

function toRecord(row: ProfileRow, apps: AppRow[], playlists: PlaylistRow[]): ProfileRecord {
  const playlist = playlists.find((p) => p.profile_id === row.id);
  const own = apps.filter((a) => a.profile_id === row.id);
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    apps: own.map((a) => a.process_name),
    appNames: Object.fromEntries(own.flatMap((a) => (a.display_name === null ? [] : [[a.process_name, a.display_name]]))),
    playlist: playlist ? { uri: playlist.uri, name: playlist.name } : null,
  };
}

class SqliteIgnoredApps implements IgnoredAppsRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  list(): string[] {
    return this.db
      .all<{ process_name: string }>('SELECT process_name FROM ignored_apps ORDER BY process_name COLLATE NOCASE')
      .map((row) => row.process_name);
  }

  has(processName: string): boolean {
    return this.db.get('SELECT 1 FROM ignored_apps WHERE process_name = ?', processName) !== undefined;
  }

  add(processName: string): void {
    this.db.run('INSERT INTO ignored_apps (process_name) VALUES (?)', processName);
  }

  remove(processName: string): boolean {
    return this.db.run('DELETE FROM ignored_apps WHERE process_name = ?', processName).changes > 0;
  }
}

type SettingsRow = { enter_dwell_ms: number; leave_dwell_ms: number; manual_override_ms: number };

class SqliteSettings implements SettingsRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  get(): SettingsRecord {
    const row = this.db.get<SettingsRow>(
      'SELECT enter_dwell_ms, leave_dwell_ms, manual_override_ms FROM settings WHERE id = 1',
    );
    if (row === undefined) throw new Error('The settings row is missing from playapp.db.');
    return {
      enterDwellMs: row.enter_dwell_ms,
      leaveDwellMs: row.leave_dwell_ms,
      manualOverrideMs: row.manual_override_ms,
    };
  }

  update(patch: Partial<SettingsRecord>): SettingsRecord {
    const next = { ...this.get(), ...patch };
    this.db.run(
      'UPDATE settings SET enter_dwell_ms = ?, leave_dwell_ms = ?, manual_override_ms = ? WHERE id = 1',
      next.enterDwellMs,
      next.leaveDwellMs,
      next.manualOverrideMs,
    );
    return next;
  }
}

class SqliteMeta implements MetaRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  get(key: string): string | null {
    return this.db.get<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)?.value ?? null;
  }

  set(key: string, value: string): void {
    this.db.run(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      key,
      value,
    );
  }
}
