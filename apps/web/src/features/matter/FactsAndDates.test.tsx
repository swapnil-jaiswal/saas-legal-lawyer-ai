// Expects export FactsAndDates: React component taking FactsAndDatesProps (apps/web/src/contract.ts) from './FactsAndDates'.
// Labels: a list named "Facts" and a list named "List of dates", one list item per row. A fact row has a text box
// "Fact", its quote as text, a button "Confirm" while proposed (the text "Confirmed" once confirmed) and a button
// "Delete". A date row has text boxes "Date as written" and "Event", a date field labelled "Date", "Confirm" while
// proposed and "Delete". Buttons "Add fact" and "Add date". Empty lists read "No facts yet" and "No dates yet".
// A contradiction marks a fact row when its sectionIds hold 'facts' and its paragraphIds hold the fact id, and a date
// row when they hold 'list_of_dates' and the entry id; the marker shows the contradiction message in that row.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { FactsAndDatesProps } from '../../contract';
import type { ChronologyEntry, Contradiction, Fact } from '@arzi/core/matter';

const modPath = './FactsAndDates';
const { FactsAndDates } = (await import(/* @vite-ignore */ modPath)) as { FactsAndDates: ComponentType<FactsAndDatesProps> };

const at = '2026-01-05T09:00:00.000Z';
const f1: Fact = { id: 'f1', text: 'Zorvan Quillfeather was transferred.', source: 'impugned_order', status: 'proposed',
  quote: 'the petitioner is hereby transferred', createdAt: at };
const f2: Fact = { id: 'f2', text: 'Mirel Tandakar signed the order.', source: 'bare_facts', status: 'confirmed', quote: 'signed by the officer', createdAt: at };
const c1: ChronologyEntry = { id: 'c1', date: '2025-04-10', dateText: '10 April 2025', event: 'Transfer order', factIds: ['f1'],
  annexureId: null, quote: 'dated 10.04.2025', status: 'proposed' };
const c2: ChronologyEntry = { id: 'c2', date: null, dateText: 'mid 2024', event: 'Representation made', factIds: [], annexureId: null, quote: null, status: 'confirmed' };

function setup(over: Partial<FactsAndDatesProps> = {}) {
  const props: FactsAndDatesProps = { facts: [f1, f2], chronology: [c1, c2], contradictions: [], onChange: vi.fn(), ...over };
  render(<FactsAndDates {...props} />);
  return props;
}
const factRows = () => within(screen.getByRole('list', { name: 'Facts' })).getAllByRole('listitem');
const dateRows = () => within(screen.getByRole('list', { name: 'List of dates' })).getAllByRole('listitem');

const idsOf = (element: Element): string[] =>
  (element.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '');

// The line of words a box points at, or null when it points at none.
const wordsUnder = (input: Element): string | null => {
  const lines = idsOf(input).map((id) => document.getElementById(id)).filter((line) => line?.id.endsWith('-words') === true);
  return lines.length === 0 ? null : lines.map((line) => line!.textContent).join(' ');
};

const idsAreThereAndUnique = (): void => {
  const ids = Array.from(document.querySelectorAll('[id]')).map((element) => element.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const input of Array.from(document.querySelectorAll('input'))) {
    for (const id of idsOf(input)) expect(document.getElementById(id), id).not.toBeNull();
  }
};

describe('FactsAndDates', () => {
  it('marks a carried fact or date as from the earlier paper while it is still proposed', () => {
    const carried = { carriedFrom: 'earlier_paper' as const };
    const props = setup({
      facts: [{ ...f1, ...carried }, { ...f2, ...carried }],
      chronology: [{ ...c1, ...carried }, { ...c2, ...carried }],
    });
    const factsList = within(screen.getByRole('list', { name: 'Facts' })).getAllByRole('listitem');
    expect(within(factsList[0]!).getByText('From the earlier paper')).toBeInTheDocument();
    expect(within(factsList[1]!).queryByText('From the earlier paper')).not.toBeInTheDocument();
    const datesList = within(screen.getByRole('list', { name: 'List of dates' })).getAllByRole('listitem');
    expect(within(datesList[0]!).getByText('From the earlier paper')).toBeInTheDocument();
    expect(within(datesList[1]!).queryByText('From the earlier paper')).not.toBeInTheDocument();
    // Confirming the carried fact removes the mark.
    fireEvent.click(within(factsList[0]!).getByRole('button', { name: 'Confirm' }));
    expect(props.onChange).toHaveBeenCalledWith({ facts: expect.arrayContaining([expect.objectContaining({ id: 'f1', status: 'confirmed' })]), chronology: expect.any(Array) });
  });

  it('shows each fact with its quote', () => {
    setup();
    expect(within(factRows()[0]!).getByText(/the petitioner is hereby transferred/)).toBeInTheDocument();
    expect(within(factRows()[1]!).getByText(/signed by the officer/)).toBeInTheDocument();
  });

  it('a proposed fact needs confirming and keeps its quote', async () => {
    const p = setup();
    expect(within(factRows()[1]!).queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
    await userEvent.click(within(factRows()[0]!).getByRole('button', { name: 'Confirm' }));
    expect(p.onChange).toHaveBeenCalledWith({ facts: [{ ...f1, status: 'confirmed' }, f2], chronology: expect.any(Array) });
  });

  it('editing a fact keeps its quote', () => {
    const p = setup();
    fireEvent.change(within(factRows()[0]!).getByRole('textbox', { name: 'Fact' }), { target: { value: 'Edited fact' } });
    expect(p.onChange).toHaveBeenCalledWith({ facts: [{ ...f1, text: 'Edited fact' }, f2] });
  });

  it('delete goes through onChange', async () => {
    const p = setup();
    await userEvent.click(within(dateRows()[0]!).getByRole('button', { name: 'Delete' }));
    expect(p.onChange).toHaveBeenCalledWith({ chronology: [c2] });
    await userEvent.click(within(factRows()[1]!).getByRole('button', { name: 'Delete' }));
    expect(p.onChange).toHaveBeenCalledWith({ facts: [f1] });
  });

  it('an undated entry accepts the date as written alone', () => {
    const p = setup();
    fireEvent.change(within(dateRows()[1]!).getByRole('textbox', { name: 'Date as written' }), { target: { value: 'late 2024' } });
    expect(p.onChange).toHaveBeenCalledWith({ chronology: [c1, { ...c2, dateText: 'late 2024', date: null }] });
  });

  it('confirms a proposed date entry', async () => {
    const p = setup();
    await userEvent.click(within(dateRows()[0]!).getByRole('button', { name: 'Confirm' }));
    expect(p.onChange).toHaveBeenCalledWith({ facts: [expect.objectContaining({ id: 'f1', status: 'confirmed' }), expect.objectContaining({ id: 'f2' })], chronology: [{ ...c1, status: 'confirmed' }, c2] });
  });

  it('marks the rows a contradiction names by section and paragraph id', () => {
    const k: Contradiction = { id: 'k1', kind: 'date_not_in_chronology', sectionIds: ['list_of_dates'], paragraphIds: ['c2'],
      message: 'Date differs from the synopsis' };
    const other: Contradiction = { id: 'k2', kind: 'para_ref_unknown', sectionIds: ['grounds'], paragraphIds: ['f1'],
      message: 'Unknown paragraph reference' };
    setup({ contradictions: [k, other] });
    expect(within(dateRows()[1]!).getByText('Date differs from the synopsis')).toBeInTheDocument();
    expect(within(dateRows()[0]!).queryByText('Date differs from the synopsis')).not.toBeInTheDocument();
    expect(within(factRows()[0]!).queryByText('Unknown paragraph reference')).not.toBeInTheDocument();
  });

  it('marks a fact row named by the facts section', () => {
    const k: Contradiction = { id: 'k3', kind: 'party_role_mismatch', sectionIds: ['facts'], paragraphIds: ['f2'], message: 'Role differs' };
    setup({ contradictions: [k] });
    expect(within(factRows()[1]!).getByText('Role differs')).toBeInTheDocument();
    expect(within(factRows()[0]!).queryByText('Role differs')).not.toBeInTheDocument();
  });

  it('shows an empty state', () => {
    setup({ facts: [], chronology: [] });
    expect(screen.getByText('No facts yet')).toBeInTheDocument();
    expect(screen.getByText(/Check what will be sent/)).toBeInTheDocument();
    expect(screen.getByText('No dates yet')).toBeInTheDocument();
  });

  it('writes the stored date in words under its own box, and no line when the row has none', () => {
    setup();
    // c1 is dated 2025-04-10 and c2 carries no date, only the words written by hand.
    expect(wordsUnder(within(dateRows()[0]!).getByLabelText('Date'))).toBe('10 April 2025');
    expect(wordsUnder(within(dateRows()[1]!).getByLabelText('Date'))).toBeNull();
    idsAreThereAndUnique();
  });

  it('counts the facts confirmed, above the list of facts', () => {
    setup();
    // f1 is proposed and f2 is confirmed.
    const line = screen.getByText('1 of 2 facts confirmed');
    const list = screen.getByRole('list', { name: 'Facts' });
    expect(line.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('counts a single fact in words, confirmed or not', () => {
    setup({ facts: [f1] });
    expect(screen.getByText('1 fact, not confirmed yet')).toBeInTheDocument();
    cleanup();
    setup({ facts: [f2] });
    expect(screen.getByText('1 fact, confirmed')).toBeInTheDocument();
  });

  it('says nothing of a count when there is no fact at all', () => {
    setup({ facts: [] });
    expect(screen.queryByText(/facts? confirmed|not confirmed yet/)).toBeNull();
  });

  it('leaves every Confirm plain, because several rows may be waiting for one', () => {
    setup({ facts: [f1, { ...f2, id: 'f3', status: 'proposed' }], chronology: [c1] });
    const confirms = screen.getAllByRole('button', { name: 'Confirm' });
    expect(confirms.length).toBeGreaterThan(1);
    for (const button of confirms) expect(button).not.toHaveClass('btn-primary');
  });

  it('warns beside the row when the date as written and the date chosen are different days', () => {
    setup({ chronology: [{ ...c1, date: '2025-04-12' }, c2] });
    expect(within(dateRows()[0]!).getByText('The date as written and the date chosen are different days.'))
      .toBeInTheDocument();
    expect(within(dateRows()[1]!).queryByText('The date as written and the date chosen are different days.'))
      .not.toBeInTheDocument();
  });

  it('shows no warning when the two name the same day, or when only one is filled, or the words name no whole date', () => {
    setup({ chronology: [c1, c2] });
    expect(screen.queryByText('The date as written and the date chosen are different days.')).not.toBeInTheDocument();
    cleanup();
    setup({ chronology: [{ ...c1, date: '2025-04-10', dateText: '10.04.2025' }, { ...c2, date: '2024-06-01' }] });
    expect(screen.queryByText('The date as written and the date chosen are different days.')).not.toBeInTheDocument();
    cleanup();
    setup({ chronology: [{ ...c1, date: '2024-06-01', dateText: 'late 2024' }] });
    expect(screen.queryByText('The date as written and the date chosen are different days.')).not.toBeInTheDocument();
  });
});
