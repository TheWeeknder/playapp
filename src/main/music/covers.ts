/**
 * Playlist covers for the picker (D41). Spotify's cover URLs stay in the main process: the window
 * asks by playlist URI and gets a data: URL, which its CSP already allows. Covers are kept in
 * memory only, until the next playlist list or quit (Developer Terms: temporary caching only),
 * and are never written to disk or logged.
 */

const MAX_BYTES = 512 * 1024;
const MAX_AT_ONCE = 4;
const TIMEOUT_MS = 10_000;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** True for an https URL on Spotify's image hosts; covers are fetched from nowhere else. */
export function isCoverHost(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '' || parsed.port !== '') return false;
  const host = parsed.hostname;
  return host === 'i.scdn.co' || host === 'mosaic.scdn.co' || host.endsWith('.spotifycdn.com');
}

/** The smallest usable cover from a playlist's `images` (largest first, per the Web API), or null. */
export function smallestCover(images: unknown): string | null {
  if (!Array.isArray(images)) return null;
  for (let i = images.length - 1; i >= 0; i--) {
    const url = (images[i] as { url?: unknown } | null)?.url;
    if (typeof url === 'string' && isCoverHost(url)) return url;
  }
  return null;
}

export class Covers {
  private urls = new Map<string, string>();
  private cache = new Map<string, Promise<string | null>>();
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly fetch: typeof fetch;
  private readonly timeoutMs: number;

  constructor(fetchFn: typeof fetch, timeoutMs = TIMEOUT_MS) {
    this.fetch = fetchFn;
    this.timeoutMs = timeoutMs;
  }

  /** After each playlist list: the new URLs replace the old ones, and the cache is emptied. */
  remember(playlists: readonly { uri: string; cover: string | null }[]): void {
    this.urls = new Map(playlists.flatMap((p) => (p.cover === null ? [] : [[p.uri, p.cover] as const])));
    this.cache = new Map();
  }

  /** The cover as a data: URL, or null when there's none or it couldn't be loaded. Never throws. */
  dataUrl(uri: string): Promise<string | null> {
    const cached = this.cache.get(uri);
    if (cached !== undefined) return cached;
    const url = this.urls.get(uri);
    if (url === undefined) return Promise.resolve(null);
    const result = this.limited(() => this.download(url)).catch(() => null);
    this.cache.set(uri, result);
    return result;
  }

  private async download(url: string): Promise<string | null> {
    const response = await this.fetch(url, { signal: AbortSignal.timeout(this.timeoutMs) });
    if (!response.ok || (response.redirected && !isCoverHost(response.url))) return null;
    const type = (response.headers.get('Content-Type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
    if (!IMAGE_TYPES.has(type)) return null;
    const bytes = await readCapped(response, MAX_BYTES);
    return bytes === null ? null : `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  }

  /** Runs `task` when fewer than MAX_AT_ONCE downloads are going. */
  private async limited<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= MAX_AT_ONCE) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.running++;
    try {
      return await task();
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }
}

/** The body, or null if it's larger than `max` bytes (reading stops there). */
async function readCapped(response: Response, max: number): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();
  if (reader === undefined) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
