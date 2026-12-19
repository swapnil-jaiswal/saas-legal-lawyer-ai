// Save all answers the pending edits in the order they were reported, and an edit leaves the guard's list only once
// its own save has answered that the words are stored (review 7 Blocker): while the second edit is being saved, the
// first is gone and the second is still listed.
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnsavedEditsContext, useReportUnsaved, useUnsavedGuard } from './unsavedEdits';
import type { UnsavedEntry, UnsavedGuardHandle } from './unsavedEdits';

const Reporter = ({ id, entry }: { id: string; entry: UnsavedEntry }) => {
  useReportUnsaved(id, entry);
  return null;
};

function Harness({ rows, action, handle }: {
  rows: readonly { id: string; entry: UnsavedEntry }[]; action: () => void; handle: React.RefObject<UnsavedGuardHandle | null>;
}) {
  const { edits, guard, choice } = useUnsavedGuard(handle);
  return (
    <UnsavedEditsContext.Provider value={edits}>
      {rows.map((row) => <Reporter key={row.id} id={row.id} entry={row.entry} />)}
      <button type="button" onClick={() => guard(action)}>Leave</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}

describe('Save all clears each edit only after its own save', () => {
  it('saves in order and lists an edit until its save answers', async () => {
    const handle = createRef<UnsavedGuardHandle | null>() as React.MutableRefObject<UnsavedGuardHandle | null>;
    const seen: string[][] = [];
    const order: string[] = [];
    const one: UnsavedEntry = { save: vi.fn(() => { order.push('one'); seen.push([...(handle.current?.pending() ?? [])]); return true; }), discard: vi.fn() };
    const two: UnsavedEntry = { save: vi.fn(() => { order.push('two'); seen.push([...(handle.current?.pending() ?? [])]); return true; }), discard: vi.fn() };
    const action = vi.fn();
    render(<Harness rows={[{ id: 'paragraph:facts:f1', entry: one }, { id: 'paragraph:grounds:g1', entry: two }]}
      action={action} handle={handle} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save all 2 edits' }));
    expect(order).toEqual(['one', 'two']);
    expect(seen).toEqual([['paragraph:facts:f1', 'paragraph:grounds:g1'], ['paragraph:grounds:g1']]);
    expect(handle.current?.pending()).toEqual([]);
    expect(action).toHaveBeenCalledTimes(1);
  });
});
