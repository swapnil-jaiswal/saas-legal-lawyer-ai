// The reference-papers switch goes off while the unsaved-words question is open. The question was drawn with Save, so
// Save changes is still pressed; it must not save, must not run the action behind the question, and must say why. The
// entry is reported straight to the store, the way CoveragePanel does it, so the question is not drawn again.
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnsavedEditsContext, useUnsavedGuard } from './unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from './unsavedEdits';

const PAPER_ID = 'reference_paper:p1:12';
const BLOCKED = 'Reference papers are switched off. Turn them back on to save these words.';
const NOT_SAVED = 'Reference papers are switched off, so your typed words were not saved. They are kept while this draft is open and can be saved when reference papers are switched on again.';

interface Box {
  edits: UnsavedEdits | null;
}

interface HarnessProps {
  box: Box;
  action: () => void;
  onKeep: () => void;
}

function Harness({ box, action, onKeep }: HarnessProps) {
  const { edits, guard, choice } = useUnsavedGuard();
  box.edits = edits;
  return (
    <UnsavedEditsContext.Provider value={edits}>
      <button type="button" onClick={() => guard(action, onKeep)}>Leave</button>
      <button type="button" onClick={() => guard(action, onKeep, (id) => id.startsWith('paragraph:'))}>Leave paragraph</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}

const GROUP = { name: 'You have an unfinished edit.' };

// The switch goes off after the question has opened: the store holds the words with the reason, the screen does not.
const switchOff = (box: Box, id: string, entry: UnsavedEntry): void => {
  act(() => {
    box.edits?.report(id, { ...entry, blocked: BLOCKED, blockedNote: NOT_SAVED });
  });
};

describe('the unsaved-words question when the reference-papers switch goes off', () => {
  it('Save changes saves nothing, runs nothing, closes the question and says the words were not saved', async () => {
    const box: Box = { edits: null };
    const entry = { save: vi.fn(() => true), discard: vi.fn() };
    const action = vi.fn();
    const onKeep = vi.fn();
    render(<Harness box={box} action={action} onKeep={onKeep} />);
    box.edits?.report(PAPER_ID, entry);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByRole('group', GROUP)).toBeInTheDocument();
    switchOff(box, PAPER_ID, entry);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(entry.save).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group', GROUP)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
    expect(screen.getByRole('button', { name: 'Leave' })).toHaveFocus();
  });

  it('Keep editing drops the action, keeps the words pending and gives the keyboard back', async () => {
    const box: Box = { edits: null };
    const entry = { save: vi.fn(() => true), discard: vi.fn() };
    const action = vi.fn();
    const onKeep = vi.fn();
    render(<Harness box={box} action={action} onKeep={onKeep} />);
    box.edits?.report(PAPER_ID, entry);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    switchOff(box, PAPER_ID, entry);
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(entry.save).not.toHaveBeenCalled();
    expect(entry.discard).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group', GROUP)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Leave' })).toHaveFocus();
  });

  it('Discard changes drops the words as asked, then runs the action once', async () => {
    const box: Box = { edits: null };
    const entry = { save: vi.fn(() => true), discard: vi.fn() };
    const action = vi.fn();
    const onKeep = vi.fn();
    render(<Harness box={box} action={action} onKeep={onKeep} />);
    box.edits?.report(PAPER_ID, entry);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    switchOff(box, PAPER_ID, entry);
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(entry.save).not.toHaveBeenCalled();
    expect(entry.discard).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledTimes(1);
    expect(onKeep).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('with the switch on, Save changes saves the words, runs the action and shows no alert', async () => {
    const box: Box = { edits: null };
    const entry = { save: vi.fn(() => true), discard: vi.fn() };
    const action = vi.fn();
    const onKeep = vi.fn();
    render(<Harness box={box} action={action} onKeep={onKeep} />);
    box.edits?.report(PAPER_ID, entry);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(entry.save).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledTimes(1);
    expect(onKeep).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('words of another form are not affected: their question saves them and runs its action', async () => {
    const box: Box = { edits: null };
    const paper = { save: vi.fn(() => true), discard: vi.fn() };
    const paragraph = { save: vi.fn(() => true), discard: vi.fn() };
    const action = vi.fn();
    const onKeep = vi.fn();
    render(<Harness box={box} action={action} onKeep={onKeep} />);
    box.edits?.report(PAPER_ID, paper);
    box.edits?.report('paragraph:p2', paragraph);
    switchOff(box, PAPER_ID, paper);
    await userEvent.click(screen.getByRole('button', { name: 'Leave paragraph' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(paragraph.save).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledTimes(1);
    expect(paper.save).not.toHaveBeenCalled();
    expect(onKeep).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(box.edits?.pending()).toEqual([PAPER_ID]);
  });
});
