// One button confirms every fact and date still open, after the rows are on the screen: it counts them, leaves out a
// row that is doubtful (a date the model proposed without a quote, or two dates that name different days) or in
// conflict (a contradiction marks it), names how many it left, and can be undone in one press.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { FactsAndDatesProps } from '../../contract';
import type { ChronologyEntry, Contradiction, Fact } from '@arzi/core/matter';

const modPath = './FactsAndDates';
const { FactsAndDates } = (await import(/* @vite-ignore */ modPath)) as { FactsAndDates: ComponentType<FactsAndDatesProps> };

const at = '2026-01-05T09:00:00.000Z';
const openFact: Fact = { id: 'f1', text: 'Zorvan Quillfeather was transferred.', source: 'impugned_order', status: 'proposed',
  quote: 'the petitioner is hereby transferred', createdAt: at };
const openFact2: Fact = { id: 'f2', text: 'The notice was served in May.', source: 'bare_facts', status: 'proposed',
  quote: 'served in May', createdAt: at };
const doneFact: Fact = { id: 'f3', text: 'An earlier confirmed fact.', source: 'bare_facts', status: 'confirmed',
  quote: null, createdAt: at };
const openDate: ChronologyEntry = { id: 'c1', date: '2025-04-10', dateText: '10 April 2025', event: 'Transfer order',
  factIds: [], annexureId: null, quote: 'dated 10.04.2025', status: 'proposed' };
const doubtDate: ChronologyEntry = { id: 'c2', date: '2025-05-01', dateText: '1 May 2025', event: 'A guess from the model',
  factIds: [], annexureId: null, quote: null, status: 'proposed', proposedBy: 'model' };
const conflict: Contradiction = { id: 'k1', sectionIds: ['facts'], paragraphIds: ['f2'], kind: 'date_not_in_chronology',
  message: '12 April 2021 is not in the List of dates.' };

function setup(over: Partial<FactsAndDatesProps> = {}) {
  const props: FactsAndDatesProps = { facts: [openFact, openFact2, doneFact], chronology: [openDate, doubtDate],
    contradictions: [], onChange: vi.fn(), ...over };
  render(<FactsAndDates {...props} />);
  return props;
}

describe('FactsAndDates: confirm all', () => {
  it('counts the open rows it will confirm and names how many it leaves', () => {
    setup({ contradictions: [conflict] });
    expect(screen.getByRole('button', { name: 'Confirm all 2' })).toBeInTheDocument();
    expect(screen.getByText('2 left out: doubtful or in conflict')).toBeInTheDocument();
  });

  it('confirms every open row it may, leaving the doubtful and the marked ones alone', () => {
    const props = setup({ contradictions: [conflict] });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm all 2' }));
    const call = (props.onChange as unknown as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0] as
      { facts: Fact[]; chronology: ChronologyEntry[] };
    expect(call.facts.map((f) => [f.id, f.status])).toEqual([['f1', 'confirmed'], ['f2', 'proposed'], ['f3', 'confirmed']]);
    expect(call.chronology.map((c) => [c.id, c.status])).toEqual([['c1', 'confirmed'], ['c2', 'proposed']]);
  });

  it('can be undone in one press', () => {
    const props = setup({ contradictions: [conflict] });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm all 2' }));
    // The rows come back confirmed on the next render, as the workspace hands them back.
    const sent = (props.onChange as unknown as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0] as
      { facts: Fact[]; chronology: ChronologyEntry[] };
    render(<FactsAndDates {...props} facts={sent.facts} chronology={sent.chronology} contradictions={[conflict]} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[0]!);
    const undo = (props.onChange as unknown as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0] as
      { facts: Fact[]; chronology: ChronologyEntry[] };
    expect(undo.facts.map((f) => [f.id, f.status])).toEqual([['f1', 'proposed'], ['f2', 'proposed'], ['f3', 'confirmed']]);
    expect(undo.chronology.map((c) => [c.id, c.status])).toEqual([['c1', 'proposed'], ['c2', 'proposed']]);
  });
});
