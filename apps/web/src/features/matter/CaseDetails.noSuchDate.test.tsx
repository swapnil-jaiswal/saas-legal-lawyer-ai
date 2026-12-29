// @vitest-environment jsdom
// The "Date" box of Case details prints under the signature: a date no calendar holds gets the quiet line there too.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CaseDetails } from './CaseDetails';

afterEach(cleanup);
const LINE = 'This date is not in the calendar.';

describe('CaseDetails: a date that is not in the calendar', () => {
  it('is noted beside the filled line and beside the open box, and the box still takes text', () => {
    const onChange = vi.fn();
    render(<CaseDetails details={{ date: '31.02.2020' }} onChange={onChange} />);
    expect(screen.getByText(LINE).getAttribute('role')).toBe('status');
    fireEvent.click(screen.getByRole('button', { name: /change/i }));
    expect(screen.getByText(LINE)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '31.02.2021' } });
    expect(onChange).toHaveBeenCalledWith({ date: '31.02.2021' });
  });
  it('is not noted for a real date, a part of one, or another box', () => {
    for (const details of [{ date: '29.02.2020' }, { date: '31.02.20' }, { date: '' }, { place: '31.02.2020' }]) {
      render(<CaseDetails details={details} onChange={vi.fn()} />);
      expect(screen.queryByText(LINE)).toBeNull();
      cleanup();
    }
  });
});
