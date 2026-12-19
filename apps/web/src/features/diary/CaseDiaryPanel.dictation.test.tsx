// Dictate in the case diary: under the order note and the to-do with their character limits, and no Dictate for the
// court or judge line. Each label names the entry by its date then the field, and numbers entries that share a date
// or have none, so no two boxes on the screen carry the same label (DDEC 2). The boxes live on the Brief stage.
import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DIARY_NOTE_MAX, DIARY_TEXT_MAX } from '@arzi/core/caseDiary';
import type { DiaryEntry } from '@arzi/core/caseDiary';
import { UiLangProvider } from '../../i18n/language';
import { CaseDiaryPanel } from './CaseDiaryPanel';

vi.mock('../dictation/BoxDictation', () => ({
  BoxDictation: (props: { placement?: string; label?: string; tab?: string; maxLength?: number }) =>
    createElement(
      'div',
      {
        className: props.placement === 'bar' ? 'box-dictation box-dictation--bar' : 'box-dictation',
        'data-placement': props.placement ?? 'under',
        'data-label': props.label ?? '',
        'data-tab': props.tab ?? '',
        'data-max': props.maxLength === undefined ? '' : String(props.maxLength),
      },
      createElement('button', { type: 'button' }, 'Dictate'),
    ),
}));

const ENTRIES: DiaryEntry[] = [{
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Matter adjourned.', nextDate: '2026-05-20',
  courtOrJudge: 'Court room 4', toDo: 'File the counter affidavit',
  createdAt: '2030-01-10T10:00:00.000Z', updatedAt: '2030-01-10T10:00:00.000Z', removedAt: null,
}];
const noop = vi.fn();

const openPanel = (lang: 'en' | 'hi' = 'en', entries: DiaryEntry[] = ENTRIES) => {
  render(
    <UiLangProvider value={lang}>
      <CaseDiaryPanel
        entries={entries}
        legacy={{ nextDate: null, orderNote: '' }}
        undoableId={null}
        onAdd={noop}
        onChange={noop}
        onRemove={noop}
        onUndo={noop}
      />
    </UiLangProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: lang === 'hi' ? 'केस डायरी' : 'Case diary' }));
};

const labelsOnScreen = (): string[] =>
  Array.from(document.querySelectorAll('.box-dictation')).map((el) => el.getAttribute('data-label') ?? '');

describe('CaseDiaryPanel Dictate placement', () => {
  it('keeps Dictate under the order note and to-do with their limits, and drops it from the court or judge line', () => {
    openPanel();
    const note = screen.getByRole('textbox', { name: 'Order in short' });
    expect(note.nextElementSibling).toHaveClass('box-dictation');
    expect(note.nextElementSibling).not.toHaveClass('box-dictation--bar');
    expect(note.nextElementSibling).toHaveAttribute('data-placement', 'under');
    expect(note.nextElementSibling).toHaveAttribute('data-label', '2026-04-02: Order in short');
    expect(note.nextElementSibling).toHaveAttribute('data-tab', 'brief');
    expect(note.nextElementSibling).toHaveAttribute('data-max', String(DIARY_NOTE_MAX));

    const court = screen.getByRole('textbox', { name: 'Court or judge' });
    expect(court.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false);
    expect(court.parentElement!.querySelector('.box-dictation')).toBeNull();

    const toDo = screen.getByRole('textbox', { name: 'What is to be done' });
    expect(toDo.nextElementSibling).toHaveClass('box-dictation');
    expect(toDo.nextElementSibling).toHaveAttribute('data-label', '2026-04-02: What is to be done');
    expect(toDo.nextElementSibling).toHaveAttribute('data-tab', 'brief');
    expect(toDo.nextElementSibling).toHaveAttribute('data-max', String(DIARY_TEXT_MAX));
    expect(document.querySelectorAll('.box-dictation')).toHaveLength(2);
  });

  it('names the boxes in Hindi with the date, then the field', () => {
    openPanel('hi');
    expect(labelsOnScreen()).toEqual(['2026-04-02: आदेश संक्षेप में', '2026-04-02: क्या करना है']);
  });

  it('gives every diary box a unique, non-empty label on one screen, numbering a shared date and an undated entry', () => {
    const mk = (id: string, hearingDate: string | null, updatedAt: string): DiaryEntry => ({
      id, hearingDate, orderNote: 'Note', nextDate: null, courtOrJudge: '', toDo: 'Step',
      createdAt: '2030-01-10T10:00:00.000Z', updatedAt, removedAt: null,
    });
    // e2 and e1 share a hearing date; e2 was updated later, so it is the first row; e3 has no date at all.
    openPanel('en', [
      mk('e1', '2026-04-02', '2030-01-10T10:00:00.000Z'),
      mk('e2', '2026-04-02', '2030-01-11T10:00:00.000Z'),
      mk('e3', null, '2030-01-12T10:00:00.000Z'),
    ]);
    const labels = labelsOnScreen();
    expect(labels).toEqual([
      '2026-04-02 (1): Order in short', '2026-04-02 (1): What is to be done',
      '2026-04-02 (2): Order in short', '2026-04-02 (2): What is to be done',
      'Entry 3: Order in short', 'Entry 3: What is to be done',
    ]);
    expect(new Set(labels).size).toBe(labels.length);
    for (const label of labels) expect(label.trim()).not.toBe('');
    for (const el of Array.from(document.querySelectorAll('.box-dictation'))) {
      expect(el).toHaveAttribute('data-tab', 'brief');
    }
  });
});
