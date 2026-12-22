import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CSP, resolveAppUrl, SETTINGS_URL } from '../../src/main/window/protocol.js';

const root = path.resolve('dist');

describe('resolveAppUrl', () => {
  it('serves the settings page, renderer and shared files with their type', () => {
    expect(resolveAppUrl(SETTINGS_URL, root)).toEqual({
      file: path.join(root, 'renderer', 'settings.html'),
      mime: 'text/html; charset=utf-8',
    });
    expect(resolveAppUrl('app://settings/renderer/views/profiles.js', root)).toEqual({
      file: path.join(root, 'renderer', 'views', 'profiles.js'),
      mime: 'text/javascript; charset=utf-8',
    });
    expect(resolveAppUrl('app://settings/renderer/settings.css', root)?.mime).toBe('text/css; charset=utf-8');
    expect(resolveAppUrl('app://settings/shared/ipc.js', root)?.file).toBe(path.join(root, 'shared', 'ipc.js'));
    expect(resolveAppUrl('app://settings/renderer/spotify-logo-white.svg', root)).toEqual({
      file: path.join(root, 'renderer', 'spotify-logo-white.svg'),
      mime: 'image/svg+xml',
    });
  });

  it('sees the path after URL parsing has removed dot segments', () => {
    expect(resolveAppUrl('app://settings/renderer/./settings.html', root)).toEqual(resolveAppUrl(SETTINGS_URL, root));
    expect(resolveAppUrl('app://settings/shared/../renderer/settings.html', root)).toEqual(
      resolveAppUrl(SETTINGS_URL, root),
    );
  });

  it.each([
    ['another host', 'app://other/renderer/settings.html'],
    ['another scheme', 'file:///renderer/settings.html'],
    ['the main process code', 'app://settings/main/index.js'],
    ['the preload', 'app://settings/preload/preload.cjs'],
    ['a dot-dot path', 'app://settings/renderer/../../package.json'],
    ['an encoded dot-dot', 'app://settings/renderer/%2e%2e/%2e%2e/.env'],
    ['an encoded slash', 'app://settings/renderer/..%2f..%2fpackage.json'],
    ['a backslash', 'app://settings/renderer\\..\\..\\package.json'],
    ['an empty segment', 'app://settings/renderer//settings.html'],
    ['a TypeScript file', 'app://settings/renderer/main.ts'],
    ['a JSON file', 'app://settings/shared/data.json'],
    ['a source map', 'app://settings/renderer/main.js.map'],
    ['an SVG in shared', 'app://settings/shared/logo.svg'],
    ['an SVG in a subfolder', 'app://settings/renderer/views/logo.svg'],
    ['a PNG', 'app://settings/renderer/logo.png'],
    ['a query', `${SETTINGS_URL}?x=1`],
    ['a fragment', `${SETTINGS_URL}#top`],
    ['a folder', 'app://settings/renderer/'],
    ['not a URL', 'settings.html'],
  ])('refuses %s', (_name, url) => {
    expect(resolveAppUrl(url, root)).toBeNull();
  });
});

describe('CSP', () => {
  it('is the same in settings.html as in the header', () => {
    const html = readFileSync(path.resolve('src/renderer/settings.html'), 'utf8');
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
  });
});
