import { describe, expect, it } from 'vitest';
import { createConfig, DEFAULTS } from '../../src/main/core/config.js';
import { TEST_PROFILES } from './helpers/profiles.js';

describe('13. config validation', () => {
  it('accepts the example profiles and applies the default timings', () => {
    const config = createConfig({ profiles: TEST_PROFILES });
    expect(config.enterDwellMs).toBe(DEFAULTS.enterDwellMs);
    expect(config.leaveDwellMs).toBe(DEFAULTS.leaveDwellMs);
    expect(config.manualOverrideMs).toBe(DEFAULTS.manualOverrideMs);
  });

  it('throws when an app is in two profiles (case-insensitive)', () => {
    expect(() =>
      createConfig({
        profiles: [
          { id: 'focus', playlistId: 'a', apps: ['Code.exe'] },
          { id: 'productivity', playlistId: 'b', apps: ['code.exe'] },
        ],
      }),
    ).toThrow(/"code\.exe" is in two profiles \("focus" and "productivity"\)/);
  });

  it("throws when playapp's own process is in a profile", () => {
    expect(() =>
      createConfig({
        profiles: [{ id: 'focus', playlistId: 'a', apps: ['Code.exe', 'Playapp.exe'] }],
        ownProcess: 'playapp.exe',
      }),
    ).toThrow(/"Playapp\.exe" is playapp itself/);
  });

  it('throws when a profile has no apps', () => {
    expect(() =>
      createConfig({ profiles: [{ id: 'chill', playlistId: 'c', apps: [] }] }),
    ).toThrow(/Profile "chill" has no apps/);
  });

  it('throws when an app is both in a profile and on the ignore list', () => {
    expect(() =>
      createConfig({
        profiles: [{ id: 'chill', playlistId: 'c', apps: ['Spotify.exe'] }],
        ignoredApps: ['spotify.exe'],
      }),
    ).toThrow(/"Spotify\.exe" is in profile "chill" and in ignoredApps/);
  });

  it('throws when a profile id is used twice', () => {
    expect(() =>
      createConfig({
        profiles: [
          { id: 'focus', playlistId: 'a', apps: ['Code.exe'] },
          { id: 'focus', playlistId: 'b', apps: ['Slack.exe'] },
        ],
      }),
    ).toThrow(/Profile id "focus" is used more than once/);
  });

  it.each([
    ['enterDwellMs', 0],
    ['leaveDwellMs', -1],
    ['manualOverrideMs', Number.NaN],
    ['enterDwellMs', Number.POSITIVE_INFINITY],
  ])('throws when %s is %s', (name, value) => {
    expect(() => createConfig({ profiles: TEST_PROFILES, [name]: value })).toThrow(
      new RegExp(`${name} must be a positive number`),
    );
  });
});

describe('14. case-insensitive process names (config lookup)', () => {
  it('maps any casing of a configured app to its profile', () => {
    const config = createConfig({ profiles: TEST_PROFILES });
    expect(config.profileByApp.get('code.exe')).toBe('focus');
    expect(config.profileByApp.get('ms-teams.exe')).toBe('productivity');
  });
});

describe('built-in neutral windows can not be linked', () => {
  it.each(['SearchHost.exe', 'lockapp.exe', 'ShellExperienceHost.exe', 'SHELLHOST.EXE'])('rejects %s', (app) => {
    expect(() => createConfig({ profiles: [{ id: 'p', playlistId: 'x', apps: [app] }] })).toThrow(
      `App "${app}" is a Windows shell window that playapp always ignores, so it can't be in profile "p".`,
    );
  });

  it('allows explorer.exe: only some of its windows are neutral', () => {
    expect(() => createConfig({ profiles: [{ id: 'p', playlistId: 'x', apps: ['explorer.exe'] }] })).not.toThrow();
  });
});
