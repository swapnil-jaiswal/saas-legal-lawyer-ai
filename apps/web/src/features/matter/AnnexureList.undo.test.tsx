// Remove on an annexure has the same Undo as Delete on a fact. Invented data.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Annexure } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';
import { highestNumber, numberAnnexures } from '@arzi/core/annexures';
import type { AnnexureReference } from '@arzi/core/annexures';
import { UiLangProvider } from '../../i18n/language';
import { AnnexureList } from './AnnexureList';

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const labelOf = (n: number): string => `Exhibit Q-${n}`;
const row = (n: number): Annexure => ({ id: `a${n}`, label: labelOf(n), description: `Made-up paper ${n}`, date: '2025-03-01',
  attached: true, scanned: true, impugned: true, application: 'stay_application' } as Annexure);
let held: Annexure[] = [];
// Holds the list as the workspace does, with the highest number ever used.
const Harness = ({ start }: { start: Annexure[] }) => {
  const [state, setState] = useState({ list: start, used: highestNumber(start, labelOf) });
  held = state.list;
  return <AnnexureList annexures={state.list} used={state.used} template={template}
    onChange={(next, again) => setState((old) => {
      const list = numberAnnexures(next, [], labelOf, old.used).annexures;
      return { list, used: again === true ? highestNumber(list, labelOf) : Math.max(old.used, highestNumber(list, labelOf)) };
    })} />;
};
const removes = (): HTMLElement[] => screen.getAllByRole('button', { name: 'Remove' });
const undo = () => screen.queryByRole('button', { name: 'Undo delete' });
const START = [row(1), row(2), row(3)];

describe('Undo of a removed annexure', () => {
  it('puts back the number, the place, the words and every link', async () => {
    render(<Harness start={START} />);
    expect(undo()).toBeNull();
    await userEvent.click(removes()[1]!);
    expect(screen.getByRole('status')).toHaveTextContent('The annexure was removed.');
    await userEvent.click(undo()!);
    expect(held).toEqual(START);
    expect(undo()).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps what was edited, added and moved in between', async () => {
    render(<Harness start={START} />);
    await userEvent.click(removes()[1]!);
    await userEvent.type(screen.getByDisplayValue('Made-up paper 1'), ' new');
    await userEvent.click(screen.getByRole('button', { name: 'Add annexure' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Move up' })[1]!);
    await userEvent.click(undo()!);
    expect(held.map((a) => a.label)).toEqual(['Exhibit Q-3', 'Exhibit Q-1', 'Exhibit Q-2', 'Exhibit Q-4']);
    expect(held[1]!.description).toBe('Made-up paper 1 new');
    expect(held[2]).toEqual(START[1]);
  });

  it('brings back the only annexure', async () => {
    render(<Harness start={[row(1)]} />);
    await userEvent.click(removes()[0]!);
    expect(screen.getByText('No annexures yet')).toBeInTheDocument();
    await userEvent.click(undo()!);
    expect(held).toEqual([row(1)]);
  });

  it('is offered for the annexure removed last, and not after Number again', async () => {
    render(<Harness start={START} />);
    await userEvent.click(removes()[0]!);
    await userEvent.click(removes()[0]!);
    await userEvent.click(undo()!);
    expect(held.map((a) => a.id)).toEqual(['a2', 'a3']);
    await userEvent.click(removes()[0]!);
    const again = screen.getByRole('button', { name: 'Number again in this order' });
    await userEvent.click(again);
    await userEvent.click(again);
    // The removed number now belongs to another paper, so it cannot come back as it was.
    expect(undo()).toBeNull();
  });

  it('takes the keyboard to the note, then to the row that came back', async () => {
    render(<Harness start={START} />);
    removes()[1]!.focus();
    await userEvent.keyboard('{Enter>4/}');
    expect(held).toHaveLength(2);
    expect(screen.getByRole('status').closest('li')).toHaveFocus();
    await userEvent.tab();
    expect(undo()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByDisplayValue('Made-up paper 2').closest('li')).toHaveFocus();
  });

  it('is withdrawn when the list numbered on another device gives the number to another paper', async () => {
    const references = [{ label: labelOf(2), place: 'facts', sectionId: null, paragraphId: null }] as unknown as AnnexureReference[];
    let list = START;
    const onChange = (next: Annexure[]): void => { list = next; };
    const view = (annexures: Annexure[]) => (
      <AnnexureList annexures={annexures} used={3} template={template} references={references} onChange={onChange} />);
    const { rerender } = render(view(list));
    await userEvent.click(removes()[1]!);
    rerender(view(list));
    expect(undo()).not.toBeNull();
    // The same number, also when the other device wrote it another way.
    rerender(view([row(1), { ...row(3), label: 'EXHIBIT Q-२' }]));
    expect(undo()).toBeNull();
    rerender(view([row(1), { ...row(3), label: labelOf(2) }]));
    expect(undo()).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('speaks Hindi', async () => {
    render(<UiLangProvider value="hi"><Harness start={[row(1)]} /></UiLangProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'हटाएँ' }));
    expect(within(screen.getByRole('status')).getByText('अनुलग्नक हटा दिया गया।')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'हटाना वापस लें' })).toBeInTheDocument();
  });
});
