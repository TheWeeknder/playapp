import { describe, expect, it } from 'vitest';
import { parseClientId, parseSkeletonConfig } from '../../src/main/config/skeleton-config.js';

const ID = 'AbCdEfGhIjKlMnOpQrSt12'; // synthetic 22-character IDs
const ID2 = 'ZyXwVuTsRqPoNmLkJiHg98';

const config = (profiles: unknown) => JSON.stringify({ profiles });
const profile = (extra: object = {}) => ({ id: 'focus', apps: ['Code.exe'], playlist: ID, ...extra });

describe('skeleton config', () => {
  it('reads several profiles and normalises each playlist (link, URI or bare ID)', () => {
    const json = config([
      { id: 'focus', apps: ['Code.exe'], playlist: `https://open.spotify.com/playlist/${ID}?si=22dc3cd9` },
      { id: ' browse ', apps: [' firefox.exe ', 'chrome.exe'], playlist: `spotify:playlist:${ID2}` },
      { id: 'games', apps: ['steam.exe'], playlist: ID },
    ]);
    expect(parseSkeletonConfig(json)).toEqual([
      { id: 'focus', apps: ['Code.exe'], playlistId: `spotify:playlist:${ID}` },
      { id: 'browse', apps: ['firefox.exe', 'chrome.exe'], playlistId: `spotify:playlist:${ID2}` },
      { id: 'games', apps: ['steam.exe'], playlistId: `spotify:playlist:${ID}` },
    ]);
  });

  it('rejects the old focusPlaylistUri format, showing the new shape', () => {
    expect(() => parseSkeletonConfig(JSON.stringify({ focusPlaylistUri: ID }))).toThrow(
      /old format\. Use \{ "profiles"/,
    );
  });

  it('rejects a missing, empty or non-list "profiles"', () => {
    for (const json of ['{}', 'null', '[]', config([]), config('focus')]) {
      expect(() => parseSkeletonConfig(json)).toThrow(/"profiles" must be a non-empty list/);
    }
  });

  it('rejects a profile without an id, naming it by position', () => {
    expect(() => parseSkeletonConfig(config([profile(), { apps: ['a.exe'], playlist: ID }]))).toThrow(
      /profile #2: "id" is missing/,
    );
    expect(() => parseSkeletonConfig(config(['focus']))).toThrow(/profile #1: "id" is missing/);
  });

  it('rejects missing or non-string apps, naming the profile', () => {
    expect(() => parseSkeletonConfig(config([profile({ apps: undefined })]))).toThrow(/profile "focus": "apps"/);
    expect(() => parseSkeletonConfig(config([profile({ apps: 'Code.exe' })]))).toThrow(/"apps" must be a list/);
    expect(() => parseSkeletonConfig(config([profile({ apps: [1] })]))).toThrow(/"apps" must be a list/);
  });

  it('rejects a missing or invalid playlist, naming the profile', () => {
    expect(() => parseSkeletonConfig(config([profile({ playlist: undefined })]))).toThrow(
      /profile "focus": "playlist" is missing/,
    );
    expect(() => parseSkeletonConfig(config([profile({ playlist: `spotify:album:${ID}` })]))).toThrow(
      /profile "focus": playlist: .*not a Spotify playlist/,
    );
  });

  it('reads the Client ID from .env text, ignoring the example value', () => {
    expect(parseClientId('SPOTIFY_CLIENT_ID=abc123\n')).toBe('abc123');
    expect(parseClientId('SPOTIFY_CLIENT_ID=your-client-id-here\n')).toBeNull();
    expect(parseClientId('OTHER=1\n')).toBeNull();
  });
});
