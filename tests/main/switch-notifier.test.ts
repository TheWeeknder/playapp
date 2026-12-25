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
  let minutes = 5;
  const notifier = new SwitchNotifier({
    isOn: () => isOn,
    pauseMinutes: () => minutes,
    show: (n) => shown.push(n),
    log: (l) => logs.push(l),
  });
  return { notifier, shown, logs, turn: (value: boolean) => (isOn = value), setMinutes: (value: number) => (minutes = value) };
}

describe('switchNotice (D45)', () => {
  it('names the playlist and the profile after a switch', () => {
    expect(switchNotice(OK, profile, 5)).toEqual({ title: 'Now playing: Sample focus mix', body: 'For your Deep work apps' });
  });

  it("uses the profile's name when the playlist name isn't known (a pasted link)", () => {
    expect(switchNotice(OK, { name: 'Gaming', playlistName: null }, 5).title).toBe("Now playing: Gaming's playlist");
  });

  it('says switching is paused, and for how long, when the user picked the music (D49)', () => {
    expect(switchNotice({ outcome: 'overridden' }, profile, 5)).toEqual({
      title: 'You paused/changed the music.',
      body: 'playapp will now pause switching for 5 minutes. Click here to resume or extend pause in settings.',
    });
    expect(switchNotice({ outcome: 'overridden' }, profile, 1).body).toMatch(/for 1 minute\. /);
  });

  it('explains every kind of failure', () => {
    for (const reason of ['signedOut', 'spotifyNotOpen', 'premiumRequired', 'notAllowlisted', 'notAllowedNow', 'error'] as const) {
      const notice = switchNotice({ outcome: 'failed', reason, message: 'x' }, profile, 5);
      expect(notice.title).toBe("The playlist didn't start");
      expect(notice.body.length).toBeGreaterThan(10);
    }
    expect(switchNotice(closed, profile, 5).body).toBe("Spotify isn't open. Open the Spotify app on this PC.");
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
      'notify: paused',
      'notify: problem (signedOut)',
      'notify: switch',
      'notify: problem (signedOut)',
    ]);
    expect(shown).toHaveLength(5);
  });

  it('tells when switching pauses, with the current pause length, and when it runs out (D49)', () => {
    const { notifier, shown, logs, setMinutes } = setup();
    notifier.played({ outcome: 'overridden' }, profile);
    notifier.pauseOver();
    setMinutes(1);
    notifier.played({ outcome: 'overridden' }, profile);
    expect(shown.map((n) => n.title)).toEqual(['You paused/changed the music.', 'Switching again', 'You paused/changed the music.']);
    expect(shown[1]?.body).toBe('playapp will follow your apps again.');
    expect(shown[2]?.body).toMatch(/for 1 minute\. /);
    expect(logs).toEqual(['notify: paused', 'notify: switching again', 'notify: paused']);
  });

  it('shows nothing while the setting is off', () => {
    const { notifier, shown, logs, turn } = setup(false);
    notifier.played(OK, profile);
    notifier.played(closed, profile);
    notifier.played({ outcome: 'overridden' }, profile);
    notifier.pauseOver();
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
