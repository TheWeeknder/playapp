/**
 * The built-in neutral windows (D11, design doc section 5). Fixed: the user can't remove them,
 * and they can't be linked to a profile. Lower-case process names.
 * ShellExperienceHost / ShellHost: the tray overflow and notification area, which take focus when
 * the user opens playapp's tray icon (seen in the walking-skeleton logs).
 */
export const NEUTRAL_APPS: ReadonlySet<string> = new Set([
  'searchhost.exe',
  'lockapp.exe',
  'shellexperiencehost.exe',
  'shellhost.exe',
]);

/**
 * Windows shell overlays (Alt-Tab, taskbar flyouts, unlock animation) all run as explorer.exe.
 * Real File Explorer folder windows are also explorer.exe but have other titles: those are NOT
 * neutral, so explorer.exe itself can be linked to a profile.
 * "System tray overflow window." (with the full stop) is the taskbar's "Show hidden icons" flyout,
 * seen live on 2026-12-20. Titles are in the Windows display language (English here).
 */
export const NEUTRAL_EXPLORER_TITLES: ReadonlySet<string> = new Set([
  'Task Switching',
  'TaskbarExtendedUIFlyout',
  'UnlockingWindow',
  'System tray overflow window.',
]);

/**
 * The desktop (D48), which is not neutral: it counts as no app, so it cancels a pending switch
 * and keeps the music. It showed as "" here; "Program Manager" is its window's title. An
 * empty-taskbar click also shows as "": the focus library gives no window class to tell them apart.
 */
export const DESKTOP_EXPLORER_TITLES: ReadonlySet<string> = new Set(['', 'Program Manager']);
