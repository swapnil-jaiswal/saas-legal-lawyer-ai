// Piece X1 of the break-the-code pass: the rows the index prints. The real buildCaseDocument and the real index
// planner run on an invented matter; the template is the shipped one, with one section's heading turned off the way
// courtFormat says a template turns it off (an empty title).
import { describe, expect, it } from 'vitest';
import { buildCaseDocument } from './buildDocument';
import { buildIndexPlan } from './indexPlan';
import { COURT_TEMPLATE_DATA } from './templateData';
import type { CourtTemplateV1 } from './courtFormat';
import type { MatterBodyV1, SectionDraft, SectionId } from './matter';
import type { CaseDocument, DocTable } from './document';

const NOW = '2030-01-10T10:00:00.000Z';
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) }],
});

const matter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  sections: {
    facts: sec('facts', [['f1', 'Invented fact one about the notice.'], ['f2', 'Invented fact two.']]),
    grounds: sec('grounds', [['g1', 'Invented ground.']]),
    prayer: sec('prayer', [['pr1', 'Invented prayer.']]),
  },
});

const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null };

function build(t: CourtTemplateV1): CaseDocument {
  let n = 0;
  const part = (id: string, _ctx: unknown, newId: () => string) => ({ blocks: [{ kind: 'paragraph' as const, id: newId(),
    label: null, runs: [{ text: `part:${id}`, use: null, bold: false, italic: false }], align: 'left' as const,
    keepWithNext: false, bookmark: null }], warnings: [] });
  return buildCaseDocument({
    matter: matter(), document: 'petition', template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented petition', labels: new Map([['f1', 'L-f1'], ['f2', 'L-f2'], ['g1', 'L-g1'], ['pr1', 'L-pr1']]),
    values, now: NOW, newId: () => `id-${++n}`,
  } as never, {
    refs: (text: string) => ({ text, missingRefs: [], citations: [], damaged: [] }),
    part: part as never, indexPlan: buildIndexPlan,
  });
}

// The description cell of every row of the index table, in file order.
const indexRows = (doc: CaseDocument): string[][] => {
  const index = doc.sections.find((s) => s.part === 'index');
  const columns = (index?.blocks ?? []).filter((b) => b.kind === 'table');
  return columns.flatMap((b) => {
    const tbl = b as DocTable;
    return tbl.rows.map((row) => row.cells.map((cell) => ('text' in cell.value
      ? cell.value.text : `field:${cell.value.pageRef}`)));
  });
};

describe('an index row for a section the template gives no heading', () => {
  // Input: the shipped template with sectionTitles.facts = '' (courtFormat: "an empty string for no heading"), and a
  // facts section holding two invented paragraphs. The file prints the facts with no heading above them.
  // Result: the index row for that section prints "Invented fact one about the notice." as its description: the
  // section's first paragraph stands in for a name the file never prints.
  // Expected: no such row, or a row whose description is a name (the definition's own title), never a sentence of the
  // facts. indexPlan skips a *part* that prints no heading for exactly this reason (indexPlan.ts:75-77) but lets a
  // model section through, and sectionHeading then falls back to the first paragraph (indexPlan.ts:49).
  it('never prints the first paragraph of the section as its name', () => {
    const t = tpl();
    t.sectionTitles = { ...t.sectionTitles, facts: '' };
    const rows = indexRows(build(t));
    const descriptions = rows.map((cells) => cells[1]);
    expect(descriptions).not.toContain('Invented fact one about the notice.');
  });
});
