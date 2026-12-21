import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import { initialState, step } from '../../src/main/core/step.js';
import type { Config, Input, PlayOutcome, State } from '../../src/main/core/types.js';
import { TEST_PROFILES } from './helpers/profiles.js';

// synthetic: random input sequences. Short timings so deadlines fire often.
const timings = { enterDwellMs: 1_000, leaveDwellMs: 3_000, manualOverrideMs: 5_000, ownProcess: 'electron.exe' };
const config = createConfig({ profiles: TEST_PROFILES, ...timings });

// Edited configs that a random configChanged input switches to (D23).
const CONFIGS: Config[] = [
  config,
  createConfig({ profiles: TEST_PROFILES.filter((p) => p.id !== 'focus'), ...timings }), // deleted
  createConfig({
    profiles: TEST_PROFILES.map((p) => (p.id === 'focus' ? { ...p, playlistId: 'pl-focus-2' } : p)),
    ...timings,
  }), // new playlist
  createConfig({
    profiles: TEST_PROFILES.map((p) =>
      p.id === 'focus' ? { ...p, apps: ['WindowsTerminal.exe'] } : p.id === 'gaming' ? { ...p, apps: [...p.apps, 'Code.exe'] } : p,
    ),
    ...timings,
    leaveDwellMs: 2_000,
  }), // app moved, faster leave dwell
];

const APPS = [
  'Code.exe', 'code.exe', 'WindowsTerminal.exe', 'RobloxPlayerBeta.exe', 'ms-teams.exe',
  'Slack.exe', 'Notepad.exe', 'Spotify.exe', 'SearchHost.exe', 'LockApp.exe', 'explorer.exe',
  'ShellExperienceHost.exe', 'ShellHost.exe', 'electron.exe',
];
const EXPLORER_TITLES = ['', 'Task Switching', 'TaskbarExtendedUIFlyout', 'UnlockingWindow', 'Downloads'];
const KINDS: Input['kind'][] = [
  'focus', 'focus', 'focus', 'none', 'tick', 'manualOverride', 'resumeAuto', 'playResult', 'configChanged',
  'hold', 'release',
];
const HOLD_DURATIONS = [null, 2_000, 10_000]; // short, so holds end often
const PROFILE_IDS = ['focus', 'gaming', 'productivity'];
const OUTCOMES: PlayOutcome[] = ['ok', 'overridden', 'failed'];

/** Small seeded random generator (mulberry32), so every run tests the same sequences. */
function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInput(random: () => number, timestamp: number): Input {
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)] as T;
  const kind = pick(KINDS);
  if (kind === 'hold') return { kind, durationMs: pick(HOLD_DURATIONS), timestamp };
  if (kind === 'playResult') {
    return { kind, profileId: pick(PROFILE_IDS), outcome: pick(OUTCOMES), timestamp };
  }
  if (kind !== 'focus') return { kind, timestamp } as Input;
  const processName = pick(APPS);
  const title = processName === 'explorer.exe' ? pick(EXPLORER_TITLES) : '<redacted>';
  return { kind: 'focus', processName, title, timestamp };
}

describe('property: random input sequences', () => {
  it('step() never throws, never plays the current profile, plays only profiles that exist, never plays while held, and nextDeadline is never in the past', () => {
    const random = seededRandom(20261217);

    for (let sequence = 0; sequence < 1_000; sequence++) {
      let state: State = initialState();
      let active = config;
      let timestamp = 0;

      for (let i = 0; i < 60; i++) {
        timestamp += Math.floor(random() * 4_000); // sometimes 0: identical timestamps
        const input = randomInput(random, timestamp);
        if (input.kind === 'configChanged') active = CONFIGS[Math.floor(random() * CONFIGS.length)] as Config;
        const { state: next, effects } = step(state, input, active);

        // "Keep current music" (D31): nothing plays while a hold covers this input's time.
        const time = Math.max(timestamp, state.lastTimestamp ?? timestamp);
        if (state.hold !== null && (state.hold.until === null || state.hold.until > time)) expect(effects).toEqual([]);

        let playing = state.currentProfileId;
        for (const effect of effects) {
          expect(effect.profileId).not.toBe(playing);
          expect(active.profiles.find((p) => p.id === effect.profileId)?.playlistId).toBe(effect.playlistId);
          playing = effect.profileId;
        }
        // A failed or overridden playResult, or a config edit (D23), may reset it to null; nothing else changes it.
        if ((input.kind === 'playResult' || input.kind === 'configChanged') && next.currentProfileId === null) {
          playing = null;
        }
        expect(next.currentProfileId).toBe(playing);
        if (next.nextDeadline !== null) expect(next.nextDeadline).toBeGreaterThanOrEqual(timestamp);

        state = next;
      }
    }
  });
});
