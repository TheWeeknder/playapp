import { describe, expect, it } from 'vitest';
import { createConfig, type ConfigInput } from '../../src/main/core/config.js';
import { step } from '../../src/main/core/step.js';
import type { Input } from '../../src/main/core/types.js';
import { focus } from './fixtures/build.js';
import { TEST_PROFILES } from './helpers/profiles.js';
import { run, startPlaying, tick } from './helpers/run.js';

// synthetic: profiles edited while running (D23). Enter 10 s, leave 60 s, override 300 s.
const config = createConfig({ profiles: TEST_PROFILES });
const changed = (timestamp: number): Input => ({ kind: 'configChanged', timestamp });

/** TEST_PROFILES with some profiles replaced, removed or added. */
function edit(change: (profiles: ConfigInput['profiles']) => ConfigInput['profiles'], extra: Partial<ConfigInput> = {}) {
  return createConfig({ profiles: change(TEST_PROFILES.map((p) => ({ ...p, apps: [...p.apps] }))), ...extra });
}
const withoutProfile = (id: string) => edit((ps) => ps.filter((p) => p.id !== id));
const withPlaylist = (id: string, playlistId: string) =>
  edit((ps) => ps.map((p) => (p.id === id ? { ...p, playlistId } : p)));
/** Code.exe moved from "focus" to "productivity". */
const codeMovedToProductivity = edit((ps) =>
  ps.map((p) => {
    if (p.id === 'focus') return { ...p, apps: ['WindowsTerminal.exe'] };
    if (p.id === 'productivity') return { ...p, apps: [...p.apps, 'Code.exe'] };
    return p;
  }),
);

describe('D23: pending candidate', () => {
  it('keeps its deadline when its app still maps to the same profile', () => {
    const before = run(config, [focus(0, 'Code.exe', '<redacted>')]).state; // focus due at 10 000
    const edited = withPlaylist('gaming', 'pl-gaming-2'); // an unrelated edit
    const after = step(before, changed(5_000), edited).state;
    expect(after.candidate).toEqual({ profileId: 'focus', deadline: 10_000 });
    expect(run(edited, [tick(10_000)], after).effects).toEqual([
      { type: 'play', profileId: 'focus', playlistId: 'pl-focus', at: 10_000 },
    ]);
  });

  it('plays the edited playlist when the candidate profile itself got a new playlist', () => {
    const before = run(config, [focus(0, 'Code.exe', '<redacted>')]).state;
    const edited = withPlaylist('focus', 'pl-focus-2');
    const after = step(before, changed(5_000), edited).state;
    expect(run(edited, [tick(10_000)], after).effects).toEqual([
      { type: 'play', profileId: 'focus', playlistId: 'pl-focus-2', at: 10_000 },
    ]);
  });

  it('starts a new dwell from the edit when its app moved to another profile', () => {
    const before = run(config, [focus(0, 'Code.exe', '<redacted>')]).state;
    const after = step(before, changed(5_000), codeMovedToProductivity).state;
    expect(after.candidate).toEqual({ profileId: 'productivity', deadline: 15_000 });
    expect(run(codeMovedToProductivity, [tick(10_000), tick(15_000)], after).effects).toEqual([
      { type: 'play', profileId: 'productivity', playlistId: 'pl-productivity', at: 15_000 },
    ]);
  });

  it('is dropped, and never plays, when its profile was deleted', () => {
    const before = run(config, [focus(0, 'Code.exe', '<redacted>')]).state;
    const edited = withoutProfile('focus');
    const { state, effects } = run(edited, [changed(5_000), tick(10_000), tick(100_000)], before);
    expect(state.candidate).toBeNull();
    expect(state.focusedProfileId).toBeNull();
    expect(effects).toEqual([]);
  });

  it('a deadline for a deleted profile is dropped instead of throwing, even without configChanged', () => {
    const before = run(config, [focus(0, 'Code.exe', '<redacted>')]).state;
    const { state, effects } = run(withoutProfile('focus'), [tick(10_000)], before);
    expect(effects).toEqual([]);
    expect(state.candidate).toBeNull();
  });

  it('while locked, a deleted profile is dropped on unlock', () => {
    const before = run(config, [focus(0, 'Code.exe', '<redacted>'), focus(2_000, 'LockApp.exe', '')]).state;
    const edited = withoutProfile('focus');
    const { state, effects } = run(edited, [changed(5_000), focus(8_000, 'Code.exe', '<redacted>'), tick(100_000)], before);
    expect(state.candidate).toBeNull();
    expect(effects).toEqual([]);
  });
});

describe('D23: the profile that is playing', () => {
  it('deleted: nothing is sent, it is forgotten, and the next linked app uses the enter dwell', () => {
    const playing = startPlaying(config, 'Code.exe'); // "focus" playing
    const edited = withoutProfile('focus');
    const after = step(playing, changed(0), edited);
    expect(after.effects).toEqual([]);
    expect(after.state.currentProfileId).toBeNull();

    const later = run(edited, [focus(1_000, 'RobloxPlayerBeta.exe', '<redacted>'), tick(11_000)], after.state);
    expect(later.effects).toEqual([{ type: 'play', profileId: 'gaming', playlistId: 'pl-gaming', at: 11_000 }]);
  });

  it('playlist changed while its app is focused: the new playlist plays after the enter dwell, not at once', () => {
    const playing = startPlaying(config, 'Code.exe');
    const edited = withPlaylist('focus', 'pl-focus-2');
    const { state, effects } = run(edited, [changed(0), tick(9_999)], playing);
    expect(effects).toEqual([]); // nothing sent on the edit itself
    expect(state.currentProfileId).toBeNull(); // its played state is cleared
    expect(run(edited, [tick(10_000)], state).effects).toEqual([
      { type: 'play', profileId: 'focus', playlistId: 'pl-focus-2', at: 10_000 },
    ]);
  });

  it('playlist changed while an unlinked app is focused: the next focus of its app plays the new playlist', () => {
    const playing = startPlaying(config, 'Code.exe');
    const away = run(config, [focus(0, 'Notepad.exe', '<redacted>')], playing).state;
    const edited = withPlaylist('focus', 'pl-focus-2');
    const { effects } = run(
      edited,
      [changed(1_000), tick(50_000), focus(60_000, 'Code.exe', '<redacted>'), tick(70_000)],
      away,
    );
    expect(effects).toEqual([{ type: 'play', profileId: 'focus', playlistId: 'pl-focus-2', at: 70_000 }]);
  });

  it('same playlist (another edit): it stays the playing profile, nothing restarts', () => {
    const playing = startPlaying(config, 'Code.exe');
    const edited = withPlaylist('gaming', 'pl-gaming-2');
    const { state, effects } = run(edited, [changed(0), tick(100_000)], playing);
    expect(effects).toEqual([]);
    expect(state.currentProfileId).toBe('focus');
  });

  it("its focused app was unlinked: nothing is sent and it keeps playing (D9)", () => {
    const playing = startPlaying(config, 'Code.exe');
    const edited = codeMovedToProductivity; // Code.exe now belongs to "productivity"
    const removedOnly = edit((ps) => ps.map((p) => (p.id === 'focus' ? { ...p, apps: ['WindowsTerminal.exe'] } : p)));
    const unlinked = run(removedOnly, [changed(0), tick(100_000)], playing);
    expect(unlinked.effects).toEqual([]);
    expect(unlinked.state.currentProfileId).toBe('focus');
    expect(unlinked.state.focusedProfileId).toBeNull();

    // Moved to another profile instead: that is a normal switch, with the leave dwell.
    const moved = run(edited, [changed(0), tick(59_999), tick(60_000)], playing);
    expect(moved.effects).toEqual([
      { type: 'play', profileId: 'productivity', playlistId: 'pl-productivity', at: 60_000 },
    ]);
  });

  it('a late play result for a deleted profile is ignored', () => {
    const playing = startPlaying(config, 'Code.exe');
    const edited = withoutProfile('focus');
    const after = run(edited, [changed(0)], playing).state;
    const result = step(after, { kind: 'playResult', profileId: 'focus', outcome: 'overridden', timestamp: 500 }, edited);
    expect(result.state.pausedUntil).toBeNull();
  });
});

describe('D23: timings and the override pause', () => {
  it('new timings apply from the next dwell; the running one keeps its deadline', () => {
    const before = run(config, [focus(0, 'Code.exe', '<redacted>')]).state; // due at 10 000
    const faster = edit((ps) => ps, { enterDwellMs: 3_000 });
    const after = step(before, changed(1_000), faster).state;
    expect(after.candidate?.deadline).toBe(10_000);

    const next = run(faster, [focus(2_000, 'Notepad.exe', '<redacted>'), focus(4_000, 'Code.exe', '<redacted>'), tick(7_000)], after);
    expect(next.effects).toEqual([{ type: 'play', profileId: 'focus', playlistId: 'pl-focus', at: 7_000 }]);
  });

  it('keeps a manual override pause', () => {
    const paused = run(config, [{ kind: 'manualOverride', timestamp: 0 }, focus(100, 'Code.exe', '<redacted>')]).state;
    const after = step(paused, changed(1_000), withPlaylist('gaming', 'x')).state;
    expect(after.pausedUntil).toBe(300_000);
    expect(after.candidate).toBeNull();
  });
});
