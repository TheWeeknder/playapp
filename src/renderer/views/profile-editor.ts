import type { AppChoice, ProfileView } from '../../shared/ipc.js';
import { PLAYLIST_INPUT_MAX, PROCESS_NAME_MAX, PROFILE_NAME_MAX } from '../../shared/limits.js';
import { h, inputValue, submit } from '../dom.js';
import {
  appCandidates,
  type Candidate,
  candidateNote,
  filterPlaylists,
  inactiveReason,
  isSpotifyPlaylist,
  pageOf,
  playlistLabel,
  playlistDetails,
} from '../model.js';
import type { Actions, Loadable, Ui } from '../ui.js';
import { errorFor, muted, nonNull } from './common.js';

/** One profile: its name, apps and playlist. */
export function profileEditor(ui: Ui, profile: ProfileView, act: Actions): HTMLElement {
  const reason = inactiveReason(profile);
  return h(
    'section',
    {},
    h('h1', {}, profile.name),
    reason === null ? null : h('p', { class: 'notice' }, `Inactive. ${reason}`),
    nameSection(ui, profile, act),
    appsSection(ui, profile, act),
    playlistSection(ui, profile, act),
  );
}

function nameSection(ui: Ui, profile: ProfileView, act: Actions): HTMLElement[] {
  return [
    h(
      'form',
      { class: 'row', onsubmit: submit(() => act.renameProfile()) },
      h('input', {
        type: 'text',
        'data-key': 'rename',
        'aria-label': 'Profile name',
        maxlength: PROFILE_NAME_MAX,
        value: ui.drafts.rename ?? profile.name,
        oninput: (e) => act.draft('rename', inputValue(e)),
      }),
      h('button', { type: 'submit' }, 'Rename'),
      h(
        'button',
        { type: 'button', class: 'danger', onclick: () => act.deleteProfile() },
        ui.confirmDelete ? 'Click again to delete' : 'Delete profile',
      ),
    ),
    ...(ui.confirmDelete ? [muted('Deleting removes its app links. Music that is playing keeps playing.')] : []),
    ...nonNull(errorFor(ui, 'profile')),
  ];
}

function appsSection(ui: Ui, profile: ProfileView, act: Actions): HTMLElement[] {
  return [
    h('h2', {}, 'Apps'),
    profile.apps.length === 0
      ? muted('No apps yet. When you focus one of this profile’s apps, its playlist starts.')
      : h(
          'ul',
          { class: 'list' },
          profile.apps.map((app) =>
            h(
              'li',
              {},
              h('span', {}, app),
              h('button', { type: 'button', 'aria-label': `Remove ${app}`, onclick: () => act.removeApp(app) }, 'Remove'),
            ),
          ),
        ),
    h(
      'form',
      { class: 'row', onsubmit: submit(() => act.addApp()) },
      h('input', {
        type: 'text',
        'data-key': 'app-name',
        'aria-label': 'Program file name',
        placeholder: 'Program file, such as Code.exe',
        maxlength: PROCESS_NAME_MAX,
        value: ui.drafts.appName,
        oninput: (e) => act.draft('appName', inputValue(e)),
      }),
      h('button', { type: 'submit', class: 'primary' }, 'Add'),
    ),
    ...nonNull(errorFor(ui, 'apps')),
    h('h4', {}, 'Recently focused'),
    candidates(ui, profile, ui.recent, act, 'None yet. Switch to the app you want, then come back here.'),
    h('h4', {}, 'Running now'),
    ...(ui.running.status === 'idle'
      ? [h('button', { type: 'button', onclick: () => act.loadRunning(false) }, 'Show running apps')]
      : runningNow(ui, profile, act)),
  ];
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
      h(
        'button',
        { type: 'button', class: 'link', onclick: () => act.loadRunning(!all) },
        all ? 'Show only apps with a window' : 'Show all running apps',
      ),
      h('button', { type: 'button', class: 'link', onclick: () => act.loadRunning(all) }, 'Reload'),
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
        h('span', {}, item.processName),
        item.description === null ? null : h('span', { class: 'muted' }, item.description),
        note === null
          ? h('button', { type: 'button', onclick: () => act.addApp(item.processName) }, 'Add')
          : h('span', { class: 'muted' }, note),
      );
    }),
  );
}

function playlistSection(ui: Ui, profile: ProfileView, act: Actions): HTMLElement[] {
  return [
    h('h2', {}, 'Playlist'),
    profile.playlist === null
      ? muted('No playlist yet.')
      : h(
          'div',
          { class: 'row' },
          h('span', {}, 'Current: ', h('strong', {}, playlistLabel(profile.playlist))),
          h(
            'button',
            { type: 'button', disabled: ui.test.status === 'loading', onclick: () => act.testPlayback() },
            'Test playback',
          ),
          testResult(ui),
        ),
    h(
      'form',
      { class: 'row', onsubmit: submit(() => act.setPlaylist()) },
      h('input', {
        type: 'text',
        'data-key': 'playlist',
        'aria-label': 'Spotify playlist link or URI',
        placeholder: 'Paste a Spotify playlist link or URI',
        maxlength: PLAYLIST_INPUT_MAX,
        value: ui.drafts.playlist,
        oninput: (e) => act.draft('playlist', inputValue(e)),
      }),
      h('button', { type: 'submit', class: 'primary' }, 'Use'),
    ),
    ...nonNull(errorFor(ui, 'playlist')),
    playlistPicker(ui, profile, act),
  ];
}

function testResult(ui: Ui): HTMLElement | null {
  if (ui.test.status === 'loading') return h('span', { class: 'muted' }, 'Starting…');
  if (ui.test.status === 'ready') return h('span', { role: 'status' }, `Test: ${ui.test.value}`);
  if (ui.test.status === 'failed') return h('span', { class: 'error', role: 'alert' }, ui.test.message);
  return null;
}

/** A cover, unaltered and uncropped (Spotify's design guidelines), or an empty square until it's there. */
function cover(dataUrl: string | null | undefined): HTMLElement {
  return typeof dataUrl === 'string'
    ? h('img', { class: 'cover', src: dataUrl, alt: '' })
    : h('span', { class: 'cover', 'aria-hidden': 'true' });
}

/**
 * Spotify's full logo, credited above its covers (D41): unaltered, at least 70px wide, black on
 * light backgrounds and white on dark ones, as Spotify's design guidelines ask.
 */
function spotifyLogo(): HTMLElement {
  return h(
    'picture',
    { class: 'spotify-logo' },
    h('source', { srcset: 'spotify-logo-white.svg', media: '(prefers-color-scheme: dark)' }),
    h('img', { src: 'spotify-logo-black.svg', alt: 'Spotify' }),
  );
}

function playlistPicker(ui: Ui, profile: ProfileView, act: Actions): HTMLElement {
  const list = ui.playlists;
  if (list.status === 'idle') {
    return h('button', { type: 'button', onclick: () => act.loadPlaylists() }, 'Choose from my playlists');
  }
  if (list.status === 'loading') return muted('Loading your playlists…');
  if (list.status === 'failed') {
    return h(
      'div',
      {},
      h('p', { class: 'error' }, list.message),
      h('button', { type: 'button', onclick: () => act.loadPlaylists() }, 'Try again'),
    );
  }
  const shown = filterPlaylists(list.value, ui.drafts.playlistQuery);
  return h(
    'div',
    {},
    spotifyLogo(),
    h(
      'div',
      { class: 'row' },
      h('input', {
        type: 'search',
        'data-key': 'playlist-query',
        'aria-label': 'Filter playlists',
        placeholder: `Filter ${list.value.length} playlists`,
        value: ui.drafts.playlistQuery,
        oninput: (e) => act.draft('playlistQuery', inputValue(e), true),
      }),
      h('button', { type: 'button', onclick: () => act.loadPlaylists() }, 'Reload'),
    ),
    shown.length === 0
      ? muted('No playlists match.')
      : h(
          'ul',
          { class: 'list' },
          shown.map((p) =>
            h(
              'li',
              {},
              cover(ui.covers[p.uri]),
              h('span', { class: 'grow' }, h('span', {}, p.name), h('span', { class: 'muted' }, playlistDetails(p.trackCount, ui.lengths[p.uri]))),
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
                : h('button', { type: 'button', onclick: () => act.setPlaylist(p) }, 'Use'),
            ),
          ),
        ),
  );
}
