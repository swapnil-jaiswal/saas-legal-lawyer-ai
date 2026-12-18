// Dictate in the case diary: under the order note and the to-do with their character limits, and no Dictate for the
// court or judge line.
import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DIARY_NOTE_MAX, DIARY_TEXT_MAX } from '@arzi/core/caseDiary';
import type { DiaryEntry } from '@arzi/core/caseDiary';
import { UiLangProvider } from '../../i18n/language';
import { CaseDiaryPanel } from './CaseDiaryPanel';

vi.mock('../dictation/BoxDictation', () => ({
  BoxDictation: (props: { placement?: string; label?: string; maxLength?: number }) =>
    createElement(
      'div',
      {
        className: props.placement === 'bar' ? 'box-dictation box-dictation--bar' : 'box-dictation',
        'data-placement': props.placement ?? 'under',
        'data-label': props.label ?? '',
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

const openPanel = (lang: 'en' | 'hi' = 'en') => {
  render(
    <UiLangProvider value={lang}>
      <CaseDiaryPanel
        entries={ENTRIES}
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

describe('CaseDiaryPanel Dictate placement', () => {
  it('keeps Dictate under the order note and to-do with their limits, and drops it from the court or judge line', () => {
    openPanel();
    const note = screen.getByRole('textbox', { name: 'Order in short' });
    expect(note.nextElementSibling).toHaveClass('box-dictation');
    expect(note.nextElementSibling).not.toHaveClass('box-dictation--bar');
    expect(note.nextElementSibling).toHaveAttribute('data-placement', 'under');
    expect(note.nextElementSibling).toHaveAttribute('data-label', 'Order in short');
    expect(note.nextElementSibling).toHaveAttribute('data-max', String(DIARY_NOTE_MAX));

    const court = screen.getByRole('textbox', { name: 'Court or judge' });
    expect(court.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false);
    expect(court.parentElement!.querySelector('.box-dictation')).toBeNull();

    const toDo = screen.getByRole('textbox', { name: 'What is to be done' });
    expect(toDo.nextElementSibling).toHaveClass('box-dictation');
    expect(toDo.nextElementSibling).toHaveAttribute('data-label', 'What is to be done');
    expect(toDo.nextElementSibling).toHaveAttribute('data-max', String(DIARY_TEXT_MAX));
    expect(document.querySelectorAll('.box-dictation')).toHaveLength(2);
  });

  it('names the boxes in Hindi', () => {
    openPanel('hi');
    const labels = Array.from(document.querySelectorAll('.box-dictation')).map((el) => el.getAttribute('data-label'));
    expect(labels).toEqual(['आदेश संक्षेप में', 'क्या करना है']);
  });
});
