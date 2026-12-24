import type { AppChoice, PlaylistChoiceView, ProfileView } from '../../shared/ipc.js';
import { PLAYLIST_INPUT_MAX, PROCESS_NAME_MAX, PROFILE_NAME_MAX } from '../../shared/limits.js';
import { h, inputValue, submit } from '../dom.js';
import {
  appCandidates,
  appFile,
  appLabel,
  type Candidate,
  candidateNote,
  filterPlaylists,
  inactiveReason,
  isSpotifyPlaylist,
  pageOf,
  playlistDetails,
  playlistLabel,
  profileSummary,
} from '../model.js';
import type { Actions, Loadable, Ui } from '../ui.js';
import { art, equalizer, errorFor, muted, spotifyLogo } from './common.js';
import { musicMoving } from './sidebar.js';

/** One profile (D42): a header with its cover and status, then cards for its apps and playlist. */
export function profileEditor(ui: Ui, profile: ProfileView, act: Actions): HTMLElement {
  const reason = inactiveReason(profile);
  return h(
    'section',
    { class: 'page' },
    header(ui, profile, act),
    reason === null ? null : h('p', { class: 'notice' }, `Inactive. ${reason}`),
    appsCard(ui, profile, act),
    playlistCard(ui, profile, act),
    deleteCard(ui, act),
  );
}

function header(ui: Ui, profile: ProfileView, act: Actions): HTMLElement {
  const playing = ui.app.playingProfileId === profile.id;
  const [pill, pillClass] = playing ? ['Playing', 'pill live'] : profile.active ? ['Active', 'pill'] : ['Inactive', 'pill off'];
  return h(
    'header',
    { class: 'hero' },
    art(profile.playlist === null ? null : ui.covers[profile.playlist.uri], 'hero', profile.name),
    h(
      'div',
      { class: 'hero-text' },
      ui.drafts.rename === null
        ? h(
            'div',
            { class: 'title-row' },
            h('h1', {}, profile.name),
            h('span', { class: pillClass }, playing ? equalizer(musicMoving(ui)) : null, pill),
          )
        : renameForm(ui, profile, act),
      h('p', { class: 'muted' }, profileSummary(profile)),
      ui.drafts.rename === null
        ? h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: () => act.showRename(true) }, 'Rename'))
        : null,
      errorFor(ui, 'profile'),
    ),
  );
}

function renameForm(ui: Ui, profile: ProfileView, act: Actions): HTMLElement {
  return h(
    'form',
    { class: 'row', onsubmit: submit(() => act.renameProfile()) },
    h('input', {
      type: 'text',
      class: 'title-input',
      'data-key': 'rename',
      'aria-label': 'Profile name',
      maxlength: PROFILE_NAME_MAX,
      value: ui.drafts.rename ?? profile.name,
      oninput: (e) => act.draft('rename', inputValue(e)),
    }),
    h('button', { type: 'submit', class: 'primary' }, 'Save'),
    h('button', { type: 'button', class: 'ghost', onclick: () => act.showRename(false) }, 'Cancel'),
  );
}

function card(title: string, lede: string, ...children: (HTMLElement | HTMLElement[] | null)[]): HTMLElement {
  return h('section', { class: 'card' }, h('h2', {}, title), h('p', { class: 'lede' }, lede), ...children);
}

function appsCard(ui: Ui, profile: ProfileView, act: Actions): HTMLElement {
  return card(
    'Apps',
    'When one of these apps is in front, this profile’s playlist plays.',
    profile.apps.length === 0
      ? muted('No apps yet.')
      : h(
          'ul',
          { class: 'chips', 'aria-label': 'Apps in this profile' },
          profile.apps.map((app) => {
            const label = appLabel(app, profile.appNames[app]);
            return h(
              'li',
              { class: 'chip app', title: appFile(app) },
              h('span', {}, label),
              h('button', { type: 'button', class: 'remove', 'aria-label': `Remove ${label}`, onclick: () => act.removeApp(app) }, '×'),
            );
          }),
        ),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          type: 'button',
          class: ui.appPickerOpen ? null : 'primary',
          'data-key': 'app-picker',
          'aria-expanded': String(ui.appPickerOpen),
          onclick: () => act.showAppPicker(!ui.appPickerOpen),
        },
        ui.appPickerOpen ? 'Done' : 'Add apps',
      ),
    ),
    errorFor(ui, 'apps'),
    ui.appPickerOpen ? appPicker(ui, profile, act) : null,
  );
}

/** The apps to add (D54): recent ones, running ones, or a typed program file. Stays open after each Add. */
function appPicker(ui: Ui, profile: ProfileView, act: Actions): HTMLElement {
  return h(
    'div',
    { class: 'picker' },
    h('h3', {}, 'Recently focused'),
    candidates(ui, profile, ui.recent, act, 'None yet. Switch to the app you want, then open this list again.'),
    h('h3', {}, 'Running now'),
    ui.running.status === 'idle'
      ? h('button', { type: 'button', onclick: () => act.loadRunning(false) }, 'Show running apps')
      : runningNow(ui, profile, act),
    h(
      'form',
      { class: 'row', onsubmit: submit(() => act.addApp()) },
      h('input', {
        type: 'text',
        'data-key': 'app-name',
        'aria-label': 'Program file name',
        placeholder: 'Or type a program file, such as Code.exe',
        maxlength: PROCESS_NAME_MAX,
        value: ui.drafts.appName,
        oninput: (e) => act.draft('appName', inputValue(e)),
      }),
      h('button', { type: 'submit' }, 'Add'),
    ),
  );
}

/** Running apps (D39): windowed ones or all of them, a page at a time. */
function runningNow(ui: Ui, profile: ProfileView, act: Actions): HTMLElement[] {
  const all = ui.runningAll;
  const empty = all
    ? 'No other apps are running.'
    : 'No other apps have a window open. Open the app first, or show all running apps.';
  return [
    candidates(ui, profile, ui.running, act, empty, true),
    h(
      'div',
      { class: 'row' },
      h('button', { type: 'button', onclick: () => act.loadRunning(all) }, 'Reload'),
      h(
        'button',
        { type: 'button', class: 'link', onclick: () => act.loadRunning(!all) },
        all ? 'Show only apps with a window' : 'Show all running apps',
      ),
    ),
  ];
}

function candidates(
  ui: Ui,
  profile: ProfileView,
  list: Loadable<AppChoice[]>,
  act: Actions,
  empty: string,
  paged = false,
): HTMLElement {
  if (list.status === 'idle' || list.status === 'loading') return muted('Loading…');
  if (list.status === 'failed') return h('p', { class: 'error' }, list.message);
  const all = appCandidates(list.value, profile.id, ui.app.profiles, ui.app.settings.ignoredApps);
  if (all.length === 0) return muted(empty);
  if (!paged) return candidateList(all, act);
  const shown = pageOf(all, ui.runningPage);
  return h('div', {}, candidateList(shown.items, act), shown.pages > 1 ? pager(shown.page, shown.pages, act) : null);
}

function pager(page: number, pages: number, act: Actions): HTMLElement {
  return h(
    'div',
    { class: 'row pager' },
    h('button', { type: 'button', disabled: page === 0, onclick: () => act.showRunningPage(page - 1) }, 'Previous'),
    h('span', { class: 'muted', role: 'status' }, `Page ${page + 1} of ${pages}`),
    h('button', { type: 'button', disabled: page === pages - 1, onclick: () => act.showRunningPage(page + 1) }, 'Next'),
  );
}

function candidateList(items: Candidate[], act: Actions): HTMLElement {
  return h(
    'ul',
    { class: 'list' },
    items.map((item) => {
      const note = candidateNote(item.state);
      return h(
        'li',
        {},
        h(
          'span',
          { class: 'grow' },
          h('span', { class: 'title' }, appLabel(item.processName, item.description)),
          h('span', { class: 'muted' }, appFile(item.processName)),
        ),
        note === null
          ? h('button', { type: 'button', onclick: () => act.addApp(item.processName) }, 'Add')
          : h('span', { class: 'muted' }, note),
      );
    }),
  );
}

/** The playlist from the loaded list, for its song count and length, if it's there. */
function choiceFor(ui: Ui, uri: string): PlaylistChoiceView | undefined {
  return ui.playlists.status === 'ready' ? ui.playlists.value.find((p) => p.uri === uri) : undefined;
}

function playlistCard(ui: Ui, profile: ProfileView, act: Actions): HTMLElement {
  const current = profile.playlist;
  const choice = current === null ? undefined : choiceFor(ui, current.uri);
  return card(
    'Playlist',
    'What plays when one of this profile’s apps is in front.',
    current === null
      ? muted('No playlist yet.')
      : h(
          'div',
          { class: 'current' },
          art(ui.covers[current.uri], 'tile', profile.name),
          h(
            'span',
            { class: 'grow' },
            h('strong', {}, playlistLabel(current)),
            choice === undefined ? null : h('span', { class: 'muted' }, playlistDetails(choice.trackCount, ui.lengths[choice.uri])),
          ),
          isSpotifyPlaylist(current.uri)
            ? h('button', { type: 'button', class: 'link', onclick: () => act.openPlaylist(current.uri) }, 'Open Spotify')
            : null,
        ),
    h(
      'div',
      { class: 'row' },
      ui.pickerOpen
        ? null
        : h('button', { type: 'button', class: 'primary', onclick: () => act.openPicker() }, current === null ? 'Choose a playlist' : 'Change playlist'),
      current === null
        ? null
        : h('button', { type: 'button', disabled: ui.test.status === 'loading', onclick: () => act.testPlayback() }, 'Test playback'),
      testResult(ui),
    ),
    errorFor(ui, 'playlist'),
    ui.pickerOpen ? playlistPicker(ui, profile, act) : null,
  );
}

function testResult(ui: Ui): HTMLElement | null {
  if (ui.test.status === 'loading') return h('span', { class: 'muted' }, 'Starting…');
  if (ui.test.status === 'ready') return h('span', { role: 'status' }, `Test: ${ui.test.value}`);
  if (ui.test.status === 'failed') return h('span', { class: 'error', role: 'alert' }, ui.test.message);
  return null;
}

function pasteForm(ui: Ui, act: Actions): HTMLElement {
  return h(
    'form',
    { class: 'row', onsubmit: submit(() => act.setPlaylist()) },
    h('input', {
      type: 'text',
      'data-key': 'playlist',
      'aria-label': 'Spotify playlist link or URI',
      placeholder: 'Or paste a Spotify playlist link',
      maxlength: PLAYLIST_INPUT_MAX,
      value: ui.drafts.playlist,
      oninput: (e) => act.draft('playlist', inputValue(e)),
    }),
    h('button', { type: 'submit' }, 'Use link'),
  );
}

/** The picker (D41, D44): rounded rows with the cover, name, song count and length. */
function playlistPicker(ui: Ui, profile: ProfileView, act: Actions): HTMLElement {
  const list = ui.playlists;
  if (list.status === 'idle' || list.status === 'loading') return h('div', { class: 'picker' }, muted('Loading your playlists…'), pasteForm(ui, act));
  if (list.status === 'failed') {
    return h(
      'div',
      { class: 'picker' },
      h('p', { class: 'error' }, list.message),
      h('button', { type: 'button', onclick: () => act.loadPlaylists() }, 'Try again'),
      pasteForm(ui, act),
    );
  }
  const shown = filterPlaylists(list.value, ui.drafts.playlistQuery);
  return h(
    'div',
    { class: 'picker' },
    h(
      'div',
      { class: 'picker-head' },
      spotifyLogo(),
      h('input', {
        type: 'search',
        'data-key': 'playlist-query',
        'aria-label': 'Filter playlists',
        placeholder: `Filter ${list.value.length} playlists`,
        value: ui.drafts.playlistQuery,
        oninput: (e) => act.draft('playlistQuery', inputValue(e), true),
      }),
      h('button', { type: 'button', class: 'ghost', onclick: () => act.loadPlaylists() }, 'Reload'),
    ),
    shown.length === 0
      ? muted('No playlists match.')
      : h(
          'ul',
          { class: 'list playlists' },
          shown.map((p) =>
            h(
              'li',
              { class: p.uri === profile.playlist?.uri ? 'chosen' : null },
              art(ui.covers[p.uri], 'tile', p.name),
              h('span', { class: 'grow' }, h('span', { class: 'title' }, p.name), h('span', { class: 'muted' }, playlistDetails(p.trackCount, ui.lengths[p.uri]))),
              // Spotify asks that covers link back to the playlist (D41); mock playlists have none.
              isSpotifyPlaylist(p.uri)
                ? h(
                    'button',
                    { type: 'button', class: 'link', 'aria-label': `Open ${p.name} in Spotify`, onclick: () => act.openPlaylist(p.uri) },
                    'Open Spotify',
                  )
                : null,
              p.uri === profile.playlist?.uri
                ? h('span', { class: 'muted' }, 'Current')
                : h('button', { type: 'button', class: 'primary', onclick: () => act.setPlaylist(p) }, 'Use'),
            ),
          ),
        ),
    pasteForm(ui, act),
  );
}

function deleteCard(ui: Ui, act: Actions): HTMLElement {
  return h(
    'section',
    { class: 'card quiet' },
    h('h2', {}, 'Delete profile'),
    h('p', { class: 'lede' }, 'Removes the profile and its app links. Music that is playing keeps playing.'),
    h(
      'button',
      { type: 'button', class: 'danger', onclick: () => act.deleteProfile() },
      ui.confirmDelete ? 'Click again to delete' : 'Delete profile',
    ),
  );
}
