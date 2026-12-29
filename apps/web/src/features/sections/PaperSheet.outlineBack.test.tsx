// The phone Outline sheet: after a row is chosen, the closed sheet steps back over its history entry and the browser
// puts the page where it was before the sheet, so the paper jumps once more once that step has landed. Only that
// step may jump again: a Back or Forward of the advocate's own in the same second leaves the paper alone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { PaperSheet } from './PaperSheet';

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
const scrollSpy = function scrollSpy(this: Element): void { scrolled.push(this); };
const ORIGINAL = Element.prototype.scrollIntoView;

beforeEach(() => {
  scrolled.length = 0;
  Element.prototype.scrollIntoView = scrollSpy;
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  Element.prototype.scrollIntoView = ORIGINAL;
});

const renderPhone = () => render(
  <PaperSheet catalogue={catalogue} document="petition"
    sections={{ synopsis: draftOf('synopsis', ['S.']), facts: draftOf('facts', ['F.']) }}
    labels={labels} render={renderText} wide={false} view="sheet" onView={vi.fn()}
    onOpenParagraph={noop} onOpenSection={noop} />,
);

const openOutlineAndChooseFacts = (): HTMLElement => {
  fireEvent.click(screen.getByRole('button', { name: 'Outline' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Outline' }));
  fireEvent.click(dialog.getByRole('button', { name: /^Facts/ }));
  return screen.getByRole('heading', { name: 'Facts' });
};

describe('the phone Outline sheet and the history step after a row', () => {
  it('jumps again after the sheet steps back, and not on a PopStateEvent of the advocate\'s own within a second', async () => {
    renderPhone();
    await userEvent.click(screen.getByRole('button', { name: 'Outline' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Outline' }));
    await userEvent.click(dialog.getByRole('button', { name: /^Facts/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const heading = screen.getByRole('heading', { name: 'Facts' });
    expect(heading).toHaveFocus();
    // The jump itself, then the jump again once the closed sheet's step back over its entry has landed.
    await waitFor(() => expect(scrolled.length).toBe(2));
    const outline = screen.getByRole('button', { name: 'Outline' });
    outline.focus();
    // The advocate's own Back or Forward in the same second: the paper stays where it is, focus included.
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(scrolled.length).toBe(2);
    expect(outline).toHaveFocus();
  });

  it('does not jump again on a PopStateEvent of the advocate\'s own when no sheet step back is due', async () => {
    renderPhone();
    const heading = openOutlineAndChooseFacts();
    expect(heading).toHaveFocus();
    expect(scrolled).toEqual([heading.closest('section')]);
    // An address write took the sheet's entry over while it was open, so no step back over it is due.
    window.history.replaceState({ arziPos: 0 }, '', window.location.href);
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
