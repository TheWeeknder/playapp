import path from 'node:path';

/** The settings window is served from app://settings/, never from file:// (D26). */
export const APP_SCHEME = 'app';
export const SETTINGS_URL = 'app://settings/renderer/settings.html';

/** Sent as a header and repeated in settings.html's meta tag. */
export const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
  "connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', // only the Spotify logos (D41)
};

// Only built renderer and shared files, and SVG images straight in renderer/; no '%', '\' or other odd characters.
const ALLOWED_PATH = /^(?:(renderer|shared)\/[A-Za-z0-9_\-/.]+\.(html|js|css)|renderer\/[A-Za-z0-9_-]+\.svg)$/;

/**
 * Maps an app:// URL to a file under `root` (the dist folder), or null when it isn't one of
 * the files the window may load. Pure, so it can be tested without Electron.
 */
export function resolveAppUrl(url: string, root: string): { file: string; mime: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${APP_SCHEME}:` || parsed.host !== 'settings') return null;
  if (parsed.search !== '' || parsed.hash !== '' || parsed.username !== '' || parsed.port !== '') return null;

  const relative = parsed.pathname.slice(1);
  if (!ALLOWED_PATH.test(relative)) return null;
  if (relative.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) return null;

  const base = path.resolve(root);
  const file = path.resolve(base, relative);
  if (!file.startsWith(base + path.sep)) return null;
  const mime = MIME[path.extname(file)];
  return mime === undefined ? null : { file, mime };
}
