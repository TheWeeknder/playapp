/**
 * The settings window's view logic, as pure functions with no DOM, so Vitest can test them.
 * The main process checks everything again: these only decide what to show.
 */
import type { AccountView, AppChoice, PlaylistChoiceView, ProfileView, Request, SettingsView } from '../shared/ipc.js';
import { SETTINGS_BOUNDS } from '../shared/limits.js';

const key = (processName: string) => processName.toLowerCase();

/** Profiles by name, ignoring case. */
export function sortProfiles(profiles: readonly ProfileView[]): ProfileView[] {
  return [...profiles].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Why a profile is inactive (D24), or null when it's active. */
export function inactiveReason(profile: ProfileView): string | null {
  if (profile.apps.length === 0 && profile.playlist === null) return 'Add an app and pick a playlist to turn it on.';
  if (profile.apps.length === 0) return 'Add an app to turn it on.';
  if (profile.playlist === null) return 'Pick a playlist to turn it on.';
  return null;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The cached name, or the URI when the name isn't known yet. */
export function playlistLabel(playlist: ProfileView['playlist']): string {
  if (playlist === null) return 'No playlist';
  return playlist.name ?? playlist.uri;
}

/** One line for the profile list, e.g. "2 apps · Deep work". */
export function profileSummary(profile: ProfileView): string {
  return `${plural(profile.apps.length, 'app')} · ${playlistLabel(profile.playlist)}`;
}

export type CandidateState =
  | { kind: 'available' }
  | { kind: 'here' }
  | { kind: 'other'; profileName: string }
  | { kind: 'ignored' };

export type Candidate = AppChoice & { state: CandidateState };

/**
 * The app picker's list for one profile: recent apps first, then running ones, without
 * duplicates (case-insensitive), each marked with whether it can be added.
 */
export function appCandidates(
  choices: readonly AppChoice[],
  profileId: number,
  profiles: readonly ProfileView[],
  ignoredApps: readonly string[],
): Candidate[] {
  const owner = new Map<string, ProfileView>();
  for (const p of profiles) for (const app of p.apps) owner.set(key(app), p);
  const ignored = new Set(ignoredApps.map(key));
  const seen = new Set<string>();
  const result: Candidate[] = [];
  for (const choice of choices) {
    const k = key(choice.processName);
    if (seen.has(k)) continue;
    seen.add(k);
    const linked = owner.get(k);
    const state: CandidateState =
      linked?.id === profileId
        ? { kind: 'here' }
        : linked !== undefined
          ? { kind: 'other', profileName: linked.name }
          : ignored.has(k)
            ? { kind: 'ignored' }
            : { kind: 'available' };
    result.push({ ...choice, state });
  }
  return result;
}

/** Why a candidate can't be added, or null when it can. */
export function candidateNote(state: CandidateState): string | null {
  switch (state.kind) {
    case 'available':
      return null;
    case 'here':
      return 'Already in this profile';
    case 'other':
      return `In “${state.profileName}”`;
    case 'ignored':
      return 'On your ignore list';
  }
}

/** How many running apps one page shows (D39). */
export const PAGE_SIZE = 10;

/**
 * One page of a list, counted from 0. The page is clamped, so a list that got shorter never
 * shows an empty page; an empty list is one empty page.
 */
export function pageOf<T>(items: readonly T[], page: number, size = PAGE_SIZE): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const shown = Math.min(Math.max(0, Math.floor(page)), pages - 1);
  return { items: items.slice(shown * size, (shown + 1) * size), page: shown, pages };
}

/** Playlists whose name contains the query, ignoring case and surrounding spaces. */
export function filterPlaylists(playlists: readonly PlaylistChoiceView[], query: string): PlaylistChoiceView[] {
  const q = query.trim().toLowerCase();
  return q === '' ? [...playlists] : playlists.filter((p) => p.name.toLowerCase().includes(q));
}

/** A real Spotify playlist (mock ones have no page to open). */
export function isSpotifyPlaylist(uri: string): boolean {
  return /^spotify:playlist:[A-Za-z0-9]{22}$/.test(uri);
}

/** A length as "4 hours, 7 minutes", "26 minutes" or "Under a minute" (D44). */
export function durationText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes === 0) return 'Under a minute';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return plural(rest, 'minute');
  return rest === 0 ? plural(hours, 'hour') : `${plural(hours, 'hour')}, ${plural(rest, 'minute')}`;
}

/**
 * A picker row's details: "35 songs · 4 hours, 7 minutes". `lengthMs`: undefined while loading
 * ("…"), null when unknown (left out).
 */
export function playlistDetails(trackCount: number | null, lengthMs: number | null | undefined): string {
  const parts = [
    trackCount === null ? null : plural(trackCount, 'song'),
    lengthMs === undefined ? '…' : lengthMs === null || lengthMs === 0 ? null : durationText(lengthMs),
  ];
  return parts.filter((p) => p !== null).join(' · ');
}

/** The name to send for a rename, or null when nothing would change. */
export function renameTo(draft: string, current: string): string | null {
  const name = draft.trim();
  return name === current ? null : name;
}

/** The open profile after the state changed: null (back to the list) if it was deleted. */
export function selectedAfterChange(profiles: readonly ProfileView[], selectedId: number | null): number | null {
  return selectedId !== null && profiles.some((p) => p.id === selectedId) ? selectedId : null;
}

export type SettingKey = 'enterDwellSec' | 'leaveDwellSec' | 'overrideMin';

export type SettingField = {
  key: SettingKey;
  label: string;
  /** The subject of the error message, as the main process words it. */
  name: string;
  help: string;
  unit: 'second' | 'minute';
  min: number;
  max: number;
};

const inUnits = (bounds: { min: number; max: number }, unitMs: number) => ({
  min: bounds.min / unitMs,
  max: bounds.max / unitMs,
});

/** The three timings, with bounds in the window's units (D30). */
export const SETTING_FIELDS: readonly SettingField[] = [
  {
    key: 'enterDwellSec',
    label: 'Wait before the first playlist',
    name: 'The wait before the first playlist',
    help: 'How long you stay in a linked app before its playlist starts, when nothing from playapp is playing.',
    unit: 'second',
    ...inUnits(SETTINGS_BOUNDS.enterDwellMs, 1000),
  },
  {
    key: 'leaveDwellSec',
    label: 'Wait before switching playlists',
    name: 'The wait before switching playlists',
    help: 'How long you stay in an app of another profile before its playlist replaces the current one.',
    unit: 'second',
    ...inUnits(SETTINGS_BOUNDS.leaveDwellMs, 1000),
  },
  {
    key: 'overrideMin',
    label: 'Pause after you change the music yourself',
    name: 'The pause after you change the music yourself',
    help: 'How long playapp leaves the music alone after you pick something else in Spotify.',
    unit: 'minute',
    ...inUnits(SETTINGS_BOUNDS.manualOverrideMs, 60_000),
  },
];

/** A typed timing as a whole number within its bounds, or the reason it isn't one. */
export function parseSetting(raw: string, field: SettingField): { ok: true; value: number } | { ok: false; message: string } {
  const text = raw.trim();
  const range = `between ${plural(field.min, field.unit)} and ${plural(field.max, field.unit)}`;
  if (!/^\d{1,7}$/.test(text)) return { ok: false, message: `${field.name} must be a whole number of ${field.unit}s, ${range}.` };
  const value = Number(text);
  if (value < field.min || value > field.max) return { ok: false, message: `${field.name} must be ${range}.` };
  return { ok: true, value };
}

/**
 * The settings:update request for what was typed: only the fields that changed. Any invalid
 * field means nothing is sent, and its message is returned instead.
 */
export function settingsChange(
  drafts: Partial<Record<SettingKey, string>>,
  current: SettingsView,
): { request: Request<'settings:update'>; errors: Partial<Record<SettingKey, string>> } {
  const request: Request<'settings:update'> = {};
  const errors: Partial<Record<SettingKey, string>> = {};
  for (const field of SETTING_FIELDS) {
    const raw = drafts[field.key];
    if (raw === undefined) continue;
    const parsed = parseSetting(raw, field);
    if (!parsed.ok) errors[field.key] = parsed.message;
    else if (parsed.value !== current[field.key]) request[field.key] = parsed.value;
  }
  return Object.keys(errors).length > 0 ? { request: {}, errors } : { request, errors };
}

export function accountText(account: AccountView): string {
  switch (account.status) {
    case 'mock':
      return 'Mock mode: there is no Spotify Client ID in .env, so playback is simulated.';
    case 'signedOut':
      return 'Signed out of Spotify.';
    case 'signingIn':
      return 'Signing in… finish in the browser.';
    case 'signedIn':
      return 'Signed in to Spotify.';
  }
}

export type SetupStep = { label: string; done: boolean };

/** First-run steps (D35), shown while no profile is active. */
export function setupSteps(account: AccountView, profiles: readonly ProfileView[]): SetupStep[] {
  return [
    {
      label: account.mode === 'mock' ? 'Sign in to Spotify (not needed in mock mode)' : 'Sign in to Spotify (Settings tab)',
      done: account.status === 'signedIn' || account.status === 'mock',
    },
    { label: 'Create a profile', done: profiles.length > 0 },
    { label: 'Add an app to it', done: profiles.some((p) => p.apps.length > 0) },
    { label: 'Pick a playlist for it', done: profiles.some((p) => p.active) },
  ];
}

/** The steps stay until a profile is active (D24): then playapp can switch music. */
export function showSetup(profiles: readonly ProfileView[]): boolean {
  return !profiles.some((p) => p.active);
}

/** Sign-in is offered only when signed out. */
export function canSignIn(account: AccountView): boolean {
  return account.status === 'signedOut';
}

/** Sign-out is offered only when signed in (D33). */
export function canSignOut(account: AccountView): boolean {
  return account.status === 'signedIn';
}

/** Spotify can't be asked to show its account choice in this sign-in flow, so the user does it. */
export const OTHER_ACCOUNT_NOTE =
  'To use another Spotify account: sign out here, sign out of Spotify in your browser, then sign in again.';
