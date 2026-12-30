// The date the cheque was presented stays optional and sits under a closed More details group on the dates panel.
// The panel folds by the group on the row, which comes from the definition. Invented dates only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { dateFieldsView } from '@arzi/core/dateFields';
import { translate } from '@arzi/core/i18n';
import type { DateFieldsView } from '@arzi/core/signaturesNext';
import { DateFieldsPanel } from './DateFieldsPanel';

const notice = definitionFor('notice_ni_138')!;
const t = (key: string): string => translate('en', key);
const TODAY = '2031-01-20';
const viewFor = (definition = notice): DateFieldsView => dateFieldsView(
  definition.dateFields, { cheque_date: '2031-01-05', presentation_date: '2031-01-12' }, TODAY, false);

describe('the notice presentation date', () => {
  it('stays optional and is marked for the More details group on the row', () => {
    const field = notice.dateFields.find((one) => one.key === 'presentation_date');
    expect(field).toBeDefined();
    expect(field?.required).toBe(false);
    expect(field?.group).toBe('more_details');
    const view = viewFor();
    expect(view.rows.find((row) => row.key === 'presentation_date')?.group).toBe('more_details');
    expect(view.rows.find((row) => row.key === 'cheque_date')?.group).toBeUndefined();
  });

  it('shows the presentation date under a closed More details group and still reports an edit', () => {
    const onChange = vi.fn();
    render(<DateFieldsPanel t={t} view={viewFor()} onChange={onChange} />);
    const button = screen.getByRole('button', { name: t('doctype.more_details') });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText(/Date on the cheque/)).toBeInTheDocument();
    const panel = document.getElementById(button.getAttribute('aria-controls')!) as HTMLElement;
    expect(panel.hidden).toBe(true);
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(panel.hidden).toBe(false);
    const box = within(panel).getByLabelText(/Date the cheque was presented/);
    expect(box).toHaveValue('2031-01-12');
    fireEvent.change(box, { target: { value: '2031-01-13' } });
    expect(onChange).toHaveBeenCalledWith('presentation_date', '2031-01-13');
  });

  it('folds another date marked for More details and keeps an unmarked date in the main list', () => {
    const marked: DateFieldsView = {
      rows: [
        { key: 'cheque_date', label: 'Date on the cheque', required: true, value: '', status: 'empty' },
        { key: 'other_date', label: 'Date of the other event', required: false, group: 'more_details',
          value: '', status: 'empty' },
      ],
      missingRequired: ['cheque_date'],
      showLimitationNotice: false,
    };
    render(<DateFieldsPanel t={t} view={marked} onChange={vi.fn()} />);
    const button = screen.getByRole('button', { name: t('doctype.more_details') });
    const panel = document.getElementById(button.getAttribute('aria-controls')!) as HTMLElement;
    expect(within(panel).getByLabelText('Date of the other event')).toBeInTheDocument();
    expect(screen.getByLabelText('Date on the cheque')).toBeInTheDocument();
    expect(within(panel).queryByLabelText('Date on the cheque')).not.toBeInTheDocument();
  });

  it('keeps presentation_date in the main list when its definition no longer marks it', () => {
    const plain = { ...notice, dateFields: notice.dateFields.map((field) => field.key === 'presentation_date'
      ? { key: field.key, label: field.label, required: field.required } : field) };
    render(<DateFieldsPanel t={t} view={viewFor(plain)} onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: t('doctype.more_details') })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Date the cheque was presented/)).toBeInTheDocument();
  });
});
