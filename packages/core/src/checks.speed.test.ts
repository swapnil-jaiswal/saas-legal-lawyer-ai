// H5: a very large draft (300 paragraphs, 60 annexures, 40 parties, 80 dates, 50 authorities). The checks the
// workspace runs on every change to the matter — the detail gaps above the Facts list, the notes before the download,
// the export gate and the contradiction list — are the cost of one keystroke. maskDeep runs only when the masked
// preview, the extraction sheet or a send is opened, never on a key typed. Each check here is timed on the large draft
// and the four results plus the masked text are compared on 200 seeded drafts against the values the checks gave
// before they were made cheaper.
// Invented names only; every citation is put together from parts.
import { describe, expect, it } from 'vitest';
import { detailGaps } from './factDetails';
import { notesBeforeDownload } from './notesBeforeDownload';
import { exportGate } from './exportGate';
import { findContradictions } from './consistency';
import { buildMaskMapFromParties, maskDeep } from './masking';
import { checkAnnexures, annexureLabelMaker } from './annexures';
import { formatNumber } from './numbering';
import { emptyMatter, listOfDates } from './matterOps';
import { COURT_TEMPLATE_DATA } from './templateData';
import { DEFAULT_TEMPLATE } from './template';
import { revisionInForce } from './sections';
import type { CourtTemplateV1 } from './courtFormat';
import type { CourtTemplate } from './template';
import type { Annexure, DocumentId, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from './matter';
import type { AuthorityEntry } from './citations';

const NOW = '2031-03-01T10:00:00.000Z';
const seeded = (seed: number): (() => number) => {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
};
const ROOTS = ['Zorvan', 'Mirel', 'Rovan', 'Kestra', 'Obald', 'Tavrik', 'Nurel', 'Silvan', 'Ardan', 'Belen',
  'Corin', 'Darel', 'Evar', 'Faren', 'Girel', 'Holan', 'Iskel', 'Joran', 'Kelvan', 'Liras'];
const SURNAMES = ['Quillfeather', 'Tandakar', 'Selk', 'Vindrel', 'Mernik', 'Tavrosh', 'Dunmar', 'Kesterly', 'Brindel', 'Orvane'];
const nameOf = (n: number): string => `${ROOTS[n % ROOTS.length] as string} ${SURNAMES[n % SURNAMES.length] as string}`;
const HINDI = ['याची ने कहा कि आदेश दिनांक अधिकारी द्वारा बिना सुनवाई के पारित किया गया।',
  'अभिलेख की उपेक्षा की गई और नियम का पालन नहीं हुआ।', 'प्रतिवादी ने उत्तर में यह तथ्य स्वीकार नहीं किया।'];
const ENGLISH = ['The petitioner submitted that the order was passed without hearing the affected person.',
  'The authority ignored the record and did not follow the rule.', 'The respondent did not deny the fact in the reply.',
  'The shop was sealed on the day named in the notice and the fee was paid on 12 April 2021 at Zorvan Tandakar\u2019s house.'];
const TEMPLATES: readonly { pattern: string; style: string }[] = [
  { pattern: 'Annexure No. {n}', style: 'arabic' }, { pattern: 'Annexure {n}', style: 'arabic' },
  { pattern: 'P-{n}', style: 'arabic' }, { pattern: 'Annexure {n}', style: 'upper_alpha' },
  { pattern: 'Annexure {n}', style: 'lower_roman' }, { pattern: 'अनुलग्नक {n}', style: 'arabic' },
];

interface Shape { paragraphs: number; annexures: number; parties: number; dates: number; authorities: number }

const sentenceOf = (random: () => number): string => {
  const pool = random() < 0.25 ? HINDI : ENGLISH;
  return pool[Math.floor(random() * pool.length)] as string;
};

const makeMatter = (seed: number, shape: Shape): {
  matter: MatterBodyV1; template: CourtTemplateV1; contradictionsTemplate: CourtTemplate;
} => {
  const random = seeded(seed);
  const tpl = TEMPLATES[seed % TEMPLATES.length] as { pattern: string; style: string };
  const labelOf = annexureLabelMaker(tpl.pattern, formatNumber, tpl.style);
  const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
  template.annexures = { ...template.annexures, labelPattern: tpl.pattern, style: tpl.style };
  const contradictionsTemplate = { ...DEFAULT_TEMPLATE, id: template.id,
    annexure: { pattern: tpl.pattern, style: tpl.style as CourtTemplate['annexure']['style'] } };
  const paragraph = (id: string): Paragraph => {
    const parts: string[] = [];
    for (let i = 0; i < 4; i += 1) parts.push(sentenceOf(random));
    return { id, text: parts.join(' '), factIds: [], basis: 'records' };
  };
  const draft = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
    sectionId, status: 'drafted', currentRev: 1,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: 'made-up-model', promptVersion: 'made-up-1' }],
    staleBecause: null,
  });
  const counts: [SectionId, number][] = [['synopsis', 10], ['facts', Math.round(shape.paragraphs * 0.4)],
    ['grounds', Math.round(shape.paragraphs * 0.35)], ['prayer', 8], ['affidavit', 8], ['verification', 4],
    ['stay_application', 20], ['stay_affidavit', 10]];
  const sections: Partial<Record<SectionId, SectionDraft>> = {};
  for (const [id, count] of counts) {
    sections[id] = draft(id, Array.from({ length: count }, (_, i) => paragraph(`${id}-${i + 1}`)));
  }
  const annexures: Annexure[] = Array.from({ length: shape.annexures }, (_, i) => ({
    id: `an-${i + 1}`, label: labelOf(i + 1), description: `Made-up paper ${i + 1} of the record`,
    date: i % 4 === 0 ? null : `2030-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
    attached: i % 7 !== 0, scanned: i % 6 === 0,
  }));
  const parties: Party[] = Array.from({ length: shape.parties }, (_, i) => ({
    id: `p-${i + 1}`, role: i < shape.parties / 3 ? 'petitioner' : i < shape.parties - 4 ? 'respondent' : 'proforma_respondent',
    order: i + 1, name: nameOf(i), aliases: [], description: i < shape.parties / 3 ? 'petitioner' : 'respondent',
  }));
  const authorities: AuthorityEntry[] = Array.from({ length: shape.authorities }, (_, i) => ({
    authority: { id: `a-${i + 1}`, ikDocId: `made-up-doc-${i + 1}`,
      title: `Made-up judgment ${i + 1}: ${sentenceOf(random)}`,
      citation: `AIR 2031 SC ${45 + i}`, court: 'Supreme Court', date: '2030-01-01', fetchedAt: NOW },
    source: 'manual', addedAt: NOW, identity: 'pending',
    passages: [{ id: 's1', start: 0, end: 40, sha256: 'a'.repeat(64) }],
  }));
  const matter: MatterBodyV1 = {
    ...emptyMatter(),
    impugnedOrder: { text: `${sentenceOf(random)} ${sentenceOf(random)}`, date: '2030-06-01',
      authority: 'Made-up Authority', reference: 'Zq/2030/1' },
    bareFacts: `${sentenceOf(random)} ${sentenceOf(random)} The shop at village Exampur was sealed on 12.04.2021 and the fee of Rs. 5,00,000 was paid. Khasra No. 123/2 belongs to Rovan Selk.`,
    reliefSought: sentenceOf(random),
    stay: { sought: true, interimRelief: sentenceOf(random) },
    parties, annexures, sections,
    facts: Array.from({ length: Math.min(120, shape.paragraphs) }, (_, i) => ({
      id: `f-${i + 1}`,
      text: `${sentenceOf(random)} ${i % 5 === 0 ? 'The plot is Khasra No. 45/2 at village Exampur held by Rovan Selk.' : sentenceOf(random)}`,
      source: 'bare_facts' as const, status: i % 9 === 0 ? 'proposed' as const : 'confirmed' as const, quote: null, createdAt: NOW,
    })),
    chronology: Array.from({ length: shape.dates }, (_, i) => ({
      id: `c-${i + 1}`, date: `2030-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
      dateText: `${(i % 28) + 1}.${String((i % 12) + 1).padStart(2, '0')}.2030`,
      event: `${sentenceOf(random)}${i % 4 === 0 ? ` Annexure ${labelOf((i % shape.annexures) + 1)}` : ''}`.trim(),
      factIds: [], annexureId: i % 3 === 0 ? `an-${(i % shape.annexures) + 1}` : null, quote: null,
      status: i % 8 === 0 ? 'proposed' as const : 'confirmed' as const,
    })),
    authorities, confirmations: [],
    caseDetails: { date: '01.03.2031', advocateName: 'Made-up Advocate', place: 'Lucknow', caseNumber: 'WP 123 of 2031' },
  };
  return { matter, template, contradictionsTemplate };
};

const SHAPE: Shape = { paragraphs: 300, annexures: 60, parties: 40, dates: 80, authorities: 50 };

const bestOf = (runs: number, work: () => void): number => {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    work();
    best = Math.min(best, performance.now() - started);
  }
  return best;
};

// The inputs the workspace builds for each check, on the matter as it stands.
const inputs = (matter: MatterBodyV1, template: CourtTemplateV1, templateForContradictions: CourtTemplate,
  document: DocumentId, newId: () => string) => {
  const inForce = revisionInForce(matter.sections.facts);
  const drafted = inForce === null ? '' : inForce.paragraphs.map((paragraph) => paragraph.text).join('\n\n');
  return {
    detail: {
      facts: matter.facts, notes: matter.bareFacts, draft: drafted,
      listOfDates: listOfDates(matter).map((row) => `${row.dateText} ${row.event}`),
      heldNames: matter.parties.map((party) => party.name).filter((name) => name.trim() !== ''), leftOut: [],
    },
    notes: { matter, document, template, left: [] as string[] },
    gate: {
      matter, template, unconfirmed: [] as string[], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: checkAnnexures(matter, template, formatNumber), importPending: false, defects: [],
      documentId: document,
    },
    contradictions: () => findContradictions(matter, templateForContradictions, newId),
  };
};

const resultsFor = (matter: MatterBodyV1, template: CourtTemplateV1, templateForContradictions: CourtTemplate,
  document: DocumentId) => {
  let next = 0;
  const built = inputs(matter, template, templateForContradictions, document, () => `made-up-${String(++next)}`);
  const masked = maskDeep({ text: Object.values(matter.sections)
    .flatMap((section) => section?.revisions[0]?.paragraphs.map((paragraph) => paragraph.text) ?? []).join('\n') },
    buildMaskMapFromParties(matter.parties));
  return {
    detail: document === 'petition' ? detailGaps(built.detail) : [],
    notes: notesBeforeDownload(built.notes),
    gate: exportGate(built.gate),
    contradictions: built.contradictions(),
    masked,
  };
};

describe('the checks of a very large draft', () => {
  it('costs one keystroke: the detail gaps, notes, gate and contradictions on 300 paragraphs', () => {
    const { matter, template, contradictionsTemplate } = makeMatter(20310501, SHAPE);
    const built = inputs(matter, template, contradictionsTemplate, 'petition', () => 'made-up');
    const detail = bestOf(3, () => detailGaps(built.detail));
    const notes = bestOf(3, () => notesBeforeDownload(built.notes));
    const gate = bestOf(3, () => exportGate(built.gate));
    const contradictions = bestOf(3, () => built.contradictions());
    console.log(`detailGaps ${detail.toFixed(1)} ms; notesBeforeDownload ${notes.toFixed(1)} ms; `
      + `exportGate ${gate.toFixed(1)} ms; findContradictions ${contradictions.toFixed(1)} ms`);
    expect(detailGaps(built.detail).length).toBeGreaterThan(0);
    expect(notesBeforeDownload(built.notes).length).toBeGreaterThan(0);
    expect(exportGate(built.gate).items.length).toBeGreaterThan(0);
    expect(built.contradictions().length).toBeGreaterThan(0);
    expect(detail).toBeLessThan(60);
    expect(notes).toBeLessThan(140);
    expect(gate).toBeLessThan(120);
    expect(contradictions).toBeLessThan(60);
  }, 30000);
});

describe('the same results on 200 seeded drafts', () => {
  it('puts back the same detail gaps, notes, gate, contradictions and masked text after the checks got cheaper', () => {
    let digest = 2166136261;
    const mix = (text: string): void => {
      for (let i = 0; i < text.length; i += 1) {
        digest ^= text.charCodeAt(i);
        digest = Math.imul(digest, 16777619);
      }
      digest ^= 0xff;
      digest = Math.imul(digest, 16777619);
    };
    let total = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const shape: Shape = { paragraphs: 60, annexures: 60, parties: 40, dates: 80, authorities: 50 };
      const { matter, template, contradictionsTemplate } = makeMatter(seed * 7919, shape);
      const document: DocumentId = seed % 4 === 0 ? 'stay' : 'petition';
      const found = resultsFor(matter, template, contradictionsTemplate, document);
      mix(JSON.stringify(found));
      total += found.detail.length + found.notes.length + found.gate.items.length + found.contradictions.length;
    }
    expect(total).toBeGreaterThan(200);
    // Changed in 36c3484a "Place names use the printed paragraph number", 27e9ec60 "Place names keep their number
    // without a template" and 052732b2 "Notes keep their paragraph numbers": a note's place names the paragraph's
    // printed label (Grounds, paragraph C) in place of its position (Grounds, paragraph 3); every other value is
    // byte for byte the same.
    // Changed again in the join of ready-batch-more (6d33e802), commits 68ad9bec "Stay application: checks only
    // what it prints" and cd42c73e "Stay application: strip only its own label": the court, bench and case number
    // are detail gaps only where the document's own layout prints them through a {{court}}/{{bench}}/{{case_number}}
    // placeholder (a fixed stay court heading carries none, so no blank is claimed there), and a placeholder the
    // page does not fill prints as a blank line and is reported as unknown_placeholder.
    // Changed again in the join of l1/n-notes-bench (C3) with l1/r-1560: the bench line, undated order notes, dated
    // blanks and the joined pieces' checks alter what some of the 200 seeded drafts print and report; the digest is
    // re-taken on the joined tree.
    // Retaken on the joined tree: the seeded checks keep the same results (digest 88a42ada).
    // Changed again in the join of release 1.56.1 (aa2827056, commit b00b2cb11 "Release 1.56.1: complete details
    // before a download, dates in words, clearer repair links"): the release limits the affidavit opening's
    // deponent age, parentage and address blanks to a new draft (paperLayout 2); an old draft without the mark
    // keeps its warning and names none of those three. Every seeded draft is an old draft, so those three labels
    // leave the gate's details report and every other result is byte for byte the same.
    expect((digest >>> 0).toString(16)).toBe('5e0327a6');
  }, 120000);
});
