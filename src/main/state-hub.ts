import type { AppState } from '../shared/ipc.js';

export type StateHubOutputs = {
  tray: (status: string) => void;
  /** The settings window, or null when it's closed. */
  window: () => { send(state: AppState): void } | null;
  build: (trayStatus: string) => AppState;
};

/** Keeps the tray status, and pushes the app state to the settings window after each change. */
export class StateHub {
  private status: string;
  private readonly out: StateHubOutputs;

  constructor(initialStatus: string, out: StateHubOutputs) {
    this.status = initialStatus;
    this.out = out;
  }

  setStatus(text: string): void {
    this.status = text;
    this.out.tray(text);
    this.publish();
  }

  snapshot(): AppState {
    return this.out.build(this.status);
  }

  /** Builds the state only when the window is open. */
  publish(): void {
    this.out.window()?.send(this.snapshot());
  }
}
