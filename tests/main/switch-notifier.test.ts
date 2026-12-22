import { describe, expect, it } from 'vitest';
import type { PlayResult } from '../../src/main/music/music-provider.js';
import { type Notice, NotifySetting, SwitchNotifier, switchNotice } from '../../src/main/switch-notifier.js';

const OK: PlayResult = { outcome: 'ok' };
const closed: PlayResult = { outcome: 'failed', reason: 'spotifyNotOpen', message: 'no device' };
const signedOut: PlayResult = { outcome: 'failed', reason: 'signedOut', message: 'no tokens' };
const profile = { name: 'Deep work', playlistName: 'Sample focus mix' };

function setup(on = true) {
  const shown: Notice[] = [];
  const logs: string[] = [];
  let isOn = on;
  const notifier = new SwitchNotifier({ isOn: () => isOn, show: (n) => shown.push(n), log: (l) => logs.push(l) });
  return { notifier, shown, logs, turn: (value: boolean) => (isOn = value) };
}

describe('switchNotice (D45)', () => {
  it('names the playlist and the profile after a switch', () => {
    expect(switchNotice(OK, profile)).toEqual({ title: 'Now playing: Sample focus mix', body: 'For your Deep work apps' });
  });

  it("uses the profile's name when the playlist name isn't known (a pasted link)", () => {
    expect(switchNotice(OK, { name: 'Gaming', playlistName: null })?.title).toBe("Now playing: Gaming's playlist");
  });

  it('says nothing when the user picked the music ("Paused by you")', () => {
    expect(switchNotice({ outcome: 'overridden' }, profile)).toBeNull();
  });

  it('explains every kind of failure', () => {
    for (const reason of ['signedOut', 'spotifyNotOpen', 'premiumRequired', 'notAllowlisted', 'notAllowedNow', 'error'] as const) {
      const notice = switchNotice({ outcome: 'failed', reason, message: 'x' }, profile);
      expect(notice?.title).toBe("The playlist didn't start");
      expect(notice?.body.length).toBeGreaterThan(10);
    }
    expect(switchNotice(closed, profile)?.body).toBe("Spotify isn't open. Open the Spotify app on this PC.");
  });
});

describe('SwitchNotifier', () => {
  it('shows a notification for every switch, and logs no names', () => {
    const { notifier, shown, logs } = setup();
    notifier.played(OK, profile);
    notifier.played(OK, { name: 'Gaming', playlistName: 'Sample game night' });
    expect(shown.map((n) => n.title)).toEqual(['Now playing: Sample focus mix', 'Now playing: Sample game night']);
    expect(logs).toEqual(['notify: switch', 'notify: switch']);
    expect(logs.join(' ')).not.toMatch(/Deep work|Gaming|Sample/);
  });

  it('shows the same problem once in a row, again after a play works, and a new problem at once', () => {
    const { notifier, shown, logs } = setup();
    notifier.played(closed, profile);
    notifier.played(closed, profile);
    notifier.played({ outcome: 'overridden' }, profile); // doesn't reset it
    notifier.played(closed, profile);
    notifier.played(signedOut, profile);
    notifier.played(OK, profile);
    notifier.played(signedOut, profile);
    expect(logs).toEqual([
      'notify: problem (spotifyNotOpen)',
      'notify: problem (signedOut)',
      'notify: switch',
      'notify: problem (signedOut)',
    ]);
    expect(shown).toHaveLength(4);
  });

  it('shows nothing while the setting is off', () => {
    const { notifier, shown, logs, turn } = setup(false);
    notifier.played(OK, profile);
    notifier.played(closed, profile);
    expect(shown).toEqual([]);
    expect(logs).toEqual([]);
    turn(true);
    notifier.played(OK, profile);
    expect(shown).toHaveLength(1);
  });
});

describe('NotifySetting', () => {
  it('is on until turned off, and keeps the choice', () => {
    const values = new Map<string, string>();
    const meta = { get: (key: string) => values.get(key) ?? null, set: (key: string, value: string) => void values.set(key, value) };
    const setting = new NotifySetting(meta);
    expect(setting.isOn()).toBe(true);
    expect(setting.set(false)).toBe(false);
    expect(setting.isOn()).toBe(false);
    expect(new NotifySetting(meta).isOn()).toBe(false);
    setting.set(true);
    expect(setting.isOn()).toBe(true);
  });
});
