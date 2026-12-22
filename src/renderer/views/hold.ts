import { clockTime, HOLD_CHOICES, HOLD_NAME, holdChoiceLabel, holdText, RELEASE_LABEL } from '../../shared/hold.js';
import { h } from '../dom.js';
import type { Actions, Ui } from '../ui.js';
import { errorFor } from './common.js';

/** "Keep current music" (D31) as its own card in the sidebar; accent-coloured while it's on (D42). */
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
