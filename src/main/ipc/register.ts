import { ipcMain } from 'electron';
import { CHANNELS } from '../../shared/ipc.js';
import type { Handlers } from './handlers.js';
import { isTrustedSender } from './validate.js';

/**
 * Registers one ipcMain handler per channel. A call from anything other than playapp's own
 * settings page (app://settings/) is refused before its input is even looked at.
 */
export function registerIpc(handlers: Handlers, log: (message: string) => void): void {
  for (const channel of CHANNELS) {
    ipcMain.handle(channel, (event, input: unknown) => {
      if (!isTrustedSender(event.senderFrame?.url)) {
        log(`ipc: refused ${channel} from an untrusted sender`);
        return { ok: false, error: { code: 'invalid', message: 'Untrusted sender.' } };
      }
      return handlers[channel](input);
    });
  }
}
