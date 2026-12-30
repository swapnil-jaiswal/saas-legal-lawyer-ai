// The sample case: invented data only, both languages, and the real download gate.
import { describe, expect, it } from 'vitest';
import { buildSampleBody, isSampleDraft, isSampleMatter, isSampleMeta, withSampleHeader, SAMPLE_HEADER_EN, SAMPLE_HEADER_HI } from './sampleCase';
import { sampleCaseWords } from './i18n-areas/sample_case';
import { parseMatterBody, emptyMatter } from './matterOps';
import { buildPaperFromCase } from './newPaper';
import type { CarryPicks } from './newPaperTypes';
import { exportGate } from './exportGate';
import { setParagraphBasis } from './paragraphEdit';
import { checkAnnexures } from './annexures';
import { formatNumber } from './numbering';
import { COURT_TEMPLATE_DATA } from './templateData';
import { loadCatalogue, resolveTemplate } from './courtTemplate';
import type { CourtTemplateV1 } from './courtFormat';
import type { MatterBodyV1 } from './matter';

const AT = '2031-03-01T10:00:00.000Z';
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const gateOf = (matter: MatterBodyV1) => exportGate({
  matter,
  template: template(),
  unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: checkAnnexures(matter, template(), formatNumber),
  importPending: false,
  defects: [],
  documentId: 'petition',
});

describe('the sample case body', () => {
  for (const lang of ['en', 'hi'] as const) {
    it(`builds a short writ petition in ${lang}, with seven confirmed facts, dates and every petition section drafted`, () => {
      const body = buildSampleBody(lang, AT);
      expect(isSampleMatter(body)).toBe(true);
      expect(body.docTypeId).toBe('petition');
      expect(body.draftLanguage).toBe(lang);
      expect(body.facts).toHaveLength(7);
      expect(body.facts.every((fact) => fact.status === 'confirmed')).toBe(true);
      expect(body.chronology).toHaveLength(6);
      expect(body.chronology.every((row) => row.status === 'confirmed' && row.date !== null)).toBe(true);
      expect(body.impugnedOrder?.date).toBe('2031-02-14');
      expect(body.impugnedOrder?.reference).toBeTruthy();
      for (const key of ['synopsis', 'facts', 'grounds', 'prayer', 'affidavit', 'verification'] as const) {
        const draft = body.sections[key];
        expect(draft, key).toBeDefined();
        expect(draft!.revisions[0]!.paragraphs.length, key).toBeGreaterThan(0);
        // No model is named in the sample.
        expect(draft!.revisions[0]!.model, key).toBeNull();
      }
      // The names are the app's own invented test names, and the text is the case's own language.
      const text = JSON.stringify(body);
      expect(text).toContain(lang === 'en' ? 'Zorvan Quillfeather' : 'ज़ोरवन क्विलफ़ेदर');
      expect(text).toContain(lang === 'en' ? 'Mirel Tandakar' : 'मिरेल टंडाकर');
      if (lang === 'hi') expect(body.sections.facts!.revisions[0]!.paragraphs[0]!.text).toMatch(/[\u0900-\u097F]/);
    });
  }

  it('round-trips through the tolerant parser with its sample mark and the optional field intact', () => {
    const body = buildSampleBody('en', AT);
    const parsed = parseMatterBody(body);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.matter.sample).toBe(true);
    expect(isSampleMeta({ sample: true })).toBe(true);
    expect(isSampleMeta({})).toBe(false);
  });

  it('leaves only the verification section without a basis, and the real gate says Ready after that one step', () => {
    const body = buildSampleBody('en', AT);
    const before = gateOf(body);
    expect(before.canExport).toBe(false);
    expect(before.blockedBy).toEqual(['sworn_basis']);
    expect(before.items.find((item) => item.id === 'sworn_basis')?.detail).toEqual(['Verification']);
    // Every other check passes, so choosing the basis of the sworn section is the only step left.
    const otherBlocks = before.items.filter((item) => item.status === 'block' && item.id !== 'sworn_basis');
    expect(otherBlocks).toEqual([]);
    const after = gateOf(setParagraphBasis(body, 'verification', null, 'personal_knowledge'));
    expect(after.canExport).toBe(true);
    expect(after.blockedBy).toEqual([]);
    expect(after.items.filter((item) => item.status !== 'pass')).toEqual([]);
  });

  it('keeps the sample mark in the body of a paper made from the sample, and leaves an ordinary paper unmarked', () => {
    const fromSample = buildPaperFromCase({ source: buildSampleBody('en', AT), sourceId: 's1', picks: {} as CarryPicks, roles: {} });
    expect(isSampleMatter(fromSample)).toBe(true);
    expect(fromSample.sample).toBe(true);
    const fromOrdinary = buildPaperFromCase({ source: emptyMatter(), sourceId: 's2', picks: {} as CarryPicks, roles: {} });
    expect(fromOrdinary.sample).toBeUndefined();
  });

  it('tells the sample draft itself from a paper made from it', () => {
    const title = sampleCaseWords['sample_case.title']!.en;
    expect(isSampleDraft({ sample: true, title, docType: 'petition' })).toBe(true);
    expect(isSampleDraft({ sample: true, title: sampleCaseWords['sample_case.title']!.hi, docType: 'petition' })).toBe(true);
    // A paper made from the sample carries the mark in its body only, never in its meta.
    expect(isSampleDraft({ title, docType: 'petition' })).toBe(false);
    // An older record that still has the mark in its meta, but is a stay, is not the sample.
    expect(isSampleDraft({ sample: true, title: 'Invented stay application', docType: 'stay' })).toBe(false);
    expect(isSampleDraft({ sample: true, title: 'Sample: writ petition', docType: 'stay' })).toBe(false);
  });

  it('adds the sample header line to every page of the template, in the draft\'s language', () => {
    const t = template();
    const english = withSampleHeader(t, 'en');
    const hindi = withSampleHeader(t, 'hi');
    expect(english.header?.lines[0]).toBe(SAMPLE_HEADER_EN);
    expect(hindi.header?.lines[0]).toBe(SAMPLE_HEADER_HI);
    // It cannot be switched off for the sample: applying it twice keeps one line.
    expect(withSampleHeader(english, 'en').header?.lines.filter((line) => line === SAMPLE_HEADER_EN)).toHaveLength(1);
    // Another paper's template is left exactly as it was.
    expect(t.header?.lines ?? []).not.toContain(SAMPLE_HEADER_EN);
  });

  it('loads the real court template through the real catalogue', () => {
    const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
    const resolved = resolveTemplate(undefined, catalogue, 'default');
    expect(resolved?.template.id).toBe('default');
  });
});
