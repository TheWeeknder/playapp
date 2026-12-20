import { describe, expect, it } from 'vitest';
import { parseClientId, parseSkeletonConfig } from '../../src/main/config/skeleton-config.js';

describe('skeleton config', () => {
  it('reads a valid playlist URI', () => {
    expect(parseSkeletonConfig('{ "focusPlaylistUri": "spotify:playlist:abc123" }')).toBe(
      'spotify:playlist:abc123',
    );
  });

  it('strips the ?si= part that Spotify share links add', () => {
    expect(parseSkeletonConfig('{ "focusPlaylistUri": "spotify:playlist:abc123?si=22dc3cd9" }')).toBe(
      'spotify:playlist:abc123',
    );
  });

  it('rejects a missing or malformed playlist URI', () => {
    expect(() => parseSkeletonConfig('{}')).toThrow(/focusPlaylistUri/);
    expect(() => parseSkeletonConfig('{ "focusPlaylistUri": "spotify:album:abc" }')).toThrow();
    expect(() => parseSkeletonConfig('{ "focusPlaylistUri": "spotify:playlist:<id>" }')).toThrow();
  });

  it('reads the Client ID from .env text, ignoring the example value', () => {
    expect(parseClientId('SPOTIFY_CLIENT_ID=abc123\n')).toBe('abc123');
    expect(parseClientId('SPOTIFY_CLIENT_ID=your-client-id-here\n')).toBeNull();
    expect(parseClientId('OTHER=1\n')).toBeNull();
  });
});
