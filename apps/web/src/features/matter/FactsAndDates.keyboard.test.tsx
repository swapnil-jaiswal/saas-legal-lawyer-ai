// Confirm pressed from the keyboard: the button goes away, and the focus stays in the same row. Invented data only.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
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

describe('Confirm from the keyboard', () => {
  it.each([['Facts', 'Zorvan was transferred.'], ['List of dates', 'Transfer order']])('keeps the focus in the row of %s', async (list, words) => {
    render(<Harness />);
    const box = screen.getByRole('list', { name: list });
    within(box).getByRole('button', { name: 'Confirm' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(within(box).getByText('Confirmed')).toBeInTheDocument();
    expect(document.activeElement).toHaveValue(words);
  });
});
