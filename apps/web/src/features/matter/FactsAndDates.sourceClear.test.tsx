// Clearing the words that filled a Date box clears that auto-filled date; a date the advocate chose stays.
import { describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { ChronologyEntry } from '@arzi/core/matter';
import { FactsAndDates } from './FactsAndDates';

const row = (date: string | null, dateText = ''): ChronologyEntry => ({
  id: 'c1', date, dateText, event: 'Made-up event', factIds: [], annexureId: null, quote: null, status: 'proposed',
});

const Screen = ({ start }: { start: ChronologyEntry }) => {
  const [chronology, setChronology] = useState<ChronologyEntry[]>([start]);
  return <FactsAndDates facts={[]} chronology={chronology} contradictions={[]}
    onChange={(patch) => { if (patch.chronology !== undefined) setChronology(patch.chronology); }} />;
};
const typeWritten = (text: string): void => {
  fireEvent.change(screen.getByLabelText('Date as written'), { target: { value: text } });
};
const dateBox = (): HTMLInputElement => screen.getByLabelText('Date') as HTMLInputElement;

describe('clearing the Date as written', () => {
  it('clears a date that was only auto-filled from those words', () => {
    render(<Screen start={row(null)} />);
    typeWritten('12 May 2026');
    expect(dateBox().value).toBe('2026-05-12');
    typeWritten('');
    expect(dateBox().value).toBe('');
    expect(screen.queryByText('Filled from the date as written')).not.toBeInTheDocument();
  });

  it('clears an auto-filled date when the words no longer read as a date', () => {
    render(<Screen start={row(null)} />);
    typeWritten('12 May 2026');
    expect(dateBox().value).toBe('2026-05-12');
    typeWritten('12 May');
    expect(dateBox().value).toBe('');
  });

  it('keeps a date the advocate chose', () => {
    render(<Screen start={row(null)} />);
    typeWritten('12 May 2026');
    fireEvent.change(dateBox(), { target: { value: '2021-01-05' } });
    typeWritten('');
    expect(dateBox().value).toBe('2021-01-05');
    cleanup();
    render(<Screen start={row('2021-01-05')} />);
    typeWritten('12 May 2026');
    typeWritten('');
    expect(dateBox().value).toBe('2021-01-05');
  });

  it('clears the same day after the draft is opened again, also when the words go letter by letter', () => {
    render(<Screen start={row('2026-05-12', '12 May 2026')} />);
    typeWritten('12 May 202');
    expect(dateBox().value).toBe('2026-05-12');
    typeWritten('1');
    typeWritten('');
    expect(dateBox().value).toBe('');
  });

  it('keeps another day the advocate chose after the draft is opened again', () => {
    render(<Screen start={row('2021-01-05', '12 May 2026')} />);
    typeWritten('');
    expect(dateBox().value).toBe('2021-01-05');
    cleanup();
    render(<Screen start={row('2026-05-12', '12 May 2026')} />);
    fireEvent.change(dateBox(), { target: { value: '2021-01-05' } });
    typeWritten('');
    expect(dateBox().value).toBe('2021-01-05');
  });

  it('keeps the same day once the advocate has chosen it in the calendar after opening the draft again', () => {
    render(<Screen start={row('2026-05-12', '12 May 2026')} />);
    typeWritten('12 May');
    fireEvent.change(dateBox(), { target: { value: '2021-01-05' } });
    fireEvent.change(dateBox(), { target: { value: '2026-05-12' } });
    typeWritten('');
    expect(dateBox().value).toBe('2026-05-12');
  });
});
