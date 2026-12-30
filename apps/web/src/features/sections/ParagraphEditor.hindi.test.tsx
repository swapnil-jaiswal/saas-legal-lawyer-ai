// The advocate's own words read in Hindi (piece N1): the Edit button, the box, Save and Cancel, the mark on the
// paragraph, and the question asked before a model draft replaces those words. Nothing English is left but the
// draft's own text and the values sent back, which are the record's and never translated.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { SectionsScreenProps } from '../../contract';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';
import { resetPendingParagraphEdits } from './ParagraphEditor';
import type { SectionsScreenEditProps } from './SectionsScreen';

const at = '2026-02-01T10:00:00.000Z';
const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('grounds', 'Grounds')];

const mine: SectionDraft = {
  sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: 'The order is quashed.', factIds: [], basis: null,
      editedBy: 'advocate', editedAt: at }] }],
};

function setup() {
  const props = {
    catalogue, document: 'petition' as const, onDocument: vi.fn(), sections: { grounds: mine },
    labels: new Map<string, string>(), render: (text: string) => text, baseParagraphs: () => [],
    busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
    onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), onEditParagraph: vi.fn(), onUndoParagraphEdit: vi.fn(),
  } satisfies SectionsScreenProps & SectionsScreenEditProps;
  renderHindi(<SectionsScreen {...props} />);
  return props;
}

describe('editing a paragraph in Hindi', () => {
  it('reads the buttons, the mark and the question in Hindi', async () => {
    const p = setup();
    const card = screen.getByRole('region', { name: 'आधार' });
    expect(screen.getByText('आपने संपादित किया')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'संपादित करें' }));
    const box = screen.getByRole('textbox', { name: 'अनुच्छेद का पाठ' }) as HTMLTextAreaElement;
    expect(box.value).toBe('The order is quashed.');
    expect(screen.getByText('खाली पंक्ति से नया क्रमांकित अनुच्छेद शुरू होता है।')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'सहेजें' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'रद्द करें' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'रद्द करें' }));

    await userEvent.click(screen.getByRole('button', { name: /^यह खंड तैयार करें / }));
    expect(p.onGenerate).not.toHaveBeenCalled();
    expect(screen.getByText('इस खंड में आपके अपने शब्द हैं')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'मेरे शब्द रहने दें' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'आगे बढ़ें' }));
    expect(p.onGenerate).toHaveBeenCalledWith('grounds');
    // The draft's own words are the record's and stay as stored.
    expect(card).toHaveTextContent('The order is quashed.');
    expect(englishLeft(document.body, ['The order is quashed.', 'आधार'])).toEqual([]);
  });

  it('asks in Hindi before Cancel drops unfinished words, and Discard closes the box', async () => {
    const p = setup();
    await userEvent.click(screen.getByRole('button', { name: 'संपादित करें' }));
    const box = screen.getByRole('textbox', { name: 'अनुच्छेद का पाठ' });
    fireEvent.change(box, { target: { value: 'नए शब्द।' } });
    await userEvent.click(screen.getByRole('button', { name: 'रद्द करें' }));
    expect(screen.getByRole('group', { name: 'आपका बदलाव अभी सहेजा नहीं गया है।' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'लिखना जारी रखें' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'बदलाव छोड़ें' }));
    expect(screen.queryByRole('textbox', { name: 'अनुच्छेद का पाठ' })).not.toBeInTheDocument();
    expect(p.onEditParagraph).not.toHaveBeenCalled();
    expect(englishLeft(document.body, ['The order is quashed.', 'आधार'])).toEqual([]);
  });

  it('says in Hindi that the words changed and the basis must be chosen again', async () => {
    const withBasis: SectionDraft = {
      ...mine,
      revisions: [{ ...mine.revisions[0]!, paragraphs: [{ ...mine.revisions[0]!.paragraphs[0]!, basis: 'records' }] }],
    };
    const props = {
      catalogue, document: 'petition' as const, onDocument: vi.fn(), sections: { grounds: withBasis },
      labels: new Map<string, string>(), render: (text: string) => text, baseParagraphs: () => [],
      busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
      onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), onEditParagraph: vi.fn(), onUndoParagraphEdit: vi.fn(),
    } satisfies SectionsScreenProps & SectionsScreenEditProps;
    renderHindi(<SectionsScreen {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'संपादित करें' }));
    const box = screen.getByRole('textbox', { name: 'अनुच्छेद का पाठ' });
    fireEvent.change(box, { target: { value: 'The order is quashed.!' } });
    expect(screen.queryByText('शब्द बदल गए हैं; आधार फिर से चुनें।')).not.toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'नए शब्द।' } });
    expect(screen.getByText('शब्द बदल गए हैं; आधार फिर से चुनें।')).toBeInTheDocument();
    expect(englishLeft(document.body, ['The order is quashed.', 'आधार'])).toEqual([]);
    resetPendingParagraphEdits();
  });

  it('says in Hindi why a save was refused while Arzi drafts the section', async () => {
    const props = {
      catalogue, document: 'petition' as const, onDocument: vi.fn(), sections: { grounds: mine },
      labels: new Map<string, string>(), render: (text: string) => text, baseParagraphs: () => [],
      busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
      onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), onEditParagraph: vi.fn(), onUndoParagraphEdit: vi.fn(),
    } satisfies SectionsScreenProps & SectionsScreenEditProps;
    const { rerender } = renderHindi(<SectionsScreen {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'संपादित करें' }));
    const box = screen.getByRole('textbox', { name: 'अनुच्छेद का पाठ' });
    fireEvent.change(box, { target: { value: 'नए शब्द।' } });
    rerender(<SectionsScreen {...props} busy="grounds" />);
    box.focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(props.onEditParagraph).not.toHaveBeenCalled();
    expect(screen.getAllByRole('status').some((line) =>
      line.textContent === 'Arzi यह खंड लिख रहा है। उसके पूरा होने पर सहेजें।')).toBe(true);
    // The refused words stay pending in this browser: drop them so no later test opens with them.
    resetPendingParagraphEdits();
  });
});
