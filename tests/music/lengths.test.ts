import { describe, expect, it } from 'vitest';
import { PlaylistLengths } from '../../src/main/music/lengths.js';

const A = 'spotify:playlist:AAAAAAAAAAAAAAAAAAAAAA';
const B = 'spotify:playlist:BBBBBBBBBBBBBBBBBBBBBB';

describe('PlaylistLengths (D44)', () => {
  it('reads only playlists from the last list, once each', async () => {
    const asked: string[] = [];
    const lengths = new PlaylistLengths(async (uri) => {
      asked.push(uri);
      return 1000;
    });
    expect(await lengths.get(A)).toBeNull(); // no list yet
    lengths.remember([A]);
    expect(await lengths.get(A)).toBe(1000);
    expect(await lengths.get(A)).toBe(1000);
    expect(await lengths.get(B)).toBeNull();
    expect(asked).toEqual([A]);
    lengths.remember([A, B]); // a new list empties the cache
    await lengths.get(A);
    expect(asked).toEqual([A, A]);
  });

  it('reads at most 2 at a time, and a failure gives null', async () => {
    let running = 0;
    let most = 0;
    const uris = Array.from({ length: 6 }, (_, i) => `spotify:playlist:${String(i).padStart(22, 'X')}`);
    const lengths = new PlaylistLengths(async (uri) => {
      running++;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      if (uri === uris[0]) throw new Error('boom');
      return 1;
    });
    lengths.remember(uris);
    const results = await Promise.all(uris.map((uri) => lengths.get(uri)));
    expect(results).toEqual([null, 1, 1, 1, 1, 1]);
    expect(most).toBe(2);
  });
});
