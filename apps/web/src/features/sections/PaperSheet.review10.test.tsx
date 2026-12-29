// Review 10 on editing a paragraph in place on the paper (piece X1):
// 1. Paragraph ids repeat across sections: the words held in the browser, the unsaved-edit id and the Dictate bar's
//    box key all name the section and the paragraph, so Facts p1 and Grounds p1 never share one.
// 3. An editor left open prints as the stored paragraph: a print-only copy of it stands in the editing row.
// 4. The box opened by "Edit paragraph" is focused after it registers with the Dictate bar, so the bar knows it.
// 5. Undo after a save on the paper: the workspace holds the snapshot and the paper offers Undo beside Edit.
// 6. Only the advocate's own Edit focuses a box: a carried editor leaves the focus alone, and the paper's returnTo
//    gives the focus to an editing row's text box first.
import fs from 'node:fs';
import { useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import { DictationTargetContext } from '../dictation/dictationBar';
import type { DictationTargetRegistry } from '../dictation/dictationBar';
import { PaperSheet } from './PaperSheet';
import { SectionsScreen } from './SectionsScreen';
import type { OpenParagraphEditor } from './SectionsScreen';
import { paragraphBoxKey, paragraphOfBoxKey, resetPendingParagraphEdits } from './ParagraphEditor';

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('facts', 'Facts'), spec('grounds', 'Grounds')];
const at = '2026-02-01T10:00:00.000Z';
// Both sections hold a paragraph p1: ids are unique only inside a section.
const draftOf = (sectionId: SectionDraft['sectionId'], texts: readonly string[]): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, index) => ({ id: `p${String(index + 1)}`, text, factIds: [], basis: null })) }],
});
// The style sheet as written (the test runner does not load CSS), for the print rules.
const paperCss = new TextDecoder('utf-8').decode(
  fs.readFileSync(`${process.cwd()}/apps/web/src/features/sections/paperSheet.css`));
const NO_LABELS = new Map<string, string>();
const LABELS = new Map<string, string>([['p1', '1'], ['p2', '2']]);
const renderText = (text: string): string => text;
const noop = (): void => {};
const baseParagraphs = (): never[] => [];

const saved: { sectionId: string; paragraphId: string; text: string }[] = [];
const undone: { sectionId: string; paragraphId: string; before: ParagraphSnapshot }[] = [];
const entries = new Map<string, UnsavedEntry>();
const edits: UnsavedEdits = {
  report: (id, entry) => { if (entry === null) entries.delete(id); else entries.set(id, entry); },
  pending: () => [...entries.keys()],
};
// The Dictate bar in small: it records each box that registers and, as the real provider does, learns of a focused
// box only through the focus listener it adds to the box when the box registers.
const registered = new Set<string>();
const focusedTargets: string[] = [];
const registry: DictationTargetRegistry = {
  register: (registration) => {
    registered.add(registration.boxKey);
    const el = registration.ref.current;
    const onFocus = (): void => { focusedTargets.push(registration.boxKey); };
    el?.addEventListener('focus', onFocus);
    return () => { el?.removeEventListener('focus', onFocus); };
  },
  targetKey: null,
};

beforeEach(() => {
  resetPendingParagraphEdits();
  saved.length = 0;
  undone.length = 0;
  entries.clear();
  registered.clear();
  focusedTargets.length = 0;
});

const setText = (draft: SectionDraft, paragraphId: string, text: string): SectionDraft => ({ ...draft,
  revisions: draft.revisions.map((rev) => ({ ...rev,
    paragraphs: rev.paragraphs.map((p) => (p.id === paragraphId ? { ...p, text, editedBy: 'advocate' as const } : p)) })) });

/**
 * The workspace in small: which editors are open and where (the paper or the cards), the draft, and the last Undo
 * snapshot of each paragraph by section and paragraph, as MatterWorkspace holds them.
 */
function Workspace({ texts = { facts: ['Facts first.'], grounds: ['Grounds first.', 'Grounds second.'] },
  labels = NO_LABELS }: { texts?: Record<'facts' | 'grounds', readonly string[]>; labels?: ReadonlyMap<string, string> }) {
  const [view, setView] = useState<'paper' | 'cards'>('paper');
  const [sections, setSections] = useState<Record<string, SectionDraft>>(() => ({
    facts: draftOf('facts', texts.facts), grounds: draftOf('grounds', texts.grounds),
  }));
  const [open, setOpen] = useState<readonly OpenParagraphEditor[]>([]);
  const [undos, setUndos] = useState<ReadonlyMap<string, ParagraphSnapshot>>(new Map());
  const onEditorOpen = (sectionId: string, paragraphId: string, opened: boolean): void => setOpen((list) => {
    const held = list.some((e) => e.sectionId === sectionId && e.paragraphId === paragraphId);
    if (held === opened) return list;
    return opened ? [...list, { sectionId, paragraphId }]
      : list.filter((e) => e.sectionId !== sectionId || e.paragraphId !== paragraphId);
  });
  const onEdit = (sectionId: string, paragraphId: string, text: string): ParagraphSnapshot => {
    saved.push({ sectionId, paragraphId, text });
    const paragraph = sections[sectionId]!.revisions[0]!.paragraphs.find((p) => p.id === paragraphId)!;
    const before: ParagraphSnapshot = { text: paragraph.text, editedBy: paragraph.editedBy, editedAt: paragraph.editedAt };
    setSections((current) => ({ ...current, [sectionId]: setText(current[sectionId]!, paragraphId, text.trim()) }));
    setUndos((map) => new Map(map).set(`${sectionId}:${paragraphId}`, before));
    return before;
  };
  const onUndo = (sectionId: string, paragraphId: string, before: ParagraphSnapshot): void => {
    undone.push({ sectionId, paragraphId, before });
    setSections((current) => ({ ...current, [sectionId]: setText(current[sectionId]!, paragraphId, before.text) }));
    setUndos((map) => { const next = new Map(map); next.delete(`${sectionId}:${paragraphId}`); return next; });
  };
  const undoOf = (sectionId: string, paragraphId: string): ParagraphSnapshot | null =>
    undos.get(`${sectionId}:${paragraphId}`) ?? null;
  return (
    <UnsavedEditsContext.Provider value={edits}>
      <DictationTargetContext.Provider value={registry}>
        <button type="button" onClick={() => setView('paper')}>To the paper</button>
        <button type="button" onClick={() => setView('cards')}>To the cards</button>
        <div hidden={view !== 'cards'}>
          <SectionsScreen catalogue={catalogue} document="petition" onDocument={noop} sections={sections} labels={labels}
            render={renderText} baseParagraphs={baseParagraphs} busy={null} error={null} onGenerate={noop}
            onRevise={noop} onSelectRevision={noop} onApprove={noop} onAnalyzeContradictions={noop} onSetBasis={noop}
            onEditParagraph={onEdit} onUndoParagraphEdit={onUndo} undoOf={undoOf}
            openEditors={view === 'cards' ? open : []} onEditorOpen={onEditorOpen} />
        </div>
        {view === 'paper' ? (
          <PaperSheet catalogue={catalogue} document="petition" sections={sections} labels={labels} render={renderText}
            wide onOpenSection={noop} editing={open} onEditParagraph={onEdit} onUndoParagraphEdit={onUndo}
            undoOf={undoOf} onOpenParagraph={(sectionId, paragraphId) => onEditorOpen(sectionId, paragraphId, true)}
            onCloseParagraph={(sectionId, paragraphId) => onEditorOpen(sectionId, paragraphId, false)} />
        ) : null}
      </DictationTargetContext.Provider>
    </UnsavedEditsContext.Provider>
  );
}

const region = (name: string) => within(screen.getByRole('region', { name }));
const boxIn = (name: string) => region(name).getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
const sheet = () => within(screen.getByRole('article', { name: 'Reading view' }));

describe('Review 10, item 1: paragraph ids repeat across sections', () => {
  it('keys the Dictate box by section and paragraph, and reads it back only in its own section', () => {
    expect(paragraphBoxKey('facts', 'p1')).toBe('paragraph:facts:p1:text');
    expect(paragraphBoxKey('grounds', 'p1')).not.toBe(paragraphBoxKey('facts', 'p1'));
    expect(paragraphOfBoxKey('paragraph:facts:p1:text', 'facts')).toBe('p1');
    expect(paragraphOfBoxKey('paragraph:facts:p1:text', 'grounds')).toBeNull();
    expect(paragraphOfBoxKey('paragraph:facts::text', 'facts')).toBeNull();
    expect(paragraphOfBoxKey('paragraph:facts:p1:basis', 'facts')).toBeNull();
  });

  it('keeps Facts p1 and Grounds p1 apart on the paper, through the hand-over to the cards and back, and saves both', async () => {
    render(<Workspace />);
    await userEvent.click(region('Facts').getByRole('button', { name: 'Edit paragraph' }));
    await userEvent.clear(boxIn('Facts'));
    await userEvent.type(boxIn('Facts'), 'My facts.');
    await userEvent.click(region('Grounds').getAllByRole('button', { name: 'Edit paragraph' })[0]!);
    // The Grounds box opens on its own stored words, never on the words typed in Facts p1.
    expect(boxIn('Grounds').value).toBe('Grounds first.');
    await userEvent.clear(boxIn('Grounds'));
    await userEvent.type(boxIn('Grounds'), 'My grounds.');
    expect(boxIn('Facts').value).toBe('My facts.');
    // Two unsaved edits, two Dictate targets.
    expect([...edits.pending()].sort()).toEqual(['paragraph:facts:p1', 'paragraph:grounds:p1']);
    expect(registered).toContain('paragraph:facts:p1:text');
    expect(registered).toContain('paragraph:grounds:p1:text');

    // To the cards: each card's box holds its own words.
    await userEvent.click(screen.getByRole('button', { name: 'To the cards' }));
    expect(screen.queryByRole('article', { name: 'Reading view' })).not.toBeInTheDocument();
    expect(boxIn('Facts').value).toBe('My facts.');
    expect(boxIn('Grounds').value).toBe('My grounds.');
    expect([...edits.pending()].sort()).toEqual(['paragraph:facts:p1', 'paragraph:grounds:p1']);
    // And back to the paper.
    await userEvent.click(screen.getByRole('button', { name: 'To the paper' }));
    expect(boxIn('Facts').value).toBe('My facts.');
    expect(boxIn('Grounds').value).toBe('My grounds.');

    // Save all, as the guard's choice does: each edit is written into its own section.
    act(() => { for (const entry of [...entries.values()]) entry.save(); });
    expect(saved).toEqual([
      { sectionId: 'facts', paragraphId: 'p1', text: 'My facts.' },
      { sectionId: 'grounds', paragraphId: 'p1', text: 'My grounds.' },
    ]);
    expect(sheet().getByText('My facts.')).toBeInTheDocument();
    expect(sheet().getByText('My grounds.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });
});

describe('Review 10, item 3: printing the paper with an editor open', () => {
  it('prints the words in the box now, with its label, and the stored ones after closing without saving', async () => {
    render(<Workspace labels={LABELS} />);
    await userEvent.click(region('Grounds').getByRole('button', { name: 'Edit paragraph 2' }));
    await userEvent.type(boxIn('Grounds'), ' Not yet saved.');
    const row = document.querySelector<HTMLElement>('[data-editing="grounds:p2"]')!;
    const printed = row.querySelector<HTMLElement>('[data-print-only]')!;
    expect(printed).not.toBeNull();
    // The words standing in the box now, not the stored ones.
    expect(printed.querySelector('.paper-sheet__para-text')?.textContent).toBe('Grounds second. Not yet saved.');
    expect(printed.querySelector('.paper-sheet__para-label')?.textContent).toBe('2');
    expect(printed).toHaveClass('paper-sheet__print-only');
    expect(printed).toHaveAttribute('aria-hidden', 'true');
    // The screen hides it, and the print shows it and hides every other part of the editing row.
    expect(paperCss).toMatch(/\.paper-sheet__print-only\s*\{\s*display:\s*none;/);
    const print = paperCss.slice(paperCss.indexOf('@media print'));
    expect(print).toMatch(/\.paper-sheet__para-row--editing > :not\(\.paper-sheet__print-only\)\s*\{\s*display:\s*none;/);
    expect(print).toMatch(/\.paper-sheet__para-row--editing > \.paper-sheet__print-only\s*\{\s*display:\s*grid;/);
    // Closing without saving prints the stored words again.
    await userEvent.click(region('Grounds').getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(document.querySelector('[data-editing="grounds:p2"]')).toBeNull();
    expect(sheet().getByText('Grounds second.')).toBeInTheDocument();
    expect(sheet().queryByText(/Not yet saved/)).toBeNull();
  });

  it('prints each open box its own words when more than one is open', async () => {
    render(<Workspace labels={LABELS} />);
    await userEvent.click(region('Grounds').getByRole('button', { name: 'Edit paragraph 2' }));
    await userEvent.type(boxIn('Grounds'), ' First edit.');
    await userEvent.click(region('Facts').getByRole('button', { name: 'Edit paragraph 1' }));
    await userEvent.type(boxIn('Facts'), ' Second edit.');
    const first = document.querySelector<HTMLElement>('[data-editing="grounds:p2"] [data-print-only]')!;
    const second = document.querySelector<HTMLElement>('[data-editing="facts:p1"] [data-print-only]')!;
    expect(first.querySelector('.paper-sheet__para-text')?.textContent).toBe('Grounds second. First edit.');
    expect(second.querySelector('.paper-sheet__para-text')?.textContent).toBe('Facts first. Second edit.');
  });
});

describe('Review 10, item 4: the box opened by Edit paragraph is known to the Dictate bar at once', () => {
  it('focuses the box only after it has registered, so the bar sees the focus', async () => {
    render(<Workspace labels={LABELS} />);
    await userEvent.click(region('Grounds').getByRole('button', { name: 'Edit paragraph 2' }));
    expect(document.activeElement).toBe(boxIn('Grounds'));
    // The registration's focus listener saw the focus: no blur and second focus needed.
    expect(focusedTargets).toEqual(['paragraph:grounds:p2:text']);
  });
});

describe('Review 10, item 5: Undo after a save on the paper', () => {
  it('offers Undo beside Edit paragraph on the paper and on the card, and puts the words back', async () => {
    render(<Workspace labels={LABELS} />);
    await userEvent.click(region('Grounds').getByRole('button', { name: 'Edit paragraph 2' }));
    await userEvent.clear(boxIn('Grounds'));
    await userEvent.type(boxIn('Grounds'), 'My own second ground.');
    await userEvent.click(region('Grounds').getByRole('button', { name: 'Save' }));
    expect(sheet().getByText('My own second ground.')).toBeInTheDocument();
    // Beside that paragraph's Edit button, and only there.
    const undo = region('Grounds').getByRole('button', { name: 'Undo paragraph 2' });
    expect(undo.parentElement).toBe(region('Grounds').getByRole('button', { name: 'Edit paragraph 2' }).parentElement);
    expect(screen.getAllByRole('button', { name: /^Undo/ })).toHaveLength(1);
    // The card offers the same Undo after a save made on the paper.
    await userEvent.click(screen.getByRole('button', { name: 'To the cards' }));
    expect(region('Grounds').getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'To the paper' }));
    await userEvent.click(region('Grounds').getByRole('button', { name: 'Undo paragraph 2' }));
    expect(undone).toEqual([{ sectionId: 'grounds', paragraphId: 'p2',
      before: { text: 'Grounds second.', editedBy: undefined, editedAt: undefined } }]);
    expect(sheet().getByText('Grounds second.')).toBeInTheDocument();
    // Used once; the focus goes to the paragraph's Edit button rather than to the page.
    expect(screen.queryByRole('button', { name: /^Undo/ })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(region('Grounds').getByRole('button', { name: 'Edit paragraph 2' }));
  });

  it('offers on the paper the Undo of a save made on the card', async () => {
    render(<Workspace labels={LABELS} />);
    await userEvent.click(screen.getByRole('button', { name: 'To the cards' }));
    await userEvent.click(region('Facts').getByRole('button', { name: 'Edit' }));
    await userEvent.type(boxIn('Facts'), ' More.');
    await userEvent.click(region('Facts').getByRole('button', { name: 'Save' }));
    await userEvent.click(screen.getByRole('button', { name: 'To the paper' }));
    await userEvent.click(region('Facts').getByRole('button', { name: 'Undo paragraph 1' }));
    expect(undone.map((u) => `${u.sectionId}:${u.paragraphId}:${u.before.text}`)).toEqual(['facts:p1:Facts first.']);
  });
});

describe('Review 10, item 6: only the advocate\'s own Edit moves the focus', () => {
  const paperProps = {
    catalogue, document: 'petition' as const, labels: LABELS, render: renderText, wide: true,
    onOpenParagraph: noop, onOpenSection: noop, onEditParagraph: noop, onCloseParagraph: noop,
    sections: { facts: draftOf('facts', ['Facts first.']), grounds: draftOf('grounds', ['Grounds first.', 'Grounds second.']) },
    editing: [{ sectionId: 'grounds', paragraphId: 'p2' }],
  };

  it('leaves the focus alone when the paper mounts with an editor carried from the cards', () => {
    render(<PaperSheet {...paperProps} />);
    expect(boxIn('Grounds')).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
  });

  it('gives a returnTo for the section to the text box of the editor open in it, not to its buttons', () => {
    render(<PaperSheet {...paperProps} returnTo={{ sectionId: 'grounds', paragraphId: '' }} onReturnUsed={noop} />);
    expect(document.activeElement).toBe(boxIn('Grounds'));
  });

  it('gives a returnTo for the paragraph to its open editor\'s text box', () => {
    render(<PaperSheet {...paperProps} returnTo={{ sectionId: 'grounds', paragraphId: 'p2' }} onReturnUsed={noop} />);
    expect(document.activeElement).toBe(boxIn('Grounds'));
  });

  it('still gives a returnTo for a section with no open editor to its own controls', () => {
    render(<PaperSheet {...paperProps} returnTo={{ sectionId: 'facts', paragraphId: 'p1' }} onReturnUsed={noop} />);
    expect(document.activeElement).toBe(region('Facts').getByRole('button', { name: 'Edit paragraph 1' }));
  });

  it('focuses the box the advocate opens with Edit paragraph, once', async () => {
    render(<Workspace labels={LABELS} />);
    await userEvent.click(region('Facts').getByRole('button', { name: 'Edit paragraph 1' }));
    expect(document.activeElement).toBe(boxIn('Facts'));
    // Carried to the cards and back, the box does not pull the focus from the switch the advocate pressed.
    const toCards = screen.getByRole('button', { name: 'To the cards' });
    await userEvent.click(toCards);
    expect(document.activeElement).toBe(toCards);
    const toPaper = screen.getByRole('button', { name: 'To the paper' });
    await userEvent.click(toPaper);
    expect(document.activeElement).toBe(toPaper);
    fireEvent.keyDown(boxIn('Facts'), { key: 'Escape' });
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });
});
