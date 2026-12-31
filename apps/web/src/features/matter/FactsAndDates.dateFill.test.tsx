// The list of dates: a Date as written that reads as one clear date fills an empty Date box, with a small line and
// Undo. A range, a month alone or two dates fill nothing, and a date the advocate chose is never changed.
import { describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { ChronologyEntry } from '@arzi/core/matter';
import type { FactsAndDatesProps } from '../../contract';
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

describe('the list of dates fills an empty Date box from one clear written date', () => {
  it('fills the Date box from one clear date, says so, and Undo clears it', () => {
    render(<Screen start={row(null)} />);
    typeWritten('12.03.2020');
    const date = screen.getByLabelText('Date') as HTMLInputElement;
    expect(date.value).toBe('2020-03-12');
    expect(screen.getByText('Filled from the date as written')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('');
    expect(screen.queryByText('Filled from the date as written')).not.toBeInTheDocument();
  });

  it('fills nothing for a range, a month alone or two dates', () => {
    for (const text of ['12.03.2020 to 14.03.2020', 'March 2020', '12.03.2020 and 14.03.2020']) {
      render(<Screen start={row(null)} />);
      typeWritten(text);
      expect((screen.getByLabelText('Date') as HTMLInputElement).value, text).toBe('');
      expect(screen.queryByText('Filled from the date as written')).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('does not fill the Date box again after Undo when the written date is edited', () => {
    render(<Screen start={row(null)} />);
    typeWritten('12.03.2020');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2020-03-12');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    typeWritten('12.03.2020 ');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('');
    expect(screen.queryByText('Filled from the date as written')).not.toBeInTheDocument();
  });

  it('never changes a date the advocate chose', () => {
    render(<Screen start={row('2021-01-05')} />);
    typeWritten('12.03.2020');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2021-01-05');
    expect(screen.queryByText('Filled from the date as written')).not.toBeInTheDocument();
  });

  it('fills each row from its own written date', () => {
    const first = row(null);
    const second: ChronologyEntry = { ...row(null), id: 'c2', dateText: '', event: 'Second event' };
    const Two = () => {
      const [chronology, setChronology] = useState<ChronologyEntry[]>([first, second]);
      const props: FactsAndDatesProps = { facts: [], chronology, contradictions: [],
        onChange: (patch) => { if (patch.chronology !== undefined) setChronology(patch.chronology); } };
      return <FactsAndDates {...props} />;
    };
    render(<Two />);
    const written = screen.getAllByLabelText('Date as written');
    fireEvent.change(written[0]!, { target: { value: '12.03.2020' } });
    fireEvent.change(written[1]!, { target: { value: '1 April 2021' } });
    const dates = screen.getAllByLabelText('Date') as HTMLInputElement[];
    expect(dates.map((input) => input.value)).toEqual(['2020-03-12', '2021-04-01']);
  });
});
