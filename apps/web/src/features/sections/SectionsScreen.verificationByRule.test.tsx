// C1 petition verification by rule on the Draft screen: the clause the rule writes has no basis picker and is not
// among the sworn paragraphs to give a basis; a clause the advocate changed by hand has its picker again, with the
// reason beside it, in English and Hindi. A clause the AI wrote keeps its picker as today. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { SectionsScreenProps } from '../../contract';
import { renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';

const AT = '2030-01-01T10:00:00.000Z';
const CLAUSE = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts are true to my '
  + 'personal knowledge.';
const REASON_EN = 'You changed this verification by hand, so choose its basis.';
const REASON_HI = 'आपने यह सत्यापन स्वयं बदला है, इसलिए इसका आधार चुनें।';

const factsSpec: SectionSpec = { id: 'facts', document: 'petition', title: 'Facts', source: 'model',
  requiresFacts: false, contextFrom: [] };
const verificationSpec: SectionSpec = { id: 'verification', document: 'petition', title: 'Verification',
  source: 'model', requiresFacts: false, contextFrom: ['facts', 'affidavit'] };
const facts: SectionDraft = { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'invented-model', promptVersion: 'v3',
    paragraphs: [{ id: 'f1', text: 'Invented fact paragraph.', factIds: [], basis: 'personal_knowledge' }] }] };
const verification = (by: 'rule' | 'ai', handEdited = false): SectionDraft => ({
  sectionId: 'verification', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: by === 'ai' ? 'invented-model' : null,
    promptVersion: by === 'rule' ? 'rule-verification:v1:invented' : 'v3',
    paragraphs: [{ id: 'v1', text: handEdited ? `${CLAUSE} Changed by hand.` : CLAUSE, factIds: [], basis: null,
      ...(handEdited ? { editedBy: 'advocate' as const, editedAt: AT } : {}) }] }],
});

function props(v: SectionDraft): SectionsScreenProps & Record<string, unknown> {
  return { catalogue: [factsSpec, verificationSpec], document: 'petition', onDocument: vi.fn(),
    sections: { facts, verification: v }, labels: new Map([['f1', '1'], ['v1', '1']]), render: (t) => t,
    baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
    onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn() };
}
const card = () => screen.getByRole('region', { name: 'Verification' });
const sworn = () => screen.getByRole('list', { name: 'Sworn paragraphs in this document' });

describe('the verification clause written by rule on the Draft screen', () => {
  it('has no basis picker and is not among the sworn paragraphs to give a basis', () => {
    render(<SectionsScreen {...props(verification('rule'))} />);
    expect(within(card()).queryByRole('combobox', { name: 'Basis of verification' })).not.toBeInTheDocument();
    expect(within(card()).queryByText(REASON_EN)).not.toBeInTheDocument();
    expect(within(sworn()).queryByText(/I, the deponent above named/)).not.toBeInTheDocument();
    expect(within(sworn()).getByText(/Invented fact paragraph\./)).toBeInTheDocument();
  });

  it('changed by hand: the picker stands again with its reason', () => {
    render(<SectionsScreen {...props(verification('rule', true))} />);
    expect(within(card()).getByRole('combobox', { name: 'Basis of verification' })).toBeInTheDocument();
    expect(within(card()).getByText(REASON_EN)).toBeInTheDocument();
    expect(within(sworn()).getByText(/Changed by hand\./)).toBeInTheDocument();
  });

  it('changed by hand, in Hindi: the reason is Hindi', () => {
    renderHindi(<SectionsScreen {...props(verification('rule', true))} />);
    expect(screen.getByText(REASON_HI)).toBeInTheDocument();
    expect(screen.queryByText(REASON_EN)).not.toBeInTheDocument();
  });

  it('a clause the AI wrote keeps its picker, with no reason (as today)', () => {
    render(<SectionsScreen {...props(verification('ai'))} />);
    expect(within(card()).getByRole('combobox', { name: 'Basis of verification' })).toBeInTheDocument();
    expect(within(card()).queryByText(REASON_EN)).not.toBeInTheDocument();
    expect(within(sworn()).getByText(/I, the deponent above named/)).toBeInTheDocument();
  });
});
