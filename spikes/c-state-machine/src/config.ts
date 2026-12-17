import type { Config, ProfileConfig } from './types.js';

export type ConfigInput = {
  profiles: ProfileConfig[];
  enterDwellMs?: number;
  leaveDwellMs?: number;
  manualOverrideMs?: number;
};

export const DEFAULTS = { enterDwellMs: 10_000, leaveDwellMs: 60_000, manualOverrideMs: 300_000 };

/** Validates the profiles and timings and builds the app -> profile lookup. Throws on bad config. */
export function createConfig(input: ConfigInput): Config {
  const enterDwellMs = input.enterDwellMs ?? DEFAULTS.enterDwellMs;
  const leaveDwellMs = input.leaveDwellMs ?? DEFAULTS.leaveDwellMs;
  const manualOverrideMs = input.manualOverrideMs ?? DEFAULTS.manualOverrideMs;
  requirePositive('enterDwellMs', enterDwellMs);
  requirePositive('leaveDwellMs', leaveDwellMs);
  requirePositive('manualOverrideMs', manualOverrideMs);

  const profileIds = new Set<string>();
  const profileByApp = new Map<string, string>();

  for (const profile of input.profiles) {
    if (profileIds.has(profile.id)) {
      throw new Error(`Profile id "${profile.id}" is used more than once.`);
    }
    profileIds.add(profile.id);

    if (profile.apps.length === 0) {
      throw new Error(`Profile "${profile.id}" has no apps. Add at least one.`);
    }

    for (const app of profile.apps) {
      const key = appKey(app);
      const owner = profileByApp.get(key);
      if (owner !== undefined && owner !== profile.id) {
        throw new Error(
          `App "${app}" is in two profiles ("${owner}" and "${profile.id}"). An app can belong to only one profile.`,
        );
      }
      profileByApp.set(key, profile.id);
    }
  }

  return Object.freeze({
    profiles: input.profiles,
    enterDwellMs,
    leaveDwellMs,
    manualOverrideMs,
    profileByApp,
  });
}

/** Process names are matched case-insensitively. */
export function appKey(processName: string): string {
  return processName.toLowerCase();
}

function requirePositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number of milliseconds (got ${value}).`);
  }
}
