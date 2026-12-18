import { spotifyFetch } from '../spotify-fetch.js';

/** PUT /me/player/pause on the active device (or --device). */
export async function pauseCommand(device: string | undefined): Promise<void> {
  const query = device === undefined ? '' : `?device_id=${encodeURIComponent(device)}`;
  const result = await spotifyFetch('PUT', `/me/player/pause${query}`);
  console.log('Pause request accepted.');
  if (result !== null) console.log('Response body:', result);
}
