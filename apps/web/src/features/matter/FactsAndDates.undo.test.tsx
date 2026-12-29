// A deleted fact or date can be brought back with one press, in its place and as it was. Invented data only.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChronologyEntry, Fact } from '@arzi/core/matter';
import { FactsAndDates } from './FactsAndDates';

const fact = (n: number): Fact => ({ id: `f${n}`, text: `Made-up fact ${n}`, source: 'advocate', status: 'confirmed', quote: `q${n}`,
  createdAt: '2026-01-05T09:00:00.000Z' });
const date = (n: number): ChronologyEntry => ({ id: `c${n}`, date: `2025-04-0${n}`, dateText: `${n} April 2025`, event: `Made-up event ${n}`,
  factIds: ['f1'], annexureId: null, quote: null, status: 'confirmed' });
const START = { facts: [fact(1), fact(2), fact(3)], chronology: [date(1), date(2), date(3)] };
let held = START;
let drop: (id: string) => void = () => undefined;
const Harness = () => {
  const [now, setNow] = useState(START);
  held = now;
  drop = (id) => setNow((before) => ({ ...before, facts: before.facts.filter((one) => one.id !== id) }));
  return <FactsAndDates facts={now.facts} chronology={now.chronology} contradictions={[]}
    onChange={(patch) => setNow((before) => ({ ...before, ...patch }))} />;
};
const list = (name: string) => screen.getByRole('list', { name });
const remove = (name: string, at: number): HTMLElement => within(list(name)).getAllByRole('button', { name: 'Delete' })[at]!;
const undo = () => screen.getByRole('button', { name: 'Undo delete' });

describe('Undo delete in facts and dates', () => {
  it.each([['Facts', 0], ['Facts', 1], ['Facts', 2], ['List of dates', 0], ['List of dates', 1], ['List of dates', 2]] as const)(
    'brings back row %s %i in its place, as it was', async (name, at) => {
      render(<Harness />);
      await userEvent.click(remove(name, at));
      expect(within(list(name)).getAllByRole('button', { name: 'Delete' })).toHaveLength(2);
      expect(within(list(name)).getByRole('status')).toHaveTextContent('was deleted.');
      await userEvent.click(undo());
      expect(held).toEqual(START);
      expect(screen.queryByRole('button', { name: 'Undo delete' })).toBeNull();
    });

  it('keeps what was typed after the delete, and offers the last deleted row only', async () => {
    render(<Harness />);
    await userEvent.click(remove('Facts', 0));
    await userEvent.type(screen.getByDisplayValue('Made-up fact 3'), ' more');
    await userEvent.click(remove('List of dates', 2));
    await userEvent.click(undo());
    expect(held.facts.map((one) => one.text)).toEqual(['Made-up fact 2', 'Made-up fact 3 more']);
    expect(held.chronology).toEqual(START.chronology);
  });

  it('brings back the only row, and a held Enter deletes one row and undoes nothing', async () => {
    render(<Harness />);
    remove('Facts', 0).focus();
    await userEvent.keyboard('{Enter>4/}');
    expect(held.facts.map((one) => one.id)).toEqual(['f2', 'f3']);
    await userEvent.tab();
    expect(undo()).toHaveFocus();
    await userEvent.click(remove('Facts', 0));
    await userEvent.click(remove('Facts', 0));
    expect(held.facts).toEqual([]);
    await userEvent.click(undo());
    expect(held.facts.map((one) => one.id)).toEqual(['f3']);
  });

  it.each(['Facts', 'List of dates'])('gives the keyboard to the row that came back in %s, not to a button', async (name) => {
    render(<Harness />);
    remove(name, 1).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    await userEvent.keyboard('{Enter>4/}');
    expect(held).toEqual(START);
    expect(within(list(name)).getAllByRole('listitem')[1]).toHaveFocus();
  });

  it('puts the row back under its old neighbour when a row above it has gone in the meantime', async () => {
    render(<Harness />);
    await userEvent.click(remove('Facts', 2));
    act(() => { drop('f1'); });
    await userEvent.click(undo());
    expect(held.facts.map((one) => one.id)).toEqual(['f2', 'f3']);
  });

  it('does not print a row twice when a reading added the same words again before Undo', async () => {
    let rows: typeof START = START;
    const Reread = ({ extra }: { extra: boolean }) => {
      const [now, setNow] = useState(START);
      const shown = extra ? { ...now, chronology: [...now.chronology,
        { ...date(2), id: 'c9', status: 'proposed' as const }] } : now;
      rows = shown;
      return <FactsAndDates facts={shown.facts} chronology={shown.chronology} contradictions={[]}
        onChange={(patch) => setNow({ ...shown, ...patch })} />;
    };
    const view = render(<Reread extra={false} />);
    await userEvent.click(remove('List of dates', 1));
    view.rerender(<Reread extra />);
    await userEvent.click(undo());
    view.rerender(<Reread extra={false} />);
    expect(rows.chronology).toEqual(START.chronology);
  });
});
