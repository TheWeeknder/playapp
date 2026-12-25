import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import { Switcher } from '../../src/main/core/switcher.js';
import type { Effect, Hold } from '../../src/main/core/types.js';
import { FakeScheduler } from './helpers/fake-scheduler.js';
import { TEST_PROFILES } from './helpers/profiles.js';

// synthetic: driven through the runtime wrapper with a fake clock.
const config = createConfig({ profiles: TEST_PROFILES }); // enter 10 s, leave 60 s, override 300 s

function setup() {
  const scheduler = new FakeScheduler();
  const played: { profileId: string; at: number }[] = [];
  const switcher = new Switcher(config, scheduler, (effect: Effect) =>
    played.push({ profileId: effect.profileId, at: scheduler.now() }),
  );
  return { scheduler, switcher, played };
}

describe('a new pause length during a manual-override pause (D58)', () => {
  /** Paused at 0 until 300 000; at 60 000 the settings become `next`. Returns when the pause ended. */
  function changeAt60s(next: { manualOverrideMs?: number; enterDwellMs?: number }) {
    const scheduler = new FakeScheduler();
    const ends: number[] = [];
    const switcher = new Switcher(config, scheduler, () => {}, undefined, () => ends.push(scheduler.now()));
    switcher.manualOverride();
    scheduler.advanceBy(60_000);
    switcher.updateConfig(createConfig({ profiles: TEST_PROFILES, ...next }));
    const until = switcher.pausedUntil();
    scheduler.advanceBy(3_600_000);
    return { until, ends };
  }

  it('moves the end by the difference, longer or shorter', () => {
    expect(changeAt60s({ manualOverrideMs: 600_000 })).toEqual({ until: 600_000, ends: [600_000] });
    expect(changeAt60s({ manualOverrideMs: 120_000 })).toEqual({ until: 120_000, ends: [120_000] });
  });

  it('ends the pause right away when the new end has already passed', () => {
    expect(changeAt60s({ manualOverrideMs: 60_000 }).ends).toEqual([60_000]);
  });

  it('leaves the pause alone for other changes', () => {
    expect(changeAt60s({ enterDwellMs: 5_000 })).toEqual({ until: 300_000, ends: [300_000] });
  });

  it('starts no pause when none is running', () => {
    const { switcher } = setup();
    switcher.updateConfig(createConfig({ profiles: TEST_PROFILES, manualOverrideMs: 600_000 }));
    expect(switcher.pausedUntil()).toBeNull();
  });
});

describe('15. Switcher + FakeScheduler', () => {
  it('a finished dwell fires through the scheduler at the right fake time, once', () => {
    const { scheduler, switcher, played } = setup();
    switcher.focus('Code.exe', '<redacted>');
    expect(scheduler.pendingTimers).toBe(1);

    scheduler.advanceBy(9_999);
    expect(played).toEqual([]);

    scheduler.advanceBy(1);
    expect(played).toEqual([{ profileId: 'focus', at: 10_000 }]);

    scheduler.advanceBy(600_000);
    expect(played).toHaveLength(1);
    expect(scheduler.pendingTimers).toBe(0);
  });

  it('keeps only one timer and re-arms it when the candidate changes', () => {
    const { scheduler, switcher, played } = setup();
    switcher.focus('Code.exe', '<redacted>'); // focus candidate, deadline 10 000
    scheduler.advanceBy(5_000);
    switcher.focus('RobloxPlayerBeta.exe', 'Roblox'); // gaming candidate, deadline 15 000
    expect(scheduler.pendingTimers).toBe(1);

    scheduler.advanceBy(60_000);
    expect(played).toEqual([{ profileId: 'gaming', at: 15_000 }]);
  });

  it('playResult re-arms the timer: an override pauses, then focus plays again', () => {
    const { scheduler, switcher, played } = setup();
    switcher.focus('Code.exe', '<redacted>');
    scheduler.advanceBy(10_000); // focus plays at 10 000
    expect(scheduler.pendingTimers).toBe(0);

    switcher.playResult('focus', 'overridden'); // paused until 310 000
    expect(scheduler.pendingTimers).toBe(1);

    scheduler.advanceBy(400_000);
    expect(played).toEqual([
      { profileId: 'focus', at: 10_000 },
      { profileId: 'focus', at: 310_000 + 10_000 },
    ]);
  });

  it('dispose() cancels the pending timer and ignores later input', () => {
    const { scheduler, switcher, played } = setup();
    switcher.focus('Code.exe', '<redacted>');
    scheduler.advanceBy(5_000);

    switcher.dispose();
    expect(scheduler.pendingTimers).toBe(0);

    switcher.focus('Code.exe', '<redacted>');
    scheduler.advanceBy(600_000);
    expect(played).toEqual([]);
    expect(scheduler.pendingTimers).toBe(0);
  });
});

describe('Switcher.updateConfig (D23)', () => {
  it('re-arms the timer from the new state: a moved app restarts the dwell from the edit', () => {
    const { scheduler, switcher, played } = setup();
    switcher.focus('Code.exe', '<redacted>'); // focus due at 10 000
    scheduler.advanceBy(4_000);
    switcher.updateConfig(
      createConfig({
        profiles: TEST_PROFILES.map((p) =>
          p.id === 'focus' ? { ...p, apps: ['WindowsTerminal.exe'] } : p.id === 'gaming' ? { ...p, apps: [...p.apps, 'Code.exe'] } : p,
        ),
      }),
    );
    expect(scheduler.pendingTimers).toBe(1);
    scheduler.advanceBy(9_999);
    expect(played).toEqual([]);
    scheduler.advanceBy(1);
    expect(played).toEqual([{ profileId: 'gaming', at: 14_000 }]);
  });

  it('is ignored after dispose', () => {
    const { scheduler, switcher } = setup();
    switcher.dispose();
    switcher.updateConfig(config);
    expect(scheduler.pendingTimers).toBe(0);
  });
});

describe('Switcher: keep current music (D31)', () => {
  function setupWithHold() {
    const scheduler = new FakeScheduler();
    const played: { profileId: string; at: number }[] = [];
    const holds: (Hold | null)[] = [];
    const switcher = new Switcher(
      config,
      scheduler,
      (effect: Effect) => played.push({ profileId: effect.profileId, at: scheduler.now() }),
      (hold) => holds.push(hold),
    );
    return { scheduler, switcher, played, holds };
  }

  it('arms the timer for the hold end and reports when it runs out', () => {
    const { scheduler, switcher, played, holds } = setupWithHold();
    switcher.hold(30 * 60_000);
    switcher.focus('Code.exe', '<redacted>');
    expect(switcher.holdState()).toEqual({ until: 30 * 60_000 });
    expect(scheduler.pendingTimers).toBe(1);

    scheduler.advanceBy(30 * 60_000); // hold ends -> enter dwell
    expect(holds).toEqual([{ until: 30 * 60_000 }, null]);
    expect(switcher.holdState()).toBeNull();
    scheduler.advanceBy(10_000);
    expect(played).toEqual([{ profileId: 'focus', at: 30 * 60_000 + 10_000 }]);
  });

  it('release() reports whether a hold was on, and only real changes are reported', () => {
    const { switcher, holds } = setupWithHold();
    expect(switcher.release()).toBe(false);
    switcher.hold(null);
    switcher.focus('Code.exe', '<redacted>'); // hold unchanged: not reported
    expect(switcher.release()).toBe(true);
    expect(switcher.release()).toBe(false);
    expect(holds).toEqual([{ until: null }, null]);
  });

  it('holding until released leaves no timer', () => {
    const { scheduler, switcher, played } = setupWithHold();
    switcher.focus('Code.exe', '<redacted>');
    switcher.hold(null);
    expect(scheduler.pendingTimers).toBe(0);
    scheduler.advanceBy(10 * 3_600_000);
    expect(played).toEqual([]);
  });
});

describe('Switcher: the manual-override pause running out (D49)', () => {
  function setupWithPause() {
    const scheduler = new FakeScheduler();
    const over: number[] = [];
    const switcher = new Switcher(
      config,
      scheduler,
      () => {},
      () => {},
      () => over.push(scheduler.now()),
    );
    switcher.focus('Code.exe', '<redacted>');
    scheduler.advanceBy(10_000); // focus plays at 10 000
    return { scheduler, switcher, over };
  }

  it('is reported once, when the pause timer runs out', () => {
    const { scheduler, switcher, over } = setupWithPause();
    switcher.playResult('focus', 'overridden'); // paused until 310 000
    scheduler.advanceBy(299_999);
    expect(over).toEqual([]);
    scheduler.advanceBy(600_000);
    expect(over).toEqual([310_000]);
  });

  it('pausedUntil() tells when the pause ends, and null when not paused (D50)', () => {
    const { scheduler, switcher } = setupWithPause();
    expect(switcher.pausedUntil()).toBeNull();
    switcher.playResult('focus', 'overridden');
    expect(switcher.pausedUntil()).toBe(310_000);
    switcher.resumeAuto();
    expect(switcher.pausedUntil()).toBeNull();
    switcher.manualOverride(); // paused again, until 310 000
    scheduler.advanceBy(300_000);
    expect(switcher.pausedUntil()).toBeNull();
  });

  it('is not reported when the user resumes, or when a second override restarts the pause', () => {
    const { scheduler, switcher, over } = setupWithPause();
    switcher.playResult('focus', 'overridden');
    switcher.manualOverride(); // restarts the pause: still paused
    switcher.resumeAuto();
    scheduler.advanceBy(600_000);
    expect(over).toEqual([]);
  });
});

describe('Switcher.focusMark (log only)', () => {
  it('marks neutral windows and the desktop, by the current config, ignore list included', () => {
    const { switcher } = setup();
    expect(switcher.focusMark('explorer.exe', 'System tray overflow window.')).toBe('ignored');
    expect(switcher.focusMark('explorer.exe', '')).toBe('desktop');
    expect(switcher.focusMark('explorer.exe', 'Documents')).toBeNull();
    expect(switcher.focusMark('Spotify.exe', '<redacted>')).toBe('ignored');
    switcher.updateConfig(createConfig({ profiles: TEST_PROFILES, ignoredApps: [] }));
    expect(switcher.focusMark('Spotify.exe', '<redacted>')).toBeNull();
  });
});
