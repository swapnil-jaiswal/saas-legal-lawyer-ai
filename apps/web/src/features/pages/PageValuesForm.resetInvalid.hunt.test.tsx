// "Back to the standard values" clears text that could not be used, even when the values are already standard.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { loadCatalogue } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { PageValuesForm } from './PageValuesForm';

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1;
const t = (key: string): string => `[${key}]`;

describe('PageValuesForm reset with an unusable typed value', () => {
  it('puts an unusable font size back to empty when the standard values are asked for', () => {
    const onReset = vi.fn();
    render(<PageValuesForm t={t} legend="Invented set" values={{}} standard={standard} paperSize="A4"
      onChange={() => undefined} onReset={onReset} />);
    const size = screen.getByLabelText('[pages_form.font_size]') as HTMLInputElement;
    fireEvent.change(size, { target: { value: '40' } });
    expect(size.value).toBe('40');
    fireEvent.click(screen.getByRole('button', { name: '[pages_form.reset]' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(size.value).toBe('');
  });
});
