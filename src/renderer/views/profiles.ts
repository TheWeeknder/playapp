import { PROFILE_NAME_MAX } from '../../shared/limits.js';
import { h, inputValue, submit } from '../dom.js';
import { profileSummary, sortProfiles } from '../model.js';
import type { Actions, Ui } from '../ui.js';
import { errorFor, muted } from './common.js';

/** All profiles, and the form to create one. */
export function profileList(ui: Ui, act: Actions): HTMLElement {
  const profiles = sortProfiles(ui.app.profiles);
  return h(
    'section',
    {},
    h('h2', {}, 'Profiles'),
    profiles.length === 0
      ? muted('No profiles yet. Create one below.')
      : h(
          'ul',
          { class: 'list' },
          profiles.map((p) =>
            h(
              'li',
              {},
              h('button', { type: 'button', class: 'link', onclick: () => act.open(p.id) }, p.name),
              h('span', { class: 'muted' }, profileSummary(p)),
              p.active ? null : h('span', { class: 'badge' }, 'inactive'),
            ),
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
      h('button', { type: 'submit', class: 'primary' }, 'Create profile'),
    ),
    errorFor(ui, 'create'),
  );
}
