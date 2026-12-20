import { app } from 'electron';
import { loadSettings } from './config/skeleton-config.js';
import { createConfig } from './core/config.js';
import { PaymoWatcher } from './focus/paymo-watcher.js';
import { Switcher } from './core/switcher.js';
import { log, logToFile } from './log.js';
import { MockProvider } from './music/mock-provider.js';
import { PlayController } from './play-controller.js';
import { realScheduler } from './scheduler.js';
import { createTray, type AppTray } from './tray/tray.js';

// Kept at module level so the tray icon isn't garbage-collected.
let tray: AppTray | undefined;

app
  .whenReady()
  .then(main)
  .catch((error: unknown) => {
    log(`startup failed: ${String(error)}`);
    app.quit();
  });

function main(): void {
  const dataDir = app.getPath('userData');
  logToFile(dataDir);
  // Dev: read the config from the repo root. Packaged: from the app's userData folder.
  const settingsDir = app.isPackaged ? dataDir : app.getAppPath();
  const settings = loadSettings(settingsDir);
  log(`playapp starting (settings from ${settingsDir})`);

  const provider = new MockProvider(log);
  const config = createConfig({
    profiles: [{ id: 'focus', playlistId: settings.focusPlaylistUri ?? 'mock:focus', apps: ['Code.exe'] }],
  });

  const switcher = new Switcher(config, realScheduler, (effect) => void player.handle(effect));
  const player = new PlayController(
    provider,
    (profileId, outcome) => switcher.playResult(profileId, outcome),
    (text) => tray?.setStatus(text),
    log,
  );

  // Focus changes drive the core. Only the process name is logged, and only when it changes.
  const watcher = new PaymoWatcher();
  let lastApp: string | null | undefined;
  watcher.start((reading) => {
    const name = reading?.processName ?? null;
    if (name !== lastApp) log(`focus: ${name ?? '(no focused window)'}`);
    lastApp = name;
    if (reading === null) switcher.noFocus();
    else switcher.focus(reading.processName, reading.title);
  });

  tray = createTray({
    onSignIn: () => log('Sign in: no Spotify config, running with the mock provider.'),
    onResume: () => {
      if (player.resume()) switcher.resumeAuto();
    },
    onQuit: () => {
      log('quitting');
      watcher.stop();
      switcher.dispose();
      tray?.destroy();
      app.quit();
    },
  });
  tray.setStatus('Idle (mock)');
}
