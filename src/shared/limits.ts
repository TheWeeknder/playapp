/**
 * Limits shared by the main process (validation) and the settings window (forms).
 * The settings bounds match the CHECK constraints in db/migrations.ts (D30).
 */
export const SETTINGS_BOUNDS = {
  enterDwellMs: { min: 3_000, max: 120_000 }, // 3-120 s
  leaveDwellMs: { min: 5_000, max: 600_000 }, // 5-600 s
  manualOverrideMs: { min: 60_000, max: 3_600_000 }, // 1-60 min
} as const;

export const PROFILE_NAME_MAX = 40;
export const PLAYLIST_NAME_MAX = 200;
export const PLAYLIST_INPUT_MAX = 300;
export const PROCESS_NAME_MAX = 260;
