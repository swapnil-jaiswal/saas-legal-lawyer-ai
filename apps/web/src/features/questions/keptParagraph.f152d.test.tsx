// F152D: a paragraph the amount check KEEPS while it doubts a figure in it. The kept paragraph and the question it
// carries have to reach the three places the advocate meets them: the question list, the section card of the section
// it belongs to, and the checks before the download. The question carries the origin 'grounding', which every version
// of the parser knows (F152E: 1.5.1 refuses an origin it does not know), so the list shows it like any other open
// question, the card still prints the paragraph it stands beside, and the download checks are untouched by a question
// of any kind.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { exportGate } from '@arzi/core/exportGate';
import type { AnnexureReport, ExportGateInput } from '@arzi/core/export';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1, Question, SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { QuestionsPanelProps, SectionsScreenProps } from '../../contract';
import { QuestionsPanel } from './QuestionsPanel';
import { SectionsScreen } from '../sections/SectionsScreen';

const AT = '2026-12-13T10:00:00.000Z';
const KEPT = 'The compensation of 5 lakh was awarded by the tribunal.';
const ASKED = 'This paragraph says 5 lakh. Your facts do not show this figure. Please check it.';

const question = (status: Question['status'] = 'open'): Question =>
  ({ id: 'q-1', origin: 'grounding', sectionId: 'facts', text: ASKED, factKey: null, status,
    answer: status === 'answered' ? 'The compensation was 5 lakh.' : null, createdAt: AT,
    answeredAt: status === 'answered' ? AT : null });

const panel = (over: Partial<QuestionsPanelProps> = {}) => {
  const props: QuestionsPanelProps = { questions: [question()], contradictions: [], limit: null,
    onAnswer: vi.fn(), onDismiss: vi.fn(), ...over };
  render(<QuestionsPanel {...props} />);
  return props;
};

describe('the question list', () => {
  it('lists a kept paragraph\'s question as an open question, in its own words', () => {
    panel();
    const open = within(screen.getByRole('list', { name: 'Open questions' }));
    expect(open.getByText(ASKED)).toBeInTheDocument();
    expect(open.getByRole('textbox', { name: 'Answer' })).toBeInTheDocument();
  });

  it('sends the answer for that question, and the id is the question\'s own', async () => {
    const props = panel();
    const open = within(screen.getByRole('list', { name: 'Open questions' }));
    await userEvent.type(open.getByRole('textbox', { name: 'Answer' }), 'The compensation was 5 lakh.');
    await userEvent.click(open.getByRole('button', { name: 'Save answer' }));
    expect(props.onAnswer).toHaveBeenCalledWith('q-1', 'The compensation was 5 lakh.');
  });

  it('keeps an answered one under the answered questions, so it does not come back as open', async () => {
    panel({ questions: [question('answered')] });
    // The open list is empty, and the answered question waits collapsed under its own disclosure.
    expect(screen.getByText('No open questions')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Answered questions' }));
    expect(screen.getByText(ASKED)).toBeInTheDocument();
    expect(screen.getByText(/The compensation was 5 lakh\./)).toBeInTheDocument();
  });
});

describe('the section card', () => {
  const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
    ({ id, document: 'petition', title, source: 'model', requiresFacts: true, contextFrom: [] });
  const drafted: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: KEPT, factIds: ['f1'], basis: null }] }] };

  it('still prints the paragraph the question stands beside', () => {
    const props: SectionsScreenProps = { catalogue: [spec('facts', 'Facts')], document: 'petition',
      onDocument: vi.fn(), sections: { facts: drafted }, labels: new Map([['p1', '1']]), render: (text) => text,
      baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
      onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn() };
    render(<SectionsScreen {...props} />);
    const card = within(screen.getByRole('region', { name: 'Facts' }));
    // The paragraph is in the card, with its label: a kept paragraph is a paragraph of the draft.
    expect(card.getByText(KEPT)).toBeInTheDocument();
    expect(card.getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('the checks before the download', () => {
  const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 1 } as CourtTemplateV1;
  const complete: AnnexureReport = { items: [], complete: true };
  const body = (questions: Question[]): MatterBodyV1 => ({ kind: 'matter', version: 1, entryMode: 'full_form',
    impugnedOrder: null, bareFacts: 'Zorvan Quillfeather bare facts', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions, earlierProceedingRefs: [],
    authorities: [], confirmations: [],
    caseDetails: { court: 'Zq Court', bench: 'Zq Bench', caseNumber: 'Zq No. 42', advocateName: 'Zq Advocate',
      advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Side', deponent: 'Zorvan Quillfeather', place: 'Zq Town',
      date: 'Zq 1 of Month, 2030' } });
  const gateOf = (matter: MatterBodyV1) => {
    const input: ExportGateInput = { matter, template, unconfirmed: [], importPending: false, defects: [],
      annexures: complete, citationGate: { allowed: true, blocking: [], unlisted: 0 } };
    return exportGate(input);
  };

  it('reads the same with and without a kept paragraph\'s question', () => {
    // A question of this kind holds no work back: it is the advocate's to answer, not a defect of the file.
    expect(gateOf(body([question()]))).toEqual(gateOf(body([])));
    expect(gateOf(body([question()])).canExport).toBe(gateOf(body([])).canExport);
  });
});
