// Show <label> for a diary note: the panel folds its rows away when it closes, so CaseDiaryPanel registers a
// revealer for its 'diary:' boxKeys. Show on a collapsed panel opens it again and focuses the note; an entry that was
// removed cannot be shown and the revealer says so by returning false.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DiaryEntry } from '@arzi/core/caseDiary';
import { UiLangProvider } from '../../i18n/language';
import { RevealHarness } from '../shared/revealHarness';
import type { RevealHarnessApi } from '../shared/revealHarness';
import { CaseDiaryPanel } from './CaseDiaryPanel';

const ENTRIES: DiaryEntry[] = [{
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Matter adjourned.', nextDate: '2026-05-20',
  courtOrJudge: 'Court room 4', toDo: 'File the counter affidavit',
  createdAt: '2030-01-10T10:00:00.000Z', updatedAt: '2030-01-10T10:00:00.000Z', removedAt: null,
}];
const noop = vi.fn();

const mount = (entries: DiaryEntry[] = ENTRIES) => {
  const apiRef = { current: null } as { current: RevealHarnessApi | null };
  const view = (list: DiaryEntry[]) => (
    <UiLangProvider value="en">
      <RevealHarness apiRef={apiRef}>
        <CaseDiaryPanel
          entries={list}
          legacy={{ nextDate: null, orderNote: '' }}
          undoableId={null}
          onAdd={noop}
          onChange={noop}
          onRemove={noop}
          onUndo={noop}
        />
      </RevealHarness>
    </UiLangProvider>
  );
  const rendered = render(view(entries));
  return {
    apiRef,
    rerenderEntries: (list: DiaryEntry[]) => rendered.rerender(view(list)),
  };
};

const toggleButton = () => screen.getByRole('button', { name: 'Case diary' });
const noteBox = () => screen.getByRole('textbox', { name: 'Order in short' });

describe('CaseDiaryPanel Show revealer', () => {
  it('reopens the collapsed panel and focuses the diary note that was the target', async () => {
    const { apiRef } = mount();
    // Open the panel, focus the order note (the harness takes the focused box as the target, as the bar does).
    fireEvent.click(toggleButton());
    const note = noteBox();
    fireEvent.focus(note);
    expect(apiRef.current?.targetKey).toBe('diary:e1:order_note');
    fireEvent.blur(note);

    // Collapse the panel: the rows and their boxes unmount.
    fireEvent.click(toggleButton());
    expect(screen.queryByRole('textbox', { name: 'Order in short' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Show / })).not.toBeNull();

    // Show reopens the panel, mounts the note again and focuses it.
    fireEvent.click(screen.getByRole('button', { name: 'Show 2026-04-02: Order in short' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Order in short' })).toBeInTheDocument());
    await waitFor(() => expect(noteBox()).toHaveFocus());
    expect(toggleButton()).toHaveAttribute('aria-expanded', 'true');
  });

  it('returns false when the entry no longer exists, so the panel stays closed', async () => {
    const { apiRef, rerenderEntries } = mount();
    fireEvent.click(toggleButton());
    const note = noteBox();
    fireEvent.focus(note);
    fireEvent.blur(note);
    fireEvent.click(toggleButton());

    // The entry is removed while the panel is collapsed (a tombstone stays in the stored list, the panel hides it).
    rerenderEntries([{ ...ENTRIES[0]!, removedAt: '2030-01-11T10:00:00.000Z' }]);
    let shown: boolean | undefined;
    await act(async () => {
      shown = await apiRef.current?.showFor('diary:e1:order_note');
    });
    expect(shown).toBe(false);
    expect(screen.queryByRole('textbox', { name: 'Order in short' })).toBeNull();
    expect(toggleButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('reports false for a boxKey that is not a diary note or to-do box', async () => {
    const { apiRef } = mount();
    let shown: boolean | undefined;
    await act(async () => {
      shown = await apiRef.current?.showFor('diary:e1:court');
    });
    expect(shown).toBe(false);
    expect(toggleButton()).toHaveAttribute('aria-expanded', 'false');
  });
});
