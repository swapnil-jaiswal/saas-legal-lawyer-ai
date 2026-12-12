// Expects export AnnexureList: React component taking AnnexureListProps (apps/web/src/contract.ts) from './AnnexureList'.
// Labels: one list item per annexure showing its label as text (no label text box), a text box "Description", a date
// field labelled "Date", checkboxes "Attached" and "Scanned", buttons "Move up", "Move down", "Remove"; below the
// list a button "Add annexure". New and moved annexures get labels from template.annexure (pattern and style),
// never from a format written in the component.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { AnnexureListProps } from '../../contract';
import type { Annexure } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';

const modPath = './AnnexureList';
const { AnnexureList } = (await import(/* @vite-ignore */ modPath)) as { AnnexureList: ComponentType<AnnexureListProps> };

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const a1: Annexure = { id: 'a1', label: 'Exhibit Q-1', description: 'Notice to Zorvan Quillfeather', date: '2025-03-01', attached: true, scanned: false };
const a2: Annexure = { id: 'a2', label: 'Exhibit Q-2', description: 'Reply of Mirel Tandakar', date: null, attached: false, scanned: false };

function setup(annexures: Annexure[] = [a1, a2]) {
  const onChange = vi.fn<(a: Annexure[]) => void>();
  render(<AnnexureList annexures={annexures} onChange={onChange} template={template} />);
  return { onChange, last: () => onChange.mock.calls.at(-1)![0] };
}
const items = () => screen.getAllByRole('listitem');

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

  it('relabels by position from the template after a move', async () => {
    const { last } = setup();
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Move down' }));
    expect(last().map((a) => a.id)).toEqual(['a2', 'a1']);
    expect(last().map((a) => a.label)).toEqual(['Exhibit Q-1', 'Exhibit Q-2']);
  });

  it('reports description and attached through onChange', async () => {
    const { last } = setup();
    fireEvent.change(within(items()[1]!).getByRole('textbox', { name: 'Description' }), { target: { value: 'Reply dated later' } });
    expect(last()[1]!.description).toBe('Reply dated later');
    await userEvent.click(within(items()[1]!).getByRole('checkbox', { name: 'Attached' }));
    expect(last()[1]!.attached).toBe(true);
  });

  it('removes an annexure', async () => {
    const { last } = setup();
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Remove' }));
    expect(last().map((a) => a.id)).toEqual(['a2']);
  });
});
