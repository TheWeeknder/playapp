import type { PlayerAction } from '../../../shared/ipc.js';
import type { FailReason } from '../music-provider.js';
import type { TokenSource } from './auth.js';
import type { SpotifyApi } from './spotify-fetch.js';
import { failureOf } from './spotify-provider.js';

export type PlayerResult<T> = { ok: true; value: T } | { ok: false; reason: FailReason; message: string };

/** What Now Playing and its controls need from Spotify (D43). Null in mock mode. */
export interface PlayerSource {
  /** GET /me/player: the raw body, or null when nothing is playing (204). */
  state(): Promise<PlayerResult<unknown>>;
  control(action: PlayerAction): Promise<PlayerResult<null>>;
  setVolume(percent: number): Promise<PlayerResult<null>>;
}

const CONTROL: Record<PlayerAction, ['PUT' | 'POST', string]> = {
  previous: ['POST', '/me/player/previous'],
  next: ['POST', '/me/player/next'],
  pause: ['PUT', '/me/player/pause'],
  play: ['PUT', '/me/player/play'], // no body: resumes where it was
};

/** Spotify's player endpoints, through the same SpotifyApi as playback (refresh, 429, errors). */
export class SpotifyPlayer implements PlayerSource {
  private readonly api: SpotifyApi;
  private readonly auth: TokenSource;

  constructor(api: SpotifyApi, auth: TokenSource) {
    this.api = api;
    this.auth = auth;
  }

  state(): Promise<PlayerResult<unknown>> {
    return this.call(async () => {
      const { status, data } = await this.api.request('GET', '/me/player');
      return status === 200 ? data : null;
    });
  }

  control(action: PlayerAction): Promise<PlayerResult<null>> {
    const [method, path] = CONTROL[action];
    return this.call(async () => {
      await this.api.request(method, path);
      return null;
    });
  }

  setVolume(percent: number): Promise<PlayerResult<null>> {
    return this.call(async () => {
      await this.api.request('PUT', `/me/player/volume?volume_percent=${Math.round(percent)}`);
      return null;
    });
  }

  private async call<T>(fn: () => Promise<T>): Promise<PlayerResult<T>> {
    if (!this.auth.isSignedIn()) return { ok: false, reason: 'signedOut', message: 'Not signed in to Spotify.' };
    try {
      return { ok: true, value: await fn() };
    } catch (error) {
      return { ok: false, ...failureOf(error) };
    }
  }
}
