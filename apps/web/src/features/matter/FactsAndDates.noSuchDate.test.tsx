// @vitest-environment jsdom
// A date no calendar holds can be confirmed in the facts step: a quiet note beside the row says so and stops nothing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FactsAndDates } from './FactsAndDates';
import type { ChronologyEntry } from '@arzi/core/matter';

afterEach(cleanup);

const row = (dateText: string): ChronologyEntry => ({ id: 'd1', date: null, dateText, event: 'Invented event.',
  factIds: [], annexureId: null, quote: null, status: 'proposed' });
const show = (dateText: string, onChange = vi.fn()) =>
  render(<FactsAndDates facts={[]} chronology={[row(dateText)]} contradictions={[]} onChange={onChange} />);

describe('FactsAndDates: a date that is not in the calendar', () => {
  it('is noted beside the row, and the row can still be confirmed', () => {
    const onChange = vi.fn();
    show('31.02.2020', onChange);
    expect(screen.getByText('This date is not in the calendar.').getAttribute('role')).toBe('status');
    fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onChange).toHaveBeenCalledWith({ facts: [], chronology: [{ ...row('31.02.2020'), status: 'confirmed' }] });
  });
  it('is not noted for a real date or a part of one', () => {
    for (const text of ['29.02.2020', '31.02.20', 'today', '']) {
      show(text);
      expect(screen.queryByText('This date is not in the calendar.'), text).toBeNull();
      cleanup();
    }
  });
});
