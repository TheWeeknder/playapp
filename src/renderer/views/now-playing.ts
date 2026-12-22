import type { NowPlayingProblem, NowPlayingView } from '../../shared/ipc.js';
import { h } from '../dom.js';
import { clock, progressAt } from '../model.js';
import type { Actions, Ui } from '../ui.js';
import { errorFor, spotifyLogo } from './common.js';

export type Track = Extract<NowPlayingView, { kind: 'track' }>;

const PROBLEMS: Record<Exclude<NowPlayingProblem, 'signedOut'>, [string, string]> = {
  mock: ['Mock mode', 'Nothing really plays: there is no Spotify Client ID in .env.'],
  premiumRequired: ['Spotify Premium needed', 'Spotify only lets apps control playback for Premium accounts.'],
  notAllowlisted: ['Account not allowed yet', 'This Spotify account must be added to the app in the Spotify developer dashboard.'],
  notAllowedNow: ["Spotify doesn't allow that right now", 'Try again in a moment.'],
  spotifyNotOpen: ['Spotify isn’t open', 'Open the Spotify app on this PC, then focus one of your profile’s apps.'],
  error: ["Spotify didn't answer as expected", 'Details are in playapp.log. playapp will try again by itself.'],
};

/** The main page (D43): what Spotify is playing, with its album cover and controls. */
export function nowPlayingPage(ui: Ui, act: Actions): HTMLElement {
  const view = ui.nowPlaying;
  if (view.kind === 'track') return player(ui, view, act);
  return h('section', { class: 'page now empty' }, h('h1', {}, 'Now playing'), emptyState(ui, view, act));
}

function emptyState(ui: Ui, view: Exclude<NowPlayingView, Track>, act: Actions): HTMLElement {
  const problem = view.kind === 'unavailable' ? view.problem : null;
  if (problem === 'signedOut') {
    return h(
      'div',
      { class: 'card' },
      h('h2', {}, 'Sign in to Spotify'),
      h('p', { class: 'lede' }, 'playapp needs your Spotify account to play your playlists and show what’s playing.'),
      h('button', { type: 'button', class: 'primary', onclick: () => act.signIn() }, 'Sign in to Spotify'),
      errorFor(ui, 'account'),
    );
  }
  const [title, text] =
    problem !== null
      ? PROBLEMS[problem]
      : view.kind === 'other'
        ? ['Something other than a song', 'A podcast or an ad is playing in Spotify.']
        : ['Nothing is playing', 'Focus one of your profile’s apps, or press play in Spotify.'];
  return h('div', { class: 'card' }, h('h2', {}, title), h('p', { class: 'lede' }, text));
}

/** Where it's playing from: the playlist and the profile it belongs to, when known. */
function source(ui: Ui, view: Track): string | null {
  if (view.playlistUri === null) return null;
  const profile = ui.app.profiles.find((p) => p.playlist?.uri === view.playlistUri);
  const choice = ui.playlists.status === 'ready' ? ui.playlists.value.find((p) => p.uri === view.playlistUri) : undefined;
  const playlist = profile?.playlist?.name ?? choice?.name ?? null;
  if (playlist === null && profile === undefined) return null;
  return [playlist, profile?.name].filter((part) => part !== null && part !== undefined).join(' · ');
}

function player(ui: Ui, view: Track, act: Actions): HTMLElement {
  const from = source(ui, view);
  const elapsed = progressAt(view, Date.now());
  const artists = view.artists.join(', ');
  return h(
    'section',
    { class: 'page now' },
    h('header', { class: 'now-head' }, h('h1', {}, 'Now playing'), from === null ? null : h('p', { class: 'muted' }, `from ${from}`)),
    // Spotify's artwork rules: unaltered, uncropped, 8px corners on a large screen.
    view.art === null ? h('div', { class: 'album placeholder', 'aria-hidden': 'true' }) : h('img', { class: 'album', src: view.art, alt: '' }),
    h('div', { class: 'song' }, h('h2', { title: view.name }, view.name), h('p', { title: artists }, artists)),
    h(
      'div',
      { class: 'progress' },
      h('span', { 'data-key': 'np-elapsed' }, clock(elapsed)),
      h('progress', { 'data-key': 'np-progress', max: Math.max(1, view.durationMs), value: elapsed, 'aria-label': 'Song progress' }),
      h('span', {}, clock(view.durationMs)),
    ),
    controlRow(view, act, 'np'),
    h(
      'label',
      { class: view.volume === null ? 'volume off' : 'volume' },
      h('span', { class: 'sr' }, 'Volume'),
      h('input', {
        type: 'range',
        'data-key': 'np-volume',
        min: 0,
        max: 100,
        step: 1,
        value: view.volume ?? 0,
        disabled: view.volume === null,
        title: view.volume === null ? 'This device doesn’t let apps change its volume.' : null,
        onpointerdown: () => act.dragVolume(true),
        onpointerup: () => act.dragVolume(false),
        onchange: (e) => act.setVolume(e.target instanceof HTMLInputElement ? Number(e.target.value) : 0),
      }),
    ),
    errorFor(ui, 'player'),
    h(
      'div',
      { class: 'attribution' },
      spotifyLogo(),
      view.trackUri === null ? null : h('button', { type: 'button', class: 'link', onclick: () => act.openTrack() }, 'Open Spotify'),
    ),
  );
}

/**
 * Back, play/pause and next, for the big page (`np`) and the sidebar box (`mini`, D46). The keys
 * differ per player because patch() restores the focus by data-key.
 */
export function controlRow(view: Track, act: Actions, key: 'np' | 'mini'): HTMLElement {
  return h(
    'div',
    { class: 'controls' },
    control('previous', 'Previous song', view.can.previous, act, key),
    view.isPlaying ? control('pause', 'Pause', view.can.pause, act, key) : control('play', 'Play', view.can.resume, act, key),
    control('next', 'Next song', view.can.next, act, key),
  );
}

function control(action: 'previous' | 'next' | 'pause' | 'play', label: string, allowed: boolean, act: Actions, key: string): HTMLElement {
  return h('button', {
    type: 'button',
    class: `ctl ${action}`,
    'data-key': `${key}-${action === 'pause' ? 'play' : action}`, // play and pause swap in place, keeping the focus
    'aria-label': label,
    title: label,
    disabled: !allowed,
    onclick: () => act.control(action),
  });
}
