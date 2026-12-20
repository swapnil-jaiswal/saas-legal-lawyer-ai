// Accessibility of the annexure list: every row labels its description, application, date and tick boxes,
// the "Filed with" select is described with its annexure label, every control keeps a natural tab order,
// the buttons keep the 44 px touch target and the ids stay unique.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Annexure } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';
import { AnnexureList } from './AnnexureList';

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const a1: Annexure = { id: 'a1', label: 'Exhibit Q-1', description: 'Notice to Zorvan Quillfeather',
  date: '2025-03-01', attached: true, scanned: false };
const a2: Annexure = { ...a1, id: 'a2', label: 'Exhibit Q-2', description: 'Reply of Mirel Tandakar',
  date: null, attached: false, scanned: false };

const setup = (annexures: Annexure[] = [a1, a2]) => {
  render(<AnnexureList annexures={annexures} onChange={vi.fn()} template={template} docType="petition" />);
  return screen.getAllByRole('listitem');
};

describe('AnnexureList accessibility', () => {
  it('labels every field in a row and describes the application select with its annexure label', () => {
    const rows = setup();
    for (const [index, row] of rows.entries()) {
      const label = `Exhibit Q-${index + 1}`;
      expect(within(row).getByRole('textbox', { name: 'Description' })).toBeInTheDocument();
      expect(within(row).getByLabelText('Date')).toBeInTheDocument();
      expect(within(row).getByRole('checkbox', { name: 'Attached' })).toBeInTheDocument();
      expect(within(row).getByRole('checkbox', { name: 'Scanned' })).toBeInTheDocument();
      const select = within(row).getByRole('combobox', { name: 'Filed with' });
      expect(row.querySelector(`label[for="${select.id}"]`)).toHaveTextContent('Filed with');
      const describedBy = select.getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
      expect(document.getElementById(describedBy!)).toHaveTextContent(label);
    }
  });

  it('keeps ids unique and has no positive tabIndex', () => {
    setup();
    const ids = Array.from(document.querySelectorAll('[id]')).map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const control of Array.from(document.querySelectorAll<HTMLElement>('input, select, button, textarea'))) {
      const tabIndex = control.getAttribute('tabindex');
      expect(tabIndex === null || Number(tabIndex) <= 0).toBe(true);
    }
  });

  it('keeps the date words tied to the date box and a full target on the buttons', () => {
    const rows = setup();
    const date = within(rows[0]!).getByLabelText('Date');
    const describedBy = (date.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '');
    expect(describedBy.map((id) => document.getElementById(id)?.textContent).join(' ')).toContain('1 March 2025');
    for (const button of Array.from(rows[0]!.querySelectorAll('button'))) {
      expect(button).toHaveStyle({ minHeight: '44px' });
    }
  });

  it('changes the application through the labelled select by keyboard', async () => {
    const onChange = vi.fn<(next: Annexure[], numberedAgain?: boolean) => void>();
    render(<AnnexureList annexures={[a1]} onChange={onChange} template={template} docType="petition" />);
    const select = screen.getByRole('combobox', { name: 'Filed with' });
    await userEvent.selectOptions(select, 'stay');
    expect(onChange.mock.calls.at(-1)![0][0]!.application).toBe('stay');
  });
});
