import { spotifyFetch } from '../spotify-fetch.js';

/** PUT /me/player/play with { context_uri }. Without --device, Spotify targets the active device. */
export async function playCommand(args: string[], device: string | undefined): Promise<void> {
  const [contextUri] = args;
  if (contextUri === undefined || !/^spotify:(playlist|album|artist):[A-Za-z0-9]+$/.test(contextUri)) {
    throw new Error('Usage: npm run spike -- play spotify:playlist:<id> [--device <id>]');
  }
  const query = device === undefined ? '' : `?device_id=${encodeURIComponent(device)}`;
  const result = await spotifyFetch('PUT', `/me/player/play${query}`, { context_uri: contextUri });
  console.log(`Play request accepted${device ? ` for device ${device}` : ''}.`);
  if (result !== null) console.log('Response body:', result);
  console.log('(Spotify says the order of player commands is not guaranteed: run `state` to confirm.)');
}
