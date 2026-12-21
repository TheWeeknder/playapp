import { clockTime, HOLD_CHOICES, HOLD_NAME, holdChoiceLabel, holdText, RELEASE_LABEL } from '../../shared/hold.js';
import { h } from '../dom.js';
import type { Actions, Ui } from '../ui.js';
import { errorFor, muted } from './common.js';

/** "Keep current music" (D31), in the header so it's there on every tab. */
export function holdBar(ui: Ui, act: Actions): HTMLElement {
  const text = holdText(ui.app.hold, clockTime);
  if (text !== null) {
    return h(
      'div',
      { class: 'hold on' },
      h(
        'div',
        { class: 'row' },
        h('span', { role: 'status' }, `${text}.`),
        h('button', { type: 'button', onclick: () => act.releaseHold() }, RELEASE_LABEL),
      ),
      errorFor(ui, 'hold'),
    );
  }
  return h(
    'div',
    { class: 'hold' },
    h(
      'div',
      { class: 'row' },
      h('span', {}, `${HOLD_NAME}:`),
      HOLD_CHOICES.map((minutes) =>
        h('button', { type: 'button', onclick: () => act.startHold(minutes) }, holdChoiceLabel(minutes)),
      ),
    ),
    muted("playapp won't switch playlists while this is on."),
    errorFor(ui, 'hold'),
  );
}
