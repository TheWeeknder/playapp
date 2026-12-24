import type { HoldMinutes } from '../shared/hold.js';
import type { AppChoice, AppState, GlassLevel, NowPlayingView, PlayerAction, PlaylistChoiceView } from '../shared/ipc.js';
import type { SettingKey } from './model.js';

/** Something fetched on demand: shown as a button, "Loading…", the list or an error. */
export type Loadable<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'failed'; message: string };

/** Where an error from the main process is shown. */
export type Scope = 'create' | 'profile' | 'apps' | 'playlist' | 'settings' | 'ignored' | 'account' | 'hold' | 'startup' | 'notifications' | 'glass' | 'player';

export type Drafts = {
  newName: string;
  rename: string | null;
  appName: string;
  playlist: string;
  playlistQuery: string;
  ignoreName: string;
};

/** The window's state: the app state pushed by the main process, plus what's on screen. */
export type Ui = {
  app: AppState;
  /** Now Playing first (D42); 'profile' shows the selected profile. */
  tab: 'now' | 'profile' | 'settings';
  selectedId: number | null;
  error: { scope: Scope; message: string } | null;
  drafts: Drafts;
  confirmDelete: boolean;
  /** The New profile name field is open in the sidebar (D42). */
  creating: boolean;
  /** The playlist picker is open on the profile page. */
  pickerOpen: boolean;
  /** The Apps box shows its lists of apps to add (D54). */
  appPickerOpen: boolean;
  recent: Loadable<AppChoice[]>;
  running: Loadable<AppChoice[]>;
  /** What the Running now list shows (D39): every process or windowed apps, and its page. */
  runningAll: boolean;
  runningPage: number;
  playlists: Loadable<PlaylistChoiceView[]>;
  /** Covers as data: URLs by playlist URI, null when none could be loaded (D41). In memory only. */
  covers: Record<string, string | null>;
  /** Playlist lengths in ms by URI, null when unknown; missing while loading (D44). In memory only. */
  lengths: Record<string, number | null>;
  /** What Spotify is playing, pushed by the main process (D43). */
  nowPlaying: NowPlayingView;
  /** The open profile's last test playback: the tray-style status, e.g. "Playing". */
  test: Loadable<string>;
  /** Typed timings, until saved; a missing key shows the current value. */
  settingDrafts: Partial<Record<SettingKey, string>>;
  settingErrors: Partial<Record<SettingKey, string>>;
};

export type Actions = {
  showTab(tab: Ui['tab']): void;
  open(profileId: number | null): void;
  /** Keeps what's typed; re-renders only when asked (e.g. a live filter). */
  draft(key: keyof Drafts, value: string, rerender?: boolean): void;
  /** Opens or closes the New profile field in the sidebar. */
  showCreate(open: boolean): void;
  createProfile(): void;
  /** Opens (with the current name) or closes the rename field. */
  showRename(open: boolean): void;
  renameProfile(): void;
  deleteProfile(): void;
  /** Opens the lists of apps to add, with fresh recent apps, or closes them (D54). */
  showAppPicker(open: boolean): void;
  /** Without a name: the typed one. */
  addApp(processName?: string): void;
  removeApp(processName: string): void;
  /** all: every running process; otherwise only apps with a window (D39). Back to page 1. */
  loadRunning(all: boolean): void;
  showRunningPage(page: number): void;
  /** Opens the playlist picker, loading the list if it isn't there yet. */
  openPicker(): void;
  loadPlaylists(): void;
  /** Without arguments: the pasted link or URI. */
  setPlaylist(choice?: PlaylistChoiceView): void;
  /** "Open Spotify": the playlist in the Spotify app (D41). */
  openPlaylist(uri: string): void;
  /** Now Playing's buttons (D43). */
  control(action: PlayerAction): void;
  /** Sent when the slider is let go, not on every move. */
  setVolume(percent: number): void;
  /** While the volume slider is held, pushes don't re-render (which would drop the drag). */
  dragVolume(on: boolean): void;
  /** "Open Spotify" for the song that's playing. */
  openTrack(): void;
  testPlayback(): void;
  draftSetting(key: SettingKey, value: string): void;
  saveSettings(): void;
  /** Without a name: the typed one. */
  ignoreApp(processName?: string): void;
  unignoreApp(processName: string): void;
  signIn(): void;
  signOut(): void;
  /** "Start playapp when I sign in to Windows" (D34). */
  setStartup(on: boolean): void;
  setNotifications(on: boolean): void;
  setGlass(level: GlassLevel): void;
  /** "Keep current music" with a timer, or until turned off (null). */
  startHold(minutes: HoldMinutes): void;
  /** "Let playapp switch again". */
  releaseHold(): void;
};
