import type { AppState, Channel, PlaylistChoiceView, Request, Response, Result } from '../shared/ipc.js';
import { h, patch } from './dom.js';
import { renameTo, selectedAfterChange, settingsChange } from './model.js';
import type { Actions, Drafts, Loadable, Scope, Ui } from './ui.js';
import { holdBar } from './views/hold.js';
import { profileEditor } from './views/profile-editor.js';
import { profileNav, welcomePane } from './views/profiles.js';
import { settingsPage } from './views/settings.js';
import { setupPanel } from './views/setup.js';

const root = document.getElementById('app');
if (root === null) throw new Error('settings.html has no #app element');
const main: HTMLElement = root;

const emptyDrafts = (): Drafts => ({
  newName: '',
  rename: null,
  appName: '',
  playlist: '',
  playlistQuery: '',
  ignoreName: '',
});

let ui: Ui | null = null;

function render(): void {
  if (ui === null) return;
  const state = ui;
  const { app } = state;
  const selected = app.profiles.find((p) => p.id === state.selectedId);
  const onSettings = state.tab === 'settings';
  patch(
    main,
    h(
      'aside',
      { class: 'sidebar' },
      h('div', { class: 'brand' }, h('strong', {}, 'playapp'), h('span', { class: 'caption', role: 'status' }, app.trayStatus)),
      profileNav(state, actions),
      holdBar(state, actions),
      h(
        'button',
        {
          type: 'button',
          class: 'nav-item settings',
          'aria-current': onSettings ? 'page' : null,
          onclick: () => actions.showTab('settings'),
        },
        'Settings',
      ),
    ),
    h(
      'div',
      { class: 'content' },
      app.importNotice === null ? null : h('p', { class: 'notice' }, `Import failed: ${app.importNotice}`),
      onSettings ? null : setupPanel(state),
      onSettings
        ? settingsPage(state, actions)
        : selected === undefined
          ? welcomePane(state)
          : profileEditor(state, selected, actions),
    ),
  );
}

function receive(app: AppState): void {
  // CSSOM, not a style attribute: the CSP allows it. Without it, the CSS default blue is used.
  const rootStyle = document.documentElement.style;
  if (app.accent === null) rootStyle.removeProperty('--accent-system');
  else rootStyle.setProperty('--accent-system', app.accent);
  if (ui === null) {
    const idle = { status: 'idle' } as const;
    ui = {
      app,
      tab: 'profiles',
      selectedId: null,
      error: null,
      drafts: emptyDrafts(),
      confirmDelete: false,
      recent: idle,
      running: idle,
      runningAll: false,
      runningPage: 0,
      playlists: idle,
      covers: {},
      lengths: {},
      test: idle,
      settingDrafts: {},
      settingErrors: {},
    };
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
  state.runningAll = false;
  state.runningPage = 0;
  state.test = { status: 'idle' };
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

let coverRound = 0;
let renderTimer: ReturnType<typeof setTimeout> | null = null;

/** Many covers arrive close together: one render for all that came within 50 ms. */
function renderSoon(): void {
  if (renderTimer !== null) return;
  renderTimer = setTimeout(() => {
    renderTimer = null;
    render();
  }, 50);
}

/**
 * Asks for each cover, then each length; the main process reads at most 4 covers (D41) and
 * 2 lengths (D44) at a time.
 */
function loadCovers(playlists: PlaylistChoiceView[], round: number): void {
  for (const p of playlists) {
    if (!p.hasCover) continue;
    void invoke('playlists:cover', { uri: p.uri }).then((result) => {
      if (ui === null || round !== coverRound) return;
      ui.covers[p.uri] = result.ok ? result.value : null;
      renderSoon();
    });
  }
  for (const p of playlists) {
    void invoke('playlists:length', { uri: p.uri }).then((result) => {
      if (ui === null || round !== coverRound) return;
      ui.lengths[p.uri] = result.ok ? result.value : null;
      renderSoon();
    });
  }
}

const actions: Actions = {
  showTab(tab) {
    if (ui === null) return;
    ui.tab = tab;
    ui.error = null;
    render();
    window.scrollTo(0, 0);
  },
  open(profileId) {
    if (ui === null) return;
    ui.tab = 'profiles';
    resetEditor(ui, profileId);
    render();
    window.scrollTo(0, 0);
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
  loadRunning(all) {
    if (ui === null) return;
    ui.runningAll = all;
    ui.runningPage = 0;
    void load(
      () => invoke('apps:running', { all }),
      (value) => {
        if (ui) ui.running = value;
      },
    );
  },
  showRunningPage(page) {
    if (ui === null) return;
    ui.runningPage = page;
    render();
  },
  loadPlaylists() {
    if (ui) {
      ui.covers = {};
      ui.lengths = {};
    }
    const round = ++coverRound; // covers still coming from an earlier list are dropped
    void load(
      () => invoke('playlists:list', undefined),
      (value) => {
        if (ui === null) return;
        ui.playlists = value;
        if (value.status === 'ready') loadCovers(value.value, round);
      },
    );
  },
  async openPlaylist(uri) {
    await change('playlist', 'playlists:open', { uri });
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
      ui.test = { status: 'idle' }; // the last test was of the old playlist
      render();
    }
  },
  testPlayback() {
    const profileId = selectedId();
    if (profileId === null) return;
    void load(
      async () => {
        const result = await invoke('playback:test', { profileId });
        return result.ok ? { ok: true as const, value: result.value.status } : result;
      },
      (value) => {
        if (ui && ui.selectedId === profileId) ui.test = value;
      },
    );
  },
  draftSetting(key, value) {
    if (ui === null) return;
    ui.settingDrafts[key] = value;
  },
  async saveSettings() {
    if (ui === null) return;
    const { request, errors } = settingsChange(ui.settingDrafts, ui.app.settings);
    ui.settingErrors = errors;
    if (Object.keys(request).length === 0) {
      if (Object.keys(errors).length === 0) ui.settingDrafts = {};
      render();
      return;
    }
    if ((await change('settings', 'settings:update', request)).ok && ui) {
      ui.settingDrafts = {};
      render();
    }
  },
  async ignoreApp(processName) {
    if (ui === null) return;
    const typed = processName === undefined;
    const name = (processName ?? ui.drafts.ignoreName).trim();
    if ((await change('ignored', 'ignored:add', { processName: name })).ok && ui) {
      if (typed) ui.drafts.ignoreName = '';
      render();
    }
  },
  async unignoreApp(processName) {
    await change('ignored', 'ignored:remove', { processName });
  },
  async signIn() {
    await change('account', 'account:sign-in', undefined);
  },
  async signOut() {
    await change('account', 'account:sign-out', undefined);
  },
  async setStartup(on) {
    await change('startup', 'startup:set', { on });
  },
  async startHold(minutes) {
    await change('hold', 'hold:start', { minutes });
  },
  async releaseHold() {
    await change('hold', 'hold:stop', undefined);
  },
};

window.playapp.onStateChanged(receive);
const first = await invoke('state:get', undefined);
if (first.ok) receive(first.value);
else main.replaceChildren(h('p', { class: 'error' }, first.error.message));
