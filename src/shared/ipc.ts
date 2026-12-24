/**
 * The settings window's API: what the preload exposes as `window.playapp`, and what the main
 * process handles. Types only (plus the channel list), shared by main, preload and renderer.
 * Nothing here can carry a token: views are built from these types, never from auth objects.
 */

import type { HoldMinutes, HoldView } from './hold.js';

export type ErrorCode = 'invalid' | 'conflict' | 'notFound' | 'unavailable' | 'internal';

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: { code: ErrorCode; message: string; field?: string } };

export type ProfileView = {
  id: number;
  name: string;
  apps: string[];
  /** Official names of the apps that have one, by process name as in `apps` (D52). */
  appNames: Record<string, string>;
  playlist: { uri: string; name: string | null } | null;
  /** false until the profile has at least one app and a playlist (D24) */
  active: boolean;
};

export type SettingsView = {
  enterDwellSec: number;
  leaveDwellSec: number;
  overrideMin: number;
  ignoredApps: string[];
};

export type AccountView = {
  mode: 'mock' | 'spotify';
  status: 'mock' | 'signedOut' | 'signingIn' | 'signedIn';
};

/** "Start playapp when I sign in to Windows" (D34): available only in the packaged app. */
export type StartupView = { available: boolean; on: boolean };

export type AppState = {
  profiles: ProfileView[];
  settings: SettingsView;
  /** Fixed system entries the user can't remove or link (design doc section 5). */
  neutral: { builtIn: string[]; explorerOverlays: string[]; ownProcess: string };
  account: AccountView;
  trayStatus: string;
  /** "Keep current music" (D31). */
  hold: HoldView;
  /** When the "Paused by you" pause ends (ms since 1970), or null when not paused (D50). */
  pausedUntil: number | null;
  startup: StartupView;
  /** "Show a notification when playapp switches or pauses" (D45, D49). */
  notifications: boolean;
  /** How see-through the window is (D47). */
  glass: GlassLevel;
  /** Set when the one-time skeleton.config.json import failed: the reason, for the user. */
  importNotice: string | null;
  /** The Windows accent colour as '#rrggbb', or null to use the default blue (D38). */
  accent: string | null;
  /** The profile whose playlist playapp last started, or null (D42: the equalizer and status pill). */
  playingProfileId: number | null;
};

/** Why Now Playing has nothing to show (D43). */
export type NowPlayingProblem =
  | 'mock'
  | 'signedOut'
  | 'premiumRequired'
  | 'notAllowlisted'
  | 'notAllowedNow'
  | 'spotifyNotOpen'
  | 'error';

/**
 * What Spotify is playing (D43), pushed to the window while it's open. Song and artist names are
 * display only: never logged or stored. `art` is the album cover as a data: URL.
 */
export type NowPlayingView =
  | { kind: 'unavailable'; problem: NowPlayingProblem }
  | { kind: 'nothing' } // no active device, or nothing loaded
  | { kind: 'other'; isPlaying: boolean } // a podcast, an ad or something unknown
  | {
      kind: 'track';
      name: string;
      artists: string[];
      /** spotify:track:<id>, or null for a local file (no Spotify page to open). */
      trackUri: string | null;
      /** The playlist it's playing from, normalized, or null (an album, an artist...). */
      playlistUri: string | null;
      isPlaying: boolean;
      progressMs: number;
      durationMs: number;
      /** When progressMs was read (Date.now()), so the window can move the bar on its own. */
      readAt: number;
      /** 0–100, or null when the device doesn't allow setting it. */
      volume: number | null;
      can: { previous: boolean; next: boolean; pause: boolean; resume: boolean };
      art: string | null;
    };

export type PlayerAction = 'previous' | 'next' | 'pause' | 'play';

/** The window's glass (D47): Clear and Balanced show more of the desktop than Solid. */
export const GLASS_LEVELS = ['clear', 'balanced', 'solid'] as const;
export type GlassLevel = (typeof GLASS_LEVELS)[number];

/** An app for the app picker: a process name (never a window title) and its description. */
export type AppChoice = { processName: string; description: string | null };

/** `hasCover`: the window can ask `playlists:cover` for it; the cover URL itself never leaves main (D41). */
export type PlaylistChoiceView = { uri: string; name: string; trackCount: number | null; hasCover: boolean };

export interface IpcApi {
  'state:get': { request: undefined; response: AppState };
  'profiles:create': { request: { name: string }; response: ProfileView };
  'profiles:rename': { request: { profileId: number; name: string }; response: ProfileView };
  'profiles:delete': { request: { profileId: number }; response: null };
  'profiles:add-app': { request: { profileId: number; processName: string }; response: ProfileView };
  'profiles:remove-app': { request: { profileId: number; processName: string }; response: ProfileView };
  'profiles:set-playlist': {
    request: { profileId: number; playlist: string; name?: string | null };
    response: ProfileView;
  };
  'settings:update': {
    request: { enterDwellSec?: number; leaveDwellSec?: number; overrideMin?: number };
    response: SettingsView;
  };
  'ignored:add': { request: { processName: string }; response: SettingsView };
  'ignored:remove': { request: { processName: string }; response: SettingsView };
  'apps:recent': { request: undefined; response: AppChoice[] };
  /** all: every process in the session; otherwise only apps with a window (D39). */
  'apps:running': { request: { all: boolean }; response: AppChoice[] };
  'playlists:list': { request: undefined; response: PlaylistChoiceView[] };
  /** The cover of a playlist from the last list, as a data: URL, or null (D41). */
  'playlists:cover': { request: { uri: string }; response: string | null };
  /** A playlist's total length in ms, or null (D44). */
  'playlists:length': { request: { uri: string }; response: number | null };
  /** Opens the playlist in the Spotify app (D41). */
  'playlists:open': { request: { uri: string }; response: null };
  /** The latest Now Playing view; the window also gets each new one as a push (D43). */
  'nowplaying:get': { request: undefined; response: NowPlayingView };
  /** Opens the song that's playing in the Spotify app. */
  'nowplaying:open': { request: undefined; response: null };
  'player:control': { request: { action: PlayerAction }; response: null };
  'player:volume': { request: { percent: number }; response: null };
  'account:sign-in': { request: undefined; response: AccountView };
  /** Deletes the saved sign-in on this PC (D33). */
  'account:sign-out': { request: undefined; response: AccountView };
  'playback:test': { request: { profileId: number }; response: { status: string } };
  'hold:start': { request: { minutes: HoldMinutes }; response: HoldView };
  /** "Let playapp switch again": ends the hold and the manual-override pause. */
  'hold:stop': { request: undefined; response: HoldView };
  'startup:set': { request: { on: boolean }; response: StartupView };
  /** Turns the switch notifications on or off (D45). */
  'notifications:set': { request: { on: boolean }; response: boolean };
  /** How see-through the window is (D47). */
  'glass:set': { request: { level: GlassLevel }; response: GlassLevel };
}

export type Channel = keyof IpcApi;
export type Request<C extends Channel> = IpcApi[C]['request'];
export type Response<C extends Channel> = IpcApi[C]['response'];

/** Every channel, in one list: the main process registers exactly these. */
export const CHANNELS = [
  'state:get',
  'profiles:create',
  'profiles:rename',
  'profiles:delete',
  'profiles:add-app',
  'profiles:remove-app',
  'profiles:set-playlist',
  'settings:update',
  'ignored:add',
  'ignored:remove',
  'apps:recent',
  'apps:running',
  'playlists:list',
  'playlists:cover',
  'playlists:length',
  'playlists:open',
  'nowplaying:get',
  'nowplaying:open',
  'player:control',
  'player:volume',
  'account:sign-in',
  'account:sign-out',
  'playback:test',
  'hold:start',
  'hold:stop',
  'startup:set',
  'notifications:set',
  'glass:set',
] as const satisfies readonly Channel[];

// Compile-time check that CHANNELS lists every channel of IpcApi.
type Missing = Exclude<Channel, (typeof CHANNELS)[number]>;
const allChannelsListed: Missing extends never ? true : Missing = true;
void allChannelsListed;

/** Main -> window push, sent after every change. */
export const STATE_CHANGED = 'state:changed';

/** Main -> window push of each new Now Playing view (D43). */
export const NOW_PLAYING_CHANGED = 'nowplaying:changed';

/** `window.playapp` in the settings window. */
export type PlayappApi = {
  invoke<C extends Channel>(channel: C, request: Request<C>): Promise<Result<Response<C>>>;
  onStateChanged(listener: (state: AppState) => void): void;
  onNowPlaying(listener: (view: NowPlayingView) => void): void;
};
