// The phone Outline sheet: after a row is chosen, the sheet closes and the paper jumps once to its section, only after
// the closed sheet's step back over its entry has landed (the browser puts the page back where it was before the
// sheet after that step's popstate has been handled). With no step due the jump runs at once. A Back or Forward of
// the advocate's own in the same second leaves the paper alone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { PaperSheet } from './PaperSheet';
import { isSheetEntry } from '../../app/navHistory';

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue: SectionSpec[] = [spec('synopsis', 'Synopsis'), spec('facts', 'Facts'), spec('grounds', 'Grounds')];
const at = '2026-02-01T10:00:00.000Z';
const draftOf = (sectionId: SectionDraft['sectionId'], texts: readonly string[]): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, index) => ({ id: `${sectionId}-p${String(index + 1)}`, text, factIds: [], basis: null })) }],
});
const labels = new Map<string, string>();
const renderText = (text: string): string => text;
const noop = (): void => {};

const scrolled: Element[] = [];
// Whether the browser still stood on the closed sheet's own history entry when each scroll was made.
const onSheetEntryAtScroll: boolean[] = [];
const scrollSpy = function scrollSpy(this: Element): void {
  scrolled.push(this);
  onSheetEntryAtScroll.push(isSheetEntry(window.history.state));
};
const ORIGINAL = Element.prototype.scrollIntoView;

beforeEach(() => {
  scrolled.length = 0;
  onSheetEntryAtScroll.length = 0;
  Element.prototype.scrollIntoView = scrollSpy;
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  Element.prototype.scrollIntoView = ORIGINAL;
  vi.restoreAllMocks();
});

const renderPhone = () => render(
  <PaperSheet catalogue={catalogue} document="petition"
    sections={{ synopsis: draftOf('synopsis', ['S.']), facts: draftOf('facts', ['F.']) }}
    labels={labels} render={renderText} wide={false} view="sheet" onView={vi.fn()}
    onOpenParagraph={noop} onOpenSection={noop} />,
);

describe('the phone Outline sheet and the history step after a row', () => {
  it('jumps once, only after the closed sheet\'s step back has landed, and not on a PopStateEvent of the advocate\'s own', async () => {
    renderPhone();
    await userEvent.click(screen.getByRole('button', { name: 'Outline' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Outline' }));
    await userEvent.click(dialog.getByRole('button', { name: /^Facts/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const heading = screen.getByRole('heading', { name: 'Facts' });
    // One jump, made after the browser has stepped back over the closed sheet's entry (never while it still stands
    // on that entry, never a second scroll on a timer).
    await waitFor(() => expect(scrolled).toEqual([heading.closest('section')]));
    await waitFor(() => expect(heading).toHaveFocus());
    await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(false));
    expect(onSheetEntryAtScroll).toEqual([false]);
    // A Back or Forward of the advocate's own in the same second: the paper stays where it is, focus included.
    const outline = screen.getByRole('button', { name: 'Outline' });
    outline.focus();
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(scrolled).toEqual([heading.closest('section')]);
    expect(outline).toHaveFocus();
  });

  it('does not jump again on a PopStateEvent of the advocate\'s own when no sheet step back is due', async () => {
    renderPhone();
    fireEvent.click(screen.getByRole('button', { name: 'Outline' }));
    // An address write took the sheet's entry over while it was open, so no step back over it is due.
    window.history.replaceState({ arziPos: 0 }, '', window.location.href);
    const dialog = within(screen.getByRole('dialog', { name: 'Outline' }));
    fireEvent.click(dialog.getByRole('button', { name: /^Facts/ }));
    const heading = screen.getByRole('heading', { name: 'Facts' });
    await waitFor(() => expect(scrolled).toEqual([heading.closest('section')]));
    expect(onSheetEntryAtScroll).toEqual([false]);
    const outline = screen.getByRole('button', { name: 'Outline' });
    outline.focus();
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    // The advocate's own Back or Forward: nothing jumps again and the focus stays put.
    expect(scrolled).toEqual([heading.closest('section')]);
    expect(outline).toHaveFocus();
  });
});
