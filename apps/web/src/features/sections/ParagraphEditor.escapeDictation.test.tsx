// Piece PB1 (the single Dictate bar, decision DDEC 12 and Fable 4): Escape in the paragraph editor asks first when
// dictation is in progress for this box, instead of closing the box and leaving the dictated text in the bar with no
// box to go into. The question is the app's own inline choice for unfinished edits (UnsavedChoice).
import { fireEvent, render, screen } from '@testing-library/react';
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

const thisBox: DictationBarTarget = { boxKey: BOX_KEY, label: 'Paragraph 4', tab: 'draft', visible: true };
const otherBox: DictationBarTarget = { boxKey: 'paragraph:p9:text', label: 'Paragraph 9', tab: 'draft', visible: true };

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

describe('Escape in ParagraphEditor while dictation is in progress', () => {
  it.each(IN_PROGRESS)('asks first while the bar is %s for this paragraph, instead of closing the box', async (_phase, bar) => {
    mount(bar);
    const box = await open();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(choice()).toBeInTheDocument();
    expect(box).toBeInTheDocument();
    expect(box.value).toBe('Stored words.');
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
  });

  it('Keep editing keeps the box open with its place as the dictation target, and drops nothing', async () => {
    mount(LISTENING_BAR);
    const box = await open();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(choice()).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Paragraph text' })).toHaveFocus();
    expect(box.value).toBe('Stored words.');
    expect(onSave).not.toHaveBeenCalled();
    expect(discardDictation).not.toHaveBeenCalled();
  });

  it('Save changes saves the typed words and keeps the box open, so the dictated text still has its box', async () => {
    mount(LISTENING_BAR);
    await open();
    await userEvent.type(screen.getByRole('textbox', { name: 'Paragraph text' }), ' More words.');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('p4', 'Stored words. More words.');
    expect(screen.getByRole('textbox', { name: 'Paragraph text' })).toBeInTheDocument();
    expect(choice()).not.toBeInTheDocument();
    expect(discardDictation).not.toHaveBeenCalled();
  });

  it('Discard changes closes the box and discards the dictated words too, which was asked first', async () => {
    mount(LISTENING_BAR);
    await open();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    expect(discardDictation).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('closes at once on Escape when the bar is idle or its target is another box', async () => {
    for (const bar of [IDLE_BAR, OTHER_BOX_BAR]) {
      const view = mount(bar);
      await open();
      fireEvent.keyDown(screen.getByRole('textbox', { name: 'Paragraph text' }), { key: 'Escape' });
      expect(choice()).not.toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
      expect(discardDictation).not.toHaveBeenCalled();
      view.unmount();
      resetPendingParagraphEdits();
    }
  });
});
