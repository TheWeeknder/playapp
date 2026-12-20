import { describe, expect, it } from 'vitest';
import { parseClientId, parseSkeletonConfig } from '../../src/main/config/skeleton-config.js';

const ID = 'AbCdEfGhIjKlMnOpQrSt12'; // synthetic 22-character ID

describe('skeleton config', () => {
  it('normalises focusPlaylistUri (here a Share link) to a spotify:playlist: URI', () => {
    const json = JSON.stringify({ focusPlaylistUri: `https://open.spotify.com/playlist/${ID}?si=22dc3cd9` });
    expect(parseSkeletonConfig(json)).toBe(`spotify:playlist:${ID}`);
  });

  it('rejects a missing or invalid focusPlaylistUri, naming the setting', () => {
    expect(() => parseSkeletonConfig('{}')).toThrow(/focusPlaylistUri is missing/);
    expect(() => parseSkeletonConfig(JSON.stringify({ focusPlaylistUri: `spotify:album:${ID}` }))).toThrow(
      /focusPlaylistUri: .*not a Spotify playlist/,
    );
    expect(() => parseSkeletonConfig('{ "focusPlaylistUri": "spotify:playlist:<id>" }')).toThrow();
  });

  it('reads the Client ID from .env text, ignoring the example value', () => {
    expect(parseClientId('SPOTIFY_CLIENT_ID=abc123\n')).toBe('abc123');
    expect(parseClientId('SPOTIFY_CLIENT_ID=your-client-id-here\n')).toBeNull();
    expect(parseClientId('OTHER=1\n')).toBeNull();
  });
});
