import { PROFILE_NAME_MAX } from '../../shared/limits.js';
import { h, inputValue, submit } from '../dom.js';
import { profileSummary, sortProfiles } from '../model.js';
import type { Actions, Ui } from '../ui.js';
import { errorFor, muted } from './common.js';
import { setupPanel } from './setup.js';

/** The profiles in the sidebar, and the form to create one. */
export function profileNav(ui: Ui, act: Actions): HTMLElement {
  const profiles = sortProfiles(ui.app.profiles);
  const open = ui.tab === 'profiles' ? ui.selectedId : null;
  return h(
    'nav',
    { class: 'profiles', 'aria-label': 'Profiles' },
    profiles.map((p) =>
      h(
        'button',
        { type: 'button', class: 'nav-item', 'aria-current': p.id === open ? 'page' : null, onclick: () => act.open(p.id) },
        h('span', { class: 'name' }, p.name, p.active ? null : h('span', { class: 'badge' }, 'inactive')),
        h('span', { class: 'caption' }, profileSummary(p)),
      ),
    ),
    h(
      'form',
      { class: 'row', onsubmit: submit(() => act.createProfile()) },
      h('input', {
        type: 'text',
        'data-key': 'new-name',
        'aria-label': 'New profile name',
        placeholder: 'New profile name',
        maxlength: PROFILE_NAME_MAX,
        value: ui.drafts.newName,
        oninput: (e) => act.draft('newName', inputValue(e)),
      }),
      h('button', { type: 'submit', class: 'primary' }, 'Create'),
    ),
    errorFor(ui, 'create'),
  );
}

/** The right pane when no profile is open: the first-run steps, or where to start. */
export function welcomePane(ui: Ui): HTMLElement {
  const empty = ui.app.profiles.length === 0;
  return h(
    'section',
    {},
    h('h1', {}, 'Profiles'),
    muted(empty ? 'Create a profile on the left.' : 'Choose a profile on the left, or create one.'),
    setupPanel(ui),
  );
}
