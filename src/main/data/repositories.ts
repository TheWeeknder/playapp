/**
 * The data layer's interfaces. Services, the core and the UI only see these types, never SQL.
 * The SQLite implementation is in sqlite-repositories.ts; tests can use it on ':memory:'.
 */

export type PlaylistRecord = {
  uri: string; // spotify:playlist:<id> or mock:<name>
  name: string | null; // local display cache only: never log it
};

export type ProfileRecord = {
  id: number;
  name: string;
  createdAt: number; // ms since epoch
  apps: string[]; // process names as entered ("Code.exe"), sorted case-insensitively
  /** Official names of the apps that have one, by process name as in `apps` (D52). Never logged. */
  appNames: Record<string, string>;
  playlist: PlaylistRecord | null;
};

export type SettingsRecord = {
  enterDwellMs: number;
  leaveDwellMs: number;
  manualOverrideMs: number;
};

export interface ProfileRepository {
  /** All profiles, oldest first. */
  list(): ProfileRecord[];
  get(id: number): ProfileRecord | null;
  create(name: string, createdAt: number): ProfileRecord;
  /** False if there is no such profile. */
  rename(id: number, name: string): boolean;
  /** Also removes the profile's apps and playlist. False if there is no such profile. */
  delete(id: number): boolean;
  /** `name` is the app's official name, if known (D52). */
  addApp(id: number, processName: string, name?: string | null): void;
  /** Saves a linked app's official name if it has none yet (case-insensitive). True if it did. */
  nameApp(processName: string, name: string): boolean;
  /** False if the app wasn't in that profile. */
  removeApp(id: number, processName: string): boolean;
  /** The profile an app belongs to (case-insensitive), or null. */
  ownerOfApp(processName: string): number | null;
  /** Sets or replaces the profile's one playlist. */
  setPlaylist(id: number, playlist: PlaylistRecord): void;
  /** Refreshes the cached name for every profile using `uri`. Returns how many rows changed. */
  refreshPlaylistName(uri: string, name: string): number;
}

/** The user's ignore list (the built-in neutral windows are fixed, in core/neutral.ts). */
export interface IgnoredAppsRepository {
  list(): string[];
  has(processName: string): boolean;
  add(processName: string): void;
  /** False if it wasn't on the list. */
  remove(processName: string): boolean;
}

export interface SettingsRepository {
  get(): SettingsRecord;
  update(patch: Partial<SettingsRecord>): SettingsRecord;
}

/** Small key/value flags, such as "skeleton.config.json was imported". */
export interface MetaRepository {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface Store {
  readonly profiles: ProfileRepository;
  readonly ignoredApps: IgnoredAppsRepository;
  readonly settings: SettingsRepository;
  readonly meta: MetaRepository;
  /** Runs `fn` atomically: every write in it is rolled back if it throws. */
  transaction<T>(fn: () => T): T;
}
