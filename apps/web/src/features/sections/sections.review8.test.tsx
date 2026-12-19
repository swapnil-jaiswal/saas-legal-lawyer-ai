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
// revision in force at the moment it is saved, as the workspace's edit does.
let releaseRedraft: (() => void) | null = null;
const edits: { rev: number; text: string }[] = [];
function DelayedRedraft() {
  const [grounds, setGrounds] = useState<SectionDraft>(() => draftOf('grounds', ['The ground as drafted.']));
  const [busy, setBusy] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ sectionId: string; paragraphId: string; nonce: number; edit?: boolean } | null>(null);
  return (
    <>
      <button type="button" onClick={() => setFocus({ sectionId: 'grounds', paragraphId: 'p1', nonce: 1, edit: true })}>
        Open from the paper
      </button>
      <SectionsScreen
        catalogue={catalogue} document="petition" onDocument={noop} sections={{ grounds }} labels={new Map()}
        render={renderText} baseParagraphs={baseParagraphs} busy={busy} error={null} onGenerate={noop}
        onSelectRevision={noop} onApprove={noop} onAnalyzeContradictions={noop} onSetBasis={noop}
        onRevise={() => {
          setBusy('grounds');
          releaseRedraft = () => {
            setGrounds((current) => ({ ...current, currentRev: 2,
              revisions: [...current.revisions, revision(2, ['The ground as redrafted.'])] }));
            setBusy(null);
          };
        }}
        onEditParagraph={(_sectionId, paragraphId, text) => {
          setGrounds((current) => {
            edits.push({ rev: current.currentRev, text });
            return { ...current, revisions: current.revisions.map((rev) => rev.rev !== current.currentRev ? rev
              : { ...rev, paragraphs: rev.paragraphs.map((p) => (p.id === paragraphId ? { ...p, text } : p)) }) };
          });
        }}
        focusParagraph={focus}
      />
    </>
  );
}

describe('SectionsScreen: a delayed redraft and an edit opened from the paper', () => {
  it('saves no edit into the older revision while the redraft is on its way', async () => {
    edits.length = 0;
    releaseRedraft = null;
    render(<DelayedRedraft />);
    const card = within(screen.getByRole('region', { name: 'Grounds' }));
    await userEvent.type(card.getByLabelText(/what to change/i), 'Shorter');
    await userEvent.click(card.getByRole('button', { name: 'Redraft' }));
    expect(releaseRedraft).not.toBeNull();
    // The paper's way in, while the section is still being drafted: the editor opens with the stored words.
    await userEvent.click(screen.getByRole('button', { name: 'Open from the paper' }));
    const box = card.getByRole('textbox', { name: 'Paragraph text' });
    await userEvent.clear(box);
    await userEvent.type(box, 'My own words.');
    expect(card.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(edits).toEqual([]);
    // The words stay in the box: nothing was stored and nothing was thrown away.
    expect(card.getByRole('textbox', { name: 'Paragraph text' })).toHaveValue('My own words.');
    act(() => { releaseRedraft?.(); });
    expect(edits).toEqual([]);
    // The reply is in force (an earlier version now exists) and the advocate's words are still in the open box,
    // to be saved, now into the new revision, or discarded.
    expect(card.getByRole('button', { name: 'Earlier versions' })).toBeInTheDocument();
    expect(card.getByRole('textbox', { name: 'Paragraph text' })).toHaveValue('My own words.');
    expect(card.getByRole('button', { name: 'Save' })).toBeEnabled();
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
    // Busy alone says nothing new: the line comes with a refused save.
    expect(card.queryByRole('status')).not.toBeInTheDocument();
    box.focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(onEditParagraph).not.toHaveBeenCalled();
    expect(card.getByRole('status')).toHaveTextContent('Arzi is drafting this section. Save when it finishes.');
    rerender(<SectionsScreen {...screenProps} busy={null} onEditParagraph={onEditParagraph} />);
    expect(card.queryByText('Arzi is drafting this section. Save when it finishes.')).not.toBeInTheDocument();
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
