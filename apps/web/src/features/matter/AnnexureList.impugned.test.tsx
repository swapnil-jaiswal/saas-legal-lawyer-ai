// Decision (n21 review, Opus #4 / Sol #4): on an appeal each annexure has a tick "This is the impugned order or
// decree"; the tick is stored on the annexure, and no other document type shows it. English and Hindi labels.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Annexure } from '@arzi/core/matter'
import type { CourtTemplate } from '@arzi/core/template'
import { AnnexureList } from './AnnexureList'
import { renderHindi, englishLeft } from '../../i18n/testing'
import { translate } from '@arzi/core/i18n';

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const a1: Annexure = { id: 'a1', label: 'Exhibit Q-1', description: 'Invented receipt', date: null, attached: true, scanned: false };
const a2: Annexure = { ...a1, id: 'a2', label: 'Exhibit Q-2', description: 'Invented decision copy' };
const items = () => screen.getAllByRole('listitem');
const tickOf = (at: number) => within(items()[at]!).queryByRole('checkbox', { name: 'This is the impugned order or decree' }) as HTMLInputElement | null;

function setup(annexures: Annexure[], docType?: string) {
  const onChange = vi.fn<(next: Annexure[], numberedAgain?: boolean) => void>();
  render(<AnnexureList annexures={annexures} onChange={onChange} template={template} docType={docType} />);
  return { onChange, last: () => onChange.mock.calls.at(-1)![0] };
}

describe('AnnexureList, the impugned order or decree', () => {
  it('shows the tick on an appeal, unticked for an old draft, and does not change the draft by opening it', () => {
    const { onChange } = setup([a1, a2], 'first_appeal');
    expect(tickOf(0)!.checked).toBe(false);
    expect(tickOf(1)!.checked).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows a stored tick', () => {
    setup([a1, { ...a2, impugned: true }], 'fafo');
    expect(tickOf(0)!.checked).toBe(false);
    expect(tickOf(1)!.checked).toBe(true);
  });

  it('stores the tick on that annexure only, and removes the field when it is cleared', async () => {
    const { last } = setup([a1, a2], 'second_appeal');
    await userEvent.click(tickOf(1)!);
    expect(last()[1]!.impugned).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(last()[0]!, 'impugned')).toBe(false);
  });

  it('removes the field again when a ticked annexure is unticked', async () => {
    const { last } = setup([{ ...a1, impugned: true }, a2], 'special_appeal');
    await userEvent.click(tickOf(0)!);
    expect(Object.prototype.hasOwnProperty.call(last()[0]!, 'impugned')).toBe(false);
  });

  it('is not shown for a petition, a stay, an application or no type', () => {
    for (const docType of ['petition', 'stay', 'misc_application', undefined]) {
      const { unmount } = render(<AnnexureList annexures={[a1]} onChange={vi.fn()} template={template} docType={docType} />);
      expect(tickOf(0), String(docType)).toBeNull();
      unmount();
    }
  });

  it('speaks the tick in Hindi', () => {
    renderHindi(<AnnexureList annexures={[a1]} onChange={vi.fn()} template={template} docType="first_appeal" />);
    expect(within(items()[0]!).getByRole('checkbox', { name: 'यह आक्षेपित आदेश या डिक्री है' })).toBeTruthy();
    expect(englishLeft(document.body, ['Exhibit Q-1', 'Invented receipt', '2025',
      translate('hi', 'doctype.title.first_appeal')])).toEqual([]);
  });
});
