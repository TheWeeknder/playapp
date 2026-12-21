import type { AppState } from '../shared/ipc.js';
import { h } from './dom.js';

const root = document.getElementById('app');
if (root === null) throw new Error('settings.html has no #app element');

const ACCOUNT_TEXT: Record<AppState['account']['status'], string> = {
  mock: 'Mock mode: no Spotify Client ID in .env.',
  signedOut: 'Signed out of Spotify.',
  signingIn: 'Signing in… finish in the browser.',
  signedIn: 'Signed in to Spotify.',
};

function render(state: AppState): void {
  root?.replaceChildren(
    h('h1', {}, 'playapp'),
    h('p', { class: 'muted' }, state.trayStatus),
    state.importNotice === null ? '' : h('p', { class: 'notice' }, `Import failed: ${state.importNotice}`),
    h('h2', {}, 'Profiles'),
    state.profiles.length === 0
      ? h('p', { class: 'muted' }, 'No profiles yet.')
      : h('ul', {}, ...state.profiles.map((p) => h('li', {}, p.name, p.active ? '' : ' (inactive)'))),
    h('h2', {}, 'Account'),
    h('p', {}, ACCOUNT_TEXT[state.account.status]),
  );
}

window.playapp.onStateChanged(render);
const result = await window.playapp.invoke('state:get', undefined);
if (result.ok) render(result.value);
else root.replaceChildren(h('p', { class: 'error' }, result.error.message));
