// The Word file of papers other than the petition, built by the real builder and writer.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { paragraphLabels } from '@arzi/core/paragraphLabels';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildPart } from '@arzi/core/parts';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CaseDocument } from '@arzi/core/document';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { buildDocxParts } from './docxXml';

const NOW = '2031-04-05T09:00:00.000Z';

const sectionOf = (sectionId: string, text: string): object => ({ sectionId, status: 'drafted', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }] }] });

const builtOf = (document: string, over: Partial<MatterBodyV1>, templateAt = 0): { doc: CaseDocument; template: CourtTemplateV1 } => {
  const matter: MatterBodyV1 = { ...emptyMatter(), docTypeId: document as never, parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ], ...over };
  const template = structuredClone(COURT_TEMPLATE_DATA[templateAt]) as CourtTemplateV1;
  let n = 0;
  const doc = buildCaseDocument({ matter, document: document as never, template, usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing', labels: paragraphLabels(matter, document as never, template.numbering),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: NOW, newId: () => `id-${++n}` }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  return { doc, template };
};
const written = ({ doc, template }: { doc: CaseDocument; template: CourtTemplateV1 }): string =>
  buildDocxParts(doc, template).get('word/document.xml') as string;
const xmlOf = (document: string, over: Partial<MatterBodyV1>, templateAt = 0): string => written(builtOf(document, over, templateAt));

const paragraphWith = (xml: string, text: string): string =>
  (xml.match(/<w:p>(?:(?!<\/w:p>).)*<\/w:p>/g) ?? []).find((p) => p.includes(text)) ?? '';
const propsOf = (paragraph: string): string => /<w:pPr>.*?<\/w:pPr>/.exec(paragraph)?.[0] ?? '';

describe('the particulars of an appeal', () => {
  it('are all set the same way, not the later lines as a signature block', () => {
    const xml = xmlOf('first_appeal', {
      fieldValues: { court_fee: 'Fee words', valuation: 'Value words', other_proceedings: 'Other words',
        maintainability: 'Maintain words' },
      sections: { facts: sectionOf('facts', 'Invented fact.') } as never,
    });
    const props = ['Fee words', 'Value words', 'Other words', 'Maintain words']
      .map((words) => propsOf(paragraphWith(xml, words)).replace(/<w:keepNext\/>/, ''));
    expect(props[0]).toContain('w:firstLine="720"');
    expect(new Set(props).size).toBe(1);
  });
});

const rowsOf = (xml: string): string[] => xml.match(/<w:tr>.*?<\/w:tr>/g) ?? [];

describe('a table row', () => {
  it('of ordinary length is never torn across two pages; a very long one may still break, so nothing is cut off', () => {
    const long = 'long words '.repeat(200);
    const xml = xmlOf('first_appeal', {
      annexures: [{ id: 'a1', label: 'Annexure No. 1', description: 'A short invented letter', date: null,
        attached: true, scanned: false },
      { id: 'a2', label: 'Annexure No. 2', description: long, date: null, attached: true, scanned: false }],
      sections: { facts: sectionOf('facts', 'Invented fact.') } as never,
    });
    const rows = rowsOf(xml);
    expect(rows.find((row) => row.includes('A short invented letter'))).toContain('<w:trPr><w:cantSplit/></w:trPr>');
    expect(rows.find((row) => row.includes('long words'))).not.toContain('w:cantSplit');
    expect(rows[0]).toContain('<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>');
  });
});

describe('how long a table row may be to stay whole', () => {
  const { doc, template } = builtOf('first_appeal', {});
  const rowWith = (letters: number | string, widthPct: number, marginMm: number, fontSizePt = 14): string => {
    const text = typeof letters === 'string' ? letters : 'x'.repeat(letters);
    const columns = [widthPct, 100 - widthPct].map((width) => ({ label: '', widthPct: width, align: 'left' as const }));
    const row = { header: false, cells: [{ value: { text }, bold: false }, { value: { text: 'y' }, bold: false }] };
    const table = { kind: 'table' as const, id: 'one', columns, rows: [row], bookmark: null };
    const sections = doc.sections.map((section, at) => (at === 0 ? { ...section, blocks: [table] } : section));
    const margins = { topMm: marginMm, bottomMm: marginMm, leftMm: marginMm, rightMm: marginMm };
    return rowsOf(written({ doc: { ...doc, sections, margins } as CaseDocument,
      template: { ...template, body: { ...template.body, fontSizePt } } })).find((found) => found.includes('>x')) ?? '';
  };

  it('is less in a narrow column, with wide margins and in large letters', () => {
    expect(rowWith(300, 60, 25)).toContain('w:cantSplit');
    expect(rowWith(300, 10, 25)).not.toContain('w:cantSplit');
    expect(rowWith(300, 60, 60)).not.toContain('w:cantSplit');
    expect(rowWith(300, 60, 25, 28)).not.toContain('w:cantSplit');
  });

  it('counts every line break, tab and wide letter', () => {
    for (const end of ['\n', '\r', '\u2028']) expect(rowWith(`x${end}`.repeat(60), 60, 25)).not.toContain('w:cantSplit');
    expect(rowWith('x\t'.repeat(200), 60, 25)).not.toContain('w:cantSplit');
    expect(rowWith(`x${'mW'.repeat(150)}`, 60, 25)).not.toContain('w:cantSplit');
  });
});

describe('the verification clause of a counter affidavit', () => {
  it('prints without a paragraph number in the Word file, as the petition prints it', () => {
    const clause = 'I, the deponent above named, do hereby verify that the contents of paragraphs 1 to 2 are true.';
    const xml = xmlOf('counter_affidavit', {
      paperLayout: 2,
      sections: {
        preliminary_submissions: sectionOf('preliminary_submissions', 'Invented preliminary one.'),
        para_wise_reply: sectionOf('para_wise_reply', 'Invented reply one.'),
        verification: sectionOf('verification', clause),
      } as never,
    });
    const paragraph = paragraphWith(xml, clause);
    expect(paragraph).not.toBe('');
    const printed = (paragraph.match(/<w:t[^>]*>[^<]*<\/w:t>/g) ?? [])
      .map((run) => run.replace(/<[^>]+>/g, '')).join('');
    expect(printed).toBe(clause);
  });
});

describe('a heading inside the case table of a bail application', () => {
  it('keeps with the row under it, and no other row does', () => {
    const rows = rowsOf(xmlOf('criminal_application', {}));
    const custody = rows.findIndex((row) => row.includes('>Custody<') || row.includes('B. Custody'));
    expect(custody).toBeGreaterThan(0);
    expect(rows[custody]).toContain('<w:keepNext/>');
    expect(rows[custody + 1]).not.toContain('<w:keepNext/>');
  });
});
