import {
  clockTime,
  HOLD_CHOICES,
  HOLD_NAME,
  holdChoiceLabel,
  holdText,
  PAUSE_NAME,
  pauseText,
  RELEASE_LABEL,
  RESUME_LABEL,
} from '../../shared/hold.js';
import { h } from '../dom.js';
import type { Actions, Ui } from '../ui.js';
import { errorFor } from './common.js';

/**
 * "Keep current music" (D31) as its own card in the sidebar; accent-coloured while it's on (D42).
 * While switching is paused ("Paused by you"), the card shows that pause and Resume switching (D50).
 */
export function holdCard(ui: Ui, act: Actions): HTMLElement {
  const text = holdText(ui.app.hold, clockTime);
  if (text !== null) {
    return h(
      'section',
      { class: 'hold on', 'aria-label': HOLD_NAME },
      h('h2', {}, HOLD_NAME),
      h('p', { role: 'status' }, text),
      h('button', { type: 'button', class: 'primary', onclick: () => act.releaseHold() }, RELEASE_LABEL),
      errorFor(ui, 'hold'),
    );
  }
  if (ui.app.pausedUntil !== null) {
    // "Paused by you" (D50): the same amber card, with a way to switch again now.
    return h(
      'section',
      { class: 'hold on', 'aria-label': PAUSE_NAME },
      h('h2', {}, PAUSE_NAME),
      h('p', { role: 'status' }, pauseText(ui.app.pausedUntil, clockTime)),
      h('button', { type: 'button', class: 'primary', onclick: () => act.releaseHold() }, RESUME_LABEL),
      errorFor(ui, 'hold'),
    );
  }
  return h(
    'section',
    { class: 'hold', 'aria-label': HOLD_NAME },
    h('h2', {}, HOLD_NAME),
    h('p', { class: 'caption' }, "playapp won't switch playlists while this is on."),
    h(
      'div',
      { class: 'chips' },
      HOLD_CHOICES.map((minutes) => h('button', { type: 'button', class: 'chip', onclick: () => act.startHold(minutes) }, holdChoiceLabel(minutes))),
    ),
    errorFor(ui, 'hold'),
  );
}
