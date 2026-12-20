import { hostname } from 'node:os';
import path from 'node:path';
import { app, safeStorage, shell } from 'electron';
import { loadSettings, type SkeletonSettings } from './config/skeleton-config.js';
import { createConfig } from './core/config.js';
import { Switcher } from './core/switcher.js';
import { PaymoWatcher } from './focus/paymo-watcher.js';
import { log, logToFile } from './log.js';
import { MockProvider } from './music/mock-provider.js';
import type { MusicProvider } from './music/music-provider.js';
import { SpotifyAuth } from './music/spotify/auth.js';
import { SpotifyApi } from './music/spotify/spotify-fetch.js';
import { SpotifyProvider } from './music/spotify/spotify-provider.js';
import { SafeStorageTokenStore } from './music/spotify/token-store.js';
import { PlayController, statusFor } from './play-controller.js';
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

async function main(): Promise<void> {
  const dataDir = app.getPath('userData');
  logToFile(dataDir);
  // Dev: read the config from the repo root. Packaged: from the app's userData folder.
  const settingsDir = app.isPackaged ? dataDir : app.getAppPath();
  const settings = loadSettings(settingsDir);
  const music = await setupMusic(settings, dataDir);
  log(`playapp starting (settings from ${settingsDir}, provider: ${music.provider.name})`);

  const config = createConfig({
    profiles: settings.profiles ?? [{ id: 'focus', playlistId: 'mock:focus', apps: ['Code.exe'] }],
    // electron.exe in dev, playapp.exe packaged: its tray menu takes focus and must not cancel a dwell.
    ownProcess: path.win32.basename(process.execPath),
  });
  const switcher = new Switcher(config, realScheduler, (effect) => void player.handle(effect));
  const player = new PlayController(
    music.provider,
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
    onSignIn: () => {
      log('tray: sign in');
      void music.signIn().then((text) => tray?.setStatus(text));
    },
    onResume: () => {
      const resumed = player.resume();
      log(`tray: resume${resumed ? '' : ' (nothing to resume)'}`);
      if (resumed) switcher.resumeAuto();
    },
    onQuit: () => {
      log('quitting');
      watcher.stop();
      switcher.dispose();
      tray?.destroy();
      app.quit();
    },
  });
  tray.setStatus(music.initialStatus);
}

type Music = { provider: MusicProvider; initialStatus: string; signIn: () => Promise<string> };

/** Spotify when both the Client ID and the playlist are configured; otherwise the mock provider. */
async function setupMusic(settings: SkeletonSettings, dataDir: string): Promise<Music> {
  if (settings.clientId === null || settings.profiles === null) {
    return {
      provider: new MockProvider(log),
      initialStatus: 'Idle (mock: no Spotify config)',
      signIn: async () => {
        log('sign in: no .env Client ID or skeleton.config.json, so the mock provider is used.');
        return 'Idle (mock: no Spotify config)';
      },
    };
  }

  const auth = new SpotifyAuth({
    clientId: settings.clientId,
    store: await SafeStorageTokenStore.open(path.join(dataDir, 'spotify-tokens.bin'), {
      isAvailable: () => safeStorage.isAsyncEncryptionAvailable(),
      encrypt: (text) => safeStorage.encryptStringAsync(text),
      decrypt: (data) => safeStorage.decryptStringAsync(data),
    }),
    openUrl: (url) => shell.openExternal(url),
    fetch,
    scheduler: realScheduler,
    log,
  });
  const provider = new SpotifyProvider(new SpotifyApi(auth, fetch, realScheduler, log), auth, hostname(), log);
  let signingIn = false;

  return {
    provider,
    initialStatus: auth.isSignedIn() ? 'Idle' : 'Signed out',
    signIn: async () => {
      if (signingIn) return 'Signing in… (finish in the browser)';
      signingIn = true;
      tray?.setStatus('Signing in… (finish in the browser)');
      try {
        await auth.login();
        const account = await provider.checkAccount(); // GET /me: catches a non-allowlisted account
        log(`sign in: ${account.outcome === 'ok' ? 'ok' : statusFor('focus', account)}`);
        return account.outcome === 'ok' ? 'Idle' : statusFor('focus', account);
      } catch (error) {
        log(`sign in failed: ${error instanceof Error ? error.message : String(error)}`);
        return auth.isSignedIn() ? 'Idle' : 'Signed out';
      } finally {
        signingIn = false;
      }
    },
  };
}
