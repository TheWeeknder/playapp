import { h } from '../dom.js';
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
