const ID = /^[A-Za-z0-9]{22}$/; // Spotify IDs are base-62; playlist IDs are 22 characters

/**
 * Turns what a user pastes into `spotify:playlist:<id>`. Accepts:
 *   https://open.spotify.com/playlist/<id>   (also with an intl-xx/ segment)
 *   spotify:playlist:<id>
 *   <id>
 * Anything from `?` or `#` on (e.g. the `?si=...` that Share links add) is dropped. Throws otherwise.
 */
export function normalizePlaylist(input: string): string {
  const text = input.trim().split(/[?#]/)[0] ?? '';
  const id = idFromLink(text) ?? idFromUri(text) ?? text;
  if (!ID.test(id)) {
    throw new Error(
      `"${input.trim()}" is not a Spotify playlist. Use a playlist link (https://open.spotify.com/playlist/...), ` +
        'a spotify:playlist:... URI, or the 22-character playlist ID.',
    );
  }
  return `spotify:playlist:${id}`;
}

/** The ID from an open.spotify.com playlist link; undefined if it's not a link; '' if it's another kind. */
function idFromLink(text: string): string | undefined {
  if (!/^https?:\/\//i.test(text)) return undefined;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return '';
  }
  const parts = url.pathname.split('/').filter((part) => part !== '');
  if (parts[0]?.startsWith('intl-')) parts.shift();
  const isPlaylist = url.hostname === 'open.spotify.com' && parts.length === 2 && parts[0] === 'playlist';
  return isPlaylist ? (parts[1] ?? '') : '';
}

/** The ID from a spotify: URI; undefined if it's not a URI; '' if it's another kind (album, track...). */
function idFromUri(text: string): string | undefined {
  if (!text.toLowerCase().startsWith('spotify:')) return undefined;
  const match = /^spotify:playlist:([^:]*)$/.exec(text);
  return match?.[1] ?? '';
}
