/**
 * "Keep current music" (D31): names, choices and the status sentence, shared by the tray (main
 * process) and the settings window. Pure, no DOM and no Node.
 */

export const HOLD_NAME = 'Keep current music';
export const RELEASE_LABEL = 'Let playapp switch again';

/** The timer choices in minutes; null = until the user turns it off. */
export const HOLD_PRESETS_MIN = [30, 60, 120] as const;
export type HoldMinutes = (typeof HOLD_PRESETS_MIN)[number] | null;
export const HOLD_CHOICES: readonly HoldMinutes[] = [...HOLD_PRESETS_MIN, null];

/** What the window and the tray get. `until` is a time in ms since 1970, or null. */
export type HoldView = { on: false } | { on: true; until: number | null };

export function holdChoiceLabel(minutes: HoldMinutes): string {
  if (minutes === null) return 'Until I turn it off';
  if (minutes === 60) return '1 hour';
  if (minutes % 60 === 0) return `${minutes / 60} hours`;
  return `${minutes} minutes`;
}

/** The status sentence, e.g. "Keeping current music until 3:45 PM", or null when it's off. */
export function holdText(hold: HoldView, formatTime: (ms: number) => string): string | null {
  if (!hold.on) return null;
  return hold.until === null
    ? 'Keeping current music until you turn it off'
    : `Keeping current music until ${formatTime(hold.until)}`;
}

/** The manual-override pause (D50): its card title, its button (window and tray) and its sentence. */
export const PAUSE_NAME = 'Switching paused';
export const RESUME_LABEL = 'Resume switching';

export function pauseText(until: number, formatTime: (ms: number) => string): string {
  return `You changed or paused the music in Spotify, so playapp won't switch playlists until ${formatTime(until)}`;
}

/** Hours and minutes in the user's own format. */
export function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
