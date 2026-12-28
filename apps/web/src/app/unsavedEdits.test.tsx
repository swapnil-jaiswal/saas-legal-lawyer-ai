// The unsaved-edits store (design stage 6, piece K; decision 6.6). What must hold: with nothing pending the guard
// runs the action at once; with a pending edit it shows the one choice and keeps the action; Save changes and
// Discard changes each finish the entry, then run the kept action exactly once; Keep editing drops the action and
// touches nothing; leaving the screen clears the report; and a reporter that builds a fresh entry on every render
// reports once, never in a loop, while its reported entry still reaches the latest words.
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnsavedEditsContext, useReportUnsaved, useUnsavedGuard } from './unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from './unsavedEdits';

const Reporter = ({ id, entry }: { id: string; entry: UnsavedEntry | null }) => {
  useReportUnsaved(id, entry);
  return null;
};

interface HarnessProps {
  entry: UnsavedEntry | null;
  action: () => void;
  id?: string;
}

let lastEdits: UnsavedEdits | null = null;

function Harness({ entry, action, id = 'p1' }: HarnessProps) {
  const { edits, guard, choice } = useUnsavedGuard();
  lastEdits = edits;
  return (
    <UnsavedEditsContext.Provider value={edits}>
      <Reporter id={id} entry={entry} />
      <button type="button" onClick={() => guard(action)}>Leave</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}

const makeEntry = () => ({ save: vi.fn(), discard: vi.fn() });

describe('useUnsavedGuard', () => {
  it('runs the action at once when nothing is pending, and shows no choice', async () => {
    const action = vi.fn();
    render(<Harness entry={null} action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
  });

  it('shows the one choice with the pending edit, and holds the action until it is answered', async () => {
    const action = vi.fn();
    const entry = makeEntry();
    const view = render(<Harness entry={entry} action={action} />);
    const first = lastEdits;
    view.rerender(<Harness entry={entry} action={action} />);
    // One stable edits object across renders, so an effect or provider never sees a new one.
    expect(lastEdits).toBe(first);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    const choice = screen.getByRole('group', { name: 'You have an unfinished edit.' });
    expect(choice).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
    expect(action).not.toHaveBeenCalled();
    expect(entry.save).not.toHaveBeenCalled();
    expect(entry.discard).not.toHaveBeenCalled();
  });

  it('Save changes saves, then runs the kept action exactly once', async () => {
    const order: string[] = [];
    const action = vi.fn(() => { order.push('action'); });
    const entry = { save: vi.fn(() => { order.push('save'); }), discard: vi.fn() };
    render(<Harness entry={entry} action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(entry.save).toHaveBeenCalledTimes(1);
    expect(entry.discard).not.toHaveBeenCalled();
    expect(action).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['save', 'action']);
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
    expect(lastEdits?.pending()).toEqual([]);
  });

  it('Discard changes discards, then runs the kept action exactly once', async () => {
    const order: string[] = [];
    const action = vi.fn(() => { order.push('action'); });
    const entry = { save: vi.fn(), discard: vi.fn(() => { order.push('discard'); }) };
    render(<Harness entry={entry} action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(entry.discard).toHaveBeenCalledTimes(1);
    expect(entry.save).not.toHaveBeenCalled();
    expect(action).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['discard', 'action']);
    expect(lastEdits?.pending()).toEqual([]);
  });

  it('Keep editing drops the action and does nothing else', async () => {
    const action = vi.fn();
    const entry = makeEntry();
    render(<Harness entry={entry} action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(entry.save).not.toHaveBeenCalled();
    expect(entry.discard).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
    // The edit is still pending, ready to be guarded again.
    expect(lastEdits?.pending()).toEqual(['p1']);
  });
});

describe('useReportUnsaved', () => {
  // Review 6b (Opus M2 / Sol 2 residue) changes this on purpose: an editor that unmounts while it still holds words
  // (a document tab switched) keeps its entry at draft scope, with its save and discard, until saved or discarded.
  // The entry only goes with the workspace's own store.
  it('reports while the editor is on the screen and keeps its report at draft scope when the editor unmounts', async () => {
    const entry = makeEntry();
    const action = vi.fn();
    const Scoped = ({ shown }: { shown: boolean }) => {
      const { edits, guard, choice } = useUnsavedGuard();
      lastEdits = edits;
      return (
        <UnsavedEditsContext.Provider value={edits}>
          {shown ? <Reporter id="p1" entry={entry} /> : null}
          <button type="button" onClick={() => guard(action)}>Leave</button>
          {choice}
        </UnsavedEditsContext.Provider>
      );
    };
    const view = render(<Scoped shown />);
    expect(lastEdits?.pending()).toEqual(['p1']);
    view.rerender(<Scoped shown={false} />);
    expect(lastEdits?.pending()).toEqual(['p1']);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(entry.save).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledTimes(1);
    expect(lastEdits?.pending()).toEqual([]);
  });

  it('takes back the report when the entry turns null without unmounting', () => {
    const entry = makeEntry();
    const view = render(<Harness entry={entry} action={vi.fn()} />);
    expect(lastEdits?.pending()).toEqual(['p1']);
    view.rerender(<Harness entry={null} action={vi.fn()} />);
    expect(lastEdits?.pending()).toEqual([]);
  });

  it('reports once for a reporter rendered 50 times with a fresh entry each time, and reaches the latest entry', () => {
    const report = vi.fn();
    const edits: UnsavedEdits = { report, pending: () => [] };
    const saves: ReturnType<typeof vi.fn>[] = [];
    const Fresh = ({ tick }: { tick: number }) => {
      void tick;
      // A new entry object on every render, as an editor that builds its handlers inline would make.
      const entry = { save: vi.fn(), discard: vi.fn() };
      saves.push(entry.save);
      return (
        <UnsavedEditsContext.Provider value={edits}>
          <Reporter id="p1" entry={entry} />
        </UnsavedEditsContext.Provider>
      );
    };
    const view = render(<Fresh tick={0} />);
    expect(report).toHaveBeenCalledTimes(1);
    for (let tick = 1; tick <= 50; tick += 1) view.rerender(<Fresh tick={tick} />);
    // One effect run, not fifty: the hook follows the id and nullness, never the entry object's identity.
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('p1', expect.anything());
    // The reported entry is one stable object that always reaches the latest render's handlers.
    const reported = report.mock.calls[0]?.[1] as UnsavedEntry;
    reported.save();
    expect(saves).toHaveLength(51);
    expect(saves[50]).toHaveBeenCalledTimes(1);
    expect(saves[0]).not.toHaveBeenCalled();
  });
});

describe('the keyboard after the choice is answered', () => {
  it.each(['Save changes', 'Discard changes'])('goes back to the control that was pressed (%s)', async (answer) => {
    const Once = () => {
      const [entry, setEntry] = useState<UnsavedEntry | null>(() => ({
        save: () => { setEntry(null); return true; }, discard: () => setEntry(null) }));
      return <Harness entry={entry} action={() => undefined} />;
    };
    render(<Once />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: answer }));
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave' })).toHaveFocus();
  });
});
