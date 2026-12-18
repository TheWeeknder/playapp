import { spotifyFetch } from '../spotify-fetch.js';

type Playlist = {
  id: string;
  name: string;
  owner?: { id?: string };
  items?: { total?: number }; // current field
  tracks?: { total?: number }; // deprecated since Feb 2026 ("Use items instead")
};
type Page = { items: Playlist[]; next: string | null; total: number };

const MAX_PAGE_SIZE = 50; // the documented maximum

/**
 * GET /me/playlists, all pages (limit/offset). One extra GET /me to tell "mine" from "followed".
 * `--limit <n>` sets a smaller page size, to exercise pagination.
 */
export async function playlistsCommand(limit: string | undefined): Promise<void> {
  const pageSize = limit === undefined ? MAX_PAGE_SIZE : Number(limit);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    throw new Error(`--limit must be a whole number from 1 to ${MAX_PAGE_SIZE}.`);
  }

  const me = (await spotifyFetch('GET', '/me')) as { id: string };

  let offset = 0;
  let pages = 0;
  const seen = new Set<string>();
  let duplicates = 0;
  for (;;) {
    const page = (await spotifyFetch('GET', `/me/playlists?limit=${pageSize}&offset=${offset}`)) as Page;
    pages++;
    console.log(`-- page ${pages}: offset ${offset}, ${page.items.length} item(s), next ${page.next === null ? 'null' : 'set'}`);
    for (const p of page.items) {
      if (seen.has(p.id)) duplicates++;
      seen.add(p.id);
      const count = p.items?.total ?? p.tracks?.total;
      const owner = p.owner?.id === me.id ? 'mine    ' : 'followed';
      console.log(`${p.id}  ${owner}  ${count === undefined ? '?' : String(count).padStart(4)} tracks  ${p.name}`);
    }
    offset += pageSize; // advance by the page size we asked for, not by what came back
    if (page.next === null || page.items.length === 0) {
      console.log(`\n${seen.size} unique playlists, ${duplicates} duplicate(s), ${pages} page(s) of up to ${pageSize}; Spotify's total: ${page.total}.`);
      return;
    }
  }
}
