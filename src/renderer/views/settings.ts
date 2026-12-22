import { GLASS_LEVELS, type GlassLevel } from '../../shared/ipc.js';
import { PROCESS_NAME_MAX } from '../../shared/limits.js';
import { h, inputValue, submit } from '../dom.js';
import { accountText, canSignIn, canSignOut, OTHER_ACCOUNT_NOTE, SETTING_FIELDS } from '../model.js';
import type { Actions, Ui } from '../ui.js';
import { errorFor, muted, nonNull } from './common.js';

/** The Spotify account, start with Windows, notifications, window glass, timings and the ignore list: one card each (D42). */
export function settingsPage(ui: Ui, act: Actions): HTMLElement {
  const card = (children: HTMLElement[]) => h('section', { class: 'card' }, ...children);
  return h(
    'section',
    { class: 'page' },
    h('h1', {}, 'Settings'),
    card(account(ui, act)),
    card(startup(ui, act)),
    card(notifications(ui, act)),
    card(glass(ui, act)),
    card(timings(ui, act)),
    card(ignoreList(ui, act)),
  );
}

function timings(ui: Ui, act: Actions): HTMLElement[] {
  const current = ui.app.settings;
  return [
    h('h2', {}, 'Timings'),
    h('p', { class: 'lede' }, 'How long playapp waits before it switches the music.'),
    h(
      'form',
      { class: 'fields', onsubmit: submit(() => act.saveSettings()) },
      SETTING_FIELDS.map((field) =>
        h(
          'div',
          { class: 'field' },
          h(
            'label',
            {},
            h('span', {}, field.label),
            h('input', {
              type: 'number',
              'data-key': `setting-${field.key}`,
              min: field.min,
              max: field.max,
              step: 1,
              value: ui.settingDrafts[field.key] ?? String(current[field.key]),
              oninput: (e) => act.draftSetting(field.key, inputValue(e)),
            }),
            h('span', { class: 'muted' }, `${field.unit}s (${field.min}–${field.max})`),
          ),
          h('p', { class: 'muted' }, field.help),
          ui.settingErrors[field.key] === undefined
            ? null
            : h('p', { class: 'error', role: 'alert' }, ui.settingErrors[field.key]),
        ),
      ),
      h('button', { type: 'submit', class: 'primary' }, 'Save timings'),
    ),
    ...nonNull(errorFor(ui, 'settings')),
  ];
}

function ignoreList(ui: Ui, act: Actions): HTMLElement[] {
  const { ignoredApps } = ui.app.settings;
  const { builtIn, explorerOverlays, ownProcess } = ui.app.neutral;
  return [
    h('h2', {}, 'Ignore list'),
    h('p', { class: 'lede' }, 'Focusing an ignored app never changes the music, and it never cancels a wait.'),
    ignoredApps.length === 0
      ? muted('Your ignore list is empty.')
      : h(
          'ul',
          { class: 'list' },
          ignoredApps.map((app) =>
            h(
              'li',
              {},
              h('span', {}, app),
              h('button', { type: 'button', 'aria-label': `Stop ignoring ${app}`, onclick: () => act.unignoreApp(app) }, 'Remove'),
            ),
          ),
        ),
    h(
      'form',
      { class: 'row', onsubmit: submit(() => act.ignoreApp()) },
      h('input', {
        type: 'text',
        'data-key': 'ignore-name',
        'aria-label': 'Program file name to ignore',
        placeholder: 'Program file, such as Discord.exe',
        maxlength: PROCESS_NAME_MAX,
        value: ui.drafts.ignoreName,
        oninput: (e) => act.draft('ignoreName', inputValue(e)),
      }),
      h('button', { type: 'submit' }, 'Ignore'),
    ),
    ...nonNull(errorFor(ui, 'ignored')),
    h('h3', {}, 'Always ignored'),
    muted('Windows shell windows and playapp itself. These are built in and can’t be changed.'),
    h(
      'ul',
      { class: 'list' },
      builtIn.map((app) => h('li', {}, h('span', {}, app))),
      h('li', {}, h('span', {}, `explorer.exe, only these windows: ${explorerOverlays.join(', ')}`)),
      h('li', {}, h('span', {}, `${ownProcess} (playapp itself)`)),
    ),
  ];
}

function startup(ui: Ui, act: Actions): HTMLElement[] {
  const { available, on } = ui.app.startup;
  return [
    h('h2', {}, 'Start with Windows'),
    h('p', { class: 'lede' }, 'So it’s ready before you open your first app.'),
    h(
      'label',
      { class: 'row' },
      h('input', {
        type: 'checkbox',
        checked: on,
        disabled: !available,
        onchange: (event: Event) => act.setStartup(event.target instanceof HTMLInputElement && event.target.checked),
      }),
      h('span', {}, 'Start playapp when I sign in to Windows'),
    ),
    ...(available ? [] : [muted('Only in the packaged app (npm run package).')]),
    ...nonNull(errorFor(ui, 'startup')),
  ];
}

function account(ui: Ui, act: Actions): HTMLElement[] {
  const view = ui.app.account;
  return [
    h('h2', {}, 'Spotify account'),
    h('p', { class: 'lede' }, 'The account playapp plays your playlists with.'),
    h(
      'div',
      { class: 'row' },
      h('span', {}, accountText(view)),
      canSignIn(view) ? h('button', { type: 'button', class: 'primary', onclick: () => act.signIn() }, 'Sign in to Spotify') : null,
      canSignOut(view) ? h('button', { type: 'button', onclick: () => act.signOut() }, 'Sign out') : null,
    ),
    ...(view.mode === 'spotify' ? [muted(OTHER_ACCOUNT_NOTE)] : []),
    ...nonNull(errorFor(ui, 'account')),
  ];
}

function notifications(ui: Ui, act: Actions): HTMLElement[] {
  return [
    h('h2', {}, 'Notifications'),
    h('p', { class: 'lede' }, 'playapp can tell you when it changes the music.'),
    h(
      'label',
      { class: 'row' },
      h('input', {
        type: 'checkbox',
        checked: ui.app.notifications,
        onchange: (event: Event) => act.setNotifications(event.target instanceof HTMLInputElement && event.target.checked),
      }),
      h('span', {}, 'Show a notification when playapp switches or pauses'),
    ),
    ...nonNull(errorFor(ui, 'notifications')),
  ];
}

const GLASS_NAMES: Record<GlassLevel, string> = { clear: 'Clear', balanced: 'Balanced', solid: 'Solid' };

function glass(ui: Ui, act: Actions): HTMLElement[] {
  return [
    h('h2', {}, 'Window glass'),
    h('p', { class: 'lede' }, 'How much of your desktop shows through playapp. Needs Windows 11 with Transparency effects on.'),
    h(
      'div',
      { class: 'chips', role: 'group', 'aria-label': 'Window glass' },
      GLASS_LEVELS.map((level) =>
        h(
          'button',
          { type: 'button', class: 'chip', 'aria-pressed': String(ui.app.glass === level), onclick: () => act.setGlass(level) },
          GLASS_NAMES[level],
        ),
      ),
    ),
    ...nonNull(errorFor(ui, 'glass')),
  ];
}
