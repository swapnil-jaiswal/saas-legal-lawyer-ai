// One draft-wide basis on the Draft screen: the choice starts empty, shows what the verification will say beside it in
// English and Hindi, and the section card, the paper and the verification clause all read the same effective basis.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { affidavitVerificationClauseOf } from '@arzi/core/sections';
import { catalogueOf } from '@arzi/core/doctypeRegistry';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { ONE_BASIS_SECTION, rememberOneBasis } from '@arzi/core/oneBasis';
import type { MatterBodyV1, SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { SectionsScreenProps } from '../../contract';
import { renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';
import { PaperSheet } from './PaperSheet';

const AT = '2030-01-01T10:00:00.000Z';
const factsSpec: SectionSpec = { id: 'facts', document: 'petition', title: 'Facts', source: 'model',
  requiresFacts: false, contextFrom: [] };
const facts: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'f1', text: 'Invented fact paragraph.', factIds: ['fact-1'], basis: null }] }] };
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: { facts }, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
});

function screenProps(over: Partial<SectionsScreenProps> = {}): SectionsScreenProps & Record<string, unknown> {
  return { catalogue: [factsSpec], document: 'petition', onDocument: vi.fn(), sections: { facts },
    labels: new Map([['f1', '1']]), render: (t) => t, baseParagraphs: () => [], busy: null, error: null,
    onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
    onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over };
}
const draftSelect = () => screen.getByRole('combobox', { name: 'Basis for the whole draft' }) as HTMLSelectElement;

describe('the draft-wide basis choice', () => {
  it('starts empty with nothing preselected', () => {
    render(<SectionsScreen {...screenProps()} />);
    const select = draftSelect();
    expect(select.value).toBe('');
    expect(select.selectedOptions[0]?.textContent).toBe('Not set');
    expect([...select.options].map((option) => option.textContent))
      .toEqual(['Not set', 'Personal knowledge', 'Records', 'Legal advice']);
  });

  it('reports the chosen draft-wide basis to the workspace', async () => {
    const p = screenProps();
    render(<SectionsScreen {...p} />);
    await userEvent.selectOptions(draftSelect(), 'Records');
    expect(p.onSetBasis).toHaveBeenCalledWith(ONE_BASIS_SECTION, null, 'records');
  });

  it('shows the verification words beside the choice, and clears them when no choice is made', () => {
    const remembered = rememberOneBasis(matter({ oneBasis: 'records' }));
    const { unmount } = render(<SectionsScreen {...screenProps({ sections: remembered.sections })} />);
    expect(draftSelect().value).toBe('records');
    expect(screen.getByText('Verification will read: are true as per records')).toBeInTheDocument();
    unmount();
    render(<SectionsScreen {...screenProps()} />);
    expect(screen.queryByText(/Verification will read:/)).not.toBeInTheDocument();
  });

  it('shows beside the Hindi choice the words the verification will print', () => {
    const remembered = rememberOneBasis(matter({ oneBasis: 'personal_knowledge' }));
    renderHindi(<SectionsScreen {...screenProps({ sections: remembered.sections })} />);
    expect(screen.getByRole('combobox', { name: 'पूरे प्रारूप का आधार' })).toHaveValue('personal_knowledge');
    const clause = affidavitVerificationClauseOf([{ paragraphs: [{ id: 'f1', text: 'Invented fact paragraph.',
      factIds: ['fact-1'], basis: null }], labelOf: () => '1', oneBasis: 'personal_knowledge' }]);
    expect(clause).toContain('are true to my personal knowledge');
    expect(screen.getByText('सत्यापन में लिखा जाएगा: are true to my personal knowledge')).toBeInTheDocument();
  });

  it('shows the full text of each paragraph the choice covers and asks to confirm with the deponent', () => {
    const longText = 'Invented paragraph one rests on the draft-wide choice and its whole text is shown here without '
      + 'any shortening at all.';
    const mixed: SectionDraft = { ...facts, revisions: [{ ...facts.revisions[0]!, paragraphs: [
      { id: 'f1', text: longText, factIds: ['fact-1'], basis: null },
      { id: 'f2', text: 'Invented paragraph with its own basis.', factIds: [], basis: 'legal_advice' },
      { id: 'f3', text: '   ', factIds: [], basis: null },
    ] }] };
    const remembered = rememberOneBasis(matter({ oneBasis: 'records', sections: { facts: mixed } }));
    render(<SectionsScreen {...screenProps({ sections: remembered.sections,
      labels: new Map([['f1', '1'], ['f2', '2']]) })} />);
    const covered = within(screen.getByRole('list', { name: 'Paragraphs on the draft-wide basis' }));
    expect(covered.getByText(longText)).toBeInTheDocument();
    expect(covered.queryByText('Invented paragraph with its own basis.')).not.toBeInTheDocument();
    expect(covered.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Confirm this with the deponent')).toBeInTheDocument();
  });

  it('lists a covered paragraph once when the real catalogue holds its section in many definitions', () => {
    const applicationAffidavit: SectionDraft = { sectionId: 'application_affidavit', status: 'drafted',
      currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null,
        promptVersion: null, paragraphs: [{ id: 'aa1', text: 'Invented words.', factIds: [], basis: null }] }] };
    const remembered = rememberOneBasis(matter({ oneBasis: 'records',
      sections: { application_affidavit: applicationAffidavit } }));
    render(<SectionsScreen {...screenProps({ catalogue: catalogueOf(ALL_DEFINITIONS), document: 'misc_application',
      sections: remembered.sections, labels: new Map([['aa1', '1']]) })} />);
    const covered = within(screen.getByRole('list', { name: 'Paragraphs on the draft-wide basis' }));
    expect(covered.getAllByRole('listitem')).toHaveLength(1);
    expect(covered.getAllByText('Invented words.')).toHaveLength(1);
  });

  it('lists no covered paragraph for a section the open paper does not ask a basis for', () => {
    const remembered = rememberOneBasis(matter({ oneBasis: 'records' }));
    render(<SectionsScreen {...screenProps({ catalogue: catalogueOf(ALL_DEFINITIONS), document: 'first_appeal',
      sections: remembered.sections })} />);
    expect(screen.queryByRole('list', { name: 'Paragraphs on the draft-wide basis' })).not.toBeInTheDocument();
  });

  it('shows the covered paragraphs and the confirmation line in Hindi', () => {
    const remembered = rememberOneBasis(matter({ oneBasis: 'personal_knowledge' }));
    renderHindi(<SectionsScreen {...screenProps({ sections: remembered.sections })} />);
    const covered = within(screen.getByRole('list', { name: 'पूरे प्रारूप के आधार वाले पैराग्राफ़' }));
    expect(covered.getByText('Invented fact paragraph.')).toBeInTheDocument();
    expect(screen.getByText('शपथकर्ता से इसकी पुष्टि करें')).toBeInTheDocument();
  });
});

describe('a paragraph without its own basis reads the draft-wide choice everywhere', () => {
  const remembered = rememberOneBasis(matter({ oneBasis: 'records' }));

  it('shows the effective basis on the screen card and the same words in the verification clause', () => {
    render(<SectionsScreen {...screenProps({ sections: remembered.sections })} />);
    const card = within(screen.getByRole('region', { name: 'Facts' }));
    expect(card.getByRole('combobox', { name: 'Basis of verification' })).toHaveValue('records');
    const clause = affidavitVerificationClauseOf([{ paragraphs: [{ id: 'f1', text: 'Invented fact paragraph.',
      factIds: ['fact-1'], basis: null }], labelOf: () => '1', oneBasis: 'records' }]);
    expect(clause).toContain('are true as per records');
    expect(screen.getByText('Verification will read: are true as per records')).toBeInTheDocument();
  });

  it('shows the effective basis on the paper sheet', () => {
    render(<PaperSheet catalogue={[factsSpec]} document="petition" sections={remembered.sections}
      labels={new Map([['f1', '1']])} render={(t) => t} wide onOpenParagraph={vi.fn()} onOpenSection={vi.fn()}
      onSetBasis={vi.fn()} />);
    const paper = within(screen.getByRole('article', { name: 'Reading view' }));
    expect(paper.getByRole('combobox', { name: 'Basis of verification' })).toHaveValue('records');
  });

  it('keeps a paragraph own basis over the draft-wide choice', () => {
    const own: SectionDraft = { ...facts, revisions: [{ ...facts.revisions[0]!, paragraphs: [
      { id: 'f1', text: 'Invented fact paragraph.', factIds: ['fact-1'], basis: 'legal_advice' }] }] };
    const held = rememberOneBasis(matter({ oneBasis: 'records', sections: { facts: own } }));
    render(<SectionsScreen {...screenProps({ sections: held.sections })} />);
    const card = within(screen.getByRole('region', { name: 'Facts' }));
    expect(card.getByRole('combobox', { name: 'Basis of verification' })).toHaveValue('legal_advice');
  });
});
