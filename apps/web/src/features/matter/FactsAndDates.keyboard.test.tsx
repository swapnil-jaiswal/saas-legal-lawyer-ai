// Confirm pressed from the keyboard: the button goes away, and the focus stays in the same row. Invented data only.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChronologyEntry, Fact } from '@arzi/core/matter';
import { FactsAndDates } from './FactsAndDates';

const fact: Fact = { id: 'f1', text: 'Zorvan was transferred.', source: 'bare_facts', status: 'proposed', quote: null, createdAt: '2026-01-05T09:00:00.000Z' };
const date: ChronologyEntry = { id: 'c1', date: '2025-04-10', dateText: '10 April 2025', event: 'Transfer order', factIds: [],
  annexureId: null, quote: 'x', status: 'proposed' };
const Harness = () => {
  const [held, setHeld] = useState({ facts: [fact], chronology: [date] });
  return <FactsAndDates facts={held.facts} chronology={held.chronology} contradictions={[]}
    onChange={(patch) => setHeld((now) => ({ ...now, ...patch }))} />;
};

afterEach(() => { vi.restoreAllMocks(); });

describe('Confirm from the keyboard', () => {
  it.each([['Facts', 'Zorvan was transferred.'], ['List of dates', 'Transfer order']])('keeps the focus on the row of %s, and an Enter held too long changes no word', async (list, words) => {
    render(<Harness />);
    const box = screen.getByRole('list', { name: list });
    within(box).getByRole('button', { name: 'Confirm' }).focus();
    const row = within(box).getByRole('listitem');
    await userEvent.keyboard('{Enter>4/}');
    expect(within(box).getByText('Confirmed')).toBeInTheDocument();
    expect(document.activeElement).toBe(row);
    expect(within(box).getByDisplayValue(words)).toBeInTheDocument();
  });
  // jsdom calls every focus a keyboard focus, so the answer of the browser is given here.
  const asBrowser = (focusVisible: () => boolean): void => {
    const real = HTMLButtonElement.prototype.matches;
    vi.spyOn(HTMLButtonElement.prototype, 'matches').mockImplementation(function matches(this: Element, selector: string) {
      return selector === ':focus-visible' ? focusVisible() : real.call(this, selector);
    });
  };
  it.each([
    ['a tap or a click', () => false],
    ['a browser that does not know the selector', () => { throw new SyntaxError('unknown selector'); }],
  ])('confirms and leaves the focus alone after %s', async (_name, focusVisible) => {
    asBrowser(focusVisible);
    render(<Harness />);
    const box = screen.getByRole('list', { name: 'Facts' });
    const row = within(box).getByRole('listitem');
    await userEvent.click(within(box).getByRole('button', { name: 'Confirm' }));
    expect(within(box).getByText('Confirmed')).toBeInTheDocument();
    expect(document.activeElement).not.toBe(row);
  });
});
