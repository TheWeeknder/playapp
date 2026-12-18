import { spotifyFetch } from '../spotify-fetch.js';

// Fields GET /me used to return. Spotify removed country, email, explicit_content, followers
// and product in Feb 2026; account_id was added in May 2026. We record what actually comes back.
const FIELDS_OF_INTEREST = [
  'id', 'account_id', 'display_name', 'country', 'product', 'email',
  'explicit_content', 'followers', 'images', 'uri', 'href', 'type', 'external_urls',
];

/** GET /me: prints name, country and product if present, then which fields were returned. */
export async function whoamiCommand(): Promise<void> {
  const me = (await spotifyFetch('GET', '/me')) as Record<string, unknown>;

  console.log(`display_name: ${String(me['display_name'] ?? '(not returned)')}`);
  console.log(`country:      ${String(me['country'] ?? '(not returned)')}`);
  console.log(`product:      ${String(me['product'] ?? '(not returned)')}`);

  const present = FIELDS_OF_INTEREST.filter((f) => f in me);
  const missing = FIELDS_OF_INTEREST.filter((f) => !(f in me));
  const unexpected = Object.keys(me).filter((f) => !FIELDS_OF_INTEREST.includes(f));
  console.log(`\nfields present: ${present.join(', ') || '(none)'}`);
  console.log(`fields missing: ${missing.join(', ') || '(none)'}`);
  if (unexpected.length > 0) console.log(`other fields:   ${unexpected.join(', ')}`);
}
