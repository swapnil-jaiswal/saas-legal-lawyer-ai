// Tick and untick "Custom size" without typing a size: a named paper the set already chose stays chosen.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { loadCatalogue } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { PageValues } from '@arzi/core/pageFormat';
import { PageValuesForm } from './PageValuesForm';

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1;
const t = (key: string): string => `[${key}]`;
const base = { t, legend: 'Invented set', standard, paperSize: 'A4' as const, onReset: () => undefined };

describe('PageValuesForm custom paper toggle', () => {
  it('keeps a named paper when Custom size is ticked and unticked without a custom size', () => {
    const onChange = vi.fn();
    const values: PageValues = { paper: { size: 'legal' } };
    render(<PageValuesForm {...base} values={values} onChange={onChange} />);
    const box = screen.getByLabelText('[pages_form.paper_custom]');
    fireEvent.click(box);
    fireEvent.click(box);
    expect(onChange).not.toHaveBeenCalled();
    expect((screen.getByLabelText('[pages_form.paper_size]') as HTMLSelectElement).value).toBe('legal');
  });
});
