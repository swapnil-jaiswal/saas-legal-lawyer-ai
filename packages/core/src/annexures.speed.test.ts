// H5: a very large draft (300 paragraphs, 60 annexures, 40 parties, 80 dates, 50 authorities). The annexure scan
// runs over every text the workspace sends and every printed text on every change to the matter, so it is the cost
// of one keystroke and of the annexure check before download. One matcher per template reads every label together;
// its fixed words before the number are matched once, and only the differing number words stand in a choice.
// Invented names only; every citation is put together from parts.
import { describe, expect, it } from 'vitest';
import { annexureLabelMaker, annexureReferences, checkAnnexures } from './annexures';
import { formatNumber } from './numbering';
import { emptyMatter } from './matterOps';
import { COURT_TEMPLATE_DATA } from './templateData';
import type { CourtTemplateV1 } from './courtFormat';
import type { Annexure, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from './matter';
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
  'The shop was sealed on the day named in the notice and the fee was paid.'];
const TEMPLATES: readonly { pattern: string; style: string }[] = [
  { pattern: 'Annexure No. {n}', style: 'arabic' }, { pattern: 'Annexure {n}', style: 'arabic' },
  { pattern: 'P-{n}', style: 'arabic' }, { pattern: 'Annexure {n}', style: 'upper_alpha' },
  { pattern: 'Annexure {n}', style: 'lower_roman' }, { pattern: 'अनुलग्नक {n}', style: 'arabic' },
];
const DEVANAGARI = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
const devanagariDigits = (text: string): string => text.replace(/\d/g, (d) => DEVANAGARI[Number(d)] ?? d);

interface Shape {
  paragraphs: number; annexures: number; parties: number; dates: number; authorities: number;
  mentions: number;
}

const sentenceOf = (random: () => number): string => {
  const pool = random() < 0.25 ? HINDI : ENGLISH;
  return pool[Math.floor(random() * pool.length)] as string;
};

// A mention of an annexure in the words an advocate uses: the label itself, a plural list, a range, Devanagari digits,
// the usual short form, or a number with a letter or a decimal after it that is no label of this list.
const mentionOf = (random: () => number, labelOf: (n: number) => string, max: number): string => {
  const n = 1 + Math.floor(random() * max);
  const label = labelOf(n);
  const pick = Math.floor(random() * 10);
  if (pick === 0) return devanagariDigits(label);
  if (pick === 1) return `${label}A`;
  if (pick === 2) return `${label}.2`;
  if (pick === 3) return label.toUpperCase();
  if (pick === 4) return label.toLowerCase();
  if (pick === 5) return `Annexures ${labelOf(n)} and ${labelOf(Math.min(max, n + 1))}`;
  if (pick === 6) return `Annexure Nos. ${labelOf(n)}, ${labelOf(Math.min(max, n + 1))} and ${labelOf(Math.min(max, n + 2))}`;
  if (pick === 7) return `Annexures ${labelOf(n)} to ${labelOf(Math.min(max, n + 2))}`;
  if (pick === 8) return `Ann. ${n}`;
  return label;
};

const makeMatter = (seed: number, shape: Shape): { matter: MatterBodyV1; labelOf: (n: number) => string;
  template: CourtTemplateV1 } => {
  const random = seeded(seed);
  const tpl = TEMPLATES[seed % TEMPLATES.length] as { pattern: string; style: string };
  const labelOf = annexureLabelMaker(tpl.pattern, formatNumber, tpl.style);
  const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
  template.annexures = { ...template.annexures, labelPattern: tpl.pattern, style: tpl.style };
  const paragraph = (id: string, withAnnexure: boolean): Paragraph => {
    const parts: string[] = [];
    const base = 2 + Math.floor(random() * 4);
    for (let i = 0; i < base; i += 1) parts.push(sentenceOf(random));
    if (withAnnexure) {
      for (let i = 0; i < shape.mentions; i += 1) {
        parts.push(`The paper is ${mentionOf(random, labelOf, Math.max(1, shape.annexures))} in the record.`);
      }
    }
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
  let at = 0;
  for (const [id, count] of counts) {
    const paragraphs: Paragraph[] = [];
    for (let i = 0; i < count; i += 1) {
      at += 1;
      paragraphs.push(paragraph(`${id}-${i + 1}`, at % 3 !== 0));
    }
    sections[id] = draft(id, paragraphs);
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
    bareFacts: `${sentenceOf(random)} ${sentenceOf(random)}`,
    reliefSought: sentenceOf(random),
    stay: { sought: true, interimRelief: sentenceOf(random) },
    parties, annexures, sections,
    facts: Array.from({ length: Math.min(120, shape.paragraphs) }, (_, i) => ({
      id: `f-${i + 1}`, text: `${sentenceOf(random)} ${i % 5 === 0 ? mentionOf(random, labelOf, shape.annexures) : sentenceOf(random)}`,
      source: 'bare_facts' as const, status: i % 9 === 0 ? 'proposed' as const : 'confirmed' as const, quote: null, createdAt: NOW,
    })),
    chronology: Array.from({ length: shape.dates }, (_, i) => ({
      id: `c-${i + 1}`, date: `2030-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
      dateText: `${(i % 28) + 1}.${String((i % 12) + 1).padStart(2, '0')}.2030`,
      event: `${sentenceOf(random)} ${i % 4 === 0 ? mentionOf(random, labelOf, shape.annexures) : ''}`.trim(),
      factIds: [], annexureId: i % 3 === 0 ? `an-${(i % shape.annexures) + 1}` : null, quote: null,
      status: i % 8 === 0 ? 'proposed' as const : 'confirmed' as const,
    })),
    authorities, confirmations: [],
  };
  return { matter, labelOf, template };
};

const SHAPE: Shape = { paragraphs: 300, annexures: 60, parties: 40, dates: 80, authorities: 50, mentions: 1 };

const bestOf = (runs: number, work: () => void): number => {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    work();
    best = Math.min(best, performance.now() - started);
  }
  return best;
};

describe('the annexure scan of a very large draft', () => {
  it('costs one keystroke less than 100 ms: the scan over 300 paragraphs and 60 annexures', () => {
    const { matter, labelOf } = makeMatter(20310501, SHAPE);
    // One pass its own: the workspace reads this list on every change to the matter, so it is what a key typed costs.
    const elapsed = bestOf(3, () => annexureReferences(matter, labelOf));
    expect(annexureReferences(matter, labelOf).length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(100);
  }, 30000);

  it('costs the annexure check less than 3 s on a draft that names its annexures densely', () => {
    const dense: Shape = { ...SHAPE, mentions: 80 };
    const { matter, template } = makeMatter(20310502, dense);
    const elapsed = bestOf(2, () => checkAnnexures(matter, template, formatNumber));
    expect(checkAnnexures(matter, template, formatNumber).items.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(3000);
  }, 60000);
});

describe('the same references on 200 seeded drafts', () => {
  it('puts back the same labels, places and paragraphs before and after the one matcher', () => {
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
      const shape: Shape = { paragraphs: 60, annexures: 60, parties: 40, dates: 80, authorities: 50,
        mentions: 1 + (seed % 4) };
      const { matter, labelOf } = makeMatter(seed * 7919, shape);
      const refs = annexureReferences(matter, labelOf);
      total += refs.length;
      mix(JSON.stringify(refs));
    }
    expect(total).toBeGreaterThan(200);
    expect((digest >>> 0).toString(16)).toBe('f6d6211');
  }, 60000);
});
