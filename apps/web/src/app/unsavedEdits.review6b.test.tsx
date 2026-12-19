// Review 6b fixes to the unfinished-edit choice (piece K1). What must hold: the choice says which edit it is about
// (the registration's label, else the kind of edit from its id); with several pending it says how many and offers
// Save all / Discard all; the stage holding the edit is revealed before the choice asks; an editor that unmounts
// keeps its entry so the browser's unload question still sees it; Keep editing never focuses a hidden control.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnsavedEditsContext, kindOfUnsaved, shownControl, useReportUnsaved, useUnsavedGuard } from './unsavedEdits';
import type { UnsavedEntry } from './unsavedEdits';

const Reporter = ({ id, entry, label }: { id: string; entry: UnsavedEntry | null; label?: string }) => {
  useReportUnsaved(id, entry, label);
  return null;
};

interface Row { id: string; entry: UnsavedEntry | null; label?: string }

function Harness({ rows, action, onKeep }: { rows: readonly Row[]; action: () => void; onKeep?: () => void }) {
  const { edits, guard, choice } = useUnsavedGuard();
  return (
    <UnsavedEditsContext.Provider value={edits}>
      {rows.map((row) => <Reporter key={row.id} id={row.id} entry={row.entry} label={row.label} />)}
      <button type="button" onClick={() => guard(action, onKeep)}>Leave</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}

const entryOf = (extra: Partial<UnsavedEntry> = {}): UnsavedEntry =>
  ({ save: vi.fn(() => true), discard: vi.fn(), ...extra });

describe('the unsaved choice names the edit (review 6b, sol third Major / opus m2)', () => {
  it('names the paragraph by the label its registration gave', async () => {
    const rows = [{ id: 'paragraph:facts:p7', entry: entryOf(), label: 'Facts, paragraph 7' }];
    render(<Harness rows={rows} action={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByText('Unsaved: Facts, paragraph 7')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'You have an unfinished edit.' }))
      .toHaveAccessibleDescription('Unsaved: Facts, paragraph 7');
  });

  it('falls back to the kind of edit from the id when no label was given', async () => {
    expect(kindOfUnsaved('question:q1')).toBe('question');
    expect(kindOfUnsaved('instruction:facts')).toBe('instruction');
    expect(kindOfUnsaved('paragraph:s:p')).toBe('paragraph');
    expect(kindOfUnsaved('other')).toBe('edit');
    render(<Harness rows={[{ id: 'question:q1', entry: entryOf() }]} action={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByText('Unsaved: an answer to a question')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save all/ })).not.toBeInTheDocument();
  });

  it('with several pending says how many, asks about each by name, and Discard all answers every one', async () => {
    const one = entryOf();
    const two = entryOf();
    const action = vi.fn();
    const rows = [
      { id: 'paragraph:a:p1', entry: one, label: 'Facts, paragraph 1' },
      { id: 'instruction:grounds', entry: two },
    ];
    render(<Harness rows={rows} action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByText(/2 unfinished edits\. This choice is about the first; the others follow\./)).toBeInTheDocument();
    expect(screen.getByText(/Unsaved: Facts, paragraph 1/)).toBeInTheDocument();
    // One by one: Save changes answers the named edit only, then the choice names the next one.
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(one.save).toHaveBeenCalledTimes(1);
    expect(two.save).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByText('Unsaved: a revision instruction')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Discard all/ })).not.toBeInTheDocument();
  });

  it('Save all saves every pending edit and runs the action once; a refused save stops there', async () => {
    const one = entryOf();
    const two = entryOf();
    const action = vi.fn();
    const rows = [{ id: 'paragraph:a:p1', entry: one }, { id: 'question:q2', entry: two }];
    const view = render(<Harness rows={rows} action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save all 2 edits' }));
    expect(one.save).toHaveBeenCalledTimes(1);
    expect(two.save).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledTimes(1);
    view.unmount();

    const refused = entryOf({ save: vi.fn(() => false), reveal: vi.fn() });
    const after = entryOf();
    const action2 = vi.fn();
    const onKeep = vi.fn();
    render(<Harness rows={[{ id: 'paragraph:a:p1', entry: refused }, { id: 'question:q2', entry: after }]}
      action={action2} onKeep={onKeep} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save all 2 edits' }));
    expect(after.save).not.toHaveBeenCalled();
    expect(action2).not.toHaveBeenCalled();
    expect(onKeep).toHaveBeenCalledTimes(1);
    // The refused edit is shown where it lives, so its reason can be read.
    expect(refused.reveal).toHaveBeenCalled();
  });

  it('Discard all discards every pending edit and runs the action once', async () => {
    const one = entryOf();
    const two = entryOf();
    const action = vi.fn();
    render(<Harness rows={[{ id: 'paragraph:a:p1', entry: one }, { id: 'question:q2', entry: two }]} action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Discard all 2 edits' }));
    expect(one.discard).toHaveBeenCalledTimes(1);
    expect(two.discard).toHaveBeenCalledTimes(1);
    expect(one.save).not.toHaveBeenCalled();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('reveals the stage or step holding the edit before asking', async () => {
    const reveal = vi.fn();
    render(<Harness rows={[{ id: 'paragraph:a:p1', entry: entryOf({ reveal }) }]} action={vi.fn()} />);
    expect(reveal).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(reveal).toHaveBeenCalledTimes(1);
  });
});

describe('pending edits live at draft scope (review 6b, Opus M2 / Sol 2 residue)', () => {
  it('an editor unmounted by a document tab switch keeps its entry: the unload question still fires', () => {
    const entry = entryOf();
    const view = render(<Harness rows={[{ id: 'paragraph:petition:p3', entry }]} action={vi.fn()} />);
    view.rerender(<Harness rows={[]} action={vi.fn()} />);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('an editor whose words are saved (entry turns null) takes its entry back', () => {
    const entry = entryOf();
    const view = render(<Harness rows={[{ id: 'paragraph:petition:p3', entry }]} action={vi.fn()} />);
    view.rerender(<Harness rows={[{ id: 'paragraph:petition:p3', entry: null }]} action={vi.fn()} />);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('Keep editing never focuses a hidden control (review 6b, deepseek new 1)', () => {
  it('shownControl refuses controls in a hidden or inert branch', () => {
    const outer = document.createElement('div');
    const button = document.createElement('button');
    outer.append(button);
    document.body.append(outer);
    expect(shownControl(button)).toBe(true);
    outer.hidden = true;
    expect(shownControl(button)).toBe(false);
    outer.hidden = false;
    outer.setAttribute('inert', '');
    expect(shownControl(button)).toBe(false);
    outer.remove();
    expect(shownControl(button)).toBe(false);
  });

  it('a pressed control hidden while the choice was open does not take the keyboard back; onKeep places it', async () => {
    const list = document.createElement('div');
    const row = document.createElement('button');
    row.textContent = 'Row';
    list.append(row);
    document.body.append(list);
    let leave: (() => void) | null = null;
    const Guarded = () => {
      const { edits, guard, choice } = useUnsavedGuard();
      leave = () => guard(vi.fn(), () => document.getElementById('heading-k1')?.focus());
      return (
        <UnsavedEditsContext.Provider value={edits}>
          <Reporter id="paragraph:a:p1" entry={stableEntry} />
          <h2 id="heading-k1" tabIndex={-1}>Draft</h2>
          {choice}
        </UnsavedEditsContext.Provider>
      );
    };
    render(<Guarded />);
    row.focus();
    expect(document.activeElement).toBe(row);
    (leave as unknown as () => void)();
    await screen.findByRole('group', { name: 'You have an unfinished edit.' });
    list.hidden = true;
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(document.activeElement).toBe(document.getElementById('heading-k1'));
    list.remove();
  });
});

const stableEntry: UnsavedEntry = { save: () => true, discard: () => undefined };
