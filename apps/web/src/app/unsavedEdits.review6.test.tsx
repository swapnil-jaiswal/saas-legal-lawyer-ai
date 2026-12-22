// Stage 6 review fixes to the unsaved-edits guard: every pending edit is answered before the action runs; a save the
// editor refuses stops there and runs nothing; Keep editing gives the keyboard back; the browser asks before the
// page is closed while an edit is pending; and the app reaches the same guard through a ref, with a callback when the
// advocate keeps editing.
import { describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import type { RefObject } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnsavedEditsContext, useReportUnsaved, useUnsavedGuard } from './unsavedEdits';
import type { UnsavedEntry, UnsavedGuardHandle } from './unsavedEdits';

const Reporter = ({ id, entry }: { id: string; entry: UnsavedEntry | null }) => {
  useReportUnsaved(id, entry);
  return null;
};

interface HarnessProps {
  entries: readonly (readonly [string, UnsavedEntry | null])[];
  action: () => void;
  onKeep?: () => void;
  handleRef?: RefObject<UnsavedGuardHandle | null>;
}

function Harness({ entries, action, onKeep, handleRef }: HarnessProps) {
  const { edits, guard, choice } = useUnsavedGuard(handleRef);
  return (
    <UnsavedEditsContext.Provider value={edits}>
      {entries.map(([id, entry]) => <Reporter key={id} id={id} entry={entry} />)}
      <input aria-label="Paragraph text" />
      <button type="button" onClick={() => guard(action, onKeep)}>Leave</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}

const GROUP = { name: 'You have an unfinished edit.' };

describe('the unsaved-edits guard after review 6', () => {
  it('asks about every pending edit in turn and runs the action only once all are answered', async () => {
    const order: string[] = [];
    const a = { save: vi.fn(() => { order.push('save a'); return true; }), discard: vi.fn() };
    const b = { save: vi.fn(), discard: vi.fn(() => { order.push('discard b'); }) };
    const action = vi.fn(() => { order.push('action'); });
    const entries = [['a', a], ['b', b]] as const;
    render(<Harness entries={entries} action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    // The second edit is asked about, with the keyboard on Keep editing again; nothing has run yet.
    expect(screen.getByRole('group', GROUP)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
    expect(action).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(order).toEqual(['save a', 'discard b', 'action']);
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group', GROUP)).not.toBeInTheDocument();
  });

  it('runs nothing when the editor refuses the save, keeps the edit pending and calls onKeep', async () => {
    const entry = { save: vi.fn(() => false), discard: vi.fn() };
    const action = vi.fn();
    const onKeep = vi.fn();
    const handleRef = createRef<UnsavedGuardHandle | null>();
    const entries = [['p1', entry]] as const;
    render(<Harness entries={entries} action={action} onKeep={onKeep} handleRef={handleRef} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(entry.save).toHaveBeenCalledTimes(1);
    expect(action).not.toHaveBeenCalled();
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group', GROUP)).not.toBeInTheDocument();
    expect(handleRef.current?.pending()).toEqual(['p1']);
  });

  it('shows a save-refused note in a live region that was already there, and clears it when its edit goes', async () => {
    const entry = { save: vi.fn(() => false), discard: vi.fn(), refusedNote: () => 'Kept words reason.' };
    const action = vi.fn();
    const entries = [['p1', entry]] as const;
    const view = render(<Harness entries={entries} action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    const live = document.querySelector('[role="status"][data-save-refused-note]');
    expect(live).not.toBeNull();
    expect(live).toHaveTextContent('');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(live).toHaveTextContent('Kept words reason.');
    expect(action).not.toHaveBeenCalled();
    view.rerender(<Harness entries={[['p1', null]]} action={action} />);
    expect(document.querySelector('[role="status"][data-save-refused-note]')).toBeEmptyDOMElement();
  });

  it('Keep editing puts the keyboard back on the control that held it and calls onKeep', async () => {
    const entry = { save: vi.fn(), discard: vi.fn() };
    const action = vi.fn();
    const onKeep = vi.fn();
    const handleRef = createRef<UnsavedGuardHandle | null>();
    const entries = [['p1', entry]] as const;
    render(<Harness entries={entries} action={action} onKeep={onKeep} handleRef={handleRef} />);
    const field = screen.getByRole('textbox', { name: 'Paragraph text' });
    field.focus();
    // The app asks through the handle while the keyboard is in the field.
    act(() => { handleRef.current?.guard(action, onKeep); });
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(field).toHaveFocus();
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(action).not.toHaveBeenCalled();
  });

  it('exposes the guard through the ref while mounted and empties it on unmount', () => {
    const handleRef = createRef<UnsavedGuardHandle | null>();
    const action = vi.fn();
    const view = render(<Harness entries={[]} action={vi.fn()} handleRef={handleRef} />);
    expect(handleRef.current).not.toBeNull();
    act(() => { handleRef.current?.guard(action); });
    expect(action).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(handleRef.current).toBeNull();
  });

  it('asks the browser before the page closes only while an edit is pending', () => {
    const entry = { save: vi.fn(), discard: vi.fn() };
    const pendingView = render(<Harness entries={[['p1', entry]]} action={vi.fn()} />);
    const asked = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(asked);
    expect(asked.defaultPrevented).toBe(true);
    pendingView.unmount();

    render(<Harness entries={[]} action={vi.fn()} />);
    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
  });
});
