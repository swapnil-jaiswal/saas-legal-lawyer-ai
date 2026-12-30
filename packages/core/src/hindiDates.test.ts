// Hindi dates and numbers in the two documents added after version 1: the counter affidavit and the interim relief
// application. Each file is built through the path the export uses (buildCaseDocument with the shipped template and
// the labels the screen computes, then buildDocxParts with the settings languageSettingsFor gives the writer) and its
// printed text and Word XML are read back. The petition and the stay are built the same way beside them, so the new
// types are held to the behaviour the existing Hindi documents print today. Every name, court, date and figure here
// is invented for the test.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument, definitionFor } from './buildDocument';
import { paragraphLabels } from './paragraphLabels';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { languageSettingsFor } from './draftLanguage';
import { holdsWrittenDate } from './printedTexts';
import { withDateFacts } from './dateFacts';
import { exportGate } from './exportGate';
import { isIsoDate } from './drafts';
import { COURT_TEMPLATE_DATA } from './templateData';
import { emptyMatter } from './matterOps';
import { buildDocxParts } from '../../../apps/web/src/export/docxXml';
import type { CourtTemplateV1 } from './courtFormat';
import type { CaseDocument, DocBlock, DocParagraph } from './document';
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter';
import type { Basis } from './matter';
import type { AnnexureReport, ExportGateInput, PartValues } from './export';
import type { DocxParts } from '../../../apps/web/src/contract45';

const NOW = '2030-01-10T10:00:00.000Z';
const COUNTER = 'counter_affidavit';
const INTERIM = 'interim_relief_application';
const TYPES = [COUNTER, INTERIM] as const;
type DocKind = (typeof TYPES)[number];

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph =>
  ({ id, text, factIds: [], basis });
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});

const VALUES: PartValues = {
  advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', place: 'Lucknow',
  date: '2030-01-10', caseNumber: 'Writ Petition No. 7 of 2031', deponent: 'Mirel Tandakar',
};

// The dates of the brief: the days with ordinal endings in English and plain digits in Hindi, a leap day in a leap
// year (2000) beside the years that have none (1999, 2009, 2026), and the day, month-first, dotted, stroked and
// dashed numeric forms. Each row is the ISO date the advocate entered and the two ways it is written in the draft.
interface DateRow { readonly iso: string; readonly hi: string; readonly en: string }
const DATE_ROWS: readonly DateRow[] = [
  { iso: '1999-02-01', hi: '१ फ़रवरी १९९९', en: '1st February 1999' },
  { iso: '2000-03-02', hi: '२ मार्च २०००', en: '2nd March 2000' },
  { iso: '2009-04-03', hi: '३ अप्रैल २००९', en: '3rd April 2009' },
  { iso: '2026-05-11', hi: '११ मई २०२६', en: '11th May 2026' },
  { iso: '1999-06-21', hi: '२१ जून १९९९', en: '21st June 1999' },
  { iso: '2000-07-31', hi: '३१ जुलाई २०००', en: '31st July 2000' },
  { iso: '2000-02-29', hi: '२९ फ़रवरी २०००', en: '29 February 2000' },
  { iso: '1999-02-01', hi: '०१/०२/१९९९', en: '01/02/1999' },
  { iso: '2000-03-02', hi: '२.३.२०००', en: '2.3.2000' },
  { iso: '2026-12-31', hi: '३१-१२-२०२६', en: '31-12-2026' },
  { iso: '2026-04-03', hi: '२०२६-०४-०३', en: '2026-04-03' },
];
// The years that have no 29 February, so no date box holds one and no sentence may claim one.
const NOT_LEAP_DAYS = ['1999-02-29', '2009-02-29', '2026-02-29'] as const;
const ENGLISH_MONTH = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/;
const ENGLISH_ORDINAL = /\b\d{1,2}(?:st|nd|rd|th)\b/;

/** The first paragraph of a section: its text names every date row, its case number, a section number and a citation. */
const datesParagraph = (lang: 'hi' | 'en'): string => {
  const list = DATE_ROWS.map((row) => (lang === 'hi' ? row.hi : row.en));
  return lang === 'hi'
    ? `काल्पनिक कथन: ${list.join('; ')}। इनके अलावा अनुलग्नक क, Writ Petition No. 123 of 2026 में धारा 42 और See (2031) 4 ZQX 912 का उल्लेख है।`
    : `Invented statement: ${list.join('; ')}. It also names Annexure A, Writ Petition No. 123 of 2026, section 42 and See (2031) 4 ZQX 912.`;
};

/** A matter of one type in one language, with dated paragraphs, a date field for the counter affidavit and annexures. */
const matterFor = (kind: DocKind, lang: 'hi' | 'en', numerals: 'latin' | 'devanagari', over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const hindi = lang === 'hi';
  const sections: Record<string, SectionDraft> = kind === COUNTER
    ? {
      preliminary_submissions: section('preliminary_submissions', [
        para('ps1', datesParagraph(lang)),
        para('ps2', hindi ? 'दूसरा काल्पनिक कथन अनुलग्नक क पर आधारित है।' : 'A second invented statement rests on Annexure A.'),
        para('ps3', hindi ? `काल्पनिक कथन {{para:pr1}} देखें।` : `Invented statement, see {{para:pr1}}.`),
      ]),
      para_wise_reply: section('para_wise_reply', [
        para('pr1', hindi ? 'जवाब का पहला काल्पनिक पैरा।' : 'The first invented paragraph of the reply.'),
        para('pr2', hindi ? 'जवाब का दूसरा काल्पनिक पैरा।' : 'The second invented paragraph of the reply.'),
        para('pr3', hindi ? 'जवाब में {{para:ps2}} और {{para:pr1}} का उल्लेख है।' : 'The reply names {{para:ps2}} and {{para:pr1}}.'),
      ]),
      verification: section('verification', [
        para('v1', hindi
          ? `मैं सत्यापन करता हूँ कि प्रारंभिक बातों का पैरा {{para:ps1}} और जवाब का पैरा {{para:pr1}} सही है।`
          : `I verify that paragraph {{para:ps1}} of the preliminary submissions and paragraph {{para:pr1}} of the reply are true.`),
      ]),
    }
    : {
      application: section('application', [
        para('ap1', datesParagraph(lang)),
        para('ap2', hindi ? `यह आवेदन काल्पनिक मामले में है, {{para:ap1}} देखें।` : `This application is in an invented matter, see {{para:ap1}}.`),
      ]),
      interim_prayer: section('interim_prayer', [
        para('ip1', hindi ? 'काल्पनिक अंतरिम राहत की प्रार्थना।' : 'An invented prayer for interim relief.'),
        para('ip2', hindi ? 'यह प्रार्थना {{para:ip1}} पर आधारित है।' : 'This prayer rests on {{para:ip1}}.'),
      ]),
      application_affidavit: section('application_affidavit', [
        para('aa1', hindi ? 'शपथपत्र का पहला काल्पनिक पैरा, अभिलेखों से।' : 'The first invented affidavit paragraph, from the records.', 'records'),
        para('aa2', hindi ? 'शपथपत्र का दूसरा काल्पनिक पैरा, अभिलेखों से।' : 'The second invented affidavit paragraph, from the records.', 'records'),
        para('aa3', hindi ? 'शपथपत्र का तीसरा काल्पनिक पैरा, कानूनी सलाह पर।' : 'The third invented affidavit paragraph, on legal advice.', 'legal_advice'),
        para('aa4', hindi ? 'शपथपत्र का चौथा काल्पनिक पैरा, व्यक्तिगत जानकारी से।' : 'The fourth invented affidavit paragraph, from personal knowledge.', 'personal_knowledge'),
      ]),
    };
  const base = emptyMatter();
  return {
    ...base,
    docTypeId: kind,
    draftLanguage: lang,
    draftNumerals: numerals,
    sections: sections as MatterBodyV1['sections'],
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: hindi ? 'याचिकाकर्ता' : 'the moving party' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: hindi ? 'प्रतिवादी' : 'the answering party' },
    ],
    facts: [{ id: 'f1', text: hindi ? 'काल्पनिक तथ्य दिनांक १ फ़रवरी १९९९।' : 'An invented fact dated 1st February 1999.',
      source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }],
    annexures: [{ id: 'a1', label: hindi ? 'अनुलग्नक क' : 'Annexure A', description: hindi ? 'काल्पनिक दस्तावेज़' : 'An invented paper',
      date: null, attached: true, scanned: false }],
    caseDetails: {
      court: hindi ? 'काल्पनिक उच्च न्यायालय' : 'Made-up High Court', bench: hindi ? 'काल्पनिक पीठ' : 'Made-up Bench',
      caseNumber: 'Writ Petition No. 7 of 2031', applicationNumber: 'M.A. No. 9 of 2031',
      advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
      counselFor: hindi ? 'याचिकाकर्ता' : 'Petitioner', deponent: 'Mirel Tandakar', place: 'Lucknow', date: '2030-01-10',
      earlierPetition: 'none_filed',
    },
    docAnswers: { filed_under: hindi ? 'काल्पनिक अधिनियम की धारा 9' : 'Section 9 of the Made-up Act' },
    dateValues: kind === COUNTER ? { filing_date: '1999-02-01' } : {},
    ...over,
  } as MatterBodyV1;
};

/** A matter with one section holding as many numbered paragraphs as asked, for the numbers past 9, 19 and 99. */
const longMatter = (kind: DocKind, lang: 'hi' | 'en', numerals: 'latin' | 'devanagari'): MatterBodyV1 => {
  const first: SectionId = kind === COUNTER ? 'preliminary_submissions' : 'application';
  const second: SectionId = kind === COUNTER ? 'para_wise_reply' : 'interim_prayer';
  const many = (key: SectionId, count: number): SectionDraft => section(key,
    Array.from({ length: count }, (_at, at) => para(`${key}-p${String(at + 1)}`,
      lang === 'hi' ? `काल्पनिक लंबा पैरा संख्या ${String(at + 1)}।` : `Invented long paragraph number ${String(at + 1)}.`)));
  const base = matterFor(kind, lang, numerals);
  return { ...base, sections: { ...base.sections, [first]: many(first, 101), [second]: many(second, 25) } } as MatterBodyV1;
};

interface Built {
  readonly doc: CaseDocument;
  readonly template: CourtTemplateV1;
  readonly parts: DocxParts;
  readonly lines: readonly string[];
  readonly xmlLines: readonly string[];
  readonly xmlText: string;
  readonly labels: ReadonlyMap<string, string>;
}
const build = (kind: DocKind, m: MatterBodyV1, hindiLines?: boolean): Built => {
  const t = template();
  // The screen, the gate and the file read the same labels (paragraphLabels), and the export hands the writer the
  // draft's language settings (runExport.ts, languageSettingsFor), so this is the export path in memory.
  const labels = paragraphLabels(m, kind, t.numbering);
  let n = 0;
  const doc = buildCaseDocument({
    matter: m, document: kind, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented filing',
    labels, values: VALUES, now: NOW, newId: () => `id-${++n}`,
    ...(hindiLines === undefined ? {} : { hindiLines }),
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  const parts = buildDocxParts(doc, t, languageSettingsFor(m));
  return { doc, template: t, parts, lines: printedLines(doc), xmlLines: xmlParagraphs(parts.get('word/document.xml') ?? ''),
    xmlText: parts.get('word/document.xml') ?? '', labels };
};

const unescapeXml = (text: string): string => text
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();
const xmlParagraphs = (xml: string): string[] => [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
  .map((match) => clean([...match[0].matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)]
    .map((run) => unescapeXml(run[1] ?? '')).join('')))
  .filter((text) => text !== '');
const printedLines = (doc: CaseDocument): string[] => doc.sections.flatMap((sectionDoc) => sectionDoc.blocks.flatMap((block: DocBlock) => {
  if (block.kind === 'pageBreak') return [];
  if (block.kind === 'table') return block.rows.flatMap((row) => row.cells.map((cell) => clean('text' in cell.value ? cell.value.text : '')));
  return [clean(`${block.label === null ? '' : `${block.label} `}${block.runs.map((run) => run.text).join('')}`)];
}));

/** The printed label on the paragraph of a section whose text starts with the unique opening given. */
const labelOfText = (doc: CaseDocument, opening: string): string => {
  const found = doc.sections.flatMap((sectionDoc) => sectionDoc.blocks)
    .flatMap((block) => (block.kind === 'paragraph' ? [block as DocParagraph] : []))
    .find((block) => block.runs.map((run) => run.text).join('').startsWith(opening));
  if (found === undefined || found.label === null) throw new Error(`no numbered paragraph opens ${opening}`);
  return found.label;
};
const numbered = (doc: CaseDocument, sectionId: SectionId): DocParagraph[] => {
  const sectionDoc = doc.sections.find((entry) => entry.sectionId === sectionId);
  return (sectionDoc?.blocks ?? []).flatMap((block) => (block.kind === 'paragraph' && block.label !== null ? [block] : []));
};

const DEVANAGARI_DIGIT = /[\u0966-\u096F]/u;
const LATIN_DIGIT = /[0-9]/;
/** True when one number holds digits of both scripts: the one mix a converted number must never print. */
const mixedNumber = (text: string): boolean => [...text.matchAll(/[0-9\u0966-\u096F]+/g)]
  .some((run) => LATIN_DIGIT.test(run[0]) && DEVANAGARI_DIGIT.test(run[0]));
const toAscii = (text: string): string => text.replace(/[\u0966-\u096F]/g,
  (digit) => String.fromCharCode(0x30 + digit.charCodeAt(0) - 0x0966));

const gateOn = (kind: DocKind, m: MatterBodyV1): ReturnType<typeof exportGate> => exportGate({
  matter: m, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true } as AnnexureReport,
  importPending: false, defects: [], documentId: kind,
} as ExportGateInput);

describe.each(TYPES)('%s: Hindi dates and paragraph numbers in the built file and its Word XML', (kind) => {
  it('builds the export path with Devanagari paragraph labels and the Hindi language in the Word file', () => {
    const m = matterFor(kind, 'hi', 'devanagari');
    const built = build(kind, m);
    expect(built.parts.get('docProps/core.xml')).toContain('<dc:language>hi-IN</dc:language>');
    expect(built.parts.get('word/styles.xml')).toContain('w:cs="Mangal"');
    // A paragraph label is the number printed beside it: Devanagari when the draft asked for Devanagari digits.
    const labels = numbered(built.doc, kind === COUNTER ? 'preliminary_submissions' : 'application').map((p) => p.label as string);
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      expect(label, 'a paragraph label uses Devanagari digits only')
        .toMatch(kind === COUNTER ? /^[\u0966-\u096F]+\.$/u : /^[\u0966-\u096F]+$/u);
      expect(mixedNumber(label), `label ${label} mixes the two scripts`).toBe(false);
    }
  });

  it('prints every date in words and in digits as drafted, in the file and in the Word XML, with no empty date', () => {
    const m = matterFor(kind, 'hi', 'devanagari');
    const built = build(kind, m);
    // The Word body is the printed paragraphs, in the order the model holds them, word for word.
    expect(built.xmlLines).toEqual(built.lines.map(clean));
    const xml = built.xmlText;
    for (const row of DATE_ROWS) {
      expect(built.lines.filter((line) => line.includes(row.hi)).length, row.hi).toBeGreaterThan(0);
      expect(xml, `Word XML holds ${row.hi}`).toContain(row.hi);
      // The date the draft states is read as the date the advocate entered, by the same reader the gate uses.
      expect(holdsWrittenDate(row.hi, row.iso as never), `${row.hi} for ${row.iso}`).toBe(true);
    }
    // A Hindi line leaves no English month or ordinal behind, and every line is readable.
    for (const line of built.lines) {
      if (!DEVANAGARI_DIGIT.test(line) && !/[\u0900-\u097F]/u.test(line)) continue;
      expect(ENGLISH_MONTH.test(line), `English month in Hindi line: ${line.slice(0, 70)}`).toBe(false);
      expect(ENGLISH_ORDINAL.test(line), `English ordinal in Hindi line: ${line.slice(0, 70)}`).toBe(false);
    }
    const all = [...built.lines, ...built.xmlLines].join('\n');
    expect(all).not.toMatch(/\bundefined\b/i);
    expect(all).not.toMatch(/\bnull\b/i);
    const dateLines = built.lines.filter((line) => line.startsWith('Date:') || line.startsWith('दिनांक:'));
    expect(dateLines.length, 'the Date lines are printed').toBeGreaterThan(0);
    for (const line of dateLines) {
      const value = line.replace(/^(?:Date:|दिनांक:)/, '').trim();
      expect(value.length, `empty date text in "${line}"`).toBeGreaterThan(0);
      expect(value).not.toBe('__________');
    }
  });

  it('reads 29 February only in a leap year, and the English ordinals 1st to 31st as the same dates', () => {
    for (const bad of NOT_LEAP_DAYS) expect(isIsoDate(bad), `${bad} is no calendar date`).toBe(false);
    expect(isIsoDate('2000-02-29'), '2000 is a leap year').toBe(true);
    const m = matterFor(kind, 'hi', 'devanagari');
    const printed = build(kind, m).lines.join('\n');
    for (const row of DATE_ROWS) expect(holdsWrittenDate(printed, row.iso as never), `${row.iso} is printed`).toBe(true);
    // The same days with English ordinal endings are read by the same gate reader.
    for (const row of DATE_ROWS.filter((one) => ENGLISH_ORDINAL.test(one.en))) {
      expect(holdsWrittenDate(row.en, row.iso as never), row.en).toBe(true);
    }
    expect(holdsWrittenDate('२९ फ़रवरी १९९९', '1999-02-01' as never)).toBe(false);
  });

  it('agrees with the download gate that the counter affidavit filing date is printed', () => {
    if (kind !== COUNTER) return;
    const m = matterFor(kind, 'hi', 'devanagari');
    const item = gateOn(kind, m).items.find((entry) => entry.id === 'dates_not_printed');
    expect(item?.status).toBe('pass');
    expect(item?.detail).toEqual([]);
  });

  it('writes paragraph numbers in Devanagari past 9, 19 and 99 with no Latin digit inside a number', () => {
    const built = build(kind, longMatter(kind, 'hi', 'devanagari'));
    const first: SectionId = kind === COUNTER ? 'preliminary_submissions' : 'application';
    const second: SectionId = kind === COUNTER ? 'para_wise_reply' : 'interim_prayer';
    const firstLabels = numbered(built.doc, first).map((p) => p.label as string);
    expect(firstLabels.length).toBe(101);
    // The numbers the file prints beside paragraphs 10, 20 and 100 of the first run.
    const dot = kind === COUNTER ? '.' : '';
    expect([firstLabels[9], firstLabels[19], firstLabels[99]]).toEqual([`१०${dot}`, `२०${dot}`, `१००${dot}`]);
    expect(firstLabels[100]).toBe(`१०१${dot}`);
    // The second section's run is read from the numbers it prints: a restart at one or a continuation both hold.
    const secondLabels = numbered(built.doc, second).map((p) => p.label as string);
    expect(secondLabels.length).toBe(25);
    for (let at = 1; at < secondLabels.length; at += 1) {
      expect(Number(toAscii(secondLabels[at] as string))).toBe(Number(toAscii(secondLabels[at - 1] as string)) + 1);
    }
    for (const label of [...firstLabels, ...secondLabels]) {
      expect(label, 'no Latin digit in a Devanagari number').not.toMatch(LATIN_DIGIT);
      expect(label).toMatch(kind === COUNTER ? /^[\u0966-\u096F]+\.$/u : /^[\u0966-\u096F]+$/u);
      expect(mixedNumber(label), `label ${label} mixes the two scripts`).toBe(false);
    }
    // The Word XML prints the same labels beside the same paragraphs.
    expect(built.xmlLines).toEqual(built.lines.map(clean));
    expect(built.xmlLines).toContain(`${firstLabels[9]} काल्पनिक लंबा पैरा संख्या 10।`);
    expect(built.xmlLines).toContain(`${firstLabels[99]} काल्पनिक लंबा पैरा संख्या 100।`);
  });

  it('resolves cross references to the number printed on the target paragraph', () => {
    const m = matterFor(kind, 'hi', 'devanagari');
    const built = build(kind, m);
    const targetOpening = kind === COUNTER ? 'जवाब का पहला काल्पनिक पैरा' : 'काल्पनिक अंतरिम राहत की प्रार्थना';
    const targetLabel = labelOfText(built.doc, targetOpening);
    // A reference names the bare number of the paragraph; the full stop is only printed beside it.
    const refLabel = kind === COUNTER ? targetLabel.replace(/\.$/u, '') : targetLabel;
    const line = built.lines.find((entry) => entry.includes('देखें') && entry.includes(refLabel));
    expect(line, `a cross reference prints ${targetLabel}`).toBeDefined();
    expect(line).not.toContain('{{');
    expect(line).not.toContain('}}');
    // Every reference marker is settled in every paragraph and in the XML.
    expect(built.lines.join('\n')).not.toContain('{{para:');
    expect(built.xmlText).not.toContain('{{para:');
    expect(mixedNumber(targetLabel)).toBe(false);
  });

  it('prints the verification paragraph range with the numbers printed on the paragraphs it swears to', () => {
    const m = matterFor(kind, 'hi', 'devanagari');
    const built = build(kind, m);
    if (kind === COUNTER) {
      // The verification is a drafted section: its own paragraphs are numbered, and its references print the labels.
      const own = numbered(built.doc, 'verification').map((p) => p.label as string);
      expect(own.length).toBeGreaterThan(0);
      for (const label of own) {
        expect(label).toMatch(/^[\u0966-\u096F]+\.$/u);
        expect(mixedNumber(label)).toBe(false);
      }
      const bare = (label: string): string => label.replace(/\.$/u, '');
      const ps1 = bare(labelOfText(built.doc, 'काल्पनिक कथन:'));
      const pr1 = bare(labelOfText(built.doc, 'जवाब का पहला काल्पनिक पैरा'));
      const text = built.lines.find((line) => line.includes('सत्यापन करता')) ?? '';
      expect(text).toContain(`पैरा ${ps1} `);
      expect(text).toContain(`पैरा ${pr1} `);
      return;
    }
    // The interim relief application closes with a verification clause written from its affidavit: the clause names
    // the printed labels of the run of paragraphs that share a basis, not a number worked out here.
    const clause = built.lines.find((line) => line.startsWith('I, the deponent above named'))
      ?? built.lines.find((line) => line.includes('the deponent above named'));
    expect(clause, 'the closing verification clause prints').toBeDefined();
    const above = numbered(built.doc, 'application_affidavit').map((p) => p.label as string);
    expect(above).toEqual(['१', '२', '३', '४']);
    expect(clause).toContain(`paragraphs ${above[0]} to ${above[1]}`);
    expect(clause).toContain(`paragraph ${above[2]}`);
    expect(clause).toContain(`paragraph ${above[3]}`);
    for (const label of above) expect(clause).toContain(label);
    expect(mixedNumber(clause as string)).toBe(false);
  });

  it('leaves annexure references, case numbers, section numbers and citations as the advocate typed them', () => {
    const m = matterFor(kind, 'hi', 'devanagari');
    const built = build(kind, m);
    for (const kept of ['अनुलग्नक क', 'Writ Petition No. 123 of 2026', 'धारा 42', '(2031) 4 ZQX 912', 'Writ Petition No. 7 of 2031']) {
      expect(built.lines.join('\n'), `prints ${kept}`).toContain(kept);
      expect(built.xmlText, `Word XML prints ${kept}`).toContain(kept);
    }
    // A document type whose filing order holds no index prints none, so no serial number is printed by the app.
    const index = built.doc.sections.find((entry) => entry.part === 'index');
    expect(index, 'no index page for a filing order without one').toBeUndefined();
    // Party numbers in the cause title are the app's own Latin numbers, in Hindi too, as on the petition.
    expect(built.lines.some((line) => line.startsWith('1. '))).toBe(true);
    expect(mixedNumber(built.lines.find((line) => line.startsWith('1. ')) as string)).toBe(false);
  });

  it('keeps paragraph labels in Latin when a Hindi draft asked for Latin numerals', () => {
    const built = build(kind, matterFor(kind, 'hi', 'latin'));
    const labels = numbered(built.doc, kind === COUNTER ? 'preliminary_submissions' : 'application').map((p) => p.label as string);
    expect(labels[0]).toBe(kind === COUNTER ? '1.' : '1');
    for (const label of labels) expect(label).toMatch(kind === COUNTER ? /^[0-9]+\.$/ : /^[0-9]+$/);
    expect(built.parts.get('docProps/core.xml')).toContain('<dc:language>hi-IN</dc:language>');
  });

  it('prints the same draft in English still in English with Latin labels', () => {
    const m = matterFor(kind, 'en', 'latin');
    const built = build(kind, m);
    expect(built.xmlLines).toEqual(built.lines.map(clean));
    expect(built.parts.get('docProps/core.xml')).toContain('<dc:language>en-IN</dc:language>');
    const labels = numbered(built.doc, kind === COUNTER ? 'preliminary_submissions' : 'application').map((p) => p.label as string);
    expect(labels[0]).toBe(kind === COUNTER ? '1.' : '1');
    for (const label of labels) expect(label).toMatch(kind === COUNTER ? /^[0-9]+\.$/ : /^[0-9]+$/);
    for (const row of DATE_ROWS) {
      expect(built.lines.join('\n'), `prints ${row.en}`).toContain(row.en);
      expect(built.xmlText).toContain(row.en);
    }
    // No Devanagari digit is written into an English file.
    for (const line of built.lines) {
      for (const run of line.matchAll(/[0-9\u0966-\u096F]+/g)) expect(DEVANAGARI_DIGIT.test(run[0]), run[0]).toBe(false);
    }
    // English month names and English ordinals stay as the advocate wrote them in an English draft.
    expect(built.lines.join('\n')).toMatch(ENGLISH_MONTH);
    expect(built.lines.join('\n')).toMatch(ENGLISH_ORDINAL);
    for (const kept of ['Annexure A', 'Writ Petition No. 123 of 2026', 'section 42', '(2031) 4 ZQX 912']) {
      expect(built.lines.join('\n'), `prints ${kept}`).toContain(kept);
    }
  });
});

// ---- the existing Hindi documents, for the rules the new types are held to ---------------------------------
describe('what the existing Hindi petition and stay print, so the new types follow the same rules', () => {
  const v1Sections = (lang: 'hi' | 'en'): Record<string, SectionDraft> => ({
    facts: section('facts', [para('f1', datesParagraph(lang)), para('f2', lang === 'hi' ? 'दूसरा काल्पनिक तथ्य।' : 'A second invented fact.')]),
    grounds: section('grounds', [para('g1', lang === 'hi' ? 'काल्पनिक आधार।' : 'An invented ground.')]),
    prayer: section('prayer', [para('p1', lang === 'hi' ? 'काल्पनिक प्रार्थना।' : 'An invented prayer.')]),
    affidavit: section('affidavit', [para('a1', lang === 'hi' ? 'काल्पनिक शपथपत्र।' : 'An invented affidavit.')]),
    verification: section('verification', [para('v1', lang === 'hi' ? 'काल्पनिक सत्यापन।' : 'An invented verification.')]),
  });
  const v1Matter = (id: 'petition' | 'stay', lang: 'hi' | 'en'): MatterBodyV1 => ({
    ...emptyMatter(), docTypeId: id, draftLanguage: lang, draftNumerals: lang === 'hi' ? 'devanagari' : 'latin',
    sections: {
      ...v1Sections(lang),
      ...(id === 'stay' ? {
        stay_application: section('stay_application', [para('sa1', datesParagraph(lang)), para('sa2', lang === 'hi' ? 'काल्पनिक स्थगन आवेदन अनुलग्नक क पर।' : 'An invented stay application on Annexure A.')]),
        stay_affidavit: section('stay_affidavit', [para('saf1', lang === 'hi' ? 'काल्पनिक स्थगन शपथपत्र।' : 'An invented stay affidavit.')]),
      } : {}),
    } as MatterBodyV1['sections'],
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    chronology: [{ id: 'c1', date: null, dateText: lang === 'hi' ? '१.२.१९९९' : '01.02.1999',
      event: lang === 'hi' ? 'काल्पनिक घटना।' : 'An invented event.', factIds: [], annexureId: 'a1', quote: null, status: 'confirmed' }],
    annexures: [
      { id: 'a1', label: lang === 'hi' ? 'अनुलग्नक क' : 'Annexure A', description: lang === 'hi' ? 'काल्पनिक दस्तावेज़' : 'An invented paper',
        date: null, attached: true, scanned: false },
      { id: 'a2', label: lang === 'hi' ? 'अनुलग्नक ख' : 'Annexure B', description: lang === 'hi' ? 'दूसरा काल्पनिक दस्तावेज़' : 'A second invented paper',
        date: null, attached: true, scanned: false },
    ],
    caseDetails: {
      court: 'Made-up High Court', bench: 'Made-up Bench', caseNumber: 'Writ Petition No. 7 of 2031',
      advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', counselFor: 'Petitioner',
      deponent: 'Mirel Tandakar', place: 'Lucknow', date: '2030-01-10', earlierPetition: 'none_filed',
    },
    docAnswers: { filed_under: lang === 'hi' ? 'काल्पनिक अधिनियम की धारा 9' : 'Section 9 of the Made-up Act' },
  } as MatterBodyV1);

  // The helper only knows the two new document types; build the version 1 files on the same path here.
  const buildV1 = (id: 'petition' | 'stay', m: MatterBodyV1): Built => {
    const t = template();
    const labels = paragraphLabels(m, id, t.numbering);
    let n = 0;
    const doc = buildCaseDocument({
      matter: m, document: id, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented filing',
      labels, values: VALUES, now: NOW, newId: () => `id-${++n}`,
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
    const parts = buildDocxParts(doc, t, languageSettingsFor(m));
    return { doc, template: t, parts, lines: printedLines(doc), xmlLines: xmlParagraphs(parts.get('word/document.xml') ?? ''),
      xmlText: parts.get('word/document.xml') ?? '', labels };
  };

  it.each(['petition', 'stay'] as const)('prints %s paragraph labels in Devanagari and the index serials in Latin', (id) => {
    const built = buildV1(id, v1Matter(id, 'hi'));
    const labels = built.doc.sections.flatMap((sectionDoc) => sectionDoc.blocks)
      .flatMap((block) => (block.kind === 'paragraph' && block.label !== null ? [block.label] : []));
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.some((label) => /^[\u0966-\u096F]+\.$/u.test(label))).toBe(true);
    for (const label of labels) expect(mixedNumber(label), label).toBe(false);
    const index = built.doc.sections.find((entry) => entry.part === 'index');
    if (index === undefined) return;
    const table = index.blocks.find((block) => block.kind === 'table');
    expect(table, 'the index prints its table').toBeDefined();
    if (table === undefined || table.kind !== 'table') return;
    const serials = table.rows.slice(1).map((row) => row.cells[0]?.value);
    expect(serials.length).toBeGreaterThan(0);
    for (const cell of serials) {
      if (cell === undefined || !('text' in cell)) continue;
      expect(cell.text, 'an index serial stays in Latin digits').toMatch(/^[0-9]+$/);
    }
    // Annexure labels print as the advocate typed them, in Hindi too. The petition's index lists both; the stay's
    // index lists no annexure, so only the one named in its own text is printed there.
    const body = built.lines.join('\n');
    expect(body).toContain('अनुलग्नक क');
    if (id === 'petition') expect(body).toContain('अनुलग्नक ख');
  });

  it('prints the same dates in the Hindi petition as in the new types, and the English petition in English', () => {
    for (const id of ['petition', 'stay'] as const) {
      const hi = buildV1(id, v1Matter(id, 'hi'));
      for (const row of DATE_ROWS) expect(hi.lines.join('\n'), `${id} Hindi ${row.hi}`).toContain(row.hi);
      for (const line of hi.lines) {
        if (!/[\u0900-\u097F]/u.test(line)) continue;
        expect(ENGLISH_MONTH.test(line), `${id}: English month in Hindi line "${line.slice(0, 70)}"`).toBe(false);
      }
      const en = buildV1(id, v1Matter(id, 'en'));
      for (const row of DATE_ROWS) expect(en.lines.join('\n'), `${id} English ${row.en}`).toContain(row.en);
      expect(en.parts.get('docProps/core.xml')).toContain('<dc:language>en-IN</dc:language>');
    }
  });
});

// ---- the two faults found while writing the checks above, now fixed -------------------------------------------
describe('Hindi dates the app writes itself', () => {
  // Decision: a date fact in a Hindi draft uses the date field's catalogue label, the catalogue's Hindi month, the
  // numerals the draft asked for, and a danda, as the other Hindi fact lines do.
  it('writes the counter affidavit Date of filing fact in Hindi for a Hindi draft', () => {
    const fact = withDateFacts(matterFor(COUNTER, 'hi', 'devanagari'), definitionFor(COUNTER)).facts
      .find((entry) => entry.id === 'date:filing_date');
    expect(fact?.text).toBe('दाख़िले की तिथि (Date of filing): १ फरवरी १९९९।');
  });

  // Decision: the words style takes the draft language and the numerals the draft chose, so a Hindi draft that asked
  // for Devanagari numerals prints the Hindi month with Devanagari digits on the Date line. The old expectation here
  // locked in Latin digits and was wrong; the release note promises the numerals the draft asks for.
  it('prints a Hindi month and the draft numerals on the Date line of a Hindi draft that asked for dates in words', () => {
    const m = { ...matterFor(COUNTER, 'hi', 'devanagari'), paperChoices: { dateStyle: 'dmy_words' } } as MatterBodyV1;
    const line = build(COUNTER, m, true).lines.find((entry) => entry.startsWith('दिनांक:'));
    expect(line).toBe('दिनांक: १० जनवरी २०३०');
  });
});
