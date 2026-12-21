import { describe, expect, it } from 'vitest';
import type { ProfileView } from '../../src/shared/ipc.js';
import {
  appCandidates,
  candidateNote,
  filterPlaylists,
  inactiveReason,
  playlistLabel,
  profileSummary,
  renameTo,
  selectedAfterChange,
  sortProfiles,
  trackCountText,
} from '../../src/renderer/model.js';

const profile = (id: number, name: string, apps: string[] = [], playlist: ProfileView['playlist'] = null) => ({
  id,
  name,
  apps,
  playlist,
  active: apps.length > 0 && playlist !== null,
});

describe('profile list', () => {
  it('sorts by name, ignoring case', () => {
    const sorted = sortProfiles([profile(1, 'gaming'), profile(2, 'Focus'), profile(3, 'chill')]);
    expect(sorted.map((p) => p.name)).toEqual(['chill', 'Focus', 'gaming']);
  });

  it('explains what an inactive profile is missing', () => {
    expect(inactiveReason(profile(1, 'a'))).toBe('Add an app and pick a playlist to turn it on.');
    expect(inactiveReason(profile(1, 'a', [], { uri: 'mock:focus', name: null }))).toBe('Add an app to turn it on.');
    expect(inactiveReason(profile(1, 'a', ['Code.exe']))).toBe('Pick a playlist to turn it on.');
    expect(inactiveReason(profile(1, 'a', ['Code.exe'], { uri: 'mock:focus', name: null }))).toBeNull();
  });

  it('summarises apps and the playlist, using the URI until the name is known', () => {
    expect(profileSummary(profile(1, 'a'))).toBe('0 apps · No playlist');
    expect(profileSummary(profile(1, 'a', ['Code.exe'], { uri: 'spotify:playlist:abc', name: null }))).toBe(
      '1 app · spotify:playlist:abc',
    );
    expect(playlistLabel({ uri: 'mock:focus', name: 'Focus' })).toBe('Focus');
  });
});

describe('app picker', () => {
  const profiles = [profile(1, 'Focus', ['Code.exe']), profile(2, 'Games', ['Steam.exe'])];

  it('marks each app, case-insensitively, and drops duplicates (recent first)', () => {
    const candidates = appCandidates(
      [
        { processName: 'code.exe', description: 'Visual Studio Code' },
        { processName: 'STEAM.EXE', description: null },
        { processName: 'Spotify.exe', description: null },
        { processName: 'notepad.exe', description: 'Notepad' },
        { processName: 'Notepad.exe', description: null },
      ],
      1,
      profiles,
      ['spotify.exe'],
    );
    expect(candidates.map((c) => [c.processName, c.state])).toEqual([
      ['code.exe', { kind: 'here' }],
      ['STEAM.EXE', { kind: 'other', profileName: 'Games' }],
      ['Spotify.exe', { kind: 'ignored' }],
      ['notepad.exe', { kind: 'available' }],
    ]);
    expect(candidates[3]?.description).toBe('Notepad');
  });

  it('says why an app cannot be added', () => {
    expect(candidateNote({ kind: 'available' })).toBeNull();
    expect(candidateNote({ kind: 'here' })).toBe('Already in this profile');
    expect(candidateNote({ kind: 'other', profileName: 'Games' })).toBe('In “Games”');
    expect(candidateNote({ kind: 'ignored' })).toBe('On your ignore list');
  });
});

describe('playlist picker', () => {
  const playlists = [
    { uri: 'mock:focus', name: 'Deep Focus', trackCount: 1 },
    { uri: 'mock:chill', name: 'Chill', trackCount: null },
  ];

  it('filters by name, ignoring case and spaces', () => {
    expect(filterPlaylists(playlists, '  FOC ').map((p) => p.uri)).toEqual(['mock:focus']);
    expect(filterPlaylists(playlists, '')).toEqual(playlists);
    expect(filterPlaylists(playlists, 'jazz')).toEqual([]);
  });

  it('shows the track count when known', () => {
    expect(trackCountText(1)).toBe('1 track');
    expect(trackCountText(36)).toBe('36 tracks');
    expect(trackCountText(null)).toBe('');
  });
});

describe('forms', () => {
  it('sends a rename only when the trimmed name changed', () => {
    expect(renameTo('  Focus ', 'Focus')).toBeNull();
    expect(renameTo('Deep work ', 'Focus')).toBe('Deep work');
    expect(renameTo('   ', 'Focus')).toBe(''); // sent, so the main process explains the error
  });

  it('goes back to the list when the open profile was deleted', () => {
    const profiles = [profile(1, 'a'), profile(2, 'b')];
    expect(selectedAfterChange(profiles, 2)).toBe(2);
    expect(selectedAfterChange(profiles, 3)).toBeNull();
    expect(selectedAfterChange(profiles, null)).toBeNull();
  });
});
