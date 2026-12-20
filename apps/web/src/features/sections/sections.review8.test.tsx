// Review 8 on the sections: paper editing follows the drafting lock (the paper's Edit paragraph waits while its
// section is busy, and no way of saving stores an edit while Save is disabled, so a delayed redraft never leaves the
// advocate's edit only in the older revision); a focus request is used once (the paper and the cards each report it,
// so the workspace can clear it); and the Hindi of the paper's dates strings says तारीख/तारीखें, with curly quotes only.
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { polishPaperWords } from '@arzi/core/i18n-areas/polish_paper';
import { PaperSheet } from './PaperSheet';
import { SectionsScreen } from './SectionsScreen';
import { resetPendingParagraphEdits } from './ParagraphEditor';

beforeEach(() => {
  resetPendingParagraphEdits();
});

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('synopsis', 'Synopsis'), spec('grounds', 'Grounds')];
const at = '2026-02-01T10:00:00.000Z';
const revision = (rev: number, texts: readonly string[]) => ({ rev, createdAt: at, instruction: null, model: null,
  promptVersion: null, paragraphs: texts.map((text, index) => ({ id: `p${String(index + 1)}`, text, factIds: [], basis: null })) });
const draftOf = (sectionId: SectionDraft['sectionId'], texts: readonly string[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null, revisions: [revision(1, texts)] });
const renderText = (text: string): string => text;
const noop = (): void => {};
const baseParagraphs = (): never[] => [];

describe('PaperSheet: Edit paragraph follows the drafting lock', () => {
  const paperProps = {
    catalogue, document: 'petition' as const, labels: new Map<string, string>(), render: renderText, wide: true,
    onOpenParagraph: vi.fn(), onOpenSection: vi.fn(),
    sections: { synopsis: draftOf('synopsis', ['The synopsis.']), grounds: draftOf('grounds', ['The ground.']) },
  };

  it('disables Edit paragraph for the busy section only', async () => {
    const onOpenParagraph = vi.fn();
    render(<PaperSheet {...paperProps} onOpenParagraph={onOpenParagraph} busy="grounds" />);
    const grounds = within(screen.getByRole('region', { name: 'Grounds' }));
    const synopsis = within(screen.getByRole('region', { name: 'Synopsis' }));
    expect(grounds.getByRole('button', { name: 'Edit paragraph' })).toBeDisabled();
    expect(synopsis.getByRole('button', { name: 'Edit paragraph' })).toBeEnabled();
    await userEvent.click(grounds.getByRole('button', { name: 'Edit paragraph' }));
    expect(onOpenParagraph).not.toHaveBeenCalled();
  });

  it('enables it again once the section is no longer busy', () => {
    render(<PaperSheet {...paperProps} busy={null} />);
    const grounds = within(screen.getByRole('region', { name: 'Grounds' }));
    expect(grounds.getByRole('button', { name: 'Edit paragraph' })).toBeEnabled();
  });
});

// The workspace in small: a redraft whose reply waits until the test lets it go, and an edit that is written into the
// revision in force at the moment it is saved, as the workspace's edit does. The paper's "Edit paragraph" opens the
// editor in place on the paper (the workspace's list of open editors); the card, mounted as the workspace mounts it,
// keeps its own editor for that paragraph closed.
let releaseRedraft: (() => void) | null = null;
const edits: { rev: number; text: string }[] = [];
function DelayedRedraft() {
  const [grounds, setGrounds] = useState<SectionDraft>(() => draftOf('grounds', ['The ground as drafted.']));
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<readonly { sectionId: string; paragraphId: string }[]>([]);
  const onEdit = (_sectionId: string, paragraphId: string, text: string): void => {
    setGrounds((current) => {
      edits.push({ rev: current.currentRev, text });
      return { ...current, revisions: current.revisions.map((rev) => rev.rev !== current.currentRev ? rev
        : { ...rev, paragraphs: rev.paragraphs.map((p) => (p.id === paragraphId ? { ...p, text } : p)) }) };
    });
  };
  return (
    <>
      <SectionsScreen
        catalogue={catalogue} document="petition" onDocument={noop} sections={{ grounds }} labels={new Map()}
        render={renderText} baseParagraphs={baseParagraphs} busy={busy} error={null} onGenerate={noop}
        onSelectRevision={noop} onApprove={noop} onAnalyzeContradictions={noop} onSetBasis={noop}
        onRevise={() => {
          setBusy('grounds');
          releaseRedraft = () => {
            setGrounds((current) => ({ ...current, currentRev: current.revisions.length + 1,
              revisions: [...current.revisions, revision(current.revisions.length + 1, ['The ground as redrafted.'])] }));
            setBusy(null);
          };
        }}
        onEditParagraph={onEdit}
        openEditors={[]}
        onEditorOpen={noop}
      />
      <PaperSheet
        catalogue={catalogue} document="petition" sections={{ grounds }} labels={new Map()} render={renderText}
        wide busy={busy} onOpenSection={noop} editing={open} onEditParagraph={onEdit}
        onOpenParagraph={(sectionId, paragraphId) => setOpen([{ sectionId, paragraphId }])}
        onCloseParagraph={() => setOpen([])}
      />
    </>
  );
}

describe('PaperSheet: a delayed redraft and an edit opened on the paper', () => {
  it('saves no edit into the older revision while the redraft is on its way', async () => {
    edits.length = 0;
    releaseRedraft = null;
    render(<DelayedRedraft />);
    const card = within(screen.getByRole('tabpanel'));
    const paper = within(screen.getByRole('article', { name: 'Reading view' }));
    await userEvent.type(card.getByLabelText(/what to change/i), 'Shorter');
    await userEvent.click(card.getByRole('button', { name: 'Redraft' }));
    expect(releaseRedraft).not.toBeNull();
    // The paper's way in while the section is still being drafted is locked, as the drafting lock says.
    expect(paper.getByRole('button', { name: 'Edit paragraph' })).toBeDisabled();
    act(() => { releaseRedraft?.(); });
    // Opened on the paper, then a second redraft starts while the box holds the advocate's words.
    await userEvent.click(paper.getByRole('button', { name: 'Edit paragraph' }));
    const box = paper.getByRole('textbox', { name: 'Paragraph text' });
    expect(card.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    await userEvent.clear(box);
    await userEvent.type(box, 'My own words.');
    await userEvent.type(card.getByLabelText(/what to change/i), ' again');
    await userEvent.click(card.getByRole('button', { name: 'Redraft' }));
    expect(paper.getByRole('button', { name: 'Save' })).toBeDisabled();
    box.focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(edits).toEqual([]);
    // The words stay in the box: nothing was stored and nothing was thrown away; the paper says why.
    expect(paper.getByRole('textbox', { name: 'Paragraph text' })).toHaveValue('My own words.');
    // Review 10 (X1, item 6): the exact sentence, as the card's test below asserts it, and as a status. Review 20: the
    // refused-save line is then the one status with words (the read-only reason's status stays mounted, empty).
    const spoken = paper.getAllByRole('status').filter((line) => (line.textContent ?? '') !== '');
    expect(spoken).toHaveLength(1);
    expect(spoken[0]).toHaveTextContent('Arzi is drafting this section. Save when it finishes.');
    act(() => { releaseRedraft?.(); });
    expect(edits).toEqual([]);
    // The reply is in force and the advocate's words are still in the open box, to be saved, now into the new
    // revision, or discarded.
    expect(card.getByRole('button', { name: 'Earlier versions' })).toBeInTheDocument();
    expect(paper.getByRole('textbox', { name: 'Paragraph text' })).toHaveValue('My own words.');
    expect(paper.getByRole('button', { name: 'Save' })).toBeEnabled();
    await userEvent.click(paper.getByRole('button', { name: 'Save' }));
    expect(edits).toEqual([{ rev: 3, text: 'My own words.' }]);
    expect(paper.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    expect(paper.getByText('My own words.')).toBeInTheDocument();
  });
});

describe('ParagraphEditor: every save path refuses while Save is disabled', () => {
  const grounds = draftOf('grounds', ['The ground as drafted.']);
  const screenProps = {
    catalogue, document: 'petition' as const, onDocument: noop, sections: { grounds }, labels: new Map<string, string>(),
    render: renderText, baseParagraphs, error: null, onGenerate: noop, onRevise: noop, onSelectRevision: noop,
    onApprove: noop, onAnalyzeContradictions: noop, onSetBasis: noop,
  };

  it('does nothing on Ctrl+Enter once the section turns busy, and Escape still asks', async () => {
    const onEditParagraph = vi.fn();
    const { rerender } = render(<SectionsScreen {...screenProps} busy={null} onEditParagraph={onEditParagraph} />);
    const card = within(screen.getByRole('region', { name: 'Grounds' }));
    await userEvent.click(card.getByRole('button', { name: 'Edit' }));
    const box = card.getByRole('textbox', { name: 'Paragraph text' });
    await userEvent.type(box, ' More.');
    rerender(<SectionsScreen {...screenProps} busy="grounds" onEditParagraph={onEditParagraph} />);
    box.focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(onEditParagraph).not.toHaveBeenCalled();
    expect(box).toHaveValue('The ground as drafted. More.');
    // Escape with unfinished words still raises the choice rather than closing the box.
    await userEvent.keyboard('{Escape}');
    expect(card.getByRole('textbox', { name: 'Paragraph text' })).toHaveValue('The ground as drafted. More.');
    expect(card.getByRole('button', { name: /discard/i })).toBeInTheDocument();
  });

  it('says why a save was refused while the section is drafted, and drops the line once drafting ends', async () => {
    const onEditParagraph = vi.fn();
    const { rerender } = render(<SectionsScreen {...screenProps} busy={null} onEditParagraph={onEditParagraph} />);
    const card = within(screen.getByRole('region', { name: 'Grounds' }));
    await userEvent.click(card.getByRole('button', { name: 'Edit' }));
    const box = card.getByRole('textbox', { name: 'Paragraph text' });
    await userEvent.type(box, ' More.');
    expect(card.queryByText('Arzi is drafting this section. Save when it finishes.')).not.toBeInTheDocument();
    rerender(<SectionsScreen {...screenProps} busy="grounds" onEditParagraph={onEditParagraph} />);
    // Follow-up after the phone round: busy alone now fills the read-only status under the open box; the refused-save
    // line still comes only with a refused save.
    const spoken = () => card.getAllByRole('status').filter((line) => (line.textContent ?? '') !== '');
    expect(spoken()).toHaveLength(1);
    expect(spoken()[0]).toHaveTextContent('Arzi is drafting this section. You can type again when it finishes.');
    expect(card.queryByText('Arzi is drafting this section. Save when it finishes.')).not.toBeInTheDocument();
    box.focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(onEditParagraph).not.toHaveBeenCalled();
    // Review 20: the refused-save line is then the one status with words; the read-only reason empties.
    expect(spoken()).toHaveLength(1);
    expect(spoken()[0]).toHaveTextContent('Arzi is drafting this section. Save when it finishes.');
    rerender(<SectionsScreen {...screenProps} busy={null} onEditParagraph={onEditParagraph} />);
    expect(card.queryByText('Arzi is drafting this section. Save when it finishes.')).not.toBeInTheDocument();
    expect(card.queryByText('Arzi is drafting this section. You can type again when it finishes.')).not.toBeInTheDocument();
    expect(spoken()).toHaveLength(0);
    expect(box).toHaveValue('The ground as drafted. More.');
  });

  it('still saves with Ctrl+Enter when the section is not busy', async () => {
    const onEditParagraph = vi.fn();
    render(<SectionsScreen {...screenProps} busy={null} onEditParagraph={onEditParagraph} />);
    const card = within(screen.getByRole('region', { name: 'Grounds' }));
    await userEvent.click(card.getByRole('button', { name: 'Edit' }));
    await userEvent.type(card.getByRole('textbox', { name: 'Paragraph text' }), ' More.');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(onEditParagraph).toHaveBeenCalledWith('grounds', 'p1', 'The ground as drafted. More.');
  });
});

describe('A focus request is used once', () => {
  it('the paper reports a returnTo once it has read it, and nothing without one', () => {
    const onReturnUsed = vi.fn();
    const props = {
      catalogue, document: 'petition' as const, labels: new Map<string, string>(), render: renderText, wide: true,
      onOpenParagraph: noop, onOpenSection: noop, sections: { grounds: draftOf('grounds', ['The ground.']) },
    };
    const { unmount, rerender } = render(<PaperSheet {...props} returnTo={{ sectionId: 'grounds', paragraphId: 'p1' }}
      onReturnUsed={onReturnUsed} />);
    expect(onReturnUsed).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.getAttribute('data-return')).toBe('grounds:p1');
    rerender(<PaperSheet {...props} returnTo={{ sectionId: 'grounds', paragraphId: 'p1' }} onReturnUsed={onReturnUsed} />);
    expect(onReturnUsed).toHaveBeenCalledTimes(1);
    unmount();
    render(<PaperSheet {...props} returnTo={null} onReturnUsed={onReturnUsed} />);
    expect(onReturnUsed).toHaveBeenCalledTimes(1);
  });

  it('the cards report a request once they have carried it out', () => {
    const onFocusUsed = vi.fn();
    const props = {
      catalogue, document: 'petition' as const, onDocument: noop,
      sections: { grounds: draftOf('grounds', ['The ground.']) }, labels: new Map<string, string>(),
      render: renderText, baseParagraphs, busy: null, error: null, onGenerate: noop, onRevise: noop,
      onSelectRevision: noop, onApprove: noop, onAnalyzeContradictions: noop, onSetBasis: noop, onFocusUsed,
    };
    const { rerender } = render(<SectionsScreen {...props} focusParagraph={null} />);
    expect(onFocusUsed).not.toHaveBeenCalled();
    rerender(<SectionsScreen {...props} focusParagraph={{ sectionId: 'grounds', paragraphId: 'p1', nonce: 1 }} />);
    expect(onFocusUsed).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe('paragraph-p1');
    rerender(<SectionsScreen {...props} focusParagraph={{ sectionId: 'grounds', paragraphId: '', nonce: 2 }} />);
    expect(onFocusUsed).toHaveBeenCalledTimes(2);
  });
});

describe('polish_paper Hindi', () => {
  it('says तारीख/तारीखें for dates in the strings review 8 names', () => {
    expect(polishPaperWords['polish_paper.dates_waiting']?.hi).toBe('{count} तारीखें आपकी जाँच की प्रतीक्षा में हैं');
    expect(polishPaperWords['polish_paper.dates_waiting_one']?.hi).toBe('1 तारीख आपकी जाँच की प्रतीक्षा में है');
    expect(polishPaperWords['polish_paper.check_dates']?.hi).toBe('तारीखें जाँचें');
    for (const key of ['dates_waiting', 'dates_waiting_one', 'check_dates']) {
      expect(polishPaperWords[`polish_paper.${key}`]?.hi).not.toMatch(/तिथि/);
    }
  });

  it('uses curly quotes only, never straight ones', () => {
    for (const [key, words] of Object.entries(polishPaperWords)) {
      expect(`${key}: ${words.en}`).not.toMatch(/["']/);
      expect(`${key}: ${words.hi}`).not.toMatch(/["']/);
    }
  });
});
