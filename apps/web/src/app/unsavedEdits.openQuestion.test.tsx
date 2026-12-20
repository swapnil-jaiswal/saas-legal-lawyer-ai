// Follow-ups after the phone round: a second guarded action while the unsaved-words question is still open keeps the
// first question, ignores the second action and announces plainly why nothing happened.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnsavedEditsContext, useReportUnsaved, useUnsavedGuard } from './unsavedEdits';
import type { UnsavedEntry } from './unsavedEdits';

const Reporter = ({ id, entry }: { id: string; entry: UnsavedEntry | null }) => {
  useReportUnsaved(id, entry);
  return null;
};

interface HarnessProps {
  entry: UnsavedEntry;
  first: () => void;
  second: () => void;
}

function Harness({ entry, first, second }: HarnessProps) {
  const { edits, guard, choice } = useUnsavedGuard();
  return (
    <UnsavedEditsContext.Provider value={edits}>
      <Reporter id="paragraph:grounds:p1" entry={entry} />
      <button type="button" onClick={() => guard(first)}>First action</button>
      <button type="button" onClick={() => guard(second)}>Second action</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}

// The visible line beside the open question (the announcer reads the same words, hidden).
const LINE = '[data-open-question-first]';
const announcerText = (): string | null => document.getElementById('app-announcer')?.textContent ?? null;

beforeEach(() => {
  document.getElementById('app-announcer')?.remove();
  const region = document.createElement('p');
  region.id = 'app-announcer';
  region.setAttribute('aria-live', 'polite');
  document.body.appendChild(region);
});

describe('a second guarded action while the unsaved-words question is open', () => {
  it('keeps the first question, ignores the second action and announces to answer the open question first', async () => {
    const entry: UnsavedEntry = { save: vi.fn(() => true), discard: vi.fn() };
    const first = vi.fn();
    const second = vi.fn();
    render(<Harness entry={entry} first={first} second={second} />);
    await userEvent.click(screen.getByRole('button', { name: 'First action' }));
    expect(screen.getByRole('group', { name: 'You have an unfinished edit.' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Second action' }));
    expect(screen.getAllByRole('group', { name: 'You have an unfinished edit.' })).toHaveLength(1);
    await waitFor(() => expect(announcerText()).toBe('Answer the open question first.'));
    // Seen as well as heard: a line beside the open question.
    expect(screen.getByText('Answer the open question first.', { selector: LINE })).toBeVisible();
    // Keep editing on the first question runs neither action.
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).toBeNull();
    expect(screen.queryByText('Answer the open question first.', { selector: LINE })).toBeNull();
  });

  it('answered with Discard, runs the first action once and never the second', async () => {
    const entry: UnsavedEntry = { save: vi.fn(() => true), discard: vi.fn() };
    const first = vi.fn();
    const second = vi.fn();
    render(<Harness entry={entry} first={first} second={second} />);
    await userEvent.click(screen.getByRole('button', { name: 'First action' }));
    await userEvent.click(screen.getByRole('button', { name: 'Second action' }));
    expect(screen.getByText('Answer the open question first.', { selector: LINE })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(entry.discard).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).toBeNull();
    expect(screen.queryByText('Answer the open question first.', { selector: LINE })).toBeNull();
    // With nothing pending any more, the second press now runs at once.
    await userEvent.click(screen.getByRole('button', { name: 'Second action' }));
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('tells a caller it refused, and says whether a question is open', async () => {
    const entry: UnsavedEntry = { save: vi.fn(() => true), discard: vi.fn() };
    const results: boolean[] = [];
    const asking: boolean[] = [];
    function Probe() {
      const { edits, guard, isAsking, choice } = useUnsavedGuard();
      return (
        <UnsavedEditsContext.Provider value={edits}>
          <Reporter id="paragraph:grounds:p1" entry={entry} />
          <button type="button" onClick={() => { asking.push(isAsking()); results.push(guard(() => undefined)); }}>Press</button>
          {choice}
        </UnsavedEditsContext.Provider>
      );
    }
    render(<Probe />);
    await userEvent.click(screen.getByRole('button', { name: 'Press' }));
    await userEvent.click(screen.getByRole('button', { name: 'Press' }));
    // The first press opened the question (taken); the second came while it was open (refused).
    expect(asking).toEqual([false, true]);
    expect(results).toEqual([true, false]);
  });

  // Review 23 (major): the refusal comes before the "nothing pending here, run at once" shortcut, so a second action
  // scoped to another section (Redraft, Confirm and send, a revision, Take paragraph) is refused too.
  it('refuses a second action whose own scope has nothing pending', async () => {
    const entry: UnsavedEntry = { save: vi.fn(() => true), discard: vi.fn() };
    const first = vi.fn();
    const second = vi.fn();
    const results: boolean[] = [];
    render(<ScopedHarness entry={entry} first={first} second={second} results={results} />);
    await userEvent.click(screen.getByRole('button', { name: 'First action' }));
    expect(screen.getByRole('group', { name: 'You have an unfinished edit.' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Facts action' }));
    expect(second).not.toHaveBeenCalled();
    expect(results).toEqual([false]);
    expect(screen.getAllByRole('group', { name: 'You have an unfinished edit.' })).toHaveLength(1);
    expect(screen.getByText('Answer the open question first.', { selector: LINE })).toBeVisible();
    await waitFor(() => expect(announcerText()).toBe('Answer the open question first.'));
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    // Once the question is answered the scoped action runs at once again, as before.
    await userEvent.click(screen.getByRole('button', { name: 'Facts action' }));
    expect(second).toHaveBeenCalledTimes(1);
    expect(results).toEqual([false, true]);
  });

  it('refuses a second action while the question is open even after its pending edit went away', async () => {
    const entry: UnsavedEntry = { save: vi.fn(() => true), discard: vi.fn() };
    const first = vi.fn();
    const second = vi.fn();
    const results: boolean[] = [];
    const view = render(<ScopedHarness entry={entry} first={first} second={second} results={results} />);
    await userEvent.click(screen.getByRole('button', { name: 'First action' }));
    // The editor reports its words gone while the question is still on screen.
    view.rerender(<ScopedHarness entry={null} first={first} second={second} results={results} />);
    expect(screen.getByRole('group', { name: 'You have an unfinished edit.' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Unscoped action' }));
    await userEvent.click(screen.getByRole('button', { name: 'Facts action' }));
    expect(second).not.toHaveBeenCalled();
    expect(results).toEqual([false, false]);
    expect(screen.getByText('Answer the open question first.', { selector: LINE })).toBeVisible();
    expect(first).not.toHaveBeenCalled();
  });
});

const factsOnly = (id: string): boolean => id.startsWith('paragraph:facts:');

function ScopedHarness({ entry, first, second, results }: {
  entry: UnsavedEntry | null; first: () => void; second: () => void; results: boolean[];
}) {
  const { edits, guard, choice } = useUnsavedGuard();
  return (
    <UnsavedEditsContext.Provider value={edits}>
      <Reporter id="paragraph:grounds:p1" entry={entry} />
      <button type="button" onClick={() => guard(first)}>First action</button>
      <button type="button" onClick={() => { results.push(guard(second, undefined, factsOnly)); }}>Facts action</button>
      <button type="button" onClick={() => { results.push(guard(second)); }}>Unscoped action</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}
