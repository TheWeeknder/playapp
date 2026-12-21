export type Child = Node | string | null | false | undefined;
type Prop = string | number | boolean | null | undefined | ((event: Event) => void);

/**
 * Creates an element. Strings become text nodes, never HTML, so names typed by the user or
 * coming from Spotify can't inject markup. Props: `onclick`/`oninput`/`onsubmit`... add a
 * listener (no inline handlers, which the CSP blocks anyway), `value` sets the property,
 * `true` sets an empty attribute and `false`/null/undefined leave it out.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, Prop> = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === 'function') element.addEventListener(name.slice(2), value);
    else if (name === 'value' && element instanceof HTMLInputElement) element.value = String(value);
    else element.setAttribute(name, value === true ? '' : String(value));
  }
  for (const child of children.flat()) if (child !== null && child !== false && child !== undefined) element.append(child);
  return element;
}

/**
 * Replaces the content of `root`, keeping the focus and cursor in the input with the same
 * `data-key`, so a state push while typing doesn't interrupt the user.
 */
export function patch(root: HTMLElement, ...nodes: Child[]): void {
  const active = document.activeElement;
  const key = active instanceof HTMLElement ? active.dataset['key'] : undefined;
  const selection = active instanceof HTMLInputElement ? { start: active.selectionStart, end: active.selectionEnd } : null;
  root.replaceChildren(...nodes.filter((n): n is Node | string => n !== null && n !== false && n !== undefined));
  if (key === undefined) return;
  const next = root.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
  next?.focus();
  // Number inputs have no selection (null), and setSelectionRange throws on them.
  if (next instanceof HTMLInputElement && selection !== null && selection.start !== null) {
    next.setSelectionRange(selection.start, selection.end);
  }
}

export function inputValue(event: Event): string {
  return event.target instanceof HTMLInputElement ? event.target.value : '';
}

/** An onsubmit handler that stays on the page. */
export function submit(action: () => void): (event: Event) => void {
  return (event) => {
    event.preventDefault();
    action();
  };
}
