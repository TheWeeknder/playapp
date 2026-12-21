import { describe, expect, it, vi } from 'vitest';
import type { AppState } from '../../src/shared/ipc.js';
import { StateHub } from '../../src/main/state-hub.js';

const stateWith = (trayStatus: string) => ({ trayStatus }) as AppState;

describe('StateHub', () => {
  it('updates the tray and pushes the new status to the open window', () => {
    const tray = vi.fn();
    const send = vi.fn();
    const hub = new StateHub('Idle', { tray, window: () => ({ send }), build: stateWith });

    hub.setStatus('Playing');

    expect(tray).toHaveBeenCalledWith('Playing');
    expect(send).toHaveBeenCalledWith(stateWith('Playing'));
    expect(hub.snapshot()).toEqual(stateWith('Playing'));
  });

  it("doesn't build the state while the window is closed", () => {
    const build = vi.fn(stateWith);
    const hub = new StateHub('Idle', { tray: vi.fn(), window: () => null, build });

    hub.setStatus('Playing');
    hub.publish();

    expect(build).not.toHaveBeenCalled();
  });
});
