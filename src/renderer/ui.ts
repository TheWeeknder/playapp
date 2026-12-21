import type { AppChoice, AppState, PlaylistChoiceView } from '../shared/ipc.js';

/** Something fetched on demand: shown as a button, "Loading…", the list or an error. */
export type Loadable<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'failed'; message: string };

/** Where an error from the main process is shown. */
export type Scope = 'create' | 'profile' | 'apps' | 'playlist';

export type Drafts = { newName: string; rename: string | null; appName: string; playlist: string; playlistQuery: string };

/** The window's state: the app state pushed by the main process, plus what's on screen. */
export type Ui = {
  app: AppState;
  selectedId: number | null;
  error: { scope: Scope; message: string } | null;
  drafts: Drafts;
  confirmDelete: boolean;
  recent: Loadable<AppChoice[]>;
  running: Loadable<AppChoice[]>;
  playlists: Loadable<PlaylistChoiceView[]>;
};

export type Actions = {
  open(profileId: number | null): void;
  /** Keeps what's typed; re-renders only when asked (e.g. a live filter). */
  draft(key: keyof Drafts, value: string, rerender?: boolean): void;
  createProfile(): void;
  renameProfile(): void;
  deleteProfile(): void;
  /** Without a name: the typed one. */
  addApp(processName?: string): void;
  removeApp(processName: string): void;
  loadRunning(): void;
  loadPlaylists(): void;
  /** Without arguments: the pasted link or URI. */
  setPlaylist(choice?: PlaylistChoiceView): void;
};
