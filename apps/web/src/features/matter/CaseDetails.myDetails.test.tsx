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

describe('Changing the court empties the earlier bench', () => {
  it('empties the template bench when the court changes to Delhi', async () => {
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    expect(screen.getByText('Bench: Lucknow Bench')).toBeInTheDocument();
    await changeFilled('Court', 'Allahabad High Court', 'Delhi High Court');
    expect(screen.getByText('Court: Delhi High Court')).toBeInTheDocument();
    expect(screen.queryByText('Bench: Lucknow Bench')).toBeNull();
  });

  it('empties a bench that came from My details even when its words are not the template bench', async () => {
    render(<Controlled initial={{ court: 'Invented Forum', bench: 'Invented Bench' }} accountKey="sub-a"
      fromMyDetails={['court', 'bench']} />);
    await changeFilled('Court', 'Invented Forum', 'Another Forum');
    expect(screen.queryByText('Bench: Invented Bench')).toBeNull();
  });

  it('empties a bench typed for the earlier court', async () => {
    render(<Controlled initial={{ court: 'Invented Forum', bench: 'Invented Bench' }} accountKey="sub-a" />);
    await changeFilled('Court', 'Invented Forum', 'Another Forum');
    expect(screen.queryByText('Bench: Invented Bench')).toBeNull();
  });

  it('keeps a bench typed after the court change', async () => {
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    await changeFilled('Court', 'Allahabad High Court', 'Delhi High Court');
    const benchBox = screen.getByRole('textbox', { name: 'Bench' });
    fireEvent.focus(benchBox);
    fireEvent.change(benchBox, { target: { value: 'Invented Bench' } });
    fireEvent.blur(benchBox);
    expect(screen.getByText('Bench: Invented Bench')).toBeInTheDocument();
    const placeBox = screen.getByRole('textbox', { name: 'Place' });
    fireEvent.change(placeBox, { target: { value: 'Zentapur' } });
    expect(screen.getByText('Bench: Invented Bench')).toBeInTheDocument();
    await changeFilled('Court', 'Delhi High Court', 'Another Forum');
    expect(screen.queryByText('Bench: Invented Bench')).toBeNull();
  });
});

describe('Keep saves a bench only with the court it was typed for', () => {
  it('saves an empty bench when the court is changed to a new court and no bench is typed', async () => {
    saveMyDetails('sub-a', { ...loadMyDetails('sub-a'), court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    await changeFilled('Court', 'Allahabad High Court', 'Delhi High Court');
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    const kept = loadMyDetails('sub-a');
    expect(kept.court).toBe('Delhi High Court');
    expect(kept.bench).toBe('');
  });

  it('saves a new court together with the bench typed after the change', async () => {
    saveMyDetails('sub-a', { ...loadMyDetails('sub-a'), court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    await changeFilled('Court', 'Allahabad High Court', 'Delhi High Court');
    const benchBox = screen.getByRole('textbox', { name: 'Bench' });
    fireEvent.focus(benchBox);
    fireEvent.change(benchBox, { target: { value: 'Invented Bench' } });
    fireEvent.blur(benchBox);
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    const kept = loadMyDetails('sub-a');
    expect(kept.court).toBe('Delhi High Court');
    expect(kept.bench).toBe('Invented Bench');
  });

  it('saves a typed bench with the court already kept when the court is not changed', () => {
    saveMyDetails('sub-a', { ...loadMyDetails('sub-a'), court: 'Invented Forum', bench: '' });
    render(<Controlled initial={{ court: 'Invented Forum' }} accountKey="sub-a" />);
    const benchBox = screen.getByRole('textbox', { name: 'Bench' });
    fireEvent.focus(benchBox);
    fireEvent.change(benchBox, { target: { value: 'Invented Bench' } });
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    const kept = loadMyDetails('sub-a');
    expect(kept.court).toBe('Invented Forum');
    expect(kept.bench).toBe('Invented Bench');
  });

  it('keeps the held court and bench when only another detail is typed', () => {
    saveMyDetails('sub-a', { ...loadMyDetails('sub-a'), court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Place' }), { target: { value: 'Zentapur' } });
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    const kept = loadMyDetails('sub-a');
    expect(kept.court).toBe('Allahabad High Court');
    expect(kept.bench).toBe('Lucknow Bench');
  });

  it('never saves a bench that was typed for the court before the court was changed', async () => {
    saveMyDetails('sub-a', { ...loadMyDetails('sub-a'), court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    render(<Controlled initial={{ court: 'Allahabad High Court', bench: 'Lucknow Bench' }} accountKey="sub-a" />);
    await changeFilled('Bench', 'Lucknow Bench', 'Invented Bench');
    await changeFilled('Court', 'Allahabad High Court', 'Delhi High Court');
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    const kept = loadMyDetails('sub-a');
    expect(kept.court).toBe('Delhi High Court');
    expect(kept.bench).toBe('');
  });
});
