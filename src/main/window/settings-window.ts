import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, protocol, session } from 'electron';
import { STATE_CHANGED, type AppState } from '../../shared/ipc.js';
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

/** The one settings window: opened from the tray, focused again if it's already open. */
export class SettingsWindow {
  private window: BrowserWindow | null = null;
  private readonly distDir: string;
  private readonly devTools: boolean;
  private readonly log: (message: string) => void;

  constructor(distDir: string, devTools: boolean, log: (message: string) => void) {
    this.distDir = distDir;
    this.devTools = devTools;
    this.log = log;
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
      autoHideMenuBar: true,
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
    win.on('closed', () => {
      this.window = null;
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
}
