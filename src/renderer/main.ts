import type { AppState, Channel, Request, Response, Result } from '../shared/ipc.js';
import { h, patch } from './dom.js';
import { renameTo, selectedAfterChange } from './model.js';
import type { Actions, Drafts, Loadable, Scope, Ui } from './ui.js';
import { profileEditor } from './views/profile-editor.js';
import { profileList } from './views/profiles.js';

const root = document.getElementById('app');
if (root === null) throw new Error('settings.html has no #app element');
const main: HTMLElement = root;

const ACCOUNT_TEXT: Record<AppState['account']['status'], string> = {
  mock: 'Mock mode: no Spotify Client ID in .env.',
  signedOut: 'Signed out of Spotify.',
  signingIn: 'Signing in… finish in the browser.',
  signedIn: 'Signed in to Spotify.',
};

const emptyDrafts = (): Drafts => ({ newName: '', rename: null, appName: '', playlist: '', playlistQuery: '' });

let ui: Ui | null = null;

function render(): void {
  if (ui === null) return;
  const { app } = ui;
  const selected = app.profiles.find((p) => p.id === ui?.selectedId);
  patch(
    main,
    h('header', {}, h('h1', {}, 'playapp'), h('p', { class: 'muted' }, app.trayStatus)),
    app.importNotice === null ? null : h('p', { class: 'notice' }, `Import failed: ${app.importNotice}`),
    selected === undefined ? profileList(ui, actions) : profileEditor(ui, selected, actions),
    h('h2', {}, 'Account'),
    h('p', {}, ACCOUNT_TEXT[app.account.status]),
  );
}

function receive(app: AppState): void {
  if (ui === null) {
    const idle = { status: 'idle' } as const;
    ui = { app, selectedId: null, error: null, drafts: emptyDrafts(), confirmDelete: false, recent: idle, running: idle, playlists: idle };
  } else {
    ui.app = app;
    const selectedId = selectedAfterChange(app.profiles, ui.selectedId);
    if (selectedId !== ui.selectedId) resetEditor(ui, selectedId);
  }
  render();
}

function resetEditor(state: Ui, selectedId: number | null): void {
  state.selectedId = selectedId;
  state.drafts = { ...emptyDrafts(), newName: state.drafts.newName };
  state.confirmDelete = false;
  state.error = null;
  state.running = { status: 'idle' };
}

/** Never rejects: a broken IPC call becomes an error the user can read. */
async function invoke<C extends Channel>(channel: C, request: Request<C>): Promise<Result<Response<C>>> {
  try {
    return await window.playapp.invoke(channel, request);
  } catch {
    return { ok: false, error: { code: 'internal', message: "playapp didn't answer. Try again, or restart it." } };
  }
}

/** A change: on failure its message is shown in `scope`; on success that error is cleared. */
async function change<C extends Channel>(scope: Scope, channel: C, request: Request<C>): Promise<Result<Response<C>>> {
  const result = await invoke(channel, request);
  if (ui === null) return result;
  if (result.ok) {
    if (ui.error?.scope === scope) ui.error = null;
  } else {
    ui.error = { scope, message: result.error.message };
    render();
  }
  return result;
}

async function load<T>(fetch: () => Promise<Result<T>>, store: (value: Loadable<T>) => void): Promise<void> {
  store({ status: 'loading' });
  render();
  const result = await fetch();
  store(result.ok ? { status: 'ready', value: result.value } : { status: 'failed', message: result.error.message });
  render();
}

const selectedId = (): number | null => ui?.selectedId ?? null;

const actions: Actions = {
  open(profileId) {
    if (ui === null) return;
    resetEditor(ui, profileId);
    render();
    if (profileId !== null) {
      void load(
        () => invoke('apps:recent', undefined),
        (value) => {
          if (ui) ui.recent = value;
        },
      );
    }
  },
  draft(key, value, rerender = false) {
    if (ui === null) return;
    ui.drafts[key] = value;
    if (rerender) render();
  },
  async createProfile() {
    const created = await change('create', 'profiles:create', { name: ui?.drafts.newName ?? '' });
    if (!created.ok || ui === null) return;
    ui.drafts.newName = '';
    actions.open(created.value.id);
  },
  async renameProfile() {
    const profile = ui?.app.profiles.find((p) => p.id === selectedId());
    if (ui === null || profile === undefined) return;
    const name = renameTo(ui.drafts.rename ?? profile.name, profile.name);
    if (name === null) return;
    if ((await change('profile', 'profiles:rename', { profileId: profile.id, name })).ok && ui) {
      ui.drafts.rename = null;
      render();
    }
  },
  async deleteProfile() {
    const profileId = selectedId();
    if (ui === null || profileId === null) return;
    if (!ui.confirmDelete) {
      ui.confirmDelete = true;
      render();
      return;
    }
    if ((await change('profile', 'profiles:delete', { profileId })).ok) actions.open(null);
  },
  async addApp(processName) {
    const profileId = selectedId();
    if (ui === null || profileId === null) return;
    const typed = processName === undefined;
    const name = (processName ?? ui.drafts.appName).trim();
    if ((await change('apps', 'profiles:add-app', { profileId, processName: name })).ok && ui) {
      if (typed) ui.drafts.appName = '';
      render();
    }
  },
  async removeApp(processName) {
    const profileId = selectedId();
    if (profileId !== null) await change('apps', 'profiles:remove-app', { profileId, processName });
  },
  loadRunning() {
    void load(
      () => invoke('apps:running', undefined),
      (value) => {
        if (ui) ui.running = value;
      },
    );
  },
  loadPlaylists() {
    void load(
      () => invoke('playlists:list', undefined),
      (value) => {
        if (ui) ui.playlists = value;
      },
    );
  },
  async setPlaylist(choice) {
    const profileId = selectedId();
    if (ui === null || profileId === null) return;
    const request =
      choice === undefined
        ? { profileId, playlist: ui.drafts.playlist.trim() }
        : { profileId, playlist: choice.uri, name: choice.name };
    if ((await change('playlist', 'profiles:set-playlist', request)).ok && ui) {
      if (choice === undefined) ui.drafts.playlist = '';
      render();
    }
  },
};

window.playapp.onStateChanged(receive);
const first = await invoke('state:get', undefined);
if (first.ok) receive(first.value);
else main.replaceChildren(h('p', { class: 'error' }, first.error.message));
