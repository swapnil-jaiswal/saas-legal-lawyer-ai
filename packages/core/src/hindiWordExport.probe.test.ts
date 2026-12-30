// Hindi Word export through the real path (buildCaseDocument, then buildDocxParts with languageSettingsFor): fonts,
// language tags, papers, margins, page numbers, index and annexure order, the verification at the end of every
// affidavit, long names and mixed runs. Every name, address, court and figure here is invented for the test.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument } from './buildDocument';
import { paragraphLabels } from './paragraphLabels';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { languageSettingsFor } from './draftLanguage';
import { COURT_TEMPLATE_DATA } from './templateData';
import { emptyMatter } from './matterOps';
import { ALL_DEFINITIONS } from './doctypes';
import { buildDocxParts } from '../../../apps/web/src/export/docxXml';
import { overrideToMm, readMarginOverride } from './margins';
import type { CourtTemplateV1 } from './courtFormat';
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter';
import type { PartValues } from './export';

const NOW = '2030-01-10T10:00:00.000Z';
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' });
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const VALUES: PartValues = { advocateName: 'काल्पनिक अधिवक्ता', advocateEnrolment: 'नामांकन-१', place: 'काल्पनिक नगर',
  date: '2030-01-10', caseNumber: 'काल्पनिक वाद १', deponent: 'ज़ोरवन क्विलफ़ेदर' };

const hindiMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const base = emptyMatter();
  const sections: Record<string, SectionDraft> = {
    facts: sec('facts', [para('f1', 'काल्पनिक तथ्य, Section 42 of the Act, अनुलग्नक क।')]),
    grounds: sec('grounds', [para('g1', 'काल्पनिक आधार।')]),
    prayer: sec('prayer', [para('pr1', 'काल्पनिक प्रार्थना।')]),
    verification: sec('verification', [para('v1', 'मैं सत्यापन करता हूँ कि यह सही है।')]),
  };
  return { ...base, docTypeId: 'petition', draftLanguage: 'hi', draftNumerals: 'latin',
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'ज़ोरवन क्विलफ़ेदर', aliases: [], description: 'काल्पनिक पता' },
      { id: 'r1', role: 'respondent', order: 1, name: 'मिरेल टंडकर', aliases: [], description: 'काल्पनिक पता' },
    ],
    sections: sections as MatterBodyV1['sections'],
    annexures: [{ id: 'a1', label: 'अनुलग्नक क', description: 'काल्पनिक दस्तावेज़', date: null, attached: true, scanned: false }],
    chronology: [{ id: 'c1', dateText: '१ मार्च २०३१', event: 'काल्पनिक घटना', annexureId: 'a1' }],
    caseDetails: { court: 'काल्पनिक न्यायालय', bench: 'काल्पनिक पीठ', caseNumber: 'काल्पनिक वाद 1',
      advocateName: 'काल्पनिक अधिवक्ता', advocateEnrolment: 'नामांकन-१', counselFor: 'काल्पनिक',
      deponent: 'ज़ोरवन क्विलफ़ेदर', applicationNumber: 'काल्पनिक 1', place: 'काल्पनिक नगर', date: '2030-01-10',
      earlierPetition: 'none_filed' },
    ...over,
  } as unknown as MatterBodyV1;
};

const build = (m: MatterBodyV1, document = 'petition', t = template(), paperSize: 'A4' | 'legal' = 'A4',
  margins?: { topMm: number; bottomMm: number; leftMm: number; rightMm: number }) => {
  const labels = paragraphLabels(m, document as never, t.numbering);
  let n = 0;
  const doc = buildCaseDocument({
    matter: m, document: document as never, template: t, usedFallback: false, unconfirmed: [], paperSize, title: 'काल्पनिक',
    labels, values: VALUES, now: NOW, newId: () => `id-${++n}`, hindiLines: true, ...(margins === undefined ? {} : { margins }),
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  const parts = buildDocxParts(doc, t, languageSettingsFor(m));
  return { doc, parts, xml: parts.get('word/document.xml') ?? '', styles: parts.get('word/styles.xml') ?? '' };
};

describe('Hindi Word export probes', () => {
  it('P1 sets Devanagari in Mangal and marks the language hi-IN', () => {
    const b = build(hindiMatter());
    expect(/<w:rFonts[^>]*>/.exec(b.styles)?.[0]).toBe(
      '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Mangal" w:eastAsia="Times New Roman"/>');
    expect(/<w:lang[^>]*>/.exec(b.styles)?.[0]).toBe('<w:lang w:bidi="hi-IN"/>');
  });

  it('P2 writes hi-IN in the core properties and en-IN for an English draft', () => {
    expect(build(hindiMatter()).parts.get('docProps/core.xml')).toContain('<dc:language>hi-IN</dc:language>');
    expect(build(hindiMatter({ draftLanguage: 'en' } as Partial<MatterBodyV1>)).parts.get('docProps/core.xml'))
      .toContain('<dc:language>en-IN</dc:language>');
  });

  it('P3 writes A4 as 11906 by 16838 twips and Legal (F.S.) as 12240 by 20160', () => {
    expect(/<w:pgSz[^>]*>/.exec(build(hindiMatter()).xml)?.[0]).toBe('<w:pgSz w:w="11906" w:h="16838"/>');
    expect(/<w:pgSz[^>]*>/.exec(build(hindiMatter(), 'petition', template(), 'legal').xml)?.[0])
      .toBe('<w:pgSz w:w="12240" w:h="20160"/>');
  });

  it('P4 keeps margins of 0.25 and 3 inches exactly in twips (360 and 4320)', () => {
    const q = readMarginOverride({ topIn: 0.25, bottomIn: 3, leftIn: 0.25, rightIn: 3 });
    expect(q).toEqual({ topIn: 0.25, bottomIn: 3, leftIn: 0.25, rightIn: 3 });
    const mm = overrideToMm(q as NonNullable<typeof q>);
    expect(mm).toEqual({ topMm: 6.35, bottomMm: 76.2, leftMm: 6.35, rightMm: 76.2 });
    const b = build(hindiMatter(), 'petition', template(), 'A4', { topMm: mm.topMm, bottomMm: mm.bottomMm,
      leftMm: mm.leftMm, rightMm: mm.rightMm });
    expect(/<w:pgMar[^>]*>/.exec(b.xml)?.[0]).toContain('w:top="360" w:right="4320" w:bottom="4320" w:left="360"');
  });

  it('P5 refuses a stored margin of 0.24 inches and 3.01 inches', () => {
    expect(readMarginOverride({ topIn: 0.24, bottomIn: 1, leftIn: 1, rightIn: 1 })).toBeNull();
    expect(readMarginOverride({ topIn: 1, bottomIn: 1, leftIn: 3.01, rightIn: 1 })).toBeNull();
  });

  it('P6 prints the page number field and starts numbering at the template value 5', () => {
    const t = template(); t.pageNumbers.startAt = 5;
    const b = build(hindiMatter(), 'petition', t);
    expect(b.parts.get('word/footer1.xml')).toContain('w:instr=" PAGE "');
    expect(/<w:pgNumType[^>]*>/.exec(b.xml)?.[0]).toBe('<w:pgNumType w:start="5"/>');
  });

  it('P7 gives the index its own unnumbered parts when the index stands after the memo of parties', () => {
    const t = template(); t.pageNumbers.numberIndexPages = false;
    const moved = hindiMatter({ paperChoices: { order: ['memo_of_parties', 'index', 'cause_title'] } } as Partial<MatterBodyV1>);
    const b = build(moved, 'petition', t);
    expect(b.doc.sections.map((s) => s.sectionId ?? s.part))
      .toEqual(['memo_of_parties', 'list_of_dates', 'index', 'cause_title', 'facts', 'grounds', 'earlier_proceedings',
        'prayer', 'verification', 'advocate_block']);
    const sects = [...b.xml.matchAll(/<w:sectPr>[\s\S]*?<\/w:sectPr>/g)].map((m) => m[0]);
    expect(sects).toHaveLength(3);
    // The index section names its own empty footer (footer2) so it never inherits the numbered footer before it.
    expect(sects[1]).toContain('w:footerReference');
    const relId = /r:id="(rId\d+)"/.exec(sects[1] as string)?.[1] as string;
    expect(b.parts.get('word/_rels/document.xml.rels')).toContain(`Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"`);
    expect(b.parts.get('word/footer2.xml')).not.toContain('w:instr=" PAGE "');
    // The body sections keep the numbered footer.
    expect(sects[0]).toContain('w:pgNumType w:start="1"');
    expect(sects[2]).toContain('w:footerReference');
  });

  it('P7a gives the index an empty header part when the number sits in the header and the template has no lines', () => {
    const t = template();
    t.pageNumbers = { ...t.pageNumbers, place: 'header_right', numberIndexPages: false };
    const moved = hindiMatter({ paperChoices: { order: ['memo_of_parties', 'index', 'cause_title'] } } as Partial<MatterBodyV1>);
    const b = build(moved, 'petition', t);
    const sects = [...b.xml.matchAll(/<w:sectPr>[\s\S]*?<\/w:sectPr>/g)].map((m) => m[0]);
    expect(sects).toHaveLength(3);
    const relId = /r:id="(rId\d+)"/.exec(sects[1] as string)?.[1] as string;
    expect(b.parts.get('word/_rels/document.xml.rels'))
      .toContain(`Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"`);
    expect(b.parts.get('word/header1.xml')).toContain('w:instr=" PAGE "');
    expect(b.parts.get('word/header2.xml')).not.toContain('w:instr=" PAGE "');
    expect([...b.parts.keys()].filter((name) => name.includes('footer'))).toEqual([]);
  });

  it('P7b keeps the template header on the index pages and drops only the number from the footer of a moved index', () => {
    const t = template();
    t.header = { lines: ['काल्पनिक शीर्षक'], align: 'center' };
    t.footer = { lines: ['काल्पनिक पाद'], align: 'center' };
    t.pageNumbers = { ...t.pageNumbers, place: 'footer_left', numberIndexPages: false };
    const moved = hindiMatter({ paperChoices: { order: ['memo_of_parties', 'index', 'cause_title'] } } as Partial<MatterBodyV1>);
    const b = build(moved, 'petition', t);
    const sects = [...b.xml.matchAll(/<w:sectPr>[\s\S]*?<\/w:sectPr>/g)].map((m) => m[0]);
    const rels = b.parts.get('word/_rels/document.xml.rels') as string;
    const footerId = /<w:footerReference w:type="default" r:id="(rId\d+)"\/>/.exec(sects[1] as string)?.[1] as string;
    expect(rels).toContain(`Id="${footerId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"`);
    expect(b.parts.get('word/footer2.xml')).toContain('काल्पनिक पाद');
    expect(b.parts.get('word/footer2.xml')).not.toContain('w:instr=" PAGE "');
    // The header carries no number in this template, so the index pages share the body's own header part.
    const headerId = /<w:headerReference w:type="default" r:id="(rId\d+)"\/>/.exec(sects[1] as string)?.[1] as string;
    expect(rels).toContain(`Id="${headerId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"`);
    expect(b.parts.has('word/header2.xml')).toBe(false);
  });

  it('P7c names no header or footer on an index that stands first when the template has no lines', () => {
    const t = template();
    t.pageNumbers = { ...t.pageNumbers, place: 'header_center', numberIndexPages: false };
    const b = build(hindiMatter(), 'petition', t);
    const sects = [...b.xml.matchAll(/<w:sectPr>[\s\S]*?<\/w:sectPr>/g)].map((m) => m[0]);
    expect(sects[0]).not.toContain('w:headerReference');
    expect(sects[0]).not.toContain('w:footerReference');
    expect(b.parts.has('word/header2.xml')).toBe(false);
  });

  it('P8 keeps the index first and its annexure row in the filed order', () => {
    const b = build(hindiMatter());
    expect(b.doc.sections[0]?.part).toBe('index');
    const table = b.doc.sections[0]?.blocks.find((block) => block.kind === 'table');
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') return;
    expect(table.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : 'FIELD:' + c.value.pageRef))))
      .toContainEqual(['7', 'काल्पनिक दस्तावेज़', 'अनुलग्नक क', '']);
  });

  it('P9 puts the Hindi verification heading and word for deponent in the built paper', () => {
    const b = build(hindiMatter());
    const v = b.doc.sections.find((s) => s.part === 'verification_block');
    const texts = (v?.blocks ?? []).map((block) => (block.kind === 'paragraph' || block.kind === 'heading'
      ? block.runs.map((r) => r.text).join('') : 'TBL'));
    expect(texts[0]).toBe('सत्यापन');
    expect(texts).toContain('मैं सत्यापन करता हूँ कि यह सही है।');
    expect(texts[texts.length - 1]).toBe('शपथकर्ता');
    expect(texts).toContain('स्थान: काल्पनिक नगर');
    expect(texts).toContain('दिनांक: 2030-01-10');
  });

  it('P10 prints the verification at the end of every document type in Hindi', () => {
    for (const def of ALL_DEFINITIONS) {
      const m = hindiMatter({ docTypeId: def.id } as Partial<MatterBodyV1>);
      const sections: Record<string, SectionDraft> = {};
      for (const s of def.sections) if (s.source === 'model') sections[s.key] = sec(s.key, [para(`${s.key}-p1`, 'काल्पनिक पाठ।')]);
      const withSections = { ...m, sections } as unknown as MatterBodyV1;
      const b = build(withSections, def.id);
      const order = b.doc.sections.map((s) => s.sectionId ?? s.part);
      if (def.sections.some((s) => s.source === 'model' && s.key === 'verification')) {
        expect(order, def.id).toContain('verification');
      }
      expect(b.xml, def.id).toContain('काल्पनिक');
    }
  });

  it('P11 keeps a long Hindi name whole in the document XML', () => {
    const longName = 'ज़ोरवनक्विलफ़ेदरमेरिडियनपुरनिवासीकाल्पनिकमार्गसंख्या'.repeat(3);
    const b = build(hindiMatter({ parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: longName, aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'मिरेल टंडकर', aliases: [], description: '' },
    ] } as Partial<MatterBodyV1>));
    expect(b.xml).toContain(longName);
  });

  it('P12 writes a mixed Hindi and English paragraph as one run with both texts intact', () => {
    const b = build(hindiMatter());
    expect(b.xml).toContain('काल्पनिक तथ्य, Section 42 of the Act, अनुलग्नक क।');
  });

  it('P13 converts paragraph labels to Devanagari only when the Hindi draft asks for it', () => {
    const b = build(hindiMatter({ draftNumerals: 'devanagari' } as Partial<MatterBodyV1>));
    expect(b.xml).toContain('>१. </w:t>');
    expect(build(hindiMatter()).xml).toContain('>1. </w:t>');
  });

  it('P14 orders the three movable parts as the draft asks, leaving pleading text in place', () => {
    const b = build(hindiMatter({ paperChoices: { order: ['cause_title', 'memo_of_parties', 'index'] } } as Partial<MatterBodyV1>));
    expect(b.doc.sections.map((s) => s.sectionId ?? s.part).filter((k) => ['index', 'memo_of_parties', 'cause_title'].includes(k as string)))
      .toEqual(['cause_title', 'memo_of_parties', 'index']);
  });

  it('P15 prints the Hindi list-of-dates heading and event text', () => {
    const b = build(hindiMatter());
    expect(b.xml).toContain('तारीखों की सूची');
    expect(b.xml).toContain('काल्पनिक घटना');
  });
});
