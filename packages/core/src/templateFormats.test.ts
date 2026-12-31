// Each court template's page format reaches the Word file of an invented petition in both languages: page size,
// margins, body line spacing, fonts and font sizes. New drafts use the language settings and the template; an old
// draft keeps the complex-script font it always printed. All names and facts are invented.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument } from './buildDocument';
import { paragraphLabels } from './paragraphLabels';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { languageSettingsFor } from './draftLanguage';
import { loadCatalogue, resolveTemplate } from './courtTemplate';
import { applyPageValues } from './pageSettings';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from './templateData';
import { emptyMatter } from './matterOps';
import { buildDocxParts } from '../../../apps/web/src/export/docxXml';
import type { CourtTemplateV1 } from './courtFormat';
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter';
import type { PartValues } from './export';

const NOW = '2030-01-10T10:00:00.000Z';
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' });
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'UP/0000/2099', place: 'Lucknow',
  date: '2030-01-10', caseNumber: 'W.P. No. 0000 of 2099', deponent: 'Zorvan Quillfeather' };

const matterOf = (templateId: string, language: 'en' | 'hi', newDraft: boolean): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'petition', draftLanguage: language, draftNumerals: 'latin',
  templateId, ...(newDraft ? { paperLayout: 2 } : {}),
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'Invented address' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: 'Invented address' },
  ],
  sections: {
    facts: sec('facts', [para('f1', language === 'hi' ? 'काल्पनिक तथ्य।' : 'Invented fact.')]),
    grounds: sec('grounds', [para('g1', language === 'hi' ? 'काल्पनिक आधार।' : 'Invented ground.')]),
    prayer: sec('prayer', [para('pr1', language === 'hi' ? 'काल्पनिक प्रार्थना।' : 'Invented prayer.')]),
  } as MatterBodyV1['sections'],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'W.P. No. 0000 of 2099',
    advocateName: 'Invented Advocate', advocateEnrolment: 'UP/0000/2099', counselFor: 'Petitioner',
    deponent: 'Zorvan Quillfeather', applicationNumber: 'M.A. No. 0000 of 2099', place: 'Lucknow', date: '2030-01-10',
    earlierPetition: 'none_filed' },
});

function build(templateId: string, language: 'en' | 'hi', newDraft: boolean): { xml: string; styles: string } {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const resolved = resolveTemplate(templateId, catalogue, DEFAULT_COURT_TEMPLATE_ID);
  if (resolved === null) throw new Error('template did not resolve');
  const raw = resolved.template as CourtTemplateV1;
  const paperSize = raw.paper.defaultSize;
  const applied = applyPageValues(raw, {}, paperSize);
  const t = applied.template;
  const matter = matterOf(templateId, language, newDraft);
  const labels = paragraphLabels(matter, 'petition' as never, t.numbering);
  let n = 0;
  const doc = buildCaseDocument({
    matter, document: 'petition' as never, template: t, usedFallback: false, unconfirmed: [],
    paperSize: applied.paperSize, title: 'Invented', labels, values: VALUES, now: NOW,
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  const parts = buildDocxParts(doc, t, languageSettingsFor(matter));
  return { xml: parts.get('word/document.xml') ?? '', styles: parts.get('word/styles.xml') ?? '' };
}

interface Expected {
  readonly id: string;
  readonly pgSz: string;
  readonly pgMar: string;
  readonly line: string;
  readonly font: { readonly en: string; readonly hi: string };
  readonly sizes: readonly string[];
}

const EXPECTED: readonly Expected[] = [
  {
    id: 'default',
    pgSz: '<w:pgSz w:w="12240" w:h="20160"/>',
    pgMar: '<w:pgMar w:top="2160" w:right="720" w:bottom="1440" w:left="2520" w:header="720" w:footer="720" w:gutter="0"/>',
    line: '480',
    font: {
      en: '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/>',
      hi: '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Mangal" w:eastAsia="Times New Roman"/>',
    },
    sizes: ['28'],
  },
  {
    id: 'delhi-hc',
    pgSz: '<w:pgSz w:w="11906" w:h="16838"/>',
    pgMar: '<w:pgMar w:top="1134" w:right="2268" w:bottom="1134" w:left="2268" w:header="720" w:footer="720" w:gutter="0"/>',
    line: '360',
    font: {
      en: '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/>',
      hi: '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Mangal" w:eastAsia="Times New Roman"/>',
    },
    sizes: ['28'],
  },
];

describe('court template formats in the Word file of a new petition', () => {
  for (const expected of EXPECTED) {
    for (const language of ['en', 'hi'] as const) {
      it(`${expected.id} ${language}: page, margins, spacing, fonts and sizes match the template and settings`, () => {
        const built = build(expected.id, language, true);
        expect(/<w:pgSz[^>]*>/.exec(built.xml)?.[0]).toBe(expected.pgSz);
        expect(/<w:pgMar[^>]*>/.exec(built.xml)?.[0]).toBe(expected.pgMar);
        const docDefaults = /<w:docDefaults>[\s\S]*?<\/w:docDefaults>/.exec(built.styles)?.[0] ?? '';
        expect(/<w:spacing[^>]*>/.exec(docDefaults)?.[0]).toBe(
          `<w:spacing w:after="0" w:line="${expected.line}" w:lineRule="auto"/>`);
        const fonts = new Set(built.styles.match(/<w:rFonts[^>]*\/>/g) ?? []);
        expect([...fonts]).toEqual([expected.font[language]]);
        const sizes = new Set([
          ...(built.styles.match(/<w:sz w:val="[^"]*"\/>/g) ?? []).map((tag) => /w:val="([^"]*)"/.exec(tag)?.[1] ?? ''),
          ...(built.styles.match(/<w:szCs w:val="[^"]*"\/>/g) ?? []).map((tag) => /w:val="([^"]*)"/.exec(tag)?.[1] ?? ''),
        ]);
        expect([...sizes].sort()).toEqual([...expected.sizes]);
      });
    }
  }

  it('an old draft keeps the complex-script font it printed before', () => {
    for (const expected of EXPECTED) {
      const old = build(expected.id, 'en', false);
      expect(new Set(old.styles.match(/<w:rFonts[^>]*\/>/g) ?? []).has(
        '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Mangal" w:eastAsia="Times New Roman"/>'))
        .toBe(true);
    }
  });
});
