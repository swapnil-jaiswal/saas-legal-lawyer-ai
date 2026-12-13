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

const LABELS: readonly string[] = ['Court', 'Bench', 'Case number', 'Stay application number', 'Advocate name',
  'Advocate enrolment', 'Counsel for', 'Deponent', 'Place', 'Date'];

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

// FM4: the stay application's own number and the advocate's own answer on an earlier petition.
describe('CaseDetails: the stay application number and the earlier petition', () => {
  const CHOSEN = ['Not answered yet', 'No earlier petition was filed', 'An earlier petition was filed'] as const;

  it('gives the stay application number its own text box, empty until typed into', () => {
    const { last } = setup({ court: 'Made-up Court Line' });
    const box = screen.getByRole('textbox', { name: 'Stay application number' });
    expect(box).toHaveValue('');
    fireEvent.change(box, { target: { value: 'Zq Stay App 3' } });
    expect(last()).toEqual({ court: 'Made-up Court Line', applicationNumber: 'Zq Stay App 3' });
  });

  it('offers three answers on an earlier petition and starts at "Not answered yet"', () => {
    setup();
    expect(screen.getByRole('group', { name: 'Earlier petition on this cause' })).toBeInTheDocument();
    for (const label of CHOSEN) expect(screen.getByRole('radio', { name: label })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Not answered yet' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'An earlier petition was filed' })).not.toBeChecked();
  });

  it('stores the exact value of the answer chosen', () => {
    const { last } = setup({ court: 'Made-up Court Line' });
    fireEvent.click(screen.getByRole('radio', { name: 'No earlier petition was filed' }));
    expect(last()).toEqual({ court: 'Made-up Court Line', earlierPetition: 'none_filed' });
    fireEvent.click(screen.getByRole('radio', { name: 'An earlier petition was filed' }));
    expect(last()).toEqual({ court: 'Made-up Court Line', earlierPetition: 'filed' });
  });

  it('removes the answer when "Not answered yet" is chosen again', () => {
    const { last } = setup({ court: 'Made-up Court Line', earlierPetition: 'filed' });
    expect(screen.getByRole('radio', { name: 'An earlier petition was filed' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Not answered yet' }));
    expect(last()).toEqual({ court: 'Made-up Court Line' });
    expect(Object.keys(last())).not.toContain('earlierPetition');
  });

  it('shows no answer for a stored value that is neither of the two answers', () => {
    setup({ earlierPetition: 'Zq Something Else' });
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'An earlier petition was filed' })).not.toBeChecked();
    // Only the two exact values are an answer, so nothing else stands as one.
    expect(screen.getByRole('radio', { name: 'Not answered yet' })).toBeChecked();
  });

  it('binds one short hint to every answer', () => {
    setup();
    for (const label of CHOSEN) {
      const described = screen.getByRole('radio', { name: label }).getAttribute('aria-describedby');
      expect(described, label).not.toBeNull();
      const hint = document.getElementById(described!);
      expect(hint, label).not.toBeNull();
      expect(hint!.textContent!.trim().length, label).toBeGreaterThan(10);
      expect(hint!.textContent!.trim().length, label).toBeLessThan(90);
    }
  });
});
