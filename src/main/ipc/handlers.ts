import type { HoldMinutes, HoldView } from '../../shared/hold.js';
import type {
  AccountView,
  AppChoice,
  AppState,
  Channel,
  GlassLevel,
  Request,
  Response,
  Result,
  StartupView,
} from '../../shared/ipc.js';
import { profileView, settingsView } from '../app-state.js';
import { normalizePlaylist } from '../config/playlist.js';
import { appKey } from '../core/config.js';
import { NEUTRAL_APPS } from '../core/neutral-apps.js';
import { coreProfileId } from '../data/config-service.js';
import type { ProfileService } from '../data/profile-service.js';
import type { SettingsService } from '../data/settings-service.js';
import { ValidationError } from '../data/validation.js';
import type { Covers } from '../music/covers.js';
import type { PlaylistLengths } from '../music/lengths.js';
import type { FailReason, PlaylistSource, PlayResult } from '../music/music-provider.js';
import type { PlayerSource } from '../music/spotify/player.js';
import type { NowPlaying } from '../now-playing.js';
import { statusFor } from '../play-controller.js';
import { VALIDATORS } from './validate.js';

/** Everything the handlers need, passed in so they can be tested without Electron. */
export type HandlerDeps = {
  profiles: ProfileService;
  settings: SettingsService;
  state: () => AppState;
  account: () => AccountView;
  recentApps: () => AppChoice[];
  runningApps: (all: boolean) => Promise<AppChoice[]>;
  /** An app's official name seen this session, saved when it is linked (D52). */
  appName: (processName: string) => string | null;
  playlists: PlaylistSource;
  /** Playlist covers, in memory only (D41). */
  covers: Pick<Covers, 'remember' | 'dataUrl'>;
  /** Playlist lengths, in memory only (D44). */
  lengths: Pick<PlaylistLengths, 'remember' | 'get'>;
  /** Opens a `spotify:playlist:<id>` or `spotify:track:<id>` URI in the Spotify app. */
  openInSpotify: (uri: string) => Promise<void>;
  /** Now Playing (D43). */
  nowPlaying: Pick<NowPlaying, 'current' | 'soon'>;
  /** Spotify's player controls; null in mock mode. */
  player: PlayerSource | null;
  /** Play was pressed in the window: like the tray's Resume, it clears "Paused by you". */
  playPressed: () => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  testPlayback: (coreProfileId: string, playlistUri: string) => Promise<PlayResult>;
  /** "Keep current music" (D31); its changes reach the window through the hold callback. */
  holdStart: (minutes: HoldMinutes) => HoldView;
  /** "Let playapp switch again". */
  holdStop: () => HoldView;
  /** "Start playapp when I sign in to Windows" (D34); throws `unavailable` when not packaged. */
  setStartup: (on: boolean) => StartupView;
  /** The switch notifications (D45): saves the setting and returns it. */
  setNotifications: (on: boolean) => boolean;
  /** "Window glass" (D47): saves the level and returns it. */
  setGlass: (level: GlassLevel) => GlassLevel;
  ownProcess: string;
  /** Called after every successful change: pushes the new state to the window and the tray. */
  changed: () => void;
  log: (message: string) => void;
};

export type Handlers = { [C in Channel]: (input: unknown) => Promise<Result<Response<C>>> };

const FAILURE_MESSAGES: Record<FailReason, string> = {
  signedOut: 'Sign in to Spotify first.',
  spotifyNotOpen: 'Open the Spotify app on this PC, then try again.',
  premiumRequired: 'Playback needs Spotify Premium.',
  notAllowlisted: "This Spotify account isn't allowed to use playapp yet: it must be added to the app in the Spotify developer dashboard.",
  notAllowedNow: "Spotify doesn't allow that right now.",
  error: "Spotify didn't answer as expected. Details are in playapp.log.",
};

/**
 * One handler per channel. Each validates its input, calls a service, and returns a Result:
 * user-facing errors as their message, anything unexpected as a generic message (and a log line).
 * Handlers never throw, so no stack trace ever reaches the window.
 */
export function createHandlers(deps: HandlerDeps): Handlers {
  const { profiles, settings } = deps;

  function handler<C extends Channel>(
    channel: C,
    fn: (request: Request<C>) => Response<C> | Promise<Response<C>>,
    changes = false,
  ): (input: unknown) => Promise<Result<Response<C>>> {
    return async (input) => {
      try {
        const request = VALIDATORS[channel](input) as Request<C>;
        const value = await fn(request);
        if (changes) deps.changed();
        return { ok: true, value };
      } catch (error) {
        if (error instanceof ValidationError) {
          return {
            ok: false,
            error: { code: error.code, message: error.message, ...(error.field ? { field: error.field } : {}) },
          };
        }
        deps.log(`ipc ${channel} failed: ${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error'}`);
        return { ok: false, error: { code: 'internal', message: 'Something went wrong. Details are in playapp.log.' } };
      }
    };
  }

  /** Apps that can be picked: never the built-in neutral windows or playapp itself. */
  const pickable = (app: string) => !NEUTRAL_APPS.has(appKey(app)) && appKey(app) !== appKey(deps.ownProcess);
  const currentSettings = () => settingsView(settings.get(), settings.ignoredApps());
  const unavailable = (reason: FailReason) => new ValidationError('unavailable', FAILURE_MESSAGES[reason]);

  return {
    'state:get': handler('state:get', () => deps.state()),
    'profiles:create': handler('profiles:create', ({ name }) => profileView(profiles.create(name)), true),
    'profiles:rename': handler(
      'profiles:rename',
      ({ profileId, name }) => profileView(profiles.rename(profileId, name)),
      true,
    ),
    'profiles:delete': handler(
      'profiles:delete',
      ({ profileId }) => {
        profiles.delete(profileId);
        return null;
      },
      true,
    ),
    'profiles:add-app': handler(
      'profiles:add-app',
      ({ profileId, processName }) => profileView(profiles.addApp(profileId, processName, deps.appName(processName))),
      true,
    ),
    'profiles:remove-app': handler(
      'profiles:remove-app',
      ({ profileId, processName }) => profileView(profiles.removeApp(profileId, processName)),
      true,
    ),
    'profiles:set-playlist': handler(
      'profiles:set-playlist',
      ({ profileId, playlist, name }) => profileView(profiles.setPlaylist(profileId, playlist, name)),
      true,
    ),
    'settings:update': handler(
      'settings:update',
      (request) => {
        settings.update({
          ...(request.enterDwellSec === undefined ? {} : { enterDwellMs: request.enterDwellSec * 1000 }),
          ...(request.leaveDwellSec === undefined ? {} : { leaveDwellMs: request.leaveDwellSec * 1000 }),
          ...(request.overrideMin === undefined ? {} : { manualOverrideMs: request.overrideMin * 60_000 }),
        });
        return currentSettings();
      },
      true,
    ),
    'ignored:add': handler(
      'ignored:add',
      ({ processName }) => {
        settings.addIgnored(processName);
        return currentSettings();
      },
      true,
    ),
    'ignored:remove': handler(
      'ignored:remove',
      ({ processName }) => {
        settings.removeIgnored(processName);
        return currentSettings();
      },
      true,
    ),
    'apps:recent': handler('apps:recent', () => deps.recentApps().filter((a) => pickable(a.processName))),
    'apps:running': handler('apps:running', async ({ all }) =>
      (await deps.runningApps(all)).filter((a) => pickable(a.processName)),
    ),
    'playlists:list': handler('playlists:list', async () => {
      const result = await deps.playlists.listPlaylists();
      if (!result.ok) throw unavailable(result.reason);
      // Refresh the cached names of linked playlists (display only, never logged).
      if (profiles.refreshPlaylistNames(result.playlists) > 0) deps.changed();
      deps.covers.remember(result.playlists);
      deps.lengths.remember(result.playlists.map((p) => p.uri));
      // The window gets only whether there's a cover, never its URL.
      return result.playlists.map(({ uri, name, trackCount, cover }) => ({ uri, name, trackCount, hasCover: cover !== null }));
    }),
    'playlists:cover': handler('playlists:cover', ({ uri }) => deps.covers.dataUrl(uri)),
    'playlists:length': handler('playlists:length', ({ uri }) => deps.lengths.get(uri)),
    'playlists:open': handler('playlists:open', async ({ uri }) => {
      let spotifyUri: string;
      try {
        spotifyUri = normalizePlaylist(uri); // only ever spotify:playlist:<22-character id>
      } catch {
        throw new ValidationError('invalid', 'Invalid request: "uri" is not a Spotify playlist.', 'uri');
      }
      await deps.openInSpotify(spotifyUri);
      return null;
    }),
    'nowplaying:get': handler('nowplaying:get', () => deps.nowPlaying.current()),
    'nowplaying:open': handler('nowplaying:open', async () => {
      const view = deps.nowPlaying.current();
      // Only the song in the last view, whose URI was checked when it was read.
      if (view.kind !== 'track' || view.trackUri === null) {
        throw new ValidationError('unavailable', 'No Spotify song is playing.');
      }
      await deps.openInSpotify(view.trackUri);
      return null;
    }),
    'player:control': handler('player:control', async ({ action }) => {
      if (deps.player === null) throw new ValidationError('unavailable', 'Mock mode has no player to control.');
      const result = await deps.player.control(action);
      if (!result.ok) throw unavailable(result.reason);
      if (action === 'play') deps.playPressed();
      deps.nowPlaying.soon();
      return null;
    }),
    'player:volume': handler('player:volume', async ({ percent }) => {
      if (deps.player === null) throw new ValidationError('unavailable', 'Mock mode has no player to control.');
      const result = await deps.player.setVolume(percent);
      if (!result.ok) throw unavailable(result.reason);
      deps.nowPlaying.soon();
      return null;
    }),
    'account:sign-in': handler(
      'account:sign-in',
      async () => {
        await deps.signIn();
        return deps.account();
      },
      true,
    ),
    'account:sign-out': handler(
      'account:sign-out',
      async () => {
        const { status } = deps.account();
        if (status === 'mock') throw new ValidationError('unavailable', 'Mock mode has no Spotify account to sign out of.');
        if (status === 'signingIn') throw new ValidationError('conflict', 'Finish signing in in the browser first.');
        await deps.signOut();
        return deps.account();
      },
      true,
    ),
    'hold:start': handler('hold:start', ({ minutes }) => deps.holdStart(minutes)),
    'hold:stop': handler('hold:stop', () => deps.holdStop()),
    'startup:set': handler('startup:set', ({ on }) => deps.setStartup(on), true),
    'notifications:set': handler('notifications:set', ({ on }) => deps.setNotifications(on), true),
    'glass:set': handler('glass:set', ({ level }) => deps.setGlass(level), true),
    'playback:test': handler('playback:test', async ({ profileId }) => {
      const profile = profiles.list().find((p) => p.id === profileId);
      if (profile === undefined) throw new ValidationError('notFound', 'That profile no longer exists.');
      if (profile.playlist === null) {
        throw new ValidationError('invalid', 'Pick a playlist for this profile first.', 'playlist');
      }
      const result = await deps.testPlayback(coreProfileId(profile.id), profile.playlist.uri);
      return { status: statusFor(profile.name, result) };
    }),
  };
}
