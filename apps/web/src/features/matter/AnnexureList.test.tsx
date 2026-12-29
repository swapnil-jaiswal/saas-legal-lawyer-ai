// Expects export AnnexureList: React component taking AnnexureListProps (apps/web/src/contract.ts) from './AnnexureList'.
// Labels: one list item per annexure showing its label as text (no label text box), a text box "Description", a date
// field labelled "Date", checkboxes "Attached" and "Scanned", buttons "Move up", "Move down", "Remove"; below the
// list a button "Add annexure". New and moved annexures get labels from template.annexure (pattern and style),
// never from a format written in the component.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { AnnexureListProps } from '../../contract';
import type { Annexure } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';
import type { AnnexureReference } from '@arzi/core/annexures';

const modPath = './AnnexureList';
const { AnnexureList } = (await import(/* @vite-ignore */ modPath)) as { AnnexureList: ComponentType<AnnexureListProps & { references?: readonly AnnexureReference[]; filingOrder?: boolean }> };

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const a1: Annexure = { id: 'a1', label: 'Exhibit Q-1', description: 'Notice to Zorvan Quillfeather', date: '2025-03-01', attached: true, scanned: false };
const a2: Annexure = { id: 'a2', label: 'Exhibit Q-2', description: 'Reply of Mirel Tandakar', date: null, attached: false, scanned: false };

function setup(annexures: Annexure[] = [a1, a2], references: AnnexureReference[] = []) {
  const onChange = vi.fn<(a: Annexure[]) => void>();
  render(<AnnexureList annexures={annexures} onChange={onChange} template={template} references={references} />);
  return { onChange, last: () => onChange.mock.calls.at(-1)![0] };
}
// A place is shown to the advocate in plain words, so the test reads one back exactly as the workspace passes it on.
const named = (label: string, paragraphId: string, place: string, sectionId: AnnexureReference['sectionId'] = 'facts'): AnnexureReference =>
  ({ label, place, sectionId, paragraphId });
const bothNames = [named('Exhibit Q-1', 'f1', 'Facts, paragraph 1'), named('Exhibit Q-2', 'f2', 'Grounds, paragraph 3')];
const items = () => screen.getAllByRole('listitem');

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

describe('AnnexureList', () => {
  it('shows labels as code assigned them, not as an editable field', () => {
    setup();
    expect(within(items()[0]!).getByText('Exhibit Q-1')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /label/i })).not.toBeInTheDocument();
  });

  it('labels a new annexure with the template pattern', async () => {
    const { last } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Add annexure' }));
    expect(last()).toHaveLength(3);
    expect(last()[2]!.label).toBe('Exhibit Q-3');
  });

  it('keeps every number after a move, also when no text was found that names one', async () => {
    const { last } = setup();
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Move down' }));
    expect(last().map((a) => a.id)).toEqual(['a2', 'a1']);
    expect(last().map((a) => a.label)).toEqual(['Exhibit Q-2', 'Exhibit Q-1']);
  });

  it('asks the advocate to read the draft first when no text was found that names an annexure', async () => {
    const { onChange, last } = setup([a2, a1]);
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('No text was found that names an annexure. Read the draft for one yourself first.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(last().map((a) => [a.id, a.label])).toEqual([['a2', 'Exhibit Q-1'], ['a1', 'Exhibit Q-2']]);
  });

  it('reports description and attached through onChange', async () => {
    const { last } = setup();
    fireEvent.change(within(items()[1]!).getByRole('textbox', { name: 'Description' }), { target: { value: 'Reply dated later' } });
    expect(last()[1]!.description).toBe('Reply dated later');
    await userEvent.click(within(items()[1]!).getByRole('checkbox', { name: 'Attached' }));
    expect(last()[1]!.attached).toBe(true);
  });

  it('writes the date of an annexure in words under its own box, and no line when it has none', () => {
    setup();
    const dated = within(items()[0]!).getByLabelText('Date');
    const undated = within(items()[1]!).getByLabelText('Date');
    // a1 is dated 2025-03-01 and a2 carries no date.
    expect(wordsUnder(dated)).toBe('1 March 2025');
    expect(wordsUnder(undated)).toBeNull();
    idsAreThereAndUnique();
  });

  it('removes an annexure', async () => {
    const { last } = setup();
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Remove' }));
    expect(last().map((a) => a.id)).toEqual(['a2']);
  });

  it('keeps the number a text refers to when a row moves', async () => {
    const { last } = setup([a1, a2], bothNames);
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Move down' }));
    expect(last().map((a) => a.id)).toEqual(['a2', 'a1']);
    // The order and the index change; the numbers do not, so the body still points at the same documents.
    expect(last().map((a) => a.label)).toEqual(['Exhibit Q-2', 'Exhibit Q-1']);
  });

  it('says that the numbers stay when a text refers to them, and says nothing otherwise', () => {
    setup([a1, a2], bothNames);
    expect(screen.getByText('The numbers stay as they are, because the text refers to them.')).toBeInTheDocument();
    cleanup();
    setup();
    expect(screen.queryByText('The numbers stay as they are, because the text refers to them.')).not.toBeInTheDocument();
  });

  it('numbers a new annexure past a number a text already names', async () => {
    const { last } = setup([a1], [named('Exhibit Q-1', 'f1', 'Facts, paragraph 1'), named('Exhibit Q-5', 'f2', 'Facts, paragraph 2')]);
    await userEvent.click(screen.getByRole('button', { name: 'Add annexure' }));
    expect(last()).toHaveLength(2);
    expect(last()[1]!.label).toBe('Exhibit Q-6');
  });

  it('leaves a gap when an annexure is removed and a text refers to the labels', async () => {
    const a3: Annexure = { ...a2, id: 'a3', label: 'Exhibit Q-3' };
    const { last } = setup([a1, a2, a3], [named('Exhibit Q-1', 'f1', 'Facts, paragraph 1')]);
    await userEvent.click(within(items()[1]!).getByRole('button', { name: 'Remove' }));
    expect(last().map((a) => a.label)).toEqual(['Exhibit Q-1', 'Exhibit Q-3']);
  });

  it('numbers again only on a second press, and names the sentences to correct first', async () => {
    // The receipt sits above the order with the numbers the text already names.
    const receipt: Annexure = { ...a1, id: 'r1', label: 'Exhibit Q-2', description: 'Receipt' };
    const order: Annexure = { ...a2, id: 'o1', label: 'Exhibit Q-1', description: 'Order' };
    const { onChange, last } = setup([receipt, order], bothNames);
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Correct those sentences yourself first/)).toBeInTheDocument();
    expect(screen.getByText('Exhibit Q-1 is named in Facts, paragraph 1')).toBeInTheDocument();
    expect(screen.getByText('Exhibit Q-2 is named in Grounds, paragraph 3')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(last().map((a) => [a.id, a.label])).toEqual([['r1', 'Exhibit Q-1'], ['o1', 'Exhibit Q-2']]);
    // Every place whose number now belongs to another annexure is marked to be checked.
    expect(screen.getByText(/These places must be checked/)).toBeInTheDocument();
    expect(screen.getByText('Exhibit Q-1 is named in Facts, paragraph 1')).toBeInTheDocument();
  });

  it('offers no second numbering while the labels already follow the order', () => {
    setup([a1, a2], bothNames);
    expect(screen.queryByRole('button', { name: 'Number again in this order' })).not.toBeInTheDocument();
  });

  it('keeps the numbers through a move up, then a second move from what the workspace stored', async () => {
    // As the workspace does it: the list is controlled, so the moved list comes back as the props.
    const a3: Annexure = { ...a2, id: 'a3', label: 'Exhibit Q-3' };
    const references = [named('Exhibit Q-1', 'f1', 'Facts, paragraph 1'), named('Exhibit Q-3', 'f3', 'Facts, paragraph 3')];
    const onChange = vi.fn<(a: Annexure[]) => void>();
    const view = render(<AnnexureList annexures={[a1, a2, a3]} onChange={onChange} template={template} references={references} />);
    await userEvent.click(within(items()[2]!).getByRole('button', { name: 'Move up' }));
    const once = onChange.mock.calls.at(-1)![0];
    expect(once.map((a) => [a.id, a.label])).toEqual([['a1', 'Exhibit Q-1'], ['a3', 'Exhibit Q-3'], ['a2', 'Exhibit Q-2']]);
    view.rerender(<AnnexureList annexures={once} onChange={onChange} template={template} references={references} />);
    await userEvent.click(within(items()[1]!).getByRole('button', { name: 'Move up' }));
    expect(onChange.mock.calls.at(-1)![0].map((a) => [a.id, a.label]))
      .toEqual([['a3', 'Exhibit Q-3'], ['a1', 'Exhibit Q-1'], ['a2', 'Exhibit Q-2']]);
  });

  it('numbers the first annexure in list order while no text refers to a label', async () => {
    const { last } = setup([], []);
    await userEvent.click(screen.getByRole('button', { name: 'Add annexure' }));
    expect(last().map((a) => a.label)).toEqual(['Exhibit Q-1']);
    expect(screen.queryByRole('button', { name: 'Number again in this order' })).not.toBeInTheDocument();
  });

  it('names a place of the list of dates in plain words, never in a section id', async () => {
    const receipt: Annexure = { ...a1, id: 'r1', label: 'Exhibit Q-2' };
    const order: Annexure = { ...a2, id: 'o1', label: 'Exhibit Q-1' };
    const references = [named('Exhibit Q-1', 'd2', 'List of dates, row 2', 'list_of_dates'),
      named('Exhibit Q-2', 'd2', 'List of dates, row 2', 'list_of_dates')];
    setup([receipt, order], references);
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(screen.getByText('Exhibit Q-1 is named in List of dates, row 2')).toBeInTheDocument();
    expect(screen.queryByText(/list_of_dates|section facts/)).not.toBeInTheDocument();
  });

  it('says plainly when the Word index and the joined PDF follow a saved filing order', () => {
    render(<AnnexureList annexures={[a1, a2]} onChange={vi.fn()} template={template} filingOrder />);
    expect(screen.getByText('The Word index and the joined PDF follow the filing order saved in the PDF panel, not the order shown here.')).toBeInTheDocument();
    cleanup();
    setup();
    expect(screen.queryByText(/filing order saved in the PDF panel/)).not.toBeInTheDocument();
  });

  it('marks nothing to check until the second press', async () => {
    const receipt: Annexure = { ...a1, id: 'r1', label: 'Exhibit Q-2' };
    const order: Annexure = { ...a2, id: 'o1', label: 'Exhibit Q-1' };
    setup([receipt, order], bothNames);
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(screen.queryByText(/These places must be checked/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(screen.getByText(/These places must be checked/)).toBeInTheDocument();
  });
});

describe('a text that speaks of an annexure in a spelling the app cannot read', () => {
  it('keeps the numbers on a move, and is shown before and after the numbers are changed', async () => {
    const onChange = vi.fn();
    const refs = [named('', 'f9', 'Facts, paragraph 9')];
    const view = render(<AnnexureList annexures={[a1, a2]} onChange={onChange} template={template} references={refs} />);
    await userEvent.click(screen.getAllByRole('button', { name: /Move down/ })[0]!);
    const next = onChange.mock.calls.at(-1)?.[0] as Annexure[];
    expect(next.map((row) => `${row.id}=${row.label}`)).toEqual(['a2=Exhibit Q-2', 'a1=Exhibit Q-1']);
    view.rerender(<AnnexureList annexures={next} onChange={onChange} template={template} references={refs} />);
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(screen.getByText('An annexure is mentioned in Facts, paragraph 9')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(screen.getByText('An annexure is mentioned in Facts, paragraph 9')).toBeInTheDocument();
  });
});

describe('a removed number', () => {
  it('is not given to the next annexure, and the advocate\'s own numbering says so', async () => {
    const onChange = vi.fn();
    const View = AnnexureList as ComponentType<Omit<AnnexureListProps, 'onChange'> & { used?: number; onChange: typeof onChange }>;
    render(<View annexures={[a1, a2]} onChange={onChange} template={template} used={3} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add annexure' }));
    const [list, again] = onChange.mock.calls.at(-1) as [Annexure[], boolean | undefined];
    expect(list.map((a) => a.label)).toEqual(['Exhibit Q-1', 'Exhibit Q-2', 'Exhibit Q-4']);
    expect(again).not.toBe(true);
    cleanup();
    render(<View annexures={[a2, a1]} onChange={onChange} template={template} used={3} />);
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    await userEvent.click(screen.getByRole('button', { name: 'Number again in this order' }));
    expect(onChange.mock.calls.at(-1)![1]).toBe(true);
  });
});
