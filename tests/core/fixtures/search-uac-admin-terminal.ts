// from real Spike A logs, 2026-12-17, titles redacted
// Windows Search, then a UAC prompt (the 'none' at 6928) and an admin Command Prompt.
import { focus, none } from './build.js';

export const searchUacAdminTerminal = [
  focus(0, 'Code.exe', '<redacted>'),
  focus(2629, 'SearchHost.exe', 'Search'),
  focus(6750, 'explorer.exe', ''),
  none(6928),
  focus(8355, 'Code.exe', '<redacted>'),
  focus(8703, 'cmd.exe', 'Command Prompt'),
  focus(8734, 'cmd.exe', 'Administrator: Command Prompt'),
  focus(16399, 'Code.exe', '<redacted>'),
];
