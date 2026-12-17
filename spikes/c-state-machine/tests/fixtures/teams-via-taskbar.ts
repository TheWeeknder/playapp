// from real Spike A logs, 2026-12-17, titles redacted
// Code -> Teams via taskbar, then Alt-Tab back. Teams focused 4700 -> 7563 ms (~2.8 s).
import { focus } from './build.js';

export const teamsViaTaskbar = [
  focus(0, 'Code.exe', '<redacted>'),
  focus(4589, 'explorer.exe', 'TaskbarExtendedUIFlyout'),
  focus(4700, 'ms-teams.exe', '<redacted>'),
  focus(7451, 'explorer.exe', ''),
  focus(7481, 'explorer.exe', 'Task Switching'),
  focus(7555, 'explorer.exe', ''),
  focus(7563, 'Code.exe', '<redacted>'),
];
