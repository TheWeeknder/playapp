import path from 'node:path';
import { app, Menu, nativeImage, Tray } from 'electron';

export type TrayActions = {
  onOpenSettings: () => void;
  onSignIn: () => void;
  onResume: () => void;
  onQuit: () => void;
};

export type AppTray = {
  setStatus(text: string): void;
  destroy(): void;
};

/** The tray icon: tooltip + menu with a status line, Open settings, Sign in, Resume and Quit. */
export function createTray(actions: TrayActions): AppTray {
  const icon = nativeImage.createFromPath(path.join(app.getAppPath(), 'assets', 'tray.png'));
  const tray = new Tray(icon);

  const setStatus = (text: string) => {
    tray.setToolTip(`playapp: ${text}`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: text, enabled: false },
        { type: 'separator' },
        { label: 'Open settings', click: actions.onOpenSettings },
        { label: 'Sign in to Spotify', click: actions.onSignIn },
        { label: 'Resume auto-switching', click: actions.onResume },
        { type: 'separator' },
        { label: 'Quit', click: actions.onQuit },
      ]),
    );
  };

  return { setStatus, destroy: () => tray.destroy() };
}
