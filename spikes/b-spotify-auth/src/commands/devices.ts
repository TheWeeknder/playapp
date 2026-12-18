import { spotifyFetch } from '../spotify-fetch.js';

type Device = { id: string | null; name: string; type: string; is_active: boolean; is_restricted: boolean };

/** GET /me/player/devices: name, type, is_active (and id, for `play --device <id>`). */
export async function devicesCommand(): Promise<void> {
  const { devices } = (await spotifyFetch('GET', '/me/player/devices')) as { devices: Device[] };
  if (devices.length === 0) {
    console.log('No devices. (Is the Spotify app open?)');
    return;
  }
  for (const d of devices) {
    const flags = [d.is_active ? 'ACTIVE' : 'inactive', d.is_restricted ? 'RESTRICTED (no Web API control)' : ''];
    console.log(`${d.name}  [${d.type}]  ${flags.filter(Boolean).join(', ')}  id=${d.id ?? '(none)'}`);
  }
}
