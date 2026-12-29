// The date the cheque was presented stays optional and sits under a closed More details group on the dates panel.
// Invented dates only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { translate } from '@arzi/core/i18n';
import type { DateFieldsView } from '@arzi/core/signaturesNext';
import { DateFieldsPanel } from './DateFieldsPanel';

const notice = definitionFor('notice_ni_138')!;
const t = (key: string): string => translate('en', key);
const view: DateFieldsView = {
  rows: [
    { key: 'cheque_date', label: 'Date on the cheque', required: true, value: '2031-01-05', status: 'ok' },
    { key: 'presentation_date', label: 'Date the cheque was presented', required: false, value: '2031-01-12', status: 'ok' },
  ],
  missingRequired: [],
  showLimitationNotice: false,
};

describe('the notice presentation date', () => {
  it('stays optional and is marked for the More details group', () => {
    const field = notice.dateFields.find((one) => one.key === 'presentation_date');
    expect(field).toBeDefined();
    expect(field?.required).toBe(false);
    expect(field?.group).toBe('more_details');
  });

  it('shows the presentation date under a closed More details group and still reports an edit', () => {
    const onChange = vi.fn();
    render(<DateFieldsPanel t={t} view={view} onChange={onChange} />);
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
});
