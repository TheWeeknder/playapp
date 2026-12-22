import { describe, expect, it } from 'vitest';
import type { PlayOutcome } from '../../src/main/core/types.js';
import { MockProvider } from '../../src/main/music/mock-provider.js';
import type { MusicProvider, PlayResult } from '../../src/main/music/music-provider.js';
import { PlayController, statusFor } from '../../src/main/play-controller.js';

const effect = { type: 'play' as const, profileId: 'focus', playlistId: 'spotify:playlist:abc' };

function setup(provider: MusicProvider) {
  const reports: [string, PlayOutcome][] = [];
  const statuses: string[] = [];
  const controller = new PlayController(
    provider,
    (profileId, outcome) => reports.push([profileId, outcome]),
    (text) => statuses.push(text),
    () => {},
  );
  return { controller, reports, statuses };
}

/** A provider that returns the given results in order and records the `force` flags. */
function scripted(results: PlayResult[]) {
  const forces: boolean[] = [];
  const provider: MusicProvider = {
    name: 'scripted',
    play: async (_uri, { force }) => {
      forces.push(force);
      return results.shift() ?? { outcome: 'ok' };
    },
  };
  return { provider, forces };
}

describe('PlayController', () => {
  it('plays through the provider and reports ok to the core and the tray', async () => {
    const mock = new MockProvider(() => {});
    const { controller, reports, statuses } = setup(mock);
    await controller.handle(effect);
    expect(mock.played).toEqual(['spotify:playlist:abc']);
    expect(reports).toEqual([['focus', 'ok']]);
    expect(statuses).toEqual(['Playing: focus']);
  });

  it('runs plays one at a time, in order', async () => {
    const order: string[] = [];
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve)); // holds the first play open
    const provider: MusicProvider = {
      name: 'slow',
      play: async (uri) => {
        order.push(`start ${uri}`);
        if (uri === 'a') await gate;
        order.push(`end ${uri}`);
        return { outcome: 'ok' };
      },
    };
    const { controller } = setup(provider);
    void controller.handle({ ...effect, playlistId: 'a' });
    const second = controller.handle({ ...effect, playlistId: 'b' });
    await Promise.resolve();
    expect(order).toEqual(['start a']); // b waits for a
    release();
    await second;
    expect(order).toEqual(['start a', 'end a', 'start b', 'end b']);
  });

  it('a thrown error becomes a failed result', async () => {
    const provider: MusicProvider = {
      name: 'broken',
      play: async () => {
        throw new Error('boom');
      },
    };
    const { controller, reports, statuses } = setup(provider);
    await controller.handle(effect);
    expect(reports).toEqual([['focus', 'failed']]);
    expect(statuses).toEqual(['Error (see log)']);
  });

  it('resume() only works after an override, and forces the next play once', async () => {
    const { provider, forces } = scripted([{ outcome: 'overridden' }]);
    const { controller, statuses } = setup(provider);
    expect(controller.resume()).toBe(false);

    await controller.handle(effect); // overridden
    expect(statuses).toEqual(['Paused by you']);
    expect(controller.resume()).toBe(true);
    await controller.handle(effect);
    await controller.handle(effect);
    expect(forces).toEqual([false, true, false]);
  });

  it('allowSwitching() (a hold ended) forces the next play once and clears an override', async () => {
    const { provider, forces } = scripted([{ outcome: 'overridden' }]);
    const { controller } = setup(provider);
    await controller.handle(effect); // overridden
    controller.allowSwitching();
    expect(controller.resume()).toBe(false); // nothing left to resume
    await controller.handle(effect);
    await controller.handle(effect);
    expect(forces).toEqual([false, true, false]);
  });

  it('pauseOver() (the pause ran out, D49) clears "Paused by you" but still checks the next play', async () => {
    const { provider, forces } = scripted([{ outcome: 'overridden' }]);
    const { controller, statuses } = setup(provider);
    controller.pauseOver(); // no override yet: nothing happens
    expect(statuses).toEqual([]);

    await controller.handle(effect); // overridden
    controller.pauseOver();
    expect(statuses).toEqual(['Paused by you', 'Idle']);
    expect(controller.resume()).toBe(false); // nothing left to resume
    await controller.handle(effect);
    expect(forces).toEqual([false, false]);
  });
});

describe('PlayController names', () => {
  it('shows the profile name in the status but logs only the id', async () => {
    const statuses: string[] = [];
    const logs: string[] = [];
    const controller = new PlayController(
      new MockProvider(() => {}),
      () => {},
      (text) => statuses.push(text),
      (line) => logs.push(line),
      (id) => (id === '7' ? 'Deep work' : '?'),
    );
    await controller.handle({ type: 'play', profileId: '7', playlistId: 'mock:focus' });
    expect(statuses).toEqual(['Playing: Deep work']);
    expect(logs).toEqual(['play 7: ok']);
  });
});

describe('statusFor', () => {
  it('maps every failure reason to a status line', () => {
    const failed = (reason: Extract<PlayResult, { outcome: 'failed' }>['reason']): PlayResult => ({
      outcome: 'failed',
      reason,
      message: '',
    });
    expect(statusFor('focus', failed('signedOut'))).toBe('Signed out');
    expect(statusFor('focus', failed('spotifyNotOpen'))).toBe('Spotify not open');
    expect(statusFor('focus', failed('premiumRequired'))).toBe('Premium required');
    expect(statusFor('focus', failed('notAllowlisted'))).toBe('Account not allowlisted');
    expect(statusFor('focus', failed('notAllowedNow'))).toBe('Not allowed right now');
    expect(statusFor('focus', failed('error'))).toBe('Error (see log)');
  });
});

describe('PlayController.test (Test playback)', () => {
  it('plays with force, waits for a running play, and does not report to the core', async () => {
    const order: string[] = [];
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const forces: boolean[] = [];
    const provider: MusicProvider = {
      name: 'slow',
      play: async (uri, { force }) => {
        forces.push(force);
        order.push(`start ${uri}`);
        if (uri === 'auto') await gate;
        order.push(`end ${uri}`);
        return uri === 'test' ? { outcome: 'failed', reason: 'premiumRequired', message: 'Premium' } : { outcome: 'ok' };
      },
    };
    const { controller, reports, statuses } = setup(provider);
    void controller.handle({ ...effect, playlistId: 'auto' });
    const tested = controller.test('focus', 'test');
    await Promise.resolve();
    expect(order).toEqual(['start auto']);
    release();
    expect(await tested).toEqual({ outcome: 'failed', reason: 'premiumRequired', message: 'Premium' });
    expect(order).toEqual(['start auto', 'end auto', 'start test', 'end test']);
    expect(forces).toEqual([false, true]);
    expect(reports).toEqual([['focus', 'ok']]); // only the automatic play
    expect(statuses.at(-1)).toBe('Premium required');
  });

  it('a thrown error becomes a failed result', async () => {
    const provider: MusicProvider = {
      name: 'broken',
      play: async () => {
        throw new Error('boom');
      },
    };
    const { controller } = setup(provider);
    expect(await controller.test('focus', 'x')).toMatchObject({ outcome: 'failed', reason: 'error' });
  });
});

describe('MockProvider.listPlaylists', () => {
  it('returns the fixed mock playlists without playing anything', async () => {
    const mock = new MockProvider(() => {});
    const result = await mock.listPlaylists();
    expect(result).toMatchObject({ ok: true, playlists: [{ uri: 'mock:focus' }, { uri: 'mock:chill' }, { uri: 'mock:energy' }] });
    expect(mock.played).toEqual([]);
  });
});

describe('PlayController onPlayed (D45)', () => {
  it('runs after each automatic play with its result, but not after a test play', async () => {
    const played: [string, PlayResult][] = [];
    const { provider } = scripted([{ outcome: 'ok' }, { outcome: 'ok' }, { outcome: 'overridden' }]);
    const controller = new PlayController(
      provider,
      () => {},
      () => {},
      () => {},
      (id) => id,
      (id, result) => played.push([id, result]),
    );
    await controller.handle(effect);
    await controller.test('focus', 'test');
    await controller.handle(effect);
    expect(played).toEqual([
      ['focus', { outcome: 'ok' }],
      ['focus', { outcome: 'overridden' }],
    ]);
  });
});
