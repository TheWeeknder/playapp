import type { ConfigInput } from '../../../src/main/core/config.js';

// synthetic: example profiles used by every test (one profile per app).
// Spotify.exe, Notepad.exe and cmd.exe are deliberately unlinked.
export const TEST_PROFILES: ConfigInput['profiles'] = [
  { id: 'focus', playlistId: 'pl-focus', apps: ['Code.exe', 'WindowsTerminal.exe'] },
  { id: 'gaming', playlistId: 'pl-gaming', apps: ['RobloxPlayerBeta.exe'] },
  { id: 'productivity', playlistId: 'pl-productivity', apps: ['ms-teams.exe', 'Slack.exe'] },
];
