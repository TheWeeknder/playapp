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
 * Windows shell overlays (Alt-Tab, taskbar flyouts, unlock animation, the desktop) all run as
 * explorer.exe. Real File Explorer folder windows are also explorer.exe but have other titles:
 * those are NOT neutral, so explorer.exe itself can be linked to a profile.
 * "Program Manager" is the desktop window (a click on the desktop focuses it).
 */
export const NEUTRAL_EXPLORER_TITLES: ReadonlySet<string> = new Set([
  '',
  'Task Switching',
  'TaskbarExtendedUIFlyout',
  'UnlockingWindow',
  'Program Manager',
]);
