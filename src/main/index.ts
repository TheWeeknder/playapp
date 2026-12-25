import { hostname } from 'node:os';
import path from 'node:path';
import { app, nativeImage, Notification, safeStorage, shell, systemPreferences } from 'electron';
import { accentColor, accountView, buildAppState } from './app-state.js';
import { AppNames } from './apps/app-names.js';
import { RecentApps } from './apps/recent-apps.js';
import { listRunningApps, listWindowedApps } from './apps/running-apps.js';
import { resolveWebApps, WebApps, withWebApps } from './apps/web-apps.js';
import { resolveClientId } from './config/client-id.js';
import { Switcher } from './core/switcher.js';
import { ConfigService, coreProfileId } from './data/config-service.js';
import { ProfileService } from './data/profile-service.js';
import { SettingsService } from './data/settings-service.js';
import { importSkeletonConfig } from './data/skeleton-import.js';
import { createSqliteStore } from './data/sqlite-repositories.js';
import { Db } from './db/database.js';
import { PaymoWatcher } from './focus/paymo-watcher.js';
import { createHandlers } from './ipc/handlers.js';
import { registerIpc } from './ipc/register.js';
import { log, logToFile } from './log.js';
import { Covers } from './music/covers.js';
import { PlaylistLengths } from './music/lengths.js';
import { MockProvider } from './music/mock-provider.js';
import type { MusicProvider, PlaylistSource } from './music/music-provider.js';
import { SpotifyAuth } from './music/spotify/auth.js';
import { SpotifyPlayer, type PlayerSource } from './music/spotify/player.js';
import { SpotifyApi } from './music/spotify/spotify-fetch.js';
import { SpotifyProvider } from './music/spotify/spotify-provider.js';
import { SafeStorageTokenStore } from './music/spotify/token-store.js';
import { NowPlaying } from './now-playing.js';
import { PlayController, statusFor } from './play-controller.js';
import { realScheduler } from './scheduler.js';
import { Startup } from './startup.js';
import { StateHub } from './state-hub.js';
import { NotifySetting, SwitchNotifier, type Notice } from './switch-notifier.js';
import { createTray, type AppTray } from './tray/tray.js';
import { clockTime, holdText, type HoldMinutes, type HoldView } from '../shared/hold.js';
import type { Hold } from './core/types.js';
import { GlassSetting } from './window/glass.js';
import { registerAppScheme, serveAppProtocol, SettingsWindow } from './window/settings-window.js';

// Kept at module level so the tray icon isn't garbage-collected.
let tray: AppTray | undefined;
let hub: StateHub | undefined;
// The last notification, so its click still opens playapp after the toast has moved to the notification centre.
let lastNotice: Notification | undefined;

logToFile(app.getPath('userData'));

// One copy only (D32): a second one would share playapp.db and switch music too. The lock is per
// userData folder and exe name, so `npm start` (electron.exe) doesn't block the packaged app.
if (!app.requestSingleInstanceLock()) {
  log('another copy is running, so this one quits');
  app.quit();
} else {
  registerAppScheme(); // must happen before ready
  // A tray app: closing the settings window must not quit it.
  app.on('window-all-closed', () => {});

  app
    .whenReady()
    .then(main)
    .catch((error: unknown) => {
      log(`startup failed: ${String(error)}`);
      app.quit();
    });
}

async function main(): Promise<void> {
  const dataDir = app.getPath('userData');
  // Windows shows toasts only for an app ID that a Start menu shortcut carries (D45): the installer's,
  // the electron-builder appId. `npm start` has its own (D55): Electron makes an Electron.lnk with the
  // ID in use, and with the installed app's ID, that app's toasts would show Electron's icon and name.
  app.setAppUserModelId(app.isPackaged ? 'dev.playapp.app' : 'dev.playapp.app.dev');
  // .env and skeleton.config.json: the repo root in dev, the userData folder when packaged.
  const settingsDir = app.isPackaged ? dataDir : app.getAppPath();
  const distDir = path.join(app.getAppPath(), 'dist');
  const clientId = resolveClientId({ packaged: app.isPackaged, repoDir: app.getAppPath(), dataDir, distDir });
  const music = await setupMusic(clientId?.id ?? null, dataDir);
  log(
    `playapp starting (settings from ${settingsDir}, provider: ${music.provider.name}` +
      `${clientId === null ? '' : `, Client ID: ${clientId.source}`})`,
  );

  // Profiles and settings live in userData/playapp.db (D8), never in the repo.
  // electron.exe in dev, playapp.exe packaged: its tray menu takes focus and must not cancel a dwell.
  const ownProcess = path.win32.basename(process.execPath);
  const db = Db.open(path.join(dataDir, 'playapp.db'));
  const store = createSqliteStore(db);
  const configService = new ConfigService(store, ownProcess);
  const profiles = new ProfileService(store, configService, ownProcess);
  const settings = new SettingsService(store, configService, ownProcess);
  const imported = importSkeletonConfig(path.join(settingsDir, 'skeleton.config.json'), {
    store,
    config: configService,
    profiles,
    log,
  });
  const config = configService.build();
  log(`profiles: ${config.profiles.length} active`);

  serveAppProtocol(distDir);
  const covers = new Covers(fetch); // in memory only (D41)
  const lengths = new PlaylistLengths((uri) => music.provider.playlistLength(uri)); // in memory only (D44)
  const nowPlaying = new NowPlaying({
    player: music.player,
    art: (url) => covers.artDataUrl(url),
    scheduler: realScheduler,
    push: (view) => settingsWindow.sendNowPlaying(view),
    log,
  });
  const settingsWindow = new SettingsWindow(distDir, !app.isPackaged, log, (visible) => nowPlaying.setVisible(visible));
  app.on('second-instance', () => {
    log('second copy started: opening settings');
    settingsWindow.open();
  });
  const startup = new Startup(app.isPackaged, {
    willLaunch: () => app.getLoginItemSettings().executableWillLaunchAtLogin,
    set: (openAtLogin) => app.setLoginItemSettings({ openAtLogin }),
  });
  const notifySetting = new NotifySetting(store.meta); // D45, on unless turned off
  const glassSetting = new GlassSetting(store.meta); // D47, Balanced unless changed
  const stateHub = new StateHub(music.initialStatus, {
    tray: (text) => tray?.setStatus(text),
    window: () => (settingsWindow.isOpen() ? settingsWindow : null),
    build: (trayStatus) =>
      buildAppState({
        profiles: profiles.list(),
        settings: settings.get(),
        ignoredApps: settings.ignoredApps(),
        account: accountView(music.auth, music.isSigningIn()),
        trayStatus,
        hold: holdView(switcher.holdState()),
        pausedUntil: switcher.pausedUntil(),
        startup: startup.view(),
        notifications: notifySetting.isOn(),
        glass: glassSetting.get(),
        importNotice: imported.status === 'failed' ? imported.message : null,
        ownProcess,
        accent: accentColor(systemPreferences.getAccentColor()),
        playingProfileId: profiles.list().find((p) => coreProfileId(p.id) === switcher.currentProfileId())?.id ?? null,
      }),
  });
  hub = stateHub;
  systemPreferences.on('accent-color-changed', () => stateHub.publish());

  // "Keep current music" (D31): in memory only, so a restart starts with switching on.
  let releasingByUser = false;
  const onHoldChanged = (hold: Hold | null) => {
    if (hold === null) {
      player.allowSwitching(); // music picked by hand during the hold isn't an override
      if (!releasingByUser) log('hold: off (timer)');
    }
    tray?.setHold(holdText(holdView(hold), clockTime));
    stateHub.publish();
  };
  // The manual-override pause ran out by itself (D49): like Resume switching, minus the button (D57).
  const onPauseOver = () => {
    log('pause: off (timer)');
    player.resume();
    stateHub.publish(); // the window drops its "Switching paused" card (D50)
    notifier.pauseOver();
  };
  const switcher = new Switcher(
    config,
    realScheduler,
    (effect) => void player.handle(effect),
    onHoldChanged,
    onPauseOver,
  );
  configService.onChange((next) => switcher.updateConfig(next)); // edits take effect live (D23)
  const profileFor = (profileId: string) => profiles.list().find((p) => coreProfileId(p.id) === profileId);
  const notifier = new SwitchNotifier({
    isOn: () => notifySetting.isOn(),
    pauseMinutes: () => settings.get().manualOverrideMs / 60_000,
    show: (notice) => showNotice(notice, () => settingsWindow.open()),
    log,
  });
  const player = new PlayController(
    music.provider,
    (profileId, outcome) => switcher.playResult(profileId, outcome),
    (text) => stateHub.setStatus(text),
    log,
    (profileId) => profileFor(profileId)?.name ?? 'profile',
    (profileId, result) => {
      const profile = profileFor(profileId);
      notifier.played(result, { name: profile?.name ?? 'profile', playlistName: profile?.playlist?.name ?? null });
    },
  );

  // Focus changes drive the core. Only the process name is logged (marked "(ignored)" for neutral
  // windows or "(desktop)" for the desktop, D48; never with a title), and only when that line changes.
  // A web app (D56) is logged as its browser: its key holds the website's address. The core gets the
  // key only if the web app is linked or ignored; otherwise it counts as its browser.
  const markText = (mark: string | null) => (mark === null ? '' : ` (${mark})`);
  const recentApps = new RecentApps();
  const appNames = new AppNames(); // D52, in memory
  const watcher = new PaymoWatcher();
  let lastApp: string | null | undefined;
  let lastLine = '';
  const webApps = new WebApps();
  const isKnown = (key: string) =>
    [...profiles.list().flatMap((p) => p.apps), ...settings.ignoredApps()].some((a) => a.toLowerCase() === key.toLowerCase());
  const onFocus = resolveWebApps((browser) => webApps.focused(browser), (reading, webApp) => {
    const app = webApp ?? reading;
    const name = app?.processName ?? null;
    const coreName = webApp !== null && isKnown(webApp.processName) ? webApp.processName : (reading?.processName ?? '');
    const line =
      reading === null
        ? 'focus: (no focused window)'
        : `focus: ${reading.processName}${webApp === null ? '' : ' (web app)'}${markText(switcher.focusMark(coreName, reading.title))}`;
    if (line !== lastLine) log(line);
    lastLine = line;
    if (app !== null && name !== lastApp) {
      recentApps.record(app.processName, app.description);
      appNames.remember(app.processName, app.description);
      // An app typed in by hand gets its official name the first time it is focused (D52).
      if (profiles.nameApp(app.processName, app.description)) stateHub.publish();
    }
    lastApp = name;
    if (reading === null) switcher.noFocus();
    else switcher.focus(coreName, reading.title);
  });
  watcher.start(onFocus);

  const startHold = (minutes: HoldMinutes, source: string): HoldView => {
    log(`${source}: keep current music`);
    switcher.hold(minutes === null ? null : minutes * 60_000);
    log(`hold: on (${minutes === null ? 'until turned off' : `${minutes} min`})`);
    return holdView(switcher.holdState());
  };
  /** Resume and "Let playapp switch again": ends the hold and the manual-override pause. */
  const letSwitchAgain = (source: string): HoldView => {
    const resumed = player.resume();
    releasingByUser = true;
    const released = switcher.release();
    releasingByUser = false;
    if (resumed) {
      switcher.resumeAuto();
      stateHub.publish(); // after the core resumed, so the window drops its paused card (D50)
    }
    log(`${source}${resumed || released ? '' : ' (nothing to resume)'}`);
    if (released) log('hold: off (by you)');
    return holdView(switcher.holdState());
  };

  registerIpc(
    createHandlers({
      profiles,
      settings,
      state: () => stateHub.snapshot(),
      account: () => accountView(music.auth, music.isSigningIn()),
      recentApps: () => recentApps.list(),
      runningApps: async (all) => {
        const [programs, web] = await Promise.all([all ? listRunningApps() : listWindowedApps(), webApps.open()]);
        const apps = withWebApps(programs, web);
        for (const a of apps) appNames.remember(a.processName, a.description);
        return apps;
      },
      appName: (processName) => appNames.nameOf(processName),
      playlists: music.provider,
      covers,
      lengths,
      openInSpotify: (uri) => shell.openExternal(uri),
      nowPlaying,
      player: music.player,
      playPressed: () => {
        if (player.resume()) {
          switcher.resumeAuto(); // clears "Paused by you", like the tray's Resume
          stateHub.publish();
        }
        log('window: play');
      },
      signIn: async () => {
        stateHub.setStatus(await music.signIn());
        nowPlaying.soon(0);
      },
      signOut: async () => {
        covers.clear(); // they belong to the account that signed out
        lengths.remember([]);
        stateHub.setStatus(await music.signOut());
        nowPlaying.soon(0);
      },
      testPlayback: (profileId, uri) => player.test(profileId, uri),
      holdStart: (minutes) => startHold(minutes, 'window'),
      holdStop: () => letSwitchAgain('window: let playapp switch again'),
      setStartup: (on) => {
        const view = startup.set(on);
        log(`start with Windows: ${view.on ? 'on' : 'off'}`);
        return view;
      },
      setNotifications: (on) => {
        log(`notifications: ${on ? 'on' : 'off'}`);
        return notifySetting.set(on);
      },
      setGlass: (level) => {
        log(`window glass: ${level}`);
        return glassSetting.set(level);
      },
      ownProcess,
      changed: () => stateHub.publish(),
      log,
    }),
    log,
  );

  tray = createTray({
    onOpenSettings: () => {
      log('tray: open settings');
      settingsWindow.open();
    },
    onSignIn: () => {
      log('tray: sign in');
      void music.signIn().then((text) => stateHub.setStatus(text));
    },
    onHold: (minutes) => void startHold(minutes, 'tray'),
    onResume: () => void letSwitchAgain('tray: resume'),
    onQuit: () => {
      log('quitting');
      watcher.stop();
      webApps.stop();
      switcher.dispose();
      db.close();
      tray?.destroy();
      app.quit();
    },
  });
  tray.setStatus(music.initialStatus);

  // First run (D35): with no profiles, open the window once so the setup steps are seen.
  if (profiles.list().length === 0) {
    log('no profiles yet: opening settings');
    settingsWindow.open();
  }
}

/** A Windows notification with the playapp icon (D45); a click on it runs `onClick`. */
function showNotice(notice: Notice, onClick: () => void): void {
  if (!Notification.isSupported()) return;
  const icon = nativeImage.createFromPath(path.join(app.getAppPath(), 'assets', 'icon.ico'));
  lastNotice = new Notification({ title: notice.title, body: notice.body, icon });
  lastNotice.on('click', onClick);
  lastNotice.show();
}

function holdView(hold: Hold | null): HoldView {
  return hold === null ? { on: false } : { on: true, until: hold.until };
}

type Music = {
  provider: MusicProvider & PlaylistSource;
  /** Now Playing and its controls (D43); null in mock mode. */
  player: PlayerSource | null;
  /** null in mock mode. Only `isSignedIn` is passed on, never tokens. */
  auth: { isSignedIn(): boolean } | null;
  isSigningIn: () => boolean;
  initialStatus: string;
  signIn: () => Promise<string>;
  /** Deletes the saved sign-in (D33). The music playing now keeps playing. */
  signOut: () => Promise<string>;
};

/** Spotify when a Client ID is configured in .env; otherwise the mock provider. */
async function setupMusic(clientId: string | null, dataDir: string): Promise<Music> {
  if (clientId === null) {
    return {
      provider: new MockProvider(log),
      player: null,
      auth: null,
      isSigningIn: () => false,
      initialStatus: 'Idle (mock: no Spotify config)',
      signIn: async () => {
        log('sign in: no .env Client ID, so the mock provider is used.');
        return 'Idle (mock: no Spotify config)';
      },
      signOut: async () => 'Idle (mock: no Spotify config)',
    };
  }

  const auth = new SpotifyAuth({
    clientId,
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
  const api = new SpotifyApi(auth, fetch, realScheduler, log);
  const provider = new SpotifyProvider(api, auth, hostname(), log);
  let signingIn = false;

  return {
    provider,
    player: new SpotifyPlayer(api, auth),
    auth,
    isSigningIn: () => signingIn,
    initialStatus: auth.isSignedIn() ? 'Idle' : 'Signed out',
    signIn: async () => {
      if (signingIn) return 'Signing in… (finish in the browser)';
      signingIn = true;
      hub?.setStatus('Signing in… (finish in the browser)');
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
    signOut: async () => {
      await auth.signOut();
      provider.signedOut();
      log('sign out');
      return 'Signed out';
    },
  };
}
