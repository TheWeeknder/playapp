// from real Spike A logs, 2026-12-17, titles redacted
// Lock screen (Win+L) and unlock, starting and ending on Code.
import { focus, none } from './build.js';

export const lockUnlock = [
  focus(0, 'Code.exe', '<redacted>'),
  none(1754),
  focus(2034, 'LockApp.exe', 'Windows Default Lock Screen'),
  focus(5137, 'explorer.exe', 'UnlockingWindow'),
  focus(6882, 'Code.exe', '<redacted>'),
];
