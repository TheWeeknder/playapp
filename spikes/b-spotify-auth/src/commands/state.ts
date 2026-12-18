import { spotifyFetch } from '../spotify-fetch.js';

type PlaybackState = {
  is_playing: boolean;
  progress_ms: number | null;
  timestamp: number; // "when playback state was last changed"
  shuffle_state?: boolean;
  repeat_state?: string;
  currently_playing_type?: string;
  device?: { id: string | null; name: string; type: string };
  context: { type: string; uri: string } | null;
  item: { id?: string; name?: string; type?: string } | null;
  actions?: { disallows?: Record<string, boolean> };
};

/** GET /me/player. Run it before/after pausing or skipping in the app to see what changes (test F). */
export async function stateCommand(): Promise<void> {
  const state = (await spotifyFetch('GET', '/me/player')) as PlaybackState | null;
  if (state === null) {
    console.log('Nothing playing (204 No Content): no active device / no playback session.');
    return;
  }

  console.log(`is_playing:  ${state.is_playing}`);
  console.log(`device:      ${state.device ? `${state.device.name} [${state.device.type}]` : '(none)'}`);
  console.log(`context:     ${state.context ? `${state.context.type} ${state.context.uri}` : '(null)'}`);
  console.log(`item:        ${state.item?.name ?? '(none)'} [${state.currently_playing_type ?? '?'}] id=${state.item?.id ?? '?'}`);
  console.log(`progress_ms: ${state.progress_ms ?? '(null)'}`);
  console.log(`timestamp:   ${state.timestamp} (${new Date(state.timestamp).toLocaleTimeString()})`);
  console.log(`shuffle/repeat: ${state.shuffle_state ?? '?'} / ${state.repeat_state ?? '?'}`);
  const disallowed = Object.keys(state.actions?.disallows ?? {});
  console.log(`disallows:   ${disallowed.join(', ') || '(none)'}`);

  // One line that's easy to compare between runs (manual-override detection, test F).
  console.log(`\ncompare: ${state.is_playing ? 'playing' : 'paused'} | ${state.context?.uri ?? '-'} | ${state.item?.id ?? '-'} | ${state.progress_ms ?? '-'} | ${state.timestamp}`);
}
