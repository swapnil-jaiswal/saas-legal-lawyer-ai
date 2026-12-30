// Dictate targets in the case diary: one for the order note and the to-do with their character limits, and none for
// the court or judge line. Each label names the entry by its date then the field, and numbers entries that share a
// date or have none, so no two boxes on the screen carry the same label (DDEC 2). The boxes live on the Brief stage.
import type { RefObject } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DIARY_NOTE_MAX, DIARY_TEXT_MAX } from '@arzi/core/caseDiary';
import type { DiaryEntry } from '@arzi/core/caseDiary';
import { UiLangProvider } from '../../i18n/language';
import { CaseDiaryPanel } from './CaseDiaryPanel';

type BoxProps = {
  boxKey: string; label?: string; tab?: string; maxLength?: number; placement?: string;
  boxRef?: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
};
const boxes = vi.hoisted(() => new Map<string, BoxProps>());

// L1: keyed by mounted instance, not boxKey, so a repeated box (or a repeated key) is never collapsed into one entry.
vi.mock('../dictation/BoxDictation', async () => {
  const { useEffect, useId } = await import('react');
  const BoxDictation = (props: BoxProps) => {
    const id = useId();
    boxes.set(id, props);
    useEffect(() => () => { boxes.delete(id); }, [id]);
    return null;
  };
  return { BoxDictation };
});

const boxList = (): BoxProps[] => [...boxes.values()];
const boxFor = (boxKey: string): BoxProps => {
  const found = boxList().filter((box) => box.boxKey === boxKey);
  expect(found).toHaveLength(1);
  return found[0]!;
};
const labelsOnScreen = (): string[] => boxList().map((box) => box.label ?? '');

beforeEach(() => {
  boxes.clear();
});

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

describe('CaseDiaryPanel Dictate targets', () => {
  it('gives the order note and to-do a target with their limits, and none to the court or judge line', () => {
    openPanel();
    expect(boxList().map((box) => box.boxKey)).toEqual(['diary:e1:order_note', 'diary:e1:to_do']);
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
    // L2: the order note's label is tied to the order note's own textbox.
    expect(boxFor('diary:e1:order_note').boxRef?.current).toBe(screen.getByRole('textbox', { name: 'Order in short' }));
    expect(boxList()[0]).toMatchObject({
      boxKey: 'diary:e1:order_note',
      label: '2 Apr 2026: Order in short',
      tab: 'brief',
      maxLength: DIARY_NOTE_MAX,
    });
    expect(boxList()[1]).toMatchObject({
      boxKey: 'diary:e1:to_do',
      label: '2 Apr 2026: What is to be done',
      tab: 'brief',
      maxLength: DIARY_TEXT_MAX,
    });
    for (const box of boxList()) expect(box.placement).toBeUndefined();
    // No per-box Dictate strip is drawn any more; the single bar owns the button.
    expect(document.querySelector('.box-dictation, .dictate__button')).toBeNull();
  });

  it('names the boxes in Hindi with the date, then the field', () => {
    openPanel('hi');
    expect(labelsOnScreen()).toEqual(['2 अप्रैल 2026: आदेश संक्षेप में', '2 अप्रैल 2026: क्या करना है']);
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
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
      '2 Apr 2026 (1): Order in short', '2 Apr 2026 (1): What is to be done',
      '2 Apr 2026 (2): Order in short', '2 Apr 2026 (2): What is to be done',
      'Entry 3: Order in short', 'Entry 3: What is to be done',
    ]);
    expect(new Set(labels).size).toBe(labels.length);
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
    for (const label of labels) expect(label.trim()).not.toBe('');
    for (const box of boxList()) expect(box.tab).toBe('brief');
  });
});
