import type { HoldView } from '../shared/hold.js';
import type { AccountView, AppState, GlassLevel, ProfileView, SettingsView, StartupView } from '../shared/ipc.js';
import { NEUTRAL_APPS, NEUTRAL_EXPLORER_TITLES } from './core/neutral-apps.js';
import type { ProfileSummary } from './data/profile-service.js';
import type { SettingsRecord } from './data/repositories.js';

export function profileView(p: ProfileSummary): ProfileView {
  return {
    id: p.id,
    name: p.name,
    apps: [...p.apps],
    appNames: { ...p.appNames },
    playlist: p.playlist ? { uri: p.playlist.uri, name: p.playlist.name } : null,
    active: p.active,
  };
}

export function settingsView(settings: SettingsRecord, ignoredApps: string[]): SettingsView {
  return {
    enterDwellSec: settings.enterDwellMs / 1000,
    leaveDwellSec: settings.leaveDwellMs / 1000,
    overrideMin: settings.manualOverrideMs / 60_000,
    ignoredApps: [...ignoredApps],
  };
}

/**
 * The account as the window may see it. Takes only `isSignedIn`, so no token, email or other
 * account detail can end up in a view.
 */
export function accountView(
  auth: { isSignedIn(): boolean } | null,
  signingIn: boolean,
): AccountView {
  if (auth === null) return { mode: 'mock', status: 'mock' };
  if (signingIn) return { mode: 'spotify', status: 'signingIn' };
  return { mode: 'spotify', status: auth.isSignedIn() ? 'signedIn' : 'signedOut' };
}

/** Readable names for the fixed system entries (section 5): shown read-only in the window. */
const BUILT_IN_NAMES: Record<string, string> = {
  'searchhost.exe': 'SearchHost.exe',
  'lockapp.exe': 'LockApp.exe',
  'shellexperiencehost.exe': 'ShellExperienceHost.exe',
  'shellhost.exe': 'ShellHost.exe',
};

/** Electron's accent colour ('RRGGBBAA') as '#rrggbb', or null when it isn't one. */
export function accentColor(raw: string): string | null {
  const hex = raw.slice(0, 6);
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null;
}

export function buildAppState(input: {
  profiles: ProfileSummary[];
  settings: SettingsRecord;
  ignoredApps: string[];
  account: AccountView;
  trayStatus: string;
  hold: HoldView;
  pausedUntil: number | null;
  startup: StartupView;
  notifications: boolean;
  glass: GlassLevel;
  importNotice: string | null;
  ownProcess: string;
  accent: string | null;
  playingProfileId: number | null;
}): AppState {
  return {
    profiles: input.profiles.map(profileView),
    settings: settingsView(input.settings, input.ignoredApps),
    neutral: {
      builtIn: [...NEUTRAL_APPS].map((key) => BUILT_IN_NAMES[key] ?? key),
      explorerOverlays: [...NEUTRAL_EXPLORER_TITLES],
      ownProcess: input.ownProcess,
    },
    account: input.account,
    trayStatus: input.trayStatus,
    hold: input.hold,
    pausedUntil: input.pausedUntil,
    startup: input.startup,
    notifications: input.notifications,
    glass: input.glass,
    importNotice: input.importNotice,
    accent: input.accent,
    playingProfileId: input.playingProfileId,
  };
}
