/**
 * The settings window's view logic, as pure functions with no DOM, so Vitest can test them.
 * The main process checks everything again: these only decide what to show.
 */
import type { AppChoice, PlaylistChoiceView, ProfileView } from '../shared/ipc.js';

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

/** Playlists whose name contains the query, ignoring case and surrounding spaces. */
export function filterPlaylists(playlists: readonly PlaylistChoiceView[], query: string): PlaylistChoiceView[] {
  const q = query.trim().toLowerCase();
  return q === '' ? [...playlists] : playlists.filter((p) => p.name.toLowerCase().includes(q));
}

export function trackCountText(count: number | null): string {
  return count === null ? '' : plural(count, 'track');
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
