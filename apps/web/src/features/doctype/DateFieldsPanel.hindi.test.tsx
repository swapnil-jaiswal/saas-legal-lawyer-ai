// The date fields of a document type on a Hindi screen: their names read in the interface language, while the
// English screen and the printed file keep the definition's own English labels.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { translate } from '@arzi/core/i18n';
import type { DateFieldsView } from '@arzi/core/signaturesNext';
import { DateFieldsPanel } from './DateFieldsPanel';
import { dateFieldName } from './docTypeName';
import { shownLabel } from '../export/ExportChecks';

const DEVANAGARI = /[\u0900-\u097F]/;
const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params);
const en = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params);

const view: DateFieldsView = {
  rows: [
    { key: 'order_date', label: 'Date of the order', required: true, value: '2026-12-01', status: 'ok' },
    { key: 'notice_date', label: 'Date of the notice', required: false, value: '2026-12-31', status: 'after_today' },
  ],
  missingRequired: [],
  showLimitationNotice: true,
};

describe('date fields of a document type in Hindi', () => {
  it('names every date field in both languages, the English name being the definition label', () => {
    for (const definition of ALL_DEFINITIONS) {
      for (const field of definition.dateFields) {
        const key = `doctype.date.${field.key}`;
        expect(translate('en', key), key).toBe(field.label);
        expect(hi(key), key).toMatch(DEVANAGARI);
      }
    }
  });

  it('shows the Hindi names on the panel and leaves an unknown field its own label', () => {
    const { rerender } = render(<DateFieldsPanel t={hi} view={view} onChange={() => undefined} />);
    expect(screen.getByLabelText(new RegExp(hi('doctype.date.order_date').replace(/[()]/g, '\\$&')))).toBeInTheDocument();
    expect(screen.getByLabelText(new RegExp(hi('doctype.date.notice_date').replace(/[()]/g, '\\$&')))).toBeInTheDocument();
    expect(screen.queryByLabelText('Date of the order')).toBeNull();
    expect(dateFieldName('other_date', 'Another date', hi)).toBe('Another date');
    rerender(<DateFieldsPanel t={en} view={view} onChange={() => undefined} />);
    expect(screen.getByLabelText('Date of the order')).toBeInTheDocument();
    expect(screen.getByLabelText('Date of the notice')).toBeInTheDocument();
  });

  it('names the date fields a check reports in Hindi, and in English on an English screen', () => {
    expect(shownLabel('hi', hi, 'Date of the notice')).toBe(hi('doctype.date.notice_date'));
    expect(shownLabel('hi', hi, 'Date the tenancy began')).toBe(hi('doctype.date.tenancy_start_date'));
    expect(shownLabel('en', en, 'Date of the notice')).toBe('Date of the notice');
  });
});
