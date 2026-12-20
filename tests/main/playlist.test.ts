import { describe, expect, it } from 'vitest';
import { normalizePlaylist } from '../../src/main/config/playlist.js';

// synthetic IDs: 22 base-62 characters, like real playlist IDs.
const ID = 'AbCdEfGhIjKlMnOpQrSt12';
const URI = `spotify:playlist:${ID}`;

describe('normalizePlaylist: accepted input', () => {
  it.each([
    [`https://open.spotify.com/playlist/${ID}?si=22dc3cd9d2934234`, 'Share link with ?si='],
    [`https://open.spotify.com/playlist/${ID}`, 'link'],
    [`https://open.spotify.com/intl-fr/playlist/${ID}?si=abc`, 'link with a locale segment'],
    [`https://open.spotify.com/playlist/${ID}/`, 'link with a trailing slash'],
    [`https://open.spotify.com/playlist/${ID}#top`, 'link with a #fragment'],
    [`${URI}?si=22dc3cd9d2934234`, 'URI with ?si='],
    [URI, 'URI'],
    [ID, 'bare ID'],
    [`  ${URI}\n`, 'surrounding whitespace'],
  ])('%s (%s) -> spotify:playlist:<id>', (input) => {
    expect(normalizePlaylist(input)).toBe(URI);
  });
});

describe('normalizePlaylist: rejected input', () => {
  it.each([
    [`https://open.spotify.com/album/${ID}`, 'album link'],
    [`https://open.spotify.com/track/${ID}?si=x`, 'track link'],
    [`spotify:track:${ID}`, 'track URI'],
    [`spotify:album:${ID}`, 'album URI'],
    [`https://example.com/playlist/${ID}`, 'another host'],
    [`https://open.spotify.com/user/me/playlist/${ID}`, 'unexpected path'],
    [ID.slice(1), '21-character ID'],
    [`${ID}x`, '23-character ID'],
    [`spotify:playlist:${ID.slice(0, 21)}!`, 'punctuation in the ID'],
    ['spotify:playlist:', 'URI without an ID'],
    ['', 'empty'],
    ['   ', 'only spaces'],
    ['?si=abc', 'only a query'],
  ])('%s (%s) is rejected with a clear message', (input) => {
    expect(() => normalizePlaylist(input)).toThrow(/not a Spotify playlist/);
  });
});
