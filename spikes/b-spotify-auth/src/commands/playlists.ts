import { spotifyFetch } from '../spotify-fetch.js';

type Playlist = {
  id: string;
  name: string;
  owner?: { id?: string };
  items?: { total?: number }; // current field
  tracks?: { total?: number }; // deprecated since Feb 2026 ("Use items instead")
};
type Page = { items: Playlist[]; next: string | null; total: number };

const PAGE_SIZE = 50; // the documented maximum

/** GET /me/playlists, all pages (limit/offset). One extra GET /me to tell "mine" from "followed". */
export async function playlistsCommand(): Promise<void> {
  const me = (await spotifyFetch('GET', '/me')) as { id: string };

  let offset = 0;
  let pages = 0;
  for (;;) {
    const page = (await spotifyFetch('GET', `/me/playlists?limit=${PAGE_SIZE}&offset=${offset}`)) as Page;
    pages++;
    for (const p of page.items) {
      const count = p.items?.total ?? p.tracks?.total;
      const owner = p.owner?.id === me.id ? 'mine    ' : 'followed';
      console.log(`${p.id}  ${owner}  ${count === undefined ? '?' : String(count).padStart(4)} tracks  ${p.name}`);
    }
    offset += page.items.length;
    if (page.next === null || page.items.length === 0) {
      console.log(`\n${offset} of ${page.total} playlists, ${pages} page(s) of up to ${PAGE_SIZE}.`);
      return;
    }
  }
}
