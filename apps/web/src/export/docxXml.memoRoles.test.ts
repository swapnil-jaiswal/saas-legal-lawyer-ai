// The memo of parties built now gives each paragraph its role, so a numbered address line under party 1 is its
// particulars even when the next party carries the same number; the sequence is read only on an older document.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import { buildPart } from '@arzi/core/parts';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument, DocParagraph } from '@arzi/core/document';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type { PartContext, PartValues } from '@arzi/core/export';

const AT = '2026-02-03T04:05:06Z';
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over });

const matter = (parties: Party[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});

const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' };

function memoDoc(m: MatterBodyV1): CaseDocument {
  let n = 0;
  const ctx: PartContext = { matter: m, template: template(), labels: new Map(), values: VALUES };
  const built = buildPart('memo_of_parties', ctx, () => `id-${++n}`);
  return {
    kind: 'case-document', version: 1, document: 'petition', title: 'Made-up draft', templateId: 'made-up',
    templateRevision: 1, paperSize: 'A4', builtAt: AT, warnings: [], bookmarks: [],
    sections: [{ id: 's-memo', sectionId: null, part: 'memo_of_parties', startOnNewPage: false, blocks: built.blocks }],
  };
}

const parse = (xml: string): Document => {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  expect(d.getElementsByTagName('parsererror').length, 'well-formed XML').toBe(0);
  return d;
};
const paragraphs = (d: Document): Element[] => Array.from(d.getElementsByTagName('w:p'));
const textOf = (p: Element): string => Array.from(p.getElementsByTagName('w:t'))
  .map((t) => t.textContent ?? '').join('');
const indOf = (p: Element): Element | null => {
  const pPr = p.getElementsByTagName('w:pPr')[0];
  return pPr === null || pPr === undefined ? null : pPr.getElementsByTagName('w:ind')[0] ?? null;
};
const find = (d: Document, text: string): Element => {
  const found = paragraphs(d).find((p) => textOf(p) === text);
  expect(found, text).toBeDefined();
  return found as Element;
};
const xmlFor = (m: MatterBodyV1): Document =>
  parse(buildDocxParts(memoDoc(m), template()).get('word/document.xml') as string);

const expectHanging = (d: Document, text: string): number => {
  const ind = indOf(find(d, text));
  expect(ind, text).not.toBeNull();
  const left = Number(ind?.getAttribute('w:left'));
  expect(left, text).toBeGreaterThan(0);
  expect(Number(ind?.getAttribute('w:hanging')), text).toBe(left);
  return left;
};
const expectParticulars = (d: Document, text: string, ownerLeft: number): void => {
  const ind = indOf(find(d, text));
  expect(ind, text).not.toBeNull();
  expect(Number(ind?.getAttribute('w:left')), text).toBe(ownerLeft);
  expect(Number(ind?.getAttribute('w:firstLine')), text).toBe(0);
  expect(ind?.getAttribute('w:hanging'), text).toBeNull();
};

describe('buildDocxParts: memo roles from the built paragraph', () => {
  it('keeps a numbered address under party 1 when party 2 carries the same number', () => {
    const m = matter([
      party('p1', 'petitioner', 1, 'Zorvan Quillfeather', { address: '2. Invented Market Road' }),
      party('p2', 'petitioner', 2, 'Mirel Tandakar'),
    ]);
    const d = xmlFor(m);
    const p1 = expectHanging(d, '1. Zorvan Quillfeather');
    expectParticulars(d, '2. Invented Market Road', p1);
    expectHanging(d, '2. Mirel Tandakar');
  });

  it('gives the built memo its roles and leaves every other part without one', () => {
    const m = matter([
      party('p1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Invented Lane', description: 'Invented House' }),
      party('r1', 'respondent', 1, 'Mirel Tandakar'),
    ]);
    const memo = memoDoc(m).sections[0]?.blocks ?? [];
    const roles = memo.filter((b): b is DocParagraph => b.kind === 'paragraph')
      .map((p) => [p.runs.map((r) => r.text).join(''), p.role]);
    expect(roles).toEqual([
      ['1. Zorvan Quillfeather', 'party'],
      ['Invented Lane', 'particulars'],
      ['Invented House', 'particulars'],
      ['…Petitioner(s)', undefined],
      ['VERSUS', undefined],
      ['1. Mirel Tandakar', 'party'],
      ['…Respondent(s)', undefined],
    ]);
  });

  it('puts an address that starts with a number under the party, not above it', () => {
    const m = matter([
      party('p1', 'petitioner', 1, 'Zorvan Quillfeather', { address: '2. Invented Market Road' }),
      party('r1', 'respondent', 1, 'Mirel Tandakar', { address: '1. Invented Office Lane' }),
    ]);
    const d = xmlFor(m);
    const p1 = expectHanging(d, '1. Zorvan Quillfeather');
    const r1 = expectHanging(d, '1. Mirel Tandakar');
    expectParticulars(d, '2. Invented Market Road', p1);
    expectParticulars(d, '1. Invented Office Lane', r1);
  });

  it('keeps proforma respondents after a break and their particulars under them', () => {
    const m = matter([
      party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r1', 'respondent', 1, 'Sable Marrow', { address: '3. Invented Market Road' }),
      party('pr1', 'proforma_respondent', 1, 'Pell Ardent'),
    ]);
    const d = xmlFor(m);
    expectHanging(d, '1. Zorvan Quillfeather');
    const r1 = expectHanging(d, '1. Sable Marrow');
    expectHanging(d, '2. Pell Ardent');
    expectParticulars(d, '3. Invented Market Road', r1);
  });
});
