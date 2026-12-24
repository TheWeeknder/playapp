import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseAnswer, resolveWebApps, WebApps, webAppFrom, withWebApps, type Helper } from '../../src/main/apps/web-apps.js';
import { checkProcessName } from '../../src/main/data/validation.js';
import type { FocusReading } from '../../src/main/focus/focus-watcher.js';
import type { AppChoice } from '../../src/shared/ipc.js';
import { webAppBrowser } from '../../src/shared/web-app.js';

const ID = 'example.com-1A2B3C4D_abc!App';
const KEY = `${ID}@msedge.exe`;
const APP: AppChoice = { processName: KEY, description: 'Example' };
const answer = (...rows: string[][]) => Buffer.from(rows.map((r) => r.join('\t')).join('\n')).toString('base64');

describe('webAppFrom (D56)', () => {
  it('makes a key that passes the program file checks and names its browser', () => {
    const app = webAppFrom('msedge.exe', ID, 'Example');
    expect(app).toEqual(APP);
    expect(checkProcessName(KEY)).toBe(KEY);
    expect(webAppBrowser(KEY)).toBe('msedge.exe');
    expect(webAppFrom('Chrome.exe', 'Chrome._crx_abcdef', 'Sample')?.processName).toBe('Chrome._crx_abcdef@chrome.exe');
  });

  it('is null for the browser itself, other programs and IDs that cannot be a key', () => {
    expect(webAppFrom('msedge.exe', 'MSEdge', 'Microsoft Edge')).toBeNull();
    expect(webAppFrom('chrome.exe', 'Chrome', 'Google Chrome')).toBeNull();
    expect(webAppFrom('msedge.exe', '', '')).toBeNull();
    expect(webAppFrom('Code.exe', ID, 'Example')).toBeNull();
    expect(webAppFrom('msedge.exe', 'a/b!App', 'Example')).toBeNull();
    expect(webAppFrom('msedge.exe', `${'x'.repeat(300)}!App`, 'Example')).toBeNull();
    expect(webAppBrowser('msedge.exe')).toBeNull();
  });

  it("falls back to the site's address, then to a plain name", () => {
    expect(webAppFrom('msedge.exe', ID, ' ')?.description).toBe('example.com');
    expect(webAppFrom('chrome.exe', 'Chrome._crx_abcdef', '')?.description).toBe('Web app');
  });
});

describe('parseAnswer and withWebApps (D56)', () => {
  it('reads names with any letters, once per app, and skips the browser', () => {
    expect(parseAnswer(answer(['msedge.exe', ID, 'Café ✓'], ['msedge.exe', ID, 'Café ✓'], ['msedge.exe', 'MSEdge', 'Edge']))).toEqual([
      { processName: KEY, description: 'Café ✓' },
    ]);
    expect(parseAnswer('')).toEqual([]);
  });

  it('lists web apps right after their browser', () => {
    const programs = ['Code.exe', 'msedge.exe', 'Zoom.exe'].map((processName) => ({ processName, description: null }));
    expect(withWebApps(programs, [APP]).map((a) => a.processName)).toEqual(['Code.exe', 'msedge.exe', KEY, 'Zoom.exe']);
  });
});

describe('resolveWebApps (D56)', () => {
  const reading = (processName: string): FocusReading => ({ processName, description: '', title: '' });

  it('asks only for browsers, and drops an answer once focus has moved on', async () => {
    const answers: ((app: AppChoice | null) => void)[] = [];
    const seen: string[] = [];
    const focus = resolveWebApps(
      () => new Promise((r) => answers.push(r)),
      (r, app) => seen.push(app?.processName ?? r?.processName ?? 'none'),
    );
    focus(reading('msedge.exe'));
    focus(reading('Code.exe')); // before the answer
    answers[0]?.(APP);
    focus(reading('msedge.exe'));
    answers[1]?.(APP);
    await Promise.resolve();
    focus(reading('msedge.exe'));
    answers[2]?.(null);
    await Promise.resolve();
    focus(null);
    expect(answers).toHaveLength(3);
    expect(seen).toEqual(['Code.exe', KEY, 'msedge.exe', 'none']);
  });
});

describe('WebApps (D56)', () => {
  class FakeHelper extends EventEmitter implements Helper {
    stdin = new PassThrough();
    stdout = new PassThrough();
  }
  let helpers: FakeHelper[];
  let webApps: WebApps;
  const flush = () => vi.advanceTimersByTimeAsync(1);

  beforeEach(() => {
    vi.useFakeTimers();
    helpers = [];
    webApps = new WebApps(() => {
      const helper = new FakeHelper();
      helpers.push(helper);
      return helper;
    });
  });
  afterEach(() => vi.useRealTimers());

  it('uses one helper, and gives null for a normal window or another browser', async () => {
    const asked = [webApps.focused('msedge.exe'), webApps.focused('msedge.exe'), webApps.focused('chrome.exe')];
    for (const rows of [[['msedge.exe', ID, 'Example']], [], [['msedge.exe', ID, 'Example']]]) helpers[0]?.stdout.write(`${answer(...rows)}\n`);
    await flush();
    expect(await Promise.all(asked)).toEqual([APP, null, null]);
    expect(helpers).toHaveLength(1);
  });

  it('gives up after 2 s, and matches the late answer to its own question', async () => {
    const first = webApps.focused('msedge.exe');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await first).toBeNull();
    const second = webApps.open();
    helpers[0]?.stdout.write(`${answer()}\n${answer(['msedge.exe', ID, 'Example'])}\n`);
    await flush();
    expect(await second).toEqual([APP]);
  });

  it('answers with nothing when the helper ends, and stops trying after 3 starts', async () => {
    for (let i = 0; i < 5; i++) {
      const asked = webApps.open();
      helpers[i]?.emit('exit');
      expect(await asked).toEqual([]);
    }
    expect(helpers).toHaveLength(3);
  });

  it('stop closes the helper and leaves open questions unanswered', async () => {
    const done = vi.fn();
    void webApps.focused('msedge.exe').then(done);
    webApps.stop();
    helpers[0]?.emit('exit');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(done).not.toHaveBeenCalled();
    expect(helpers[0]?.stdin.writableEnded).toBe(true);
  });
});
