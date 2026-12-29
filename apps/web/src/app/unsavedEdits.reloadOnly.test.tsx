// A reload-only entry (a typed, unsent question in a document reading) is asked about by the Reload of the
// new-version line and nowhere else, and the Reload question closes when the reading it waited for finishes.
import { createRef } from 'react';
import type { RefObject } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnsavedEditsContext, useReportUnsaved, useUnsavedGuard } from './unsavedEdits';
import type { UnsavedEntry, UnsavedGuardHandle } from './unsavedEdits';

const Reporter = ({ id, entry }: { id: string; entry: UnsavedEntry | null }) => {
  useReportUnsaved(id, entry);
  return null;
};

const GROUP = { name: 'You have an unfinished edit.' };
const DOC_READING = 'The document is still being read. If you leave this draft, the answer is lost.';

interface Props {
  entries: readonly (readonly [string, UnsavedEntry])[];
  handleRef: RefObject<UnsavedGuardHandle | null>;
  action: () => void;
  leaves?: boolean | 'reload';
  reloadDue?: boolean;
}

function Harness({ entries, handleRef, action, leaves = false, reloadDue = false }: Props) {
  const { edits, choice } = useUnsavedGuard(handleRef, false, false, reloadDue);
  return (
    <UnsavedEditsContext.Provider value={edits}>
      {entries.map(([id, entry]) => <Reporter key={id} id={id} entry={entry} />)}
      <button type="button" onClick={() => { handleRef.current?.guard(action, undefined, leaves); }}>Leave</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}

const reloadOnly = (): UnsavedEntry => ({
  save: vi.fn(() => false), discard: vi.fn(), blocked: 'A typed question is not saved until it is sent.',
  reloadOnly: true,
});

describe('a reload-only entry', () => {
  it('is not named by pending(), an ordinary leave runs at once and the browser does not ask', async () => {
    const ref = createRef<UnsavedGuardHandle>();
    const action = vi.fn();
    const entry = reloadOnly();
    render(<Harness entries={[['question:reading:d1', entry]]} handleRef={ref} action={action} />);
    expect(ref.current?.pending()).toEqual([]);
    expect(ref.current?.pending('reload')).toEqual(['question:reading:d1']);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group', GROUP)).toBeNull();
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });

  it('is asked about by the Reload of the new-version line, and Discard clears it and runs the reload', async () => {
    const ref = createRef<UnsavedGuardHandle>();
    const action = vi.fn();
    const entry = reloadOnly();
    render(<Harness entries={[['question:reading:d1', entry]]} handleRef={ref} action={action} leaves="reload" />);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByRole('group', GROUP)).toBeInTheDocument();
    expect(screen.getByText('A typed question is not saved until it is sent.')).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(entry.discard).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledTimes(1);
    expect(ref.current?.pending('reload')).toEqual([]);
  });
});

describe('the Reload question for a document reading', () => {
  it('closes when the reading finishes while the question is open', () => {
    const ref = createRef<UnsavedGuardHandle>();
    const action = vi.fn();
    const entries = [] as const;
    const { rerender } = render(<Harness entries={entries} handleRef={ref} action={action} leaves="reload" reloadDue />);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByText(DOC_READING)).toBeInTheDocument();
    rerender(<Harness entries={entries} handleRef={ref} action={action} leaves="reload" reloadDue={false} />);
    expect(screen.queryByText(DOC_READING)).toBeNull();
    expect(action).not.toHaveBeenCalled();
  });
});
