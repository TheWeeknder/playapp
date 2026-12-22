import path from 'node:path';
import { app, Menu, nativeImage, Tray, type MenuItemConstructorOptions } from 'electron';
import { HOLD_CHOICES, HOLD_NAME, holdChoiceLabel, type HoldMinutes, RELEASE_LABEL } from '../../shared/hold.js';

export type TrayActions = {
  onOpenSettings: () => void;
  onSignIn: () => void;
  /** "Keep current music" with a timer, or until turned off (null). */
  onHold: (minutes: HoldMinutes) => void;
  /** "Resume auto-switching" / "Let playapp switch again": ends the hold and the override pause. */
  onResume: () => void;
  onQuit: () => void;
};

export type AppTray = {
  setStatus(text: string): void;
  /** The hold's status sentence, or null when it's off. */
  setHold(text: string | null): void;
  destroy(): void;
};

/**
 * The tray icon: a click opens playapp; tooltip + right-click menu with a status line, Open playapp, Sign in, Keep current music
 * (or, while it's on, its status and "Let playapp switch again"), Resume and Quit.
 */
export function createTray(actions: TrayActions): AppTray {
  const icon = nativeImage.createFromPath(path.join(app.getAppPath(), 'assets', 'tray.png'));
  const tray = new Tray(icon);
  tray.on('click', () => actions.onOpenSettings()); // a left click opens the window; right-click shows the menu
  let status = '';
  let hold: string | null = null;

  const holdItems = (): MenuItemConstructorOptions[] =>
    hold === null
      ? [
          {
            label: HOLD_NAME,
            submenu: HOLD_CHOICES.map((minutes) => ({
              label: holdChoiceLabel(minutes),
              click: () => actions.onHold(minutes),
            })),
          },
          { label: 'Resume auto-switching', click: actions.onResume },
        ]
      : [{ label: RELEASE_LABEL, click: actions.onResume }];

  const rebuild = () => {
    tray.setToolTip(`playapp: ${status}${hold === null ? '' : ' · keeping current music'}`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: status, enabled: false },
        ...(hold === null ? [] : [{ label: hold, enabled: false }]),
        { type: 'separator' },
        { label: 'Open playapp', click: actions.onOpenSettings },
        { label: 'Sign in to Spotify', click: actions.onSignIn },
        ...holdItems(),
        { type: 'separator' },
        { label: 'Quit', click: actions.onQuit },
      ]),
    );
  };

  return {
    setStatus: (text) => {
      status = text;
      rebuild();
    },
    setHold: (text) => {
      hold = text;
      rebuild();
    },
    destroy: () => tray.destroy(),
  };
}
