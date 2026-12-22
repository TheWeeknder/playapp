import { readFile } from 'node:fs/promises';
import { release } from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, nativeTheme, protocol, session } from 'electron';
import { NOW_PLAYING_CHANGED, STATE_CHANGED, type AppState, type NowPlayingView } from '../../shared/ipc.js';
import { APP_SCHEME, CSP, resolveAppUrl, SETTINGS_URL } from './protocol.js';

/** Must run before the app is ready. */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: { standard: true, secure: true } }]);
}

/**
 * After ready: serves only dist/renderer and dist/shared over app://settings/, and refuses
 * every permission request (camera, notifications...) from any page.
 */
export function serveAppProtocol(distDir: string): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const hit = request.method === 'GET' ? resolveAppUrl(request.url, distDir) : null;
    if (hit === null) return new Response('Not found', { status: 404 });
    try {
      return new Response(new Uint8Array(await readFile(hit.file)), {
        headers: {
          'content-type': hit.mime,
          'x-content-type-options': 'nosniff',
          ...(hit.mime.startsWith('text/html') ? { 'content-security-policy': CSP } : {}),
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

/**
 * The page is see-through (D38): Windows 11 22H2 (build 22621) and later show Mica behind it;
 * older versions get a plain colour that matches light or dark mode.
 */
const MICA = Number(release().split('.')[2] ?? 0) >= 22621;
const plainBackground = (): string => (nativeTheme.shouldUseDarkColors ? '#202020' : '#f3f3f3');

/** The one settings window: opened from the tray, focused again if it's already open. */
export class SettingsWindow {
  private window: BrowserWindow | null = null;
  private readonly distDir: string;
  private readonly devTools: boolean;
  private readonly log: (message: string) => void;
  private readonly onVisible: (visible: boolean) => void;

  /** `onVisible`: shown or restored (true), minimized, hidden or closed (false). Now Playing asks Spotify only while true (D43). */
  constructor(distDir: string, devTools: boolean, log: (message: string) => void, onVisible: (visible: boolean) => void = () => {}) {
    this.distDir = distDir;
    this.devTools = devTools;
    this.log = log;
    this.onVisible = onVisible;
  }

  open(): void {
    if (this.window !== null) {
      if (this.window.isMinimized()) this.window.restore();
      this.window.focus();
      return;
    }
    const win = new BrowserWindow({
      width: 960,
      height: 680,
      minWidth: 640,
      minHeight: 480,
      show: false,
      title: 'playapp settings',
      // The packaged exe already carries it; this covers `npm start` (D40).
      icon: path.join(app.getAppPath(), 'assets', 'icon.ico'),
      autoHideMenuBar: true,
      ...(MICA ? { backgroundMaterial: 'mica' as const, backgroundColor: '#00000000' } : { backgroundColor: plainBackground() }),
      webPreferences: {
        preload: path.join(this.distDir, 'preload', 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        devTools: this.devTools,
        spellcheck: false,
      },
    });
    if (!this.devTools) win.removeMenu(); // in dev, the hidden menu keeps the DevTools shortcut

    // The page may never leave app://settings/ or open other windows.
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.once('ready-to-show', () => win.show());
    const onTheme = () => win.setBackgroundColor(plainBackground());
    if (!MICA) nativeTheme.on('updated', onTheme);
    win.on('show', () => this.onVisible(true));
    win.on('restore', () => this.onVisible(true));
    win.on('minimize', () => this.onVisible(false));
    win.on('hide', () => this.onVisible(false));
    win.on('closed', () => {
      nativeTheme.off('updated', onTheme);
      this.window = null;
      this.onVisible(false);
    });
    win.loadURL(SETTINGS_URL).catch((error: unknown) => {
      this.log(`settings window failed to load: ${error instanceof Error ? error.message : 'unknown error'}`);
    });
    this.window = win;
  }

  isOpen(): boolean {
    return this.window !== null;
  }

  send(state: AppState): void {
    this.window?.webContents.send(STATE_CHANGED, state);
  }

  sendNowPlaying(view: NowPlayingView): void {
    this.window?.webContents.send(NOW_PLAYING_CHANGED, view);
  }
}
