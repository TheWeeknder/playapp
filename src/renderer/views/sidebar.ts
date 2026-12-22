import { PROFILE_NAME_MAX } from '../../shared/limits.js';
import { h, inputValue, submit } from '../dom.js';
import { miniPlayerShown, profileSummary, progressAt, sortProfiles, statusDot } from '../model.js';
import type { Actions, Ui } from '../ui.js';
import { art, equalizer, errorFor, spotifyLogo } from './common.js';
import { holdCard } from './hold.js';
import { controlRow, type Track } from './now-playing.js';

/** Whether music is moving: the tray says Playing and Spotify isn't paused (D42). */
export function musicMoving(ui: Ui): boolean {
  const paused = ui.nowPlaying.kind === 'track' && !ui.nowPlaying.isPlaying;
  return statusDot(ui.app) === 'playing' && !paused;
}

/**
 * The sidebar (D42): playapp's name and status, Now playing, the profiles as cards with a
 * New profile button, the Now Playing box (D46), Keep current music, and Settings.
 */
export function sidebar(ui: Ui, act: Actions): HTMLElement {
  const moving = musicMoving(ui);
  return h(
    'aside',
    { class: 'sidebar' },
    h(
      'div',
      { class: 'brand' },
      h('img', { class: 'brand-icon', src: 'playapp-icon.svg', alt: '' }),
      h(
        'div',
        {},
        h('strong', {}, 'playapp'),
        h('span', { class: 'status', role: 'status' }, h('span', { class: `dot ${statusDot(ui.app)}`, 'aria-hidden': 'true' }), ui.app.trayStatus),
      ),
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'nav-item now',
        'aria-current': ui.tab === 'now' ? 'page' : null,
        onclick: () => act.showTab('now'),
      },
      h('span', {}, 'Now playing'),
      ui.app.playingProfileId === null ? null : equalizer(moving),
    ),
    profileList(ui, act, moving),
    miniPlayerShown(ui.tab, ui.nowPlaying) ? miniPlayer(ui, ui.nowPlaying, act) : null,
    holdCard(ui, act),
    h(
      'button',
      {
        type: 'button',
        class: 'nav-item settings',
        'aria-current': ui.tab === 'settings' ? 'page' : null,
        onclick: () => act.showTab('settings'),
      },
      'Settings',
    ),
  );
}

function profileList(ui: Ui, act: Actions, moving: boolean): HTMLElement {
  const open = ui.tab === 'profile' ? ui.selectedId : null;
  return h(
    'nav',
    { class: 'profiles', 'aria-label': 'Profiles' },
    h(
      'div',
      { class: 'section-head' },
      h('h2', {}, 'Profiles'),
      ui.creating ? null : h('button', { type: 'button', class: 'primary new', onclick: () => act.showCreate(true) }, 'New profile'),
    ),
    ui.creating ? createForm(ui, act) : null,
    errorFor(ui, 'create'),
    sortProfiles(ui.app.profiles).map((p) => {
      const playing = ui.app.playingProfileId === p.id;
      return h(
        'button',
        {
          type: 'button',
          class: playing ? 'profile-card playing' : 'profile-card',
          'aria-current': p.id === open ? 'page' : null,
          onclick: () => act.open(p.id),
        },
        art(p.playlist === null ? null : ui.covers[p.playlist.uri], 'thumb', p.name),
        h(
          'span',
          { class: 'grow' },
          h('span', { class: 'name' }, p.name, p.active ? null : h('span', { class: 'badge' }, 'inactive')),
          h('span', { class: 'caption' }, profileSummary(p)),
        ),
        playing ? equalizer(moving) : null,
      );
    }),
    ui.app.profiles.length === 0 && !ui.creating ? h('p', { class: 'caption empty' }, 'No profiles yet.') : null,
  );
}

function createForm(ui: Ui, act: Actions): HTMLElement {
  return h(
    'form',
    { class: 'create', onsubmit: submit(() => act.createProfile()) },
    h('input', {
      type: 'text',
      'data-key': 'new-name',
      'aria-label': 'New profile name',
      placeholder: 'Name, such as Focus',
      maxlength: PROFILE_NAME_MAX,
      value: ui.drafts.newName,
      oninput: (e) => act.draft('newName', inputValue(e)),
    }),
    h(
      'div',
      { class: 'row' },
      h('button', { type: 'submit', class: 'primary' }, 'Create'),
      h('button', { type: 'button', class: 'ghost', onclick: () => act.showCreate(false) }, 'Cancel'),
    ),
  );
}

/**
 * The Now Playing box (D46): the song with its cover, a progress bar and the controls, on every
 * page but the big Now playing page. The cover opens that page. The white Spotify logo goes with
 * the artwork, at Spotify's 70 px minimum.
 */
function miniPlayer(ui: Ui, view: Track, act: Actions): HTMLElement {
  const artists = view.artists.join(', ');
  return h(
    'section',
    { class: 'mini', 'aria-label': 'Now playing' },
    h(
      'div',
      { class: 'mini-top' },
      h(
        'button',
        { type: 'button', class: 'mini-art', 'aria-label': 'Open Now playing', title: 'Open Now playing', onclick: () => act.showTab('now') },
        view.art === null ? h('span', { class: 'placeholder', 'aria-hidden': 'true' }) : h('img', { src: view.art, alt: '' }),
      ),
      h('div', { class: 'mini-song' }, h('strong', { title: view.name }, view.name), h('span', { title: artists }, artists)),
    ),
    h('progress', {
      'data-key': 'mini-progress',
      max: Math.max(1, view.durationMs),
      value: progressAt(view, Date.now()),
      'aria-label': 'Song progress',
    }),
    h('div', { class: 'mini-bottom' }, spotifyLogo(), controlRow(view, act, 'mini')),
    errorFor(ui, 'player'),
  );
}
