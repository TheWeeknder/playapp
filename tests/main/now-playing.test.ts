import { describe, expect, it } from 'vitest';
import type { PlayerResult, PlayerSource } from '../../src/main/music/spotify/player.js';
import { AFTER_CONTROL_MS, NowPlaying, nowPlayingView, REFRESH_MS } from '../../src/main/now-playing.js';
import type { NowPlayingView } from '../../src/shared/ipc.js';
import { FakeScheduler } from '../core/helpers/fake-scheduler.js';

// synthetic: shapes follow Spotify's GET /me/player reference.
const PLAYLIST = 'spotify:playlist:AbCdEfGhIjKlMnOpQrSt12';
const TRACK = 'spotify:track:TtTtTtTtTtTtTtTtTtTt22';
const raw = (over: Record<string, unknown> = {}) => ({
  is_playing: true,
  progress_ms: 60_000,
  currently_playing_type: 'track',
  context: { uri: PLAYLIST },
  device: { volume_percent: 40, supports_volume: true },
  actions: { disallows: { resuming: true } },
  item: {
    name: 'A song',
    uri: TRACK,
    duration_ms: 200_000,
    artists: [{ name: 'One' }, { name: 'Two' }],
    album: {
      images: [
        { url: 'https://i.scdn.co/image/640', width: 640, height: 640 },
        { url: 'https://i.scdn.co/image/300', width: 300, height: 300 },
        { url: 'https://i.scdn.co/image/64', width: 64, height: 64 },
      ],
    },
  },
  ...over,
});

describe('nowPlayingView', () => {
  it('reads a song: names, playlist, progress, volume, allowed controls and the art to fetch', () => {
    expect(nowPlayingView(raw(), 123)).toEqual({
      view: {
        kind: 'track',
        name: 'A song',
        artists: ['One', 'Two'],
        trackUri: TRACK,
        playlistUri: PLAYLIST,
        isPlaying: true,
        progressMs: 60_000,
        durationMs: 200_000,
        readAt: 123,
        volume: 40,
        can: { previous: true, next: true, pause: true, resume: false },
        art: null,
      },
      artUrl: 'https://i.scdn.co/image/300',
    });
  });

  it('nothing playing, no item, or a podcast or ad', () => {
    expect(nowPlayingView(null, 0).view).toEqual({ kind: 'nothing' });
    expect(nowPlayingView(raw({ item: null }), 0).view).toEqual({ kind: 'nothing' });
    expect(nowPlayingView(raw({ currently_playing_type: 'episode', item: null }), 0).view).toEqual({ kind: 'other', isPlaying: true });
    expect(nowPlayingView(raw({ currently_playing_type: 'ad', is_playing: false }), 0).view).toEqual({ kind: 'other', isPlaying: false });
  });

  it('paused, disallowed skips, no volume, an album context and a local file', () => {
    const { view, artUrl } = nowPlayingView(
      raw({
        is_playing: false,
        context: { uri: 'spotify:album:AbCdEfGhIjKlMnOpQrSt12' },
        device: { volume_percent: 40, supports_volume: false },
        actions: { disallows: { skipping_prev: true, skipping_next: true } },
        item: { name: 'Local', uri: 'spotify:local:x:y:z:1', duration_ms: 1000, artists: [], album: { images: [] } },
        progress_ms: 5_000, // more than the duration: clamped
      }),
      0,
    );
    expect(view).toMatchObject({
      kind: 'track',
      trackUri: null,
      playlistUri: null,
      isPlaying: false,
      progressMs: 1000,
      volume: null,
      can: { previous: false, next: false, pause: false, resume: true },
    });
    expect(artUrl).toBeNull();
  });

  it('never takes art from another host', () => {
    const item = { ...raw().item, album: { images: [{ url: 'https://evil.example/a.jpg', width: 640 }] } };
    expect(nowPlayingView(raw({ item }), 0).artUrl).toBeNull();
  });
});

/** A fake player: answers state() with the next queued result (or the last one again). */
function setup(results: PlayerResult<unknown>[], mock = false) {
  const scheduler = new FakeScheduler();
  const pushed: NowPlayingView[] = [];
  const logs: string[] = [];
  let calls = 0;
  const player: PlayerSource = {
    state: async () => {
      calls++;
      return results.length > 1 ? results.shift()! : results[0]!;
    },
    control: async () => ({ ok: true, value: null }),
    setVolume: async () => ({ ok: true, value: null }),
  };
  const now = new NowPlaying({
    player: mock ? null : player,
    art: async (url) => `data:image/jpeg;base64,${url.length}`,
    scheduler,
    push: (view) => pushed.push(view),
    log: (line) => logs.push(line),
  });
  return { now, scheduler, pushed, logs, calls: () => calls };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const ok = (value: unknown): PlayerResult<unknown> => ({ ok: true, value });

describe('NowPlaying', () => {
  it('asks only while the window is visible, every 5 s', async () => {
    const { now, scheduler, calls } = setup([ok(null)]);
    scheduler.advanceBy(60_000);
    await flush();
    expect(calls()).toBe(0);

    now.setVisible(true);
    await flush();
    expect(calls()).toBe(1);
    for (let i = 2; i <= 4; i++) {
      scheduler.advanceBy(REFRESH_MS);
      await flush();
      expect(calls()).toBe(i);
    }

    now.setVisible(false);
    expect(scheduler.pendingTimers).toBe(0);
    scheduler.advanceBy(60_000);
    await flush();
    expect(calls()).toBe(4);
  });

  it('asks sooner when the song is about to end', async () => {
    const { now, scheduler, calls } = setup([ok(raw({ progress_ms: 198_500 })), ok(null)]);
    now.setVisible(true);
    await flush();
    scheduler.advanceBy(2_499); // 1.5 s left + 1 s
    await flush();
    expect(calls()).toBe(1);
    scheduler.advanceBy(1);
    await flush();
    expect(calls()).toBe(2);
  });

  it('asks again soon after a control, also when one was already running', async () => {
    const { now, scheduler, calls } = setup([ok(null)]);
    now.setVisible(true); // a refresh starts
    now.soon(); // a control during it
    await flush();
    expect(calls()).toBe(1);
    scheduler.advanceBy(AFTER_CONTROL_MS);
    await flush();
    expect(calls()).toBe(2);
    now.soon();
    scheduler.advanceBy(AFTER_CONTROL_MS);
    await flush();
    expect(calls()).toBe(3);
  });

  it('pushes each view with its art, and logs only changes of kind, never names', async () => {
    const { now, scheduler, pushed, logs } = setup([ok(raw())]);
    now.setVisible(true);
    await flush();
    scheduler.advanceBy(REFRESH_MS);
    await flush();
    expect(pushed).toHaveLength(2);
    expect(pushed[0]).toMatchObject({ kind: 'track', art: `data:image/jpeg;base64,${'https://i.scdn.co/image/300'.length}` });
    expect(logs).toEqual(['now playing: track']);
    expect(logs.join(' ')).not.toContain('A song');
  });

  it('a failure becomes an unavailable view; mock mode never asks', async () => {
    const failing = setup([{ ok: false, reason: 'spotifyNotOpen', message: 'x' }]);
    failing.now.setVisible(true);
    await flush();
    expect(failing.now.current()).toEqual({ kind: 'unavailable', problem: 'spotifyNotOpen' });

    const mock = setup([ok(null)], true);
    expect(mock.now.current()).toEqual({ kind: 'unavailable', problem: 'mock' });
    mock.now.setVisible(true);
    await flush();
    expect(mock.calls()).toBe(0);
  });
});
