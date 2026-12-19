// Piece Q2 (DeepSeek M3): Cancel in ParagraphEditor asks first while the bar holds a dictation session for this box
// (listening, writing, review or paused), as Escape already does, instead of closing the box with its text waiting.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Paragraph } from '@arzi/core/matter';
import { DictationBarContext } from '../dictation/dictationBar';
import type { DictationBar, DictationBarTarget } from '../dictation/dictationBar';
import { ParagraphEditor, resetPendingParagraphEdits } from './ParagraphEditor';

beforeEach(() => {
  resetPendingParagraphEdits();
  onSave.mockClear();
  discardDictation.mockClear();
});

const PARAGRAPH: Paragraph = { id: 'p4', text: 'Stored words.', factIds: [], basis: null };
const BOX_KEY = 'paragraph:p4:text';
const onSave = vi.fn();
const discardDictation = vi.fn();
const noop = vi.fn();
const asText = (text: string): string => text;

const thisBox: DictationBarTarget = { boxKey: BOX_KEY, label: 'Facts: paragraph 4', tab: 'draft', visible: true };
const otherBox: DictationBarTarget = { boxKey: 'paragraph:p9:text', label: 'Facts: paragraph 9', tab: 'draft', visible: true };

const barWith = (over: Partial<DictationBar> = {}): DictationBar => ({
  enabled: true,
  phase: 'listening',
  target: thisBox,
  elapsedMs: 1200,
  level: 0.4,
  secondsLeftToday: 1800,
  text: 'dictated words not yet inserted',
  newest: null,
  gaps: [],
  canInsert: false,
  canUndo: false,
  language: 'en',
  errorText: null,
  start: noop,
  stop: noop,
  insert: noop,
  discard: discardDictation,
  undo: noop,
  retry: noop,
  dropGap: noop,
  showTarget: noop,
  setText: noop,
  setLanguage: noop,
  ...over,
});

const LISTENING_BAR = barWith({ phase: 'listening' });
const WRITING_BAR = barWith({ phase: 'writing' });
const REVIEW_BAR = barWith({ phase: 'review', canInsert: true });
const PAUSED_BAR = barWith({ phase: 'paused' });
const IDLE_BAR = barWith({ phase: 'idle', target: null, text: '' });
const OTHER_BOX_BAR = barWith({ target: otherBox });
const IN_PROGRESS: readonly (readonly [string, DictationBar])[] = [
  ['listening', LISTENING_BAR],
  ['writing', WRITING_BAR],
  ['review', REVIEW_BAR],
  ['paused', PAUSED_BAR],
];

const mount = (bar: DictationBar) =>
  render(
    <DictationBarContext.Provider value={bar}>
      <ParagraphEditor paragraph={PARAGRAPH} label="4" render={asText} disabled={false} onSave={onSave} />
    </DictationBarContext.Provider>,
  );

const open = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
  return screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
};
const choice = () => screen.queryByRole('group', { name: 'You have an unfinished edit.' });

describe('Cancel in ParagraphEditor while dictation is in progress', () => {
  it.each(IN_PROGRESS)('asks first while the bar is %s for this paragraph, instead of closing the box', async (_phase, bar) => {
    mount(bar);
    const box = await open();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(choice()).toBeInTheDocument();
    expect(box).toBeInTheDocument();
    expect(box.value).toBe('Stored words.');
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
  });

  it('Discard changes closes the box and discards the dictated words too, which was asked first', async () => {
    mount(REVIEW_BAR);
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    expect(discardDictation).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('closes at once on Cancel when the bar is idle or its target is another box', async () => {
    for (const bar of [IDLE_BAR, OTHER_BOX_BAR]) {
      const view = mount(bar);
      await open();
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(choice()).not.toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
      expect(discardDictation).not.toHaveBeenCalled();
      view.unmount();
      resetPendingParagraphEdits();
    }
  });
});
