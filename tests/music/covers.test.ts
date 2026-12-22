import { describe, expect, it } from 'vitest';
import { Covers, isCoverHost, smallestCover } from '../../src/main/music/covers.js';

const A = 'spotify:playlist:AAAAAAAAAAAAAAAAAAAAAA';
const B = 'spotify:playlist:BBBBBBBBBBBBBBBBBBBBBB';
const IMG = 'https://i.scdn.co/image/abc'; // synthetic
const BYTES = new Uint8Array([1, 2, 3]);

const image = (bytes: Uint8Array = BYTES, type = 'image/jpeg') =>
  new Response(bytes, { status: 200, headers: { 'Content-Type': type } });

/** A fake fetch that records the URLs asked for and answers with `reply`. */
function fakeFetch(reply: (url: string, init?: RequestInit) => Promise<Response>) {
  const asked: string[] = [];
  const fn = ((url: string, init?: RequestInit) => {
    asked.push(url);
    return reply(url, init);
  }) as typeof fetch;
  return { fn, asked };
}

describe('cover URLs', () => {
  it('accepts only https on Spotify image hosts', () => {
    for (const ok of [IMG, 'https://mosaic.scdn.co/640/x', 'https://image-cdn-ak.spotifycdn.com/image/x']) {
      expect(isCoverHost(ok)).toBe(true);
    }
    for (const bad of [
      'http://i.scdn.co/image/abc',
      'https://evil.example/image',
      'https://i.scdn.co.evil.example/x',
      'https://spotifycdn.com.evil.example/x',
      'https://user@i.scdn.co/x',
      'https://i.scdn.co:8443/x',
      'data:image/png;base64,AAAA',
      'not a url',
    ]) {
      expect(isCoverHost(bad)).toBe(false);
    }
  });

  it('picks the smallest usable image (the API sends them largest first)', () => {
    const images = [
      { url: 'https://i.scdn.co/image/640', height: 640, width: 640 },
      { url: 'https://i.scdn.co/image/300', height: 300, width: 300 },
      { url: 'https://evil.example/60', height: 60, width: 60 },
    ];
    expect(smallestCover(images)).toBe('https://i.scdn.co/image/300');
    expect(smallestCover([])).toBeNull();
    expect(smallestCover(null)).toBeNull();
    expect(smallestCover([null, { url: 5 }])).toBeNull();
  });
});

describe('Covers', () => {
  it('returns a data: URL for a remembered playlist, and caches it', async () => {
    const { fn, asked } = fakeFetch(async () => image());
    const covers = new Covers(fn);
    covers.remember([{ uri: A, cover: IMG }, { uri: B, cover: null }]);
    expect(await covers.dataUrl(A)).toBe('data:image/jpeg;base64,AQID');
    expect(await covers.dataUrl(A)).toBe('data:image/jpeg;base64,AQID');
    expect(asked).toEqual([IMG]);
    expect(await covers.dataUrl(B)).toBeNull();
    expect(await covers.dataUrl('spotify:playlist:unknown')).toBeNull();
    expect(asked).toEqual([IMG]);
  });

  it('remember empties the cache and replaces the URLs', async () => {
    const { fn, asked } = fakeFetch(async () => image());
    const covers = new Covers(fn);
    covers.remember([{ uri: A, cover: IMG }]);
    await covers.dataUrl(A);
    covers.remember([{ uri: A, cover: 'https://i.scdn.co/image/new' }]);
    await covers.dataUrl(A);
    covers.remember([]);
    expect(await covers.dataUrl(A)).toBeNull();
    expect(asked).toEqual([IMG, 'https://i.scdn.co/image/new']);
  });

  it('refuses other content types, failed answers and redirects off Spotify', async () => {
    const replies: Response[] = [
      image(BYTES, 'image/svg+xml'),
      image(BYTES, 'text/html'),
      new Response('nope', { status: 404, headers: { 'Content-Type': 'image/jpeg' } }),
    ];
    const redirected = image();
    Object.defineProperty(redirected, 'redirected', { value: true });
    Object.defineProperty(redirected, 'url', { value: 'https://evil.example/x' });
    replies.push(redirected);
    const { fn } = fakeFetch(async () => replies.shift() ?? image());
    for (let i = 0; i < 4; i++) {
      const covers = new Covers(fn);
      covers.remember([{ uri: A, cover: IMG }]);
      expect(await covers.dataUrl(A)).toBeNull();
    }
  });

  it('accepts png and webp, with a charset or upper case', async () => {
    for (const [type, prefix] of [
      ['image/png', 'data:image/png;'],
      ['IMAGE/WEBP; charset=binary', 'data:image/webp;'],
    ] as const) {
      const covers = new Covers(fakeFetch(async () => image(BYTES, type)).fn);
      covers.remember([{ uri: A, cover: IMG }]);
      expect(await covers.dataUrl(A)).toMatch(new RegExp(`^${prefix.replace(/[/;]/g, '\\$&')}`));
    }
  });

  it('refuses an image over 512 KB', async () => {
    const big = new Uint8Array(512 * 1024 + 1);
    const covers = new Covers(fakeFetch(async () => image(big)).fn);
    covers.remember([{ uri: A, cover: IMG }]);
    expect(await covers.dataUrl(A)).toBeNull();
    const fits = new Covers(fakeFetch(async () => image(new Uint8Array(512 * 1024))).fn);
    fits.remember([{ uri: A, cover: IMG }]);
    expect(await fits.dataUrl(A)).not.toBeNull();
  });

  it('a network error or a timeout gives null, never a throw', async () => {
    const failing = new Covers(fakeFetch(async () => Promise.reject(new Error('offline'))).fn);
    failing.remember([{ uri: A, cover: IMG }]);
    expect(await failing.dataUrl(A)).toBeNull();

    // A server that never answers: only the abort signal ends the wait.
    const hanging = fakeFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
    );
    const slow = new Covers(hanging.fn, 20);
    slow.remember([{ uri: A, cover: IMG }]);
    expect(await slow.dataUrl(A)).toBeNull();
  });

  it('downloads at most 4 at a time', async () => {
    let running = 0;
    let most = 0;
    const { fn } = fakeFetch(async () => {
      running++;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return image();
    });
    const covers = new Covers(fn);
    const uris = Array.from({ length: 10 }, (_, i) => `spotify:playlist:${String(i).padStart(22, 'X')}`);
    covers.remember(uris.map((uri, i) => ({ uri, cover: `${IMG}${i}` })));
    const results = await Promise.all(uris.map((uri) => covers.dataUrl(uri)));
    expect(results.every((r) => r !== null)).toBe(true);
    expect(most).toBe(4);
  });
});
