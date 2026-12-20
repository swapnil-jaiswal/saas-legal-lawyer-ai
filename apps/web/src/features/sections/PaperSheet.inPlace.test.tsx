// Editing a paragraph in place on the paper (cut 2, the owner's decision). "Edit paragraph" opens the same paragraph
// editor the cards use, in place of that paragraph, focused; Save writes the words and the paper shows them; Cancel
// and Escape give the focus back to that Edit button; the drafting lock and the refused-save line hold; the unsaved
// edit is reported under the same id as on the card; the Dictate bar names the box as the card does; and the card's
// "Show" revealer asks the workspace to open the editor where the advocate is, refusing while the section is drafted.
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import { DictationTargetContext } from '../dictation/dictationBar';
import type { DictationRevealer, DictationTargetRegistry } from '../dictation/dictationBar';
import { PaperSheet } from './PaperSheet';
import { SectionCard } from './SectionCard';
import { SectionsScreen } from './SectionsScreen';
import type { OpenParagraphEditor } from './SectionsScreen';
import { ParagraphEditor, resetPendingParagraphEdits } from './ParagraphEditor';

beforeEach(() => {
  resetPendingParagraphEdits();
});

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('synopsis', 'Synopsis'), spec('grounds', 'Grounds')];
const at = '2026-02-01T10:00:00.000Z';
const draftOf = (sectionId: SectionDraft['sectionId'], texts: readonly string[]): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, index) => ({ id: `${sectionId}-p${String(index + 1)}`, text, factIds: [], basis: null })) }],
});
const labels = new Map<string, string>([['grounds-p1', '1'], ['grounds-p2', '2']]);
const renderText = (text: string): string => text;
const noop = (): void => {};
const baseParagraphs = (): never[] => [];

const saved: { sectionId: string; paragraphId: string; text: string }[] = [];
const closed: string[] = [];

/** The workspace in small: it holds which paragraphs are open on the paper and stores a save in the draft. */
function Paper({ busy = null, startOpen = [] }: { busy?: string | null; startOpen?: readonly OpenParagraphEditor[] }) {
  const [sections, setSections] = useState<Record<string, SectionDraft>>(() => ({
    synopsis: draftOf('synopsis', ['The synopsis.']), grounds: draftOf('grounds', ['First ground.', 'Second ground.']),
  }));
  const [editing, setEditing] = useState<readonly OpenParagraphEditor[]>(startOpen);
  return (
    <>
      <button type="button">Elsewhere</button>
      <PaperSheet
        catalogue={catalogue} document="petition" sections={sections} labels={labels} render={renderText} wide
        busy={busy} onOpenSection={noop} editing={editing}
        onOpenParagraph={(sectionId, paragraphId) => setEditing((list) => [...list, { sectionId, paragraphId }])}
        onCloseParagraph={(sectionId, paragraphId) => {
          closed.push(`${sectionId}:${paragraphId}`);
          setEditing((list) => list.filter((e) => e.sectionId !== sectionId || e.paragraphId !== paragraphId));
        }}
        onEditParagraph={(sectionId, paragraphId, text) => {
          saved.push({ sectionId, paragraphId, text });
          setSections((current) => {
            const draft = current[sectionId]!;
            return { ...current, [sectionId]: { ...draft, revisions: draft.revisions.map((rev) => ({ ...rev,
              paragraphs: rev.paragraphs.map((p) => (p.id === paragraphId ? { ...p, text, editedBy: 'advocate' as const } : p)) })) } };
          });
        }}
      />
    </>
  );
}

const sheet = () => within(screen.getByRole('article', { name: 'Reading view' }));
const box = () => sheet().getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
const editButton = (name: string) => sheet().getByRole('button', { name });

beforeEach(() => {
  saved.length = 0;
  closed.length = 0;
});

describe('PaperSheet: Edit paragraph opens the editor in place', () => {
  it('draws the editor in that paragraph\'s place, focused on the stored words, and leaves the others as text', async () => {
    render(<Paper />);
    expect(sheet().queryByRole('textbox')).not.toBeInTheDocument();
    await userEvent.click(editButton('Edit paragraph 2'));
    expect(document.activeElement).toBe(box());
    expect(box().value).toBe('Second ground.');
    expect(sheet().getAllByRole('textbox', { name: 'Paragraph text' })).toHaveLength(1);
    // The paragraph's own Edit button gives way to the editor; the other paragraphs stay text with their buttons.
    expect(sheet().queryByRole('button', { name: 'Edit paragraph 2' })).not.toBeInTheDocument();
    expect(editButton('Edit paragraph 1')).toBeEnabled();
    expect(sheet().getByText('First ground.')).toBeInTheDocument();
    // The editor stands inside its own section, where the paragraph was.
    const grounds = within(sheet().getByRole('region', { name: 'Grounds' }));
    expect(grounds.getByRole('textbox', { name: 'Paragraph text' })).toBe(box());
  });

  it('saves the words to the paper and gives the focus back to that Edit button', async () => {
    render(<Paper />);
    await userEvent.click(editButton('Edit paragraph 2'));
    await userEvent.clear(box());
    await userEvent.type(box(), 'My own second ground.');
    await userEvent.click(sheet().getByRole('button', { name: 'Save' }));
    expect(saved).toEqual([{ sectionId: 'grounds', paragraphId: 'grounds-p2', text: 'My own second ground.' }]);
    expect(closed).toEqual(['grounds:grounds-p2']);
    expect(sheet().queryByRole('textbox')).not.toBeInTheDocument();
    expect(sheet().getByText('My own second ground.')).toBeInTheDocument();
    expect(document.activeElement).toBe(editButton('Edit paragraph 2'));
  });

  it('closes on Cancel with nothing changed and gives the focus back to that Edit button', async () => {
    render(<Paper />);
    await userEvent.click(editButton('Edit paragraph 1'));
    await userEvent.click(sheet().getByRole('button', { name: 'Cancel' }));
    expect(saved).toEqual([]);
    expect(closed).toEqual(['grounds:grounds-p1']);
    expect(document.activeElement).toBe(editButton('Edit paragraph 1'));
  });

  it('asks on Escape while words are typed, and Discard closes with the focus back on that Edit button', async () => {
    render(<Paper />);
    await userEvent.click(editButton('Edit paragraph 2'));
    await userEvent.type(box(), ' More.');
    fireEvent.keyDown(box(), { key: 'Escape' });
    // The same inline choice as on the card: nothing is dropped yet.
    expect(box().value).toBe('Second ground. More.');
    expect(closed).toEqual([]);
    await userEvent.click(sheet().getByRole('button', { name: 'Discard changes' }));
    expect(saved).toEqual([]);
    expect(closed).toEqual(['grounds:grounds-p2']);
    expect(sheet().getByText('Second ground.')).toBeInTheDocument();
    expect(document.activeElement).toBe(editButton('Edit paragraph 2'));
  });

  it('closes on Escape at once with nothing changed, focus back on that Edit button', async () => {
    render(<Paper />);
    await userEvent.click(editButton('Edit paragraph 2'));
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(closed).toEqual(['grounds:grounds-p2']);
    expect(document.activeElement).toBe(editButton('Edit paragraph 2'));
  });

  it('does not take the focus back when it has gone elsewhere on purpose', async () => {
    render(<Paper />);
    await userEvent.click(editButton('Edit paragraph 2'));
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    // A guarded change of stage discards the words while the focus is on the stage tab, not in the sheet.
    act(() => {
      elsewhere.focus();
      fireEvent.click(sheet().getByRole('button', { name: 'Cancel' }));
    });
    expect(closed).toEqual(['grounds:grounds-p2']);
    expect(document.activeElement).toBe(elsewhere);
  });

  it('keeps the drafting lock: Save is disabled while its section is drafted, and Ctrl+Enter says why', async () => {
    const { rerender } = render(<Paper />);
    await userEvent.click(editButton('Edit paragraph 2'));
    await userEvent.type(box(), ' More.');
    rerender(<Paper busy="grounds" />);
    expect(sheet().getByRole('button', { name: 'Save' })).toBeDisabled();
    box().focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(saved).toEqual([]);
    expect(box().value).toBe('Second ground. More.');
    // Review 10 (X1, item 6): the exact sentence, as the card's test asserts it, and as a status. Review 20: once the
    // refused-save line says why, it is the one status with words; the read-only reason's status stays mounted, empty.
    const spoken = sheet().getAllByRole('status').filter((line) => (line.textContent ?? '') !== '');
    expect(spoken).toHaveLength(1);
    expect(spoken[0]).toHaveTextContent('Arzi is drafting this section. Save when it finishes.');
    expect(sheet().queryByText('Arzi is drafting this section. You can type again when it finishes.')).toBeNull();
    // Only the busy section is locked.
    expect(editButton('Edit paragraph')).toBeEnabled();
  });
});

describe('PaperSheet: the editor on the paper is the card\'s editor', () => {
  it('reports its unsaved words under the same id as the card editor, with a save that stores them', async () => {
    const entries = new Map<string, UnsavedEntry>();
    const edits: UnsavedEdits = {
      report: (id, entry) => { if (entry === null) entries.delete(id); else entries.set(id, entry); },
      pending: () => [...entries.keys()],
    };
    render(<UnsavedEditsContext.Provider value={edits}><Paper /></UnsavedEditsContext.Provider>);
    await userEvent.click(editButton('Edit paragraph 2'));
    expect(edits.pending()).toEqual([]);
    await userEvent.type(box(), ' More.');
    // Review 10 (X1, item 1): the id carries the section, as the card's does, since paragraph ids repeat across sections.
    expect(edits.pending()).toEqual(['paragraph:grounds:grounds-p2']);
    act(() => { entries.get('paragraph:grounds:grounds-p2')?.save(); });
    expect(saved).toEqual([{ sectionId: 'grounds', paragraphId: 'grounds-p2', text: 'Second ground. More.' }]);
    expect(edits.pending()).toEqual([]);
  });

  it('gives the Dictate bar the same box key and name as the card does for that paragraph', async () => {
    const seen: { boxKey: string; label: string }[] = [];
    const registry: DictationTargetRegistry = {
      register: (registration) => { seen.push({ boxKey: registration.boxKey, label: registration.label }); return noop; },
      targetKey: null,
    };
    const paper = render(<DictationTargetContext.Provider value={registry}><Paper /></DictationTargetContext.Provider>);
    await userEvent.click(editButton('Edit paragraph 2'));
    const onPaper = seen.filter((entry) => entry.boxKey === 'paragraph:grounds:grounds-p2:text').at(-1);
    paper.unmount();
    seen.length = 0;
    render(
      <DictationTargetContext.Provider value={registry}>
        <SectionsScreen catalogue={catalogue} document="petition" onDocument={noop}
          sections={{ grounds: draftOf('grounds', ['First ground.', 'Second ground.']) }} labels={labels}
          render={renderText} baseParagraphs={baseParagraphs} busy={null} error={null} onGenerate={noop} onRevise={noop}
          onSelectRevision={noop} onApprove={noop} onAnalyzeContradictions={noop} onSetBasis={noop}
          onEditParagraph={noop} openEditors={[{ sectionId: 'grounds', paragraphId: 'grounds-p2' }]} onEditorOpen={noop} />
      </DictationTargetContext.Provider>,
    );
    const onCard = seen.filter((entry) => entry.boxKey === 'paragraph:grounds:grounds-p2:text').at(-1);
    expect(onPaper).toBeDefined();
    expect(onPaper).toEqual(onCard);
  });
});

describe('ParagraphEditor: open as the workspace says', () => {
  const paragraph = { id: 'grounds-p2', text: 'Second ground.', factIds: [], basis: null };
  const onOpenChange = vi.fn();
  const editor = (open: boolean) => (
    <ParagraphEditor paragraph={paragraph} label="2" render={renderText} disabled={false} onSave={noop}
      open={open} onOpenChange={onOpenChange} />
  );

  beforeEach(() => { onOpenChange.mockClear(); });

  it('closes when the workspace hands the paragraph to the other view, and the next editor opens on the typed words', async () => {
    const first = render(editor(true));
    const typed = screen.getByRole('textbox', { name: 'Paragraph text' });
    await userEvent.type(typed, ' More.');
    first.rerender(editor(false));
    // Closed in the same render, with nothing told back: the workspace moved it, the advocate did not close it.
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    first.unmount();
    render(editor(true));
    expect(screen.getByRole('textbox', { name: 'Paragraph text' })).toHaveValue('Second ground. More.');
  });

  it('asks the workspace to open it when it first appears closed with words still held for it', async () => {
    const first = render(editor(true));
    await userEvent.type(screen.getByRole('textbox', { name: 'Paragraph text' }), ' More.');
    first.unmount();
    render(editor(false));
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('tells the workspace when Edit opens it and Cancel closes it', async () => {
    const view = render(editor(false));
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    view.rerender(editor(true));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });
});

describe('SectionCard: "Show" for a paragraph asks the workspace, which opens it where the advocate is', () => {
  const revealers = new Map<string, DictationRevealer>();
  const registry: DictationTargetRegistry = {
    register: () => noop,
    targetKey: null,
    registerRevealer: (prefix, reveal) => {
      revealers.set(prefix, reveal);
      return () => { if (revealers.get(prefix) === reveal) revealers.delete(prefix); };
    },
  };
  const mountCard = (busy: boolean, onParagraphOpen: (paragraphId: string, open: boolean) => void) => render(
    <DictationTargetContext.Provider value={registry}>
      <SectionCard spec={spec('grounds', 'Grounds')} draft={draftOf('grounds', ['First ground.', 'Second ground.'])}
        labels={labels} render={renderText} busy={busy} instruction="" onGenerate={noop} onRevise={noop}
        onInstruction={noop} onSelectRevision={noop} onApprove={noop} onSetBasis={noop} onEditParagraph={noop}
        openParagraphs={[]} onParagraphOpen={onParagraphOpen} />
    </DictationTargetContext.Provider>,
  );

  beforeEach(() => { revealers.clear(); });

  it('hands the paragraph to the workspace and opens nothing on the card by itself', () => {
    const onParagraphOpen = vi.fn();
    mountCard(false, onParagraphOpen);
    let shown = false;
    act(() => { shown = revealers.get('paragraph:')!('paragraph:grounds:grounds-p2:text'); });
    expect(shown).toBe(true);
    expect(onParagraphOpen).toHaveBeenCalledWith('grounds-p2', true);
    // The workspace decides where it opens: while it holds the paragraph on the paper, the card stays closed.
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });

  it('still refuses while the section is being drafted', () => {
    const onParagraphOpen = vi.fn();
    mountCard(true, onParagraphOpen);
    let shown = true;
    act(() => { shown = revealers.get('paragraph:')!('paragraph:grounds:grounds-p2:text'); });
    expect(shown).toBe(false);
    expect(onParagraphOpen).not.toHaveBeenCalled();
  });

  it('refuses a paragraph of another section', () => {
    const onParagraphOpen = vi.fn();
    mountCard(false, onParagraphOpen);
    expect(revealers.get('paragraph:')!('paragraph:synopsis:synopsis-p1:text')).toBe(false);
    // Review 10 (X1, item 1): this card's paragraph id under another section's key is not this card's either.
    expect(revealers.get('paragraph:')!('paragraph:synopsis:grounds-p2:text')).toBe(false);
    expect(onParagraphOpen).not.toHaveBeenCalled();
  });
});
