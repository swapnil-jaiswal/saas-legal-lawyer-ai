// A custom paper number outside its limits or not a number at all is named as soon as it is typed, even while
// the other side of the pair is still empty.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { loadCatalogue } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { PageValuesForm } from './PageValuesForm';

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1;
const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? `[${key}]` : `[${key}|${Object.values(params).join(',')}]`;

describe('PageValuesForm custom paper limits while typing', () => {
  it('names an out-of-range width before the height is typed', () => {
    const onChange = vi.fn();
    render(<PageValuesForm t={t} legend="Invented set" values={{}} standard={standard} paperSize="A4"
      onChange={onChange} onReset={() => undefined} />);
    fireEvent.click(screen.getByLabelText('[pages_form.paper_custom]'));
    fireEvent.change(screen.getByLabelText('[pages_form.paper_width]'), { target: { value: '50' } });
    expect(screen.getByRole('alert')).toHaveTextContent('[pages_check.too_small|100,500,mm]');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('names a width that is not a number before the height is typed', () => {
    const onChange = vi.fn();
    render(<PageValuesForm t={t} legend="Invented set" values={{}} standard={standard} paperSize="A4"
      onChange={onChange} onReset={() => undefined} />);
    fireEvent.click(screen.getByLabelText('[pages_form.paper_custom]'));
    fireEvent.change(screen.getByLabelText('[pages_form.paper_width]'), { target: { value: 'wide' } });
    expect(screen.getByRole('alert')).toHaveTextContent('[pages_check.not_a_number|]');
    expect(onChange).not.toHaveBeenCalled();
  });
});
