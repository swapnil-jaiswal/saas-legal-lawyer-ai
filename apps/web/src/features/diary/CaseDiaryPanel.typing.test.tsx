// A date typed key by key, and a note kept from an older build.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { changeEntry } from '@arzi/core/caseDiary';
import type { DiaryEntry, DiaryEntryPatch } from '@arzi/core/caseDiary';
import { CaseDiaryPanel } from './CaseDiaryPanel';

const T1 = '2030-01-10T10:00:00.000Z';
const T9 = '2030-01-10T10:00:09.000Z';

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: '', nextDate: null, courtOrJudge: '', toDo: '',
  createdAt: T1, updatedAt: T1, removedAt: null, ...over,
});

function LivePanel({ initial }: { initial: DiaryEntry[] }) {
  const [entries, setEntries] = useState<DiaryEntry[]>(initial);
  const onChange = (id: string, patch: DiaryEntryPatch): void => {
    setEntries((current) => changeEntry(current, id, patch, T9));
  };
  const stored = entries;
  return (
    <>
      <CaseDiaryPanel entries={entries} legacy={{ nextDate: null, orderNote: '' }} undoableId={null}
        onAdd={() => undefined} onChange={onChange} onRemove={() => undefined} onUndo={() => undefined} />
      <output data-testid="stored">{JSON.stringify(stored.map((row) => [row.id, row.hearingDate, row.nextDate]))}</output>
    </>
  );
}

/** Chrome reports '' with validity.badInput while a part of the date is blanked or impossible. */
const setBadInput = (box: Element, badInput: boolean): void => {
  Object.defineProperty(box, 'validity', { configurable: true, get: () => ({ badInput }) });
};

const openPanel = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
};

describe('CaseDiaryPanel words typed in the order, court and to do boxes', () => {
  it('keeps the space before the next word after a word is rubbed out', async () => {
    render(<LivePanel initial={[entry()]} />);
    await openPanel();
    for (const name of ['Order in short', 'Court or judge', 'What is to be done']) {
      const box = screen.getByLabelText(name) as HTMLTextAreaElement;
      await userEvent.type(box, 'Case adjourned today{Backspace>5/}on costs');
      expect(box.value).toBe('Case adjourned on costs');
    }
  });
});

describe('CaseDiaryPanel date typed key by key', () => {
  it('keeps the stored hearing day when the box reports an unfinished date', async () => {
    render(<LivePanel initial={[entry({ hearingDate: '2026-04-02' })]} />);
    await openPanel();
    const box = screen.getByLabelText('Date of hearing') as HTMLInputElement;
    setBadInput(box, true);
    fireEvent.change(box, { target: { value: '' } });
    expect(screen.getByTestId('stored').textContent).toBe('[["e1","2026-04-02",null]]');
    fireEvent.blur(box);
    expect(box.value).toBe('2026-04-02');
  });

  it('clears a stored day blanked part by part when the box leaves with no change event', async () => {
    // Decision in DraftDatesFields.badDate.test.tsx: the last part is removed, the browser reports '' with
    // badInput false and fires no change event. The date the advocate emptied must not stay stored.
    render(<LivePanel initial={[entry({ hearingDate: '2026-04-02', nextDate: '2026-05-20' })]} />);
    await openPanel();
    const hearing = screen.getByLabelText('Date of hearing') as HTMLInputElement;
    setBadInput(hearing, true);
    fireEvent.change(hearing, { target: { value: '' } });
    expect(screen.getByTestId('stored').textContent).toBe('[["e1","2026-04-02","2026-05-20"]]');
    setBadInput(hearing, false);
    fireEvent.blur(hearing);
    expect(hearing.value).toBe('');
    expect(screen.getByTestId('stored').textContent).toBe('[["e1",null,"2026-05-20"]]');

    const next = screen.getByLabelText('Next date') as HTMLInputElement;
    setBadInput(next, true);
    fireEvent.change(next, { target: { value: '' } });
    expect(screen.getByTestId('stored').textContent).toBe('[["e1",null,"2026-05-20"]]');
    setBadInput(next, false);
    fireEvent.blur(next);
    expect(next.value).toBe('');
    expect(screen.getByTestId('stored').textContent).toBe('[["e1",null,null]]');
  });

  it('clears a stored day emptied on purpose with no badInput', async () => {
    render(<LivePanel initial={[entry({ hearingDate: '2026-04-02', nextDate: '2026-05-20' })]} />);
    await openPanel();
    const hearing = screen.getByLabelText('Date of hearing') as HTMLInputElement;
    const next = screen.getByLabelText('Next date') as HTMLInputElement;
    setBadInput(hearing, false);
    fireEvent.change(hearing, { target: { value: '' } });
    fireEvent.blur(hearing);
    expect(hearing.value).toBe('');
    expect(screen.getByTestId('stored').textContent).toBe('[["e1",null,"2026-05-20"]]');
    setBadInput(next, false);
    fireEvent.change(next, { target: { value: '' } });
    fireEvent.blur(next);
    expect(next.value).toBe('');
    expect(screen.getByTestId('stored').textContent).toBe('[["e1",null,null]]');
  });

  it('saves the hearing day only once the year is whole', async () => {
    render(<LivePanel initial={[entry({ hearingDate: null })]} />);
    await openPanel();
    const box = screen.getByLabelText('Date of hearing') as HTMLInputElement;
    for (const partial of ['0002-12-12', '0020-12-12', '0202-12-12']) {
      fireEvent.change(box, { target: { value: partial } });
      expect(box.value).toBe(partial);
      expect(screen.getByTestId('stored').textContent).toBe('[["e1",null,null]]');
    }
    fireEvent.change(box, { target: { value: '2027-12-12' } });
    expect(screen.getByTestId('stored').textContent).toBe('[["e1","2027-12-12",null]]');
  });

  it('keeps both stored days when a fifth digit is typed into a year', async () => {
    render(<LivePanel initial={[entry({ hearingDate: '2026-04-02', nextDate: '2026-05-20' })]} />);
    await openPanel();
    for (const name of ['Date of hearing', 'Next date']) {
      const box = screen.getByLabelText(name) as HTMLInputElement;
      expect(box.max).toBe('9999-12-31');
      fireEvent.change(box, { target: { value: '20266-05-20' } });
      fireEvent.blur(box);
    }
    expect(screen.getByTestId('stored').textContent).toBe('[["e1","2026-04-02","2026-05-20"]]');
    expect((screen.getByLabelText('Next date') as HTMLInputElement).value).toBe('2026-05-20');
  });
});
