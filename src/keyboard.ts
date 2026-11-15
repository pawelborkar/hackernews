import type { AppModel } from './model';
import { api } from './lib/api';
import { reducedMotion } from './lib/format';

export const HELP = [
  ['j / k', 'Next / previous item'],
  ['gg / G', 'First / last item'],
  ['{ / }', 'Previous / next top-level comment'],
  ['Enter', 'Open comments'],
  ['o', 'Open story link'],
  ['p', 'Jump to parent comment'],
  ['z', 'Fold / unfold comment'],
  ['Shift+U', 'Upvote'],
  ['Shift+S', 'Save'],
  ['Shift+X', 'Hide story'],
  ['u', 'Undo hide'],
  ['Shift+H', 'Back'],
  ['Shift+K', 'Forward'],
  [
    'g, then t n p c a s b u',
    'Top, new, past, comments, ask, show, saved, user profile',
  ],
  ['r', 'Refresh'],
  ['?', 'Show this help'],
  ['Esc', 'Clear selection or close'],
];
const current = () => document.querySelector<HTMLElement>('#app .vim-focused');
const items = () =>
  [...document.querySelectorAll<HTMLElement>('#app .focusable-item')].filter(
    (element) =>
      element.offsetParent &&
      !element.querySelector(':scope > .story-content.hidden'),
  );
export function focusItem(element: HTMLElement | null | undefined) {
  if (!element) return;
  current()?.classList.remove('vim-focused');
  element.classList.add('vim-focused');
  const topMargin = (document.querySelector('header')?.offsetHeight || 52) + 12;
  const rect = element.getBoundingClientRect();
  const fullyVisible = rect.top >= topMargin && rect.bottom <= innerHeight - 16;
  const atTop = rect.top >= topMargin && rect.top <= topMargin + 32;
  if (!fullyVisible && !atTop)
    scrollTo({
      top: Math.max(0, scrollY + rect.top - topMargin),
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  if (element.dataset.id && element.dataset.rank)
    api.prefetchThread(element.dataset.id);
}
export function installKeyboard(app: AppModel) {
  let pending: ReturnType<typeof setTimeout> | undefined;
  const sections: Record<string, string> = {
    t: 'top',
    n: 'new',
    p: 'past',
    c: 'comments',
    a: 'ask',
    s: 'show',
    b: 'saved',
    u: 'user',
  };
  const own = (element: HTMLElement | null, selector: string) =>
    element?.querySelector<HTMLElement>(
      element.matches('article') ? selector : ':scope > .chead ' + selector,
    );
  const card = (selector: string) =>
    document.querySelector<HTMLElement>('#thread-story-header ' + selector);
  const clearPending = () => {
    clearTimeout(pending);
    pending = undefined;
  };
  const handler = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing)
      return;
    const target =
      event.target instanceof HTMLElement ? event.target : document.body;
    if (
      /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
      target.isContentEditable
    )
      return;
    const key = event.key;
    if (key === 'Escape') {
      app.toggleHelp(false);
      current()?.classList.remove('vim-focused');
      clearPending();
      return;
    }
    if (key === '?') {
      event.preventDefault();
      app.toggleHelp();
      return;
    }
    if (app.help() || document.querySelector('dialog[open]')) return;
    const selected = current();
    if (key === 'Enter') {
      if (target.closest('a,button')) return;
      const id =
        selected?.dataset.storyId ||
        (selected?.dataset.rank ? selected.dataset.id : undefined);
      if (id) {
        event.preventDefault();
        app.go('#/item/' + id);
      }
      return;
    }
    if (key.length !== 1) return;
    if (pending) {
      clearPending();
      if (key === 'g') focusItem(items()[0]);
      else if (sections[key]) app.go('#/' + sections[key]);
      else return;
      event.preventDefault();
      return;
    }
    const list = items();
    const index = list.indexOf(selected!);
    const to = (position: number) =>
      focusItem(list[Math.max(0, Math.min(position, list.length - 1))]);
    const roots = list.filter((element) => 'root' in element.dataset);
    const root = selected?.closest<HTMLElement>('[data-root]');
    switch (key) {
      case 'j':
        to(index + 1);
        break;
      case 'k':
        to(index - 1);
        break;
      case 'g':
        pending = setTimeout(() => {
          pending = undefined;
        }, 900);
        break;
      case 'G':
        to(list.length - 1);
        break;
      case '}':
        focusItem(roots[roots.indexOf(root!) + 1]);
        break;
      case '{':
        focusItem(
          root && root !== selected ? root : roots[roots.indexOf(root!) - 1],
        );
        break;
      case 'o':
        selected?.querySelector<HTMLElement>('.story-link')?.click();
        break;
      case 'p':
        own(selected, '.parent-btn')?.click();
        break;
      case 'z':
        own(selected, '.toggle-indicator')?.click();
        break;
      case 'u':
        app.undoHide();
        break;
      case 'r':
        void app.refresh(true);
        break;
      case 'U':
        (
          own(selected, '.upvote-btn') ||
          (!selected ? card('.upvote-btn') : null)
        )?.click();
        break;
      case 'S':
        (
          own(selected, '.save-btn') || (!selected ? card('.save-btn') : null)
        )?.click();
        break;
      case 'X': {
        own(selected, '.hide-btn')?.click();
        const remaining = items();
        focusItem(
          remaining[Math.min(Math.max(index, 0), remaining.length - 1)],
        );
        break;
      }
      case 'H':
        app.goBack();
        break;
      case 'K':
        history.forward();
        break;
      default:
        return;
    }
    event.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
  };
  window.addEventListener('keydown', handler);
  window.addEventListener('hashchange', clearPending);
  return () => {
    clearPending();
    window.removeEventListener('keydown', handler);
    window.removeEventListener('hashchange', clearPending);
  };
}
