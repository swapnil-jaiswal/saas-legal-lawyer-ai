// The case-details form on the Entry tab: heading "Case details", one labelled text box per detail, a short hint
// bound to each box, nothing prefilled and nothing suggested as a court fact. Every change leaves through onChange.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CaseDetails } from './CaseDetails';
import type { CaseDetails as CaseDetailsValue } from '@arzi/core/matter';

const setup = (details: CaseDetailsValue = {}) => {
  const onChange = vi.fn<(details: CaseDetailsValue) => void>();
  const view = render(<CaseDetails details={details} onChange={onChange} />);
  return { onChange, view, last: (): CaseDetailsValue => onChange.mock.calls.at(-1)![0] };
};

const LABELS: readonly string[] = ['Court', 'Bench', 'Case number', 'Advocate name', 'Advocate enrolment',
  'Counsel for', 'Deponent', 'Place', 'Date'];

describe('CaseDetails', () => {
  it('shows a labelled, empty box for every detail a court file needs', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Case details' })).toBeInTheDocument();
    for (const label of LABELS) {
      const box = screen.getByRole('textbox', { name: label });
      expect(box).toHaveValue('');
    }
    expect(screen.getAllByRole('textbox')).toHaveLength(LABELS.length);
  });

  it('binds a short hint to every box', () => {
    setup();
    for (const label of LABELS) {
      const box = screen.getByRole('textbox', { name: label });
      const described = box.getAttribute('aria-describedby');
      expect(described, label).not.toBeNull();
      const hint = document.getElementById(described!);
      expect(hint, label).not.toBeNull();
      expect(hint!.textContent!.trim().length, label).toBeGreaterThan(10);
      expect(hint!.textContent!.trim().length, label).toBeLessThan(90);
    }
  });

  it('prefills nothing and suggests no court, bench or date as a value', () => {
    setup();
    for (const box of screen.getAllByRole('textbox')) {
      expect(box).toHaveValue('');
      expect(box.getAttribute('placeholder')).toBeNull();
      expect(box).not.toHaveAttribute('list');
    }
    // No datalist or option anywhere: nothing offers a court fact to pick.
    expect(document.querySelectorAll('datalist, option')).toHaveLength(0);
  });

  it('keeps the values it was given, and only those', () => {
    setup({ court: 'Made-up Court Line', place: 'Invented Town' });
    expect(screen.getByRole('textbox', { name: 'Court' })).toHaveValue('Made-up Court Line');
    expect(screen.getByRole('textbox', { name: 'Place' })).toHaveValue('Invented Town');
    expect(screen.getByRole('textbox', { name: 'Bench' })).toHaveValue('');
  });

  it('sends the whole object back when one field is typed into', () => {
    const { last } = setup({ court: 'Made-up Court Line' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Advocate name' }), { target: { value: 'Zq Invented Advocate' } });
    expect(last()).toEqual({ court: 'Made-up Court Line', advocateName: 'Zq Invented Advocate' });
  });

  it('sends an empty string back when a field is cleared, so the file prints a line to fill in', () => {
    const { last } = setup({ court: 'Made-up Court Line', advocateName: 'Zq Invented Advocate' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Advocate name' }), { target: { value: '' } });
    expect(last()).toEqual({ court: 'Made-up Court Line', advocateName: '' });
  });
});
