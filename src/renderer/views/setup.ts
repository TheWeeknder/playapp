import { h } from '../dom.js';
import { setupSteps, showSetup } from '../model.js';
import type { Ui } from '../ui.js';

/** First-run steps (D35) at the top of the Profiles tab, until a profile is active. */
export function setupPanel(ui: Ui): HTMLElement | null {
  const { account, profiles } = ui.app;
  if (!showSetup(profiles)) return null;
  return h(
    'div',
    { class: 'setup' },
    h('p', {}, 'Get started:'),
    h(
      'ol',
      {},
      setupSteps(account, profiles).map((step) =>
        h('li', { class: step.done ? 'done' : null }, h('span', { 'aria-hidden': 'true' }, step.done ? '✓ ' : '○ '), step.label),
      ),
    ),
  );
}
