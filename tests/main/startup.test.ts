import { describe, expect, it } from 'vitest';
import { Startup } from '../../src/main/startup.js';

function fakeItems(initial = false) {
  let on = initial;
  const calls: boolean[] = [];
  return {
    calls,
    items: {
      willLaunch: () => on,
      set: (openAtLogin: boolean) => {
        calls.push(openAtLogin);
        on = openAtLogin;
      },
    },
  };
}

describe('Startup (D34)', () => {
  it('packaged: shows what Windows will do, and turns it on and off', () => {
    const { items, calls } = fakeItems();
    const startup = new Startup(true, items);
    expect(startup.view()).toEqual({ available: true, on: false });
    expect(startup.set(true)).toEqual({ available: true, on: true });
    expect(startup.set(false)).toEqual({ available: true, on: false });
    expect(calls).toEqual([true, false]);
  });

  it('packaged and already on (for example from an earlier run): shows on', () => {
    expect(new Startup(true, fakeItems(true).items).view()).toEqual({ available: true, on: true });
  });

  it('not packaged: unavailable, never reads or registers anything', () => {
    const { items, calls } = fakeItems(true);
    const startup = new Startup(false, { ...items, willLaunch: () => expect.fail('must not read') });
    expect(startup.view()).toEqual({ available: false, on: false });
    expect(() => startup.set(true)).toThrow(/only in the packaged app/);
    expect(calls).toEqual([]);
  });
});
