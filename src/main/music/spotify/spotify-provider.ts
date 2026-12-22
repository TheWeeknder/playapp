import { normalizePlaylist } from '../../config/playlist.js';
import { smallestCover } from '../covers.js';
import type {
  FailReason,
  MusicProvider,
  PlaylistChoice,
  PlaylistListResult,
  PlaylistSource,
  PlayResult,
} from '../music-provider.js';
import { SignedOutError, type TokenSource } from './auth.js';
import {
  NoActiveDeviceError,
  NotAllowlistedError,
  PremiumRequiredError,
  RestrictedError,
} from './errors.js';
import { apiPath, type SpotifyApi } from './spotify-fetch.js';

type PlayerState = {
  is_playing?: boolean;
  device?: { is_active?: boolean };
  context?: { uri?: string } | null;
  actions?: { disallows?: Record<string, boolean | undefined> };
};
type Device = { id: string | null; name: string; type: string; is_restricted?: boolean };
type Failure = Extract<PlayResult, { outcome: 'failed' }>;

/** At most 40 pages of 50 (2000 playlists), so a bad `next` can never loop forever. */
const MAX_PLAYLIST_PAGES = 40;
/** A playlist's length reads at most 20 pages of 100 songs (D44). */
const MAX_LENGTH_PAGES = 20;

/**
 * Plays playlists in the Spotify desktop app through the Web API, following Spike B's rules:
 * - read the player first: never restart the playlist that is already playing;
 * - the user's own music (paused, or another playlist) is a manual override: don't play;
 * - with no active device, play on this computer's device by id;
 * - no polling: at most 2 API calls per switch, 3 with a device lookup.
 */
export class SpotifyProvider implements MusicProvider, PlaylistSource {
  readonly name = 'spotify';
  private lastStarted: string | null = null; // the playlist playapp last started this session
  private premiumRequired = false; // after PREMIUM_REQUIRED, stop calling until the next sign-in
  private readonly api: SpotifyApi;
  private readonly auth: TokenSource;
  private readonly hostname: string;
  private readonly log: (message: string) => void;

  constructor(api: SpotifyApi, auth: TokenSource, hostname: string, log: (message: string) => void) {
    this.api = api;
    this.auth = auth;
    this.hostname = hostname;
    this.log = log;
  }

  async play(playlistUri: string, { force }: { force: boolean }): Promise<PlayResult> {
    if (!this.auth.isSignedIn()) return failed('signedOut', 'Not signed in to Spotify.');
    if (this.premiumRequired) return failed('premiumRequired', 'Playback needs Spotify Premium.');

    const before = this.api.calls;
    let result: PlayResult;
    try {
      result = await this.switchTo(playlistUri, force);
    } catch (error) {
      result = this.toFailure(error);
    }
    if (result.outcome === 'ok') this.lastStarted = playlistUri;
    this.log(`spotify: ${result.outcome}, ${this.api.calls - before} API call(s)`);
    return result;
  }

  /** After sign-out: forget this session's playlist and Premium result, which belong to that account. */
  signedOut(): void {
    this.lastStarted = null;
    this.premiumRequired = false;
  }

  /** After sign-in: GET /me. A 403 "not registered" means the account isn't on the allowlist. */
  async checkAccount(): Promise<PlayResult> {
    this.premiumRequired = false;
    try {
      await this.api.request('GET', '/me');
      return { outcome: 'ok' };
    } catch (error) {
      return this.toFailure(error);
    }
  }

  /**
   * The user's playlists for the picker (Spike B): follows `next` page by page, skips missing or
   * malformed entries and duplicates, and never trusts `total` (deleted playlists count in it).
   */
  async listPlaylists(): Promise<PlaylistListResult> {
    if (!this.auth.isSignedIn()) return { ok: false, reason: 'signedOut', message: 'Not signed in to Spotify.' };
    const before = this.api.calls;
    const playlists: PlaylistChoice[] = [];
    const seen = new Set<string>();
    let path: string | null = '/me/playlists?limit=50';
    try {
      for (let page = 0; path !== null; page++) {
        if (page === MAX_PLAYLIST_PAGES) {
          this.log(`spotify: playlist list stopped after ${MAX_PLAYLIST_PAGES} pages`);
          break;
        }
        const { data } = await this.api.request('GET', path);
        const body = (data ?? {}) as { items?: unknown; next?: unknown };
        for (const item of Array.isArray(body.items) ? body.items : []) {
          const choice = toChoice(item);
          if (choice !== null && !seen.has(choice.uri)) {
            seen.add(choice.uri);
            playlists.push(choice);
          }
        }
        path = typeof body.next === 'string' ? apiPath(body.next) : null;
      }
    } catch (error) {
      const failure = this.toFailure(error);
      return { ok: false, reason: failure.reason, message: failure.message };
    }
    this.log(`spotify: ${playlists.length} playlist(s) listed, ${this.api.calls - before} API call(s)`);
    return { ok: true, playlists };
  }

  /**
   * A playlist's total length in ms (D44), or null when it can't be read. 1 call per 100 songs,
   * at most MAX_LENGTH_PAGES. Asks only for the durations; if Spotify refuses that filter, the
   * first page is asked again without it. Entries are `item` now (`track` is deprecated).
   */
  async playlistLength(uri: string): Promise<number | null> {
    if (!this.auth.isSignedIn()) return null;
    const id = normalizePlaylist(uri).slice('spotify:playlist:'.length);
    const base = `/playlists/${id}/items?limit=100`;
    const filter = `&fields=${encodeURIComponent('next,items(item(duration_ms),track(duration_ms))')}`;
    let total = 0;
    let path: string | null = base + filter;
    try {
      for (let page = 0; path !== null && page < MAX_LENGTH_PAGES; page++) {
        let data: unknown;
        try {
          ({ data } = await this.api.request('GET', path));
        } catch (error) {
          if (page > 0 || path !== base + filter) throw error;
          path = base;
          ({ data } = await this.api.request('GET', path));
        }
        const body = (data ?? {}) as { items?: unknown; next?: unknown };
        for (const entry of Array.isArray(body.items) ? body.items : []) {
          const e = entry as { item?: { duration_ms?: unknown } | null; track?: { duration_ms?: unknown } | null } | null;
          const ms = e?.item?.duration_ms ?? e?.track?.duration_ms;
          if (typeof ms === 'number' && ms > 0) total += ms;
        }
        path = typeof body.next === 'string' ? apiPath(body.next) : null;
      }
    } catch (error) {
      this.log(`spotify: playlist length unavailable (${failureOf(error).reason})`);
      return null;
    }
    return total;
  }

  private async switchTo(uri: string, force: boolean): Promise<PlayResult> {
    const { status, data } = await this.api.request('GET', '/me/player');
    const player = status === 200 ? (data as PlayerState | null) : null;

    if (player !== null && player.device?.is_active !== false) {
      const context = player.context?.uri ?? null;
      const playing = player.is_playing === true;
      if (context === uri && playing) return { outcome: 'ok' }; // already playing: sending play would restart it

      // Only after playapp's first successful play, and not right after "Resume auto-switching".
      const checkOverride = !force && this.lastStarted !== null;
      if (checkOverride && (!playing || context !== this.lastStarted)) return { outcome: 'overridden' };

      if (context === uri && !playing) {
        if (player.actions?.disallows?.resuming) return failed('notAllowedNow', 'Spotify disallows resuming now.');
        await this.api.request('PUT', '/me/player/play'); // resume where it was, don't restart
        return { outcome: 'ok' };
      }
      if (playing && player.actions?.disallows?.interrupting_playback) {
        return failed('notAllowedNow', 'Spotify disallows interrupting playback now.');
      }
      try {
        await this.api.request('PUT', '/me/player/play', { context_uri: uri });
        return { outcome: 'ok' };
      } catch (error) {
        if (!(error instanceof NoActiveDeviceError)) throw error;
        // The device went away in between: fall through to the device lookup.
      }
    }

    const device = await this.findThisComputer();
    if (device === null) return failed('spotifyNotOpen', 'No Spotify device for this computer. Open the Spotify app.');
    await this.api.request('PUT', `/me/player/play?device_id=${encodeURIComponent(device)}`, { context_uri: uri });
    return { outcome: 'ok' };
  }

  /** This computer's Spotify app: the Computer device named like this PC, or else the only one. */
  private async findThisComputer(): Promise<string | null> {
    const { data } = await this.api.request('GET', '/me/player/devices');
    const devices = ((data as { devices?: Device[] } | null)?.devices ?? []).filter(
      (d) => d.type === 'Computer' && d.id !== null && d.is_restricted !== true,
    );
    const named = devices.find((d) => d.name.toLowerCase() === this.hostname.toLowerCase());
    const pick = named ?? (devices.length === 1 ? devices[0] : undefined);
    return pick?.id ?? null;
  }

  private toFailure(error: unknown): Failure {
    const { reason, message } = failureOf(error);
    if (reason === 'premiumRequired') this.premiumRequired = true;
    return failed(reason, message);
  }
}

/** Why a Spotify call failed, as a FailReason and a message for the log. */
export function failureOf(error: unknown): { reason: FailReason; message: string } {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof SignedOutError) return { reason: 'signedOut', message };
  if (error instanceof PremiumRequiredError) return { reason: 'premiumRequired', message };
  if (error instanceof NotAllowlistedError) return { reason: 'notAllowlisted', message };
  if (error instanceof RestrictedError) return { reason: 'notAllowedNow', message };
  if (error instanceof NoActiveDeviceError) return { reason: 'spotifyNotOpen', message };
  return { reason: 'error', message };
}

function failed(reason: FailReason, message: string): Failure {
  return { outcome: 'failed', reason, message };
}

/** One playlist item, or null for a missing (null) entry or one without a usable uri and name. */
function toChoice(item: unknown): PlaylistChoice | null {
  if (typeof item !== 'object' || item === null) return null;
  const p = item as {
    uri?: unknown;
    name?: unknown;
    images?: unknown;
    items?: { total?: unknown };
    tracks?: { total?: unknown };
  };
  if (typeof p.uri !== 'string' || typeof p.name !== 'string' || p.name.trim() === '') return null;
  let uri: string;
  try {
    uri = normalizePlaylist(p.uri); // also checks it really is a playlist URI
  } catch {
    return null;
  }
  // `tracks` is deprecated in favour of `items` (Spike B); either may be missing.
  const total = p.items?.total ?? p.tracks?.total;
  return { uri, name: p.name, trackCount: typeof total === 'number' ? total : null, cover: smallestCover(p.images) };
}
