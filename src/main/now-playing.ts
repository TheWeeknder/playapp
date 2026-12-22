import type { NowPlayingView } from '../shared/ipc.js';
import { normalizePlaylist } from './config/playlist.js';
import type { Scheduler, TimerHandle } from './core/switcher.js';
import { artCover } from './music/covers.js';
import type { PlayerSource } from './music/spotify/player.js';

/** How often Now Playing asks Spotify, and only while the window is visible (D43). */
export const REFRESH_MS = 5_000;
/** After a control, ask again this soon, so the window shows the result. */
export const AFTER_CONTROL_MS = 500;
const TRACK_URI = /^spotify:track:[A-Za-z0-9]{22}$/;

type RawPlayer = {
  is_playing?: unknown;
  progress_ms?: unknown;
  currently_playing_type?: unknown;
  context?: { uri?: unknown } | null;
  device?: { volume_percent?: unknown; supports_volume?: unknown } | null;
  actions?: { disallows?: Record<string, unknown> } | null;
  item?: {
    name?: unknown;
    uri?: unknown;
    duration_ms?: unknown;
    artists?: unknown;
    album?: { images?: unknown } | null;
  } | null;
};

/**
 * The window's view of GET /me/player (null = 204, nothing playing). Pure, so it's tested without
 * Spotify. `art` is filled in later; `artUrl` is the cover to fetch, and never leaves the main process.
 */
export function nowPlayingView(raw: unknown, readAt: number): { view: NowPlayingView; artUrl: string | null } {
  if (typeof raw !== 'object' || raw === null) return { view: { kind: 'nothing' }, artUrl: null };
  const p = raw as RawPlayer;
  const isPlaying = p.is_playing === true;
  const item = p.item;
  const type = p.currently_playing_type;
  if (type !== undefined && type !== 'track') return { view: { kind: 'other', isPlaying }, artUrl: null };
  if (typeof item !== 'object' || item === null || typeof item.name !== 'string') {
    return { view: { kind: 'nothing' }, artUrl: null };
  }

  const artists = Array.isArray(item.artists)
    ? item.artists.flatMap((a) => {
        const name = (a as { name?: unknown } | null)?.name;
        return typeof name === 'string' && name !== '' ? [name] : [];
      })
    : [];
  const disallows = p.actions?.disallows ?? {};
  const allowed = (key: string) => disallows[key] !== true;
  const volume = p.device?.volume_percent;
  const durationMs = typeof item.duration_ms === 'number' ? Math.max(0, item.duration_ms) : 0;
  const progressMs = typeof p.progress_ms === 'number' ? Math.min(Math.max(0, p.progress_ms), durationMs) : 0;

  return {
    view: {
      kind: 'track',
      name: item.name,
      artists,
      trackUri: typeof item.uri === 'string' && TRACK_URI.test(item.uri) ? item.uri : null,
      playlistUri: playlistOf(p.context?.uri),
      isPlaying,
      progressMs,
      durationMs,
      readAt,
      volume: p.device?.supports_volume === true && typeof volume === 'number' ? volume : null,
      can: {
        previous: allowed('skipping_prev'),
        next: allowed('skipping_next'),
        pause: isPlaying && allowed('pausing'),
        resume: !isPlaying && allowed('resuming'),
      },
      art: null,
    },
    artUrl: artCover(item.album?.images),
  };
}

function playlistOf(uri: unknown): string | null {
  if (typeof uri !== 'string' || !uri.startsWith('spotify:playlist:')) return null;
  try {
    return normalizePlaylist(uri);
  } catch {
    return null;
  }
}

export type NowPlayingDeps = {
  /** null in mock mode. */
  player: PlayerSource | null;
  art: (url: string) => Promise<string | null>;
  scheduler: Scheduler;
  /** Sends each new view to the window. */
  push: (view: NowPlayingView) => void;
  log: (message: string) => void;
};

/**
 * Asks Spotify what's playing (D43): every REFRESH_MS while the window is visible, sooner when
 * the song is about to end or right after a control, and never while the window is hidden or
 * closed. Logs only when the kind of result changes, never song or artist names.
 */
export class NowPlaying {
  private view: NowPlayingView;
  private visible = false;
  private timer: TimerHandle | undefined;
  private running = false;
  private again = false;
  private soonMs: number | null = null; // a control asked for an early refresh while one was running
  private lastLogged = '';
  private readonly deps: NowPlayingDeps;

  constructor(deps: NowPlayingDeps) {
    this.deps = deps;
    this.view = deps.player === null ? { kind: 'unavailable', problem: 'mock' } : { kind: 'nothing' };
  }

  current(): NowPlayingView {
    return this.view;
  }

  /** The window was shown or restored (true), or minimized, hidden or closed (false). */
  setVisible(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    if (visible) void this.refresh();
    else this.clearTimer();
  }

  /** After a control or a sign-in or out: ask again soon, if the window is visible. */
  soon(ms = AFTER_CONTROL_MS): void {
    if (!this.visible) return;
    if (this.running) this.soonMs = ms;
    else this.arm(ms);
  }

  /** Asks Spotify now. A refresh asked for during another one runs right after it. */
  async refresh(): Promise<void> {
    if (this.deps.player === null) return this.show({ kind: 'unavailable', problem: 'mock' });
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.clearTimer();
    try {
      const result = await this.deps.player.state();
      if (!result.ok) {
        this.note(`now playing: unavailable (${result.reason})`);
        this.show({ kind: 'unavailable', problem: result.reason });
        return;
      }
      const { view, artUrl } = nowPlayingView(result.value, this.deps.scheduler.now());
      this.note(`now playing: ${view.kind}`);
      if (view.kind === 'track' && artUrl !== null) view.art = await this.deps.art(artUrl);
      this.show(view);
    } finally {
      this.running = false;
      if (this.again) {
        this.again = false;
        void this.refresh();
      } else if (this.visible) {
        this.arm(this.soonMs ?? this.nextDelay());
      }
      this.soonMs = null;
    }
  }

  private nextDelay(): number {
    const v = this.view;
    if (v.kind !== 'track' || !v.isPlaying || v.durationMs === 0) return REFRESH_MS;
    const left = v.durationMs - v.progressMs;
    return Math.max(AFTER_CONTROL_MS, Math.min(REFRESH_MS, left + 1_000));
  }

  private show(view: NowPlayingView): void {
    this.view = view;
    this.deps.push(view);
  }

  private note(line: string): void {
    if (line !== this.lastLogged) this.deps.log(line);
    this.lastLogged = line;
  }

  private arm(ms: number): void {
    this.clearTimer();
    this.timer = this.deps.scheduler.setTimeout(() => {
      this.timer = undefined;
      void this.refresh();
    }, ms);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) this.deps.scheduler.clearTimeout(this.timer);
    this.timer = undefined;
  }
}
