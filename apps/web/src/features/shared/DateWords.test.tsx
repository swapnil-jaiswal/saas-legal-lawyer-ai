// Piece V3-DATES (screen half): the line of words under a date box. Fails today: the component does not exist.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { UiLangProvider } from '../../i18n/language';
import { DateWords, dateBoxDescribedBy, dateWordsId } from './DateWords';

const inLang = (lang: 'en' | 'hi', ui: ReactNode) =>
  render(<>{ui}</>, { wrapper: ({ children }: { children: ReactNode }) => <UiLangProvider value={lang}>{children}</UiLangProvider> });

// The ids an element points at with aria-describedby, in the order it names them.
const describedIds = (element: Element): string[] => (element.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '');

describe('DateWords', () => {
  it('writes a stored date in words in a line under the box, with its own id', () => {
    render(<input id="due" type="date" aria-describedby={dateBoxDescribedBy('due', '2026-10-13')} />);
    render(<DateWords id="due" value="2026-10-13" />);
    const line = screen.getByText('13 October 2026');
    expect(line).toHaveAttribute('id', 'due-words');
    expect(line.tagName).toBe('P');
  });

  it('reads in the interface language, and follows a change of it', () => {
    const { rerender } = inLang('hi', <DateWords id="due" value="2026-10-13" />);
    expect(screen.getByText('13 अक्टूबर 2026')).toBeInTheDocument();
    expect(screen.queryByText('13 October 2026')).toBeNull();
    rerender(<UiLangProvider value="en"><DateWords id="due" value="2026-10-13" /></UiLangProvider>);
    expect(screen.getByText('13 October 2026')).toBeInTheDocument();
  });

  it('writes no line for an empty box and none for a value that is not a real date', () => {
    const { container, rerender } = render(<DateWords id="due" value="" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DateWords id="due" value="2026-02-31" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DateWords id="due" value="31/12" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is text under the box, never a live region that speaks while typing', () => {
    const { container } = render(<DateWords id="due" value="2026-10-13" />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('log')).toBeNull();
    expect(container.querySelector('[aria-live]')).toBeNull();
    expect(container.querySelector('[aria-atomic]')).toBeNull();
    expect(container.querySelector('[aria-busy]')).toBeNull();
  });

  it('writes the line at least 14 px tall', () => {
    render(<DateWords id="due" value="2026-10-13" />);
    const size = Number.parseFloat(window.getComputedStyle(screen.getByText('13 October 2026')).fontSize);
    expect(size).toBeGreaterThanOrEqual(14);
  });

  it('gives every box its own line, with ids that are there and unique', () => {
    render(
      <>
        <DateWords id="due" value="2026-10-13" />
        <DateWords id="next" value="2027-01-05" />
      </>,
    );
    const ids = [dateWordsId('due'), dateWordsId('next')];
    for (const id of ids) expect(document.getElementById(id)).not.toBeNull();
    expect(new Set(ids).size).toBe(2);
    expect(screen.getByText('13 October 2026')).toHaveAttribute('id', ids[0]);
    expect(screen.getByText('5 January 2027')).toHaveAttribute('id', ids[1]);
  });

  it('names its line after the ids the box already points at, and only when there is a date', () => {
    expect(dateWordsId('due')).toBe('due-words');
    expect(dateBoxDescribedBy('due', '2026-10-13')).toBe('due-words');
    expect(dateBoxDescribedBy('due', '2026-10-13', 'due-message')).toBe('due-message due-words');
    expect(dateBoxDescribedBy('due', '', 'due-message')).toBe('due-message');
    expect(dateBoxDescribedBy('due', '2026-02-31')).toBeUndefined();
    expect(dateBoxDescribedBy('due', '', null, undefined)).toBeUndefined();
  });

  it('points a box at a line that is in the page, and at nothing when the box is empty', () => {
    render(
      <>
        <input id="filled" type="date" aria-describedby={dateBoxDescribedBy('filled', '2026-10-13')} />
        <DateWords id="filled" value="2026-10-13" />
        <input id="empty" type="date" aria-describedby={dateBoxDescribedBy('empty', '')} />
        <DateWords id="empty" value="" />
      </>,
    );
    const filled = describedIds(document.getElementById('filled')!);
    expect(filled).toEqual(['filled-words']);
    expect(document.getElementById('filled-words')).toHaveTextContent('13 October 2026');
    expect(document.getElementById('empty')!.hasAttribute('aria-describedby')).toBe(false);
  });
});
