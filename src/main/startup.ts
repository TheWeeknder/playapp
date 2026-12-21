import type { StartupView } from '../shared/ipc.js';
import { ValidationError } from './data/validation.js';

/** Electron's login-item calls, passed in so this can be tested without Electron. */
export type LoginItems = {
  /** `executableWillLaunchAtLogin`: on, and not turned off in Task Manager or Windows Settings. */
  willLaunch: () => boolean;
  set: (openAtLogin: boolean) => void;
};

/**
 * "Start playapp when I sign in to Windows" (D34). Stored only in Windows' own startup list,
 * never in the database. Only the packaged app can register: `npm start` runs electron.exe from
 * the repo, which must never start at login.
 */
export class Startup {
  private readonly packaged: boolean;
  private readonly items: LoginItems;

  constructor(packaged: boolean, items: LoginItems) {
    this.packaged = packaged;
    this.items = items;
  }

  view(): StartupView {
    return this.packaged ? { available: true, on: this.items.willLaunch() } : { available: false, on: false };
  }

  set(on: boolean): StartupView {
    if (!this.packaged) throw new ValidationError('unavailable', 'Starting with Windows works only in the packaged app.');
    this.items.set(on);
    return this.view();
  }
}
