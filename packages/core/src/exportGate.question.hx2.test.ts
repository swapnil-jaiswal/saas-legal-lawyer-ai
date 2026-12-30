// Repair tests HX2 C for the export gate: an open question from a citation taken out of a drafted paragraph makes
// the citations check warn, never block, and the warning goes when the question is answered or dismissed.
import { describe, expect, it } from 'vitest';
import { exportGate } from './exportGate';
import type { AnnexureReport, ExportGateInput } from './export';
import type { CourtTemplateV1 } from './courtFormat';
import type { MatterBodyV1, Paragraph, Question, SectionDraft, SectionId } from './matter';

type BasisT = NonNullable<Paragraph['basis']>;
const AT = '2099-01-01T00:00:00Z';
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1;
const para = (id: string, basis: BasisT | null): Paragraph =>
  ({ id, text: `Zorvan Quillfeather says ${id} for Mirel Tandakar.`, factIds: [], basis });
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
});
const DETAILS = { court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq No. 42',
  advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Invented Side',
  deponent: 'Zorvan Quillfeather', place: 'Zq Invented Town', date: 'Zq 1 of Month, 2030' };
const SIDES: MatterBodyV1['parties'] = [
  { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', age: '40',
    parentage: 'son of Invented Father', address: 'Invented Address One', aliases: [], description: '' },
  { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
];
const completeReport: AnnexureReport = { items: [], complete: true };
const q = (id: string, status: Question['status'], origin: Question['origin'] = 'citation'): Question => ({
  id, origin, sectionId: 'facts', text: 'A citation was removed because it is not on the authorities list: (2019) 4 XYZ 210.',
  factKey: null, status, answer: status === 'answered' ? 'Taken out.' : null, createdAt: AT, answeredAt: null,
});
const matter = (questions: readonly Question[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Zorvan Quillfeather bare facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [...SIDES], facts: [], chronology: [],
  annexures: [], interview: [], questions: [...questions], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { ...DETAILS },
  sections: {
    synopsis: section('synopsis', [para('sy-1', null)]), facts: section('facts', [para('f-1', 'records' as BasisT)]),
    grounds: section('grounds', [para('g-1', null)]), prayer: section('prayer', [para('pr-1', null)]),
    affidavit: section('affidavit', [para('a-1', 'personal_knowledge' as BasisT)]),
    verification: section('verification', [para('v-1', 'personal_knowledge' as BasisT)]),
  },
});
const input = (questions: readonly Question[]): ExportGateInput => ({
  matter: matter(questions), template, unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: completeReport,
  importPending: false, defects: [],
});
const citationsItem = (g: ReturnType<typeof exportGate>) => g.items.find((item) => item.id === 'citations');

describe('exportGate HX2: an open question from a citation taken out', () => {
  it('warns while the question is open without blocking the file', () => {
    const g = exportGate(input([q('q1', 'open')]));
    expect(citationsItem(g)?.status).toBe('warn');
    expect(g.canExport).toBe(true);
    expect(g.blockedBy).toEqual([]);
  });

  it('passes again once the question is answered or dismissed', () => {
    for (const status of ['answered', 'dismissed'] as const) {
      const g = exportGate(input([q('q1', status)]));
      expect(citationsItem(g)?.status).toBe('pass');
      expect(g.canExport).toBe(true);
    }
  });

  it('ignores an open question that is not about a citation', () => {
    const g = exportGate(input([q('q1', 'open', 'model')]));
    expect(citationsItem(g)?.status).toBe('pass');
  });

  it('still blocks when a citation in the text really blocks', () => {
    const base = input([q('q1', 'open')]);
    const g = exportGate({ ...base, citationGate: { allowed: false, blocking: [{ key: 'a:b:0', reason: 'missing' }], unlisted: 1 } });
    expect(citationsItem(g)?.status).toBe('block');
    expect(g.canExport).toBe(false);
  });
});
