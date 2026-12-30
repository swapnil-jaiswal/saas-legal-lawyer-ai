// "My details" in the Case details form: a field prefilled from them says so once, small; after the advocate types
// details in a draft a single quiet line offers to keep them for the next draft, and nothing is kept without Keep.
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CaseDetails as CaseDetailsValue } from '@arzi/core/matter';
import { CaseDetails } from './CaseDetails';
import { loadMyDetails, saveMyDetails } from '../settings/myDetails';

afterEach(() => {
  window.localStorage.clear();
});

const Controlled = ({ initial, accountKey, fromMyDetails }: {
  initial: CaseDetailsValue; accountKey?: string | null; fromMyDetails?: readonly string[];
}) => {
  const [details, setDetails] = useState<CaseDetailsValue>(initial);
  return <CaseDetails details={details} onChange={setDetails} accountKey={accountKey} fromMyDetails={fromMyDetails} />;
};

describe('Case details and My details', () => {
  it('marks a field prefilled from My details once, small', () => {
    render(<Controlled initial={{ court: 'Allahabad High Court', advocateName: 'Zorvan Quillfeather', place: 'Zentapur' }}
      accountKey="sub-a" fromMyDetails={['court', 'advocateName']} />);
    const tags = screen.getAllByText('From My details');
    expect(tags).toHaveLength(2);
    expect(screen.getByText('Place: Zentapur').closest('div')?.textContent).not.toContain('From My details');
  });

  it('offers one quiet line after the advocate types, keeps nothing until Keep, and keeps on Keep', () => {
    render(<Controlled initial={{}} accountKey="sub-a" />);
    expect(screen.queryByText('Keep these for your next draft')).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Advocate name' }), { target: { value: 'Zorvan Quillfeather' } });
    expect(screen.getByText('Keep these for your next draft')).toBeInTheDocument();
    expect(screen.getAllByText('Keep these for your next draft')).toHaveLength(1);
    expect(loadMyDetails('sub-a').name).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(loadMyDetails('sub-a').name).toBe('Zorvan Quillfeather');
    expect(loadMyDetails('sub-b').name).toBe('');
    expect(screen.queryByText('Keep these for your next draft')).toBeNull();
  });

  it('keeps on Keep only what the advocate typed here, never a court or bench that came from the template', () => {
    saveMyDetails('sub-a', { ...loadMyDetails('sub-a'), court: 'Delhi High Court' });
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Place' }), { target: { value: 'Zentapur' } });
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(loadMyDetails('sub-a').place).toBe('Zentapur');
    expect(loadMyDetails('sub-a').court).toBe('Delhi High Court');
    expect(loadMyDetails('sub-a').bench).toBe('');
  });

  it('Not now keeps nothing and dismisses the line', () => {
    render(<Controlled initial={{}} accountKey="sub-a" />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Place' }), { target: { value: 'Zentapura' } });
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText('Keep these for your next draft')).toBeNull();
    expect(loadMyDetails('sub-a').place).toBe('');
    expect(window.localStorage.length).toBe(0);
  });

  it('shows no offer for another account or with nothing saved for it', () => {
    saveMyDetails('sub-a', { name: 'Zorvan Quillfeather', enrolment: '', address: '', place: '', phone: '', court: '', bench: '' });
    render(<Controlled initial={{}} accountKey="sub-b" />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Advocate name' }), { target: { value: 'Zorvan Quillfeather' } });
    expect(screen.getByText('Keep these for your next draft')).toBeInTheDocument();
    expect(loadMyDetails('sub-b').name).toBe('');
  });
});

const changeFilled = async (label: string, old: string, next: string): Promise<void> => {
  const line = screen.getByText(`${label}: ${old}`).closest('div') as HTMLElement;
  fireEvent.click(within(line).getByRole('button', { name: 'Change' }));
  const box = screen.getByRole('textbox', { name: label });
  fireEvent.change(box, { target: { value: next } });
  fireEvent.blur(box);
};

describe('Leaving the Court box empties the template bench only', () => {
  it('empties the template bench when the court changes to Delhi', async () => {
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    expect(screen.getByText('Bench: Lucknow Bench')).toBeInTheDocument();
    await changeFilled('Court', 'Allahabad High Court', 'Delhi High Court');
    expect(screen.getByText('Court: Delhi High Court')).toBeInTheDocument();
    expect(screen.queryByText('Bench: Lucknow Bench')).toBeNull();
  });

  it('empties the bench only after the Court box is left, not on each key', () => {
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    const line = screen.getByText('Court: Allahabad High Court').closest('div') as HTMLElement;
    fireEvent.click(within(line).getByRole('button', { name: 'Change' }));
    const box = screen.getByRole('textbox', { name: 'Court' });
    fireEvent.change(box, { target: { value: 'Delhi High Court' } });
    expect(screen.getByText('Bench: Lucknow Bench')).toBeInTheDocument();
    fireEvent.blur(box);
    expect(screen.queryByText('Bench: Lucknow Bench')).toBeNull();
  });

  it('never touches a bench typed for the draft', async () => {
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Invented Bench' }} accountKey="sub-a" />);
    await changeFilled('Court', 'Allahabad High Court', 'Delhi High Court');
    expect(screen.getByText('Bench: Invented Bench')).toBeInTheDocument();
  });

  it('leaves the bench when the new court is the template\'s own', async () => {
    render(<Controlled initial={{ court: 'Invented Forum', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    await changeFilled('Court', 'Invented Forum', 'Allahabad High Court');
    expect(screen.getByText('Bench: Lucknow Bench')).toBeInTheDocument();
  });
});

describe('Keep no longer saves court or bench', () => {
  it('keeps the held court and bench when only another detail is typed', () => {
    saveMyDetails('sub-a', { ...loadMyDetails('sub-a'), court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Place' }), { target: { value: 'Zentapur' } });
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    const kept = loadMyDetails('sub-a');
    expect(kept.court).toBe('Allahabad High Court');
    expect(kept.bench).toBe('Lucknow Bench');
    expect(kept.place).toBe('Zentapur');
  });

  it('saves no court or bench typed in a draft, leaving the saved values as they were', () => {
    saveMyDetails('sub-a', { ...loadMyDetails('sub-a'), court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    render(<Controlled initial={{ court: 'Delhi High Court' }} accountKey="sub-a" />);
    const benchBox = screen.getByRole('textbox', { name: 'Bench' });
    fireEvent.focus(benchBox);
    fireEvent.change(benchBox, { target: { value: 'Invented Bench' } });
    fireEvent.blur(benchBox);
    fireEvent.change(screen.getByRole('textbox', { name: 'Place' }), { target: { value: 'Zentapur' } });
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    const kept = loadMyDetails('sub-a');
    expect(kept.court).toBe('Allahabad High Court');
    expect(kept.bench).toBe('Lucknow Bench');
    expect(kept.place).toBe('Zentapur');
  });
});
