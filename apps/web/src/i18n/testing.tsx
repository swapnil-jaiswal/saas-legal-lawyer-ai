// Helpers for tests only: a screen in Hindi, and the English words that are left on it.
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { UiLangProvider } from './language';

export const renderHindi = (ui: ReactElement) =>
  render(ui, { wrapper: ({ children }) => <UiLangProvider value="hi">{children}</UiLangProvider> });

const READ_ALOUD = ['aria-label', 'aria-description', 'placeholder', 'title', 'alt'];

/**
 * Every text and every read-aloud attribute that still holds an English word. `data` names what may stay: the names,
 * titles and words the test itself put on the screen, and fixed signs such as [[PARTY_1]], A4, PDF, Word or Arzi.
 */
export const englishLeft = (root: Element, data: readonly (string | RegExp)[] = []): string[] => {
  const left: string[] = [];
  const look = (text: string | null): void => {
    let rest = text ?? '';
    for (const allowed of data) rest = typeof allowed === 'string' ? rest.split(allowed).join(' ') : rest.replace(allowed, ' ');
    if (/[A-Za-z]{2,}/.test(rest)) left.push((text ?? '').trim());
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) look(node.textContent);
  for (const element of [root, ...root.querySelectorAll('*')]) for (const name of READ_ALOUD) look(element.getAttribute(name));
  return left;
};
