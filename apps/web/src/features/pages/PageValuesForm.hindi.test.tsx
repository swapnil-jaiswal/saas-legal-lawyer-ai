// Piece PG3-WEB-FORM: the form in Hindi, in every state the piece can put on the screen, and the typed text kept
// when the interface language changes.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { loadCatalogue } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { translate } from '@arzi/core/i18n';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { PageValues } from '@arzi/core/pageFormat';
import { SAFE_FONTS } from '@arzi/core/pageFormat';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { PageValuesForm } from './PageValuesForm';

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1;
const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params);

// What may stay on a Hindi screen: the names the test itself put there, and fixed signs such as A4 or mm.
const DATA = ['Invented set', 'A4', 'Legal (F.S.)', 'mm', 'pt', ...SAFE_FONTS] as const;

const base = { t: hi, legend: 'Invented set', standard, paperSize: 'A4' as const,
  onChange: () => undefined, onReset: () => undefined };

const plain = (values: PageValues = {}) => renderHindi(<PageValuesForm {...base} values={values} />);

describe('PageValuesForm in Hindi', () => {
  it('reads in Hindi with nothing changed', () => {
    const { container } = plain();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('reads in Hindi with the custom paper open, and with a paper that cannot be used', () => {
    const { container } = plain();
    fireEvent.click(screen.getByLabelText(translate('hi', 'pages_form.paper_custom')));
    expect(englishLeft(container, DATA)).toEqual([]);

    fireEvent.change(screen.getByLabelText(translate('hi', 'pages_form.paper_width')), { target: { value: '600' } });
    fireEvent.change(screen.getByLabelText(translate('hi', 'pages_form.paper_height')), { target: { value: '330' } });
    expect(screen.getByText(translate('hi', 'pages_check.too_large', { min: 100, max: 500, unit: 'mm' })))
      .toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('reads in Hindi with another font open', () => {
    const { container } = plain({ fontFamily: 'Invented Serif' });
    const box = screen.getByLabelText(translate('hi', 'pages_form.font_other')) as HTMLInputElement;
    expect(box.value).toBe('Invented Serif');
    expect(englishLeft(container, ['Invented Serif', ...DATA])).toEqual([]);
  });

  it('reads in Hindi when a font name cannot be used', () => {
    const { container } = plain();
    fireEvent.change(screen.getByLabelText(translate('hi', 'pages_form.font_other')), { target: { value: 'Bad@Name' } });
    expect(screen.getByText(translate('hi', 'pages_check.font_name'))).toBeInTheDocument();
    expect(englishLeft(container, ['Bad@Name', ...DATA])).toEqual([]);
  });

  it('reads in Hindi when a number cannot be used, or is too large', () => {
    const { container } = plain();
    const top = screen.getByLabelText(translate('hi', 'pages_form.top'));
    fireEvent.change(top, { target: { value: '4o' } });
    expect(screen.getByText(translate('hi', 'pages_check.not_a_number'))).toBeInTheDocument();
    expect(top).toHaveAttribute('aria-invalid', 'true');
    expect(englishLeft(container, DATA)).toEqual([]);

    fireEvent.change(screen.getByLabelText(translate('hi', 'pages_form.font_size')), { target: { value: '40' } });
    expect(screen.getByText(translate('hi', 'pages_check.too_large', { min: 8, max: 24, unit: 'pt' })))
      .toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('reads in Hindi with the page numbers off and a place chosen', () => {
    const { container } = plain();
    fireEvent.click(screen.getByLabelText(translate('hi', 'pages_form.page_numbers')));
    fireEvent.change(screen.getByLabelText(translate('hi', 'pages_form.page_number_place')), { target: { value: 'header_right' } });
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('keeps the typed text when the interface language changes', () => {
    const Screen = () => {
      const [lang, setLang] = useState<'en' | 'hi'>('en');
      const [values, setValues] = useState<PageValues>({});
      return (
        <>
          <button type="button" onClick={() => setLang('hi')}>switch</button>
          <PageValuesForm t={(key, params) => translate(lang, key, params)} legend="Invented set" values={values}
            standard={standard} paperSize="A4" onChange={setValues} onReset={() => setValues({})} />
        </>
      );
    };
    render(<Screen />);
    const top = screen.getByLabelText(translate('en', 'pages_form.top')) as HTMLInputElement;
    fireEvent.change(top, { target: { value: '25' } });
    expect(top.value).toBe('25');

    fireEvent.click(screen.getByRole('button', { name: 'switch' }));
    const after = screen.getByLabelText(translate('hi', 'pages_form.top')) as HTMLInputElement;
    expect(after.value).toBe('25');
  });
});
