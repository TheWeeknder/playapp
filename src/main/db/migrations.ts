import type { Db } from './database.js';

/** One schema step. `version` is stored in PRAGMA user_version once its SQL has run. */
export type Migration = { version: number; sql: string };

// A process name is an exe basename such as "Code.exe": no folders (checked again in the service).
const PROCESS_NAME_CHECK = `length(process_name) BETWEEN 5 AND 260 AND process_name LIKE '%.exe'
    AND instr(process_name, '\\') = 0 AND instr(process_name, '/') = 0`;

/** Forward-only. Never edit a migration once it has shipped; add a new one instead. */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE profiles (
        id         INTEGER PRIMARY KEY AUTOINCREMENT, -- AUTOINCREMENT: ids are never reused
        name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 40),
        created_at INTEGER NOT NULL                   -- ms since epoch
      );

      -- The rules: which apps (process names) belong to which profile. PK = one profile per app (D2).
      CREATE TABLE profile_apps (
        process_name TEXT PRIMARY KEY COLLATE NOCASE CHECK (${PROCESS_NAME_CHECK}),
        profile_id   INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
      );
      CREATE INDEX profile_apps_by_profile ON profile_apps(profile_id);

      -- One playlist per profile (D2). name is only a local display cache: never log it.
      CREATE TABLE profile_playlists (
        profile_id INTEGER PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
        uri        TEXT NOT NULL CHECK (uri GLOB 'spotify:playlist:*' OR uri GLOB 'mock:*'),
        name       TEXT CHECK (name IS NULL OR length(name) <= 200)
      );

      -- The user's ignore list. The built-in neutral windows stay in code (core/neutral.ts).
      CREATE TABLE ignored_apps (
        process_name TEXT PRIMARY KEY COLLATE NOCASE CHECK (${PROCESS_NAME_CHECK})
      );
      INSERT INTO ignored_apps (process_name) VALUES ('Spotify.exe'); -- D13 default, removable

      -- Exactly one row. Bounds: enter 3-120 s, leave 5-600 s, override 1-60 min.
      CREATE TABLE settings (
        id                 INTEGER PRIMARY KEY CHECK (id = 1),
        enter_dwell_ms     INTEGER NOT NULL DEFAULT 10000
                           CHECK (enter_dwell_ms BETWEEN 3000 AND 120000),
        leave_dwell_ms     INTEGER NOT NULL DEFAULT 60000
                           CHECK (leave_dwell_ms BETWEEN 5000 AND 600000),
        manual_override_ms INTEGER NOT NULL DEFAULT 300000
                           CHECK (manual_override_ms BETWEEN 60000 AND 3600000)
      );
      INSERT INTO settings (id) VALUES (1);

      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `,
  },
  {
    version: 2,
    // D51: shorter default timings: 5 s before the first playlist, 5 s before switching, a 1-minute
    // pause. Each timing still at its old default moves; one the user changed is kept.
    sql: `
      UPDATE settings SET enter_dwell_ms = 5000 WHERE id = 1 AND enter_dwell_ms = 10000;
      UPDATE settings SET leave_dwell_ms = 5000 WHERE id = 1 AND leave_dwell_ms = 60000;
      UPDATE settings SET manual_override_ms = 60000 WHERE id = 1 AND manual_override_ms = 300000;
    `,
  },
  {
    version: 3,
    // D52: each linked app's official name (the exe's file description), for display only.
    sql: `
      ALTER TABLE profile_apps ADD COLUMN display_name TEXT
        CHECK (display_name IS NULL OR length(display_name) BETWEEN 1 AND 100);
    `,
  },
];

/**
 * Brings the schema up to the last migration, one transaction per migration.
 * `beforeMigrate(fromVersion)` runs first when an existing (non-empty) schema will change.
 * Refuses a database that is newer than these migrations.
 */
export function migrate(db: Db, migrations: readonly Migration[], beforeMigrate: (fromVersion: number) => void): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`Migration ${i + 1} has version ${m.version}; versions must be 1, 2, 3...`);
  });
  const latest = migrations.length;
  const current = db.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  if (current > latest) {
    throw new Error(
      `playapp.db has schema version ${current}, but this playapp only knows up to version ${latest}. ` +
        'Use a newer playapp.',
    );
  }
  if (current === latest) return;
  if (current > 0) beforeMigrate(current);
  for (const m of migrations.slice(current)) {
    db.transaction(() => {
      db.exec(m.sql);
      db.exec(`PRAGMA user_version = ${m.version}`);
    });
  }
}
