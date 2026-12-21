import type { PlayappApi } from '../shared/ipc.js';

declare global {
  interface Window {
    /** Exposed by the preload: the only way the page talks to the main process. */
    playapp: PlayappApi;
  }
}

export {};
