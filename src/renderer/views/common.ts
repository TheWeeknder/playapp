import { h } from '../dom.js';
import { monogram } from '../model.js';
import type { Scope, Ui } from '../ui.js';

/** The last error from the main process, if it belongs here. */
export function errorFor(ui: Ui, scope: Scope): HTMLElement | null {
  return ui.error?.scope === scope ? h('p', { class: 'error', role: 'alert' }, ui.error.message) : null;
}

export function muted(text: string): HTMLElement {
  return h('p', { class: 'muted' }, text);
}

/** For spreading an optional element into a list of children. */
export function nonNull<T>(value: T | null): T[] {
  return value === null ? [] : [value];
}

/** Three bars that move while music plays and stand still when it's paused (D42). Decoration only. */
export function equalizer(moving: boolean): HTMLElement {
  return h('span', { class: moving ? 'eq' : 'eq still', 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('i', {}));
}

/**
 * A cover, unaltered and uncropped (Spotify's design guidelines), or the profile's first letter
 * when there's none. `size`: the CSS class that sets its size and corners.
 */
export function art(dataUrl: string | null | undefined, size: 'thumb' | 'tile' | 'hero', name: string): HTMLElement {
  if (typeof dataUrl === 'string') return h('img', { class: `art ${size}`, src: dataUrl, alt: '' });
  const { letter, tone } = monogram(name);
  return h('span', { class: `art ${size} mono tone-${tone}`, 'aria-hidden': 'true' }, letter);
}

/** Spotify's full logo, credited next to its covers and songs (D41): unaltered, white on the dark window. */
export function spotifyLogo(): HTMLElement {
  return h('img', { class: 'spotify-logo', src: 'spotify-logo-white.svg', alt: 'Spotify' });
}
