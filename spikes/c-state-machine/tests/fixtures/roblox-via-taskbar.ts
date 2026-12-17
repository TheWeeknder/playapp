// from real Spike A logs, 2026-12-17, titles redacted
// Code -> Roblox via taskbar, fullscreen. Roblox focused 5104 -> 10304 ms (~5.2 s).
import { focus } from './build.js';

export const robloxViaTaskbar = [
  focus(0, 'Code.exe', '<redacted>'),
  focus(5042, 'explorer.exe', 'TaskbarExtendedUIFlyout'),
  focus(5104, 'RobloxPlayerBeta.exe', 'Roblox'),
  focus(10304, 'explorer.exe', ''),
  focus(10321, 'explorer.exe', 'Task Switching'),
  focus(10406, 'explorer.exe', ''),
  focus(10411, 'Code.exe', '<redacted>'),
];
