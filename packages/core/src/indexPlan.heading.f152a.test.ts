// F152A: an index row names the heading the file prints, never the template's other title for the same part. The row
// is the line the reader will look for in the paper, so where the file prints a heading over a section, that heading is
// the name. Invented headings and titles only.
import { describe, expect, it } from 'vitest';
import { buildIndexPlan } from './indexPlan';
import { COURT_TEMPLATE_DATA } from './templateData';
import type { CourtTemplateV1 } from './courtFormat';
import type { DocParagraph, DocRun, DocSection } from './document';
import type { MatterBodyV1, SectionId } from './matter';

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const matter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});
const run = (text: string): DocRun => ({ text, use: null, bold: false, italic: false });
const para = (id: string, text: string, bookmark: string | null): DocParagraph =>
  ({ kind: 'paragraph', id, label: null, runs: [run(text)], align: 'justify', keepWithNext: false, bookmark });
const head = (id: string, text: string, bookmark: string | null): DocParagraph =>
  ({ kind: 'heading', id, label: null, runs: [run(text)], align: 'center', keepWithNext: true, bookmark });
const section = (sectionId: SectionId | null, part: string | null, blocks: DocParagraph[]): DocSection =>
  ({ id: `${sectionId ?? part ?? 's'}_1`, sectionId, part, startOnNewPage: false, blocks });

describe('the name the index gives a section the file prints a heading over', () => {
  it('is the heading the file prints, not the template title that differs from it', () => {
    const t = tpl();
    t.sectionTitles = { ...t.sectionTitles, verification: 'VERIFICATION' };
    const plan = buildIndexPlan([section('verification', 'verification', [
      head('v0', 'Invented verification heading', 'verification_heading'),
      para('v1', 'Invented paragraph of the verification.', 'verification_v1'),
    ])], matter(), t);
    expect(plan.rows.map((r) => r.description)).toEqual(['Invented verification heading']);
    expect(plan.rows[0]?.targetBookmark).toBe('verification_heading');
  });

  it('reads the heading exactly as the file prints it, spacing and all', () => {
    const t = tpl();
    t.sectionTitles = { ...t.sectionTitles, facts: 'FACTS' };
    const plan = buildIndexPlan([section('facts', null, [
      head('f0', '  Grounds   of  the  petition ', 'facts_heading'),
      para('f1', 'Invented fact one.', 'facts_f1'),
    ])], matter(), t);
    expect(plan.rows.map((r) => r.description)).toEqual(['Grounds of the petition']);
  });

  it('falls back to the template title only where the file prints no heading', () => {
    const t = tpl();
    t.sectionTitles = { ...t.sectionTitles, facts: 'FACTS' };
    const plan = buildIndexPlan([section('facts', null, [para('f1', 'Invented fact one.', 'facts_f1')])], matter(), t);
    expect(plan.rows.map((r) => r.description)).toEqual(['FACTS']);
  });

  it('gives no row when the file prints an empty heading, though the template has a title', () => {
    const t = tpl();
    t.sectionTitles = { ...t.sectionTitles, grounds: 'GROUNDS' };
    const plan = buildIndexPlan([section('grounds', null, [
      head('g0', '   ', 'grounds_heading'),
      para('g1', 'Invented ground one.', 'grounds_g1'),
    ])], matter(), t);
    expect(plan.rows).toEqual([]);
  });
});
