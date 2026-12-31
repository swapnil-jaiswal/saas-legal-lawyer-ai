// A draft's "bold headings" choice reaches the file through the Heading style alone, and Word takes the weight and the
// slant of Devanagari from the complex-script marks: w:b without w:bCs leaves a Hindi heading plain.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import { paperTemplate } from '@arzi/core/paperChoices';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument } from '@arzi/core/document';

const doc: CaseDocument = {
  kind: 'case-document', version: 1, document: 'petition', title: 'आविष्कृत', templateId: 'default',
  templateRevision: 1, paperSize: 'A4', builtAt: '2031-04-05T09:00:00.000Z', warnings: [], bookmarks: [],
  sections: [{ id: 's1', sectionId: null, part: 'memo_of_parties', startOnNewPage: false, blocks: [
    { kind: 'heading', id: 'h1', bookmark: null, align: 'center', keepWithNext: true,
      runs: [{ text: 'पक्षकारों का ज्ञापन', bold: false, italic: false, use: null }] },
  ] }],
} as unknown as CaseDocument;

const headingStyle = (t: CourtTemplateV1): string => /<w:style [^>]*w:styleId="Heading1".*?<\/w:style>/u
  .exec(buildDocxParts(doc, t).get('word/styles.xml') ?? '')?.[0] ?? '';

describe('a heading made bold or slanted by its style', () => {
  it.each([0, 1])('carries the complex-script marks on court format %i', (at) => {
    const shipped = COURT_TEMPLATE_DATA[at] as CourtTemplateV1;
    const bold = paperTemplate(shipped, { headingBold: true });
    expect(headingStyle(bold)).toContain('<w:b/><w:bCs/>');
    const slanted = { ...bold, emphasis: { ...bold.emphasis, italic: ['heading' as const] } };
    expect(headingStyle(slanted)).toContain('<w:i/><w:iCs/>');
    expect(headingStyle(shipped)).not.toContain('<w:bCs/>');
  });
});
