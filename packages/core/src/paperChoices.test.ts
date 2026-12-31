// N12: the parts and the order of the finished paper. The real parts assembler and the real document builder run on an
// invented matter; made-up names and text only. Each test names the point of the brief it holds.
import { describe, expect, it } from 'vitest';
import { BLANK_DETAIL, buildPart, memoParticularsMissing, partyLabel } from './parts';
import { buildIndexPlan } from './indexPlan';
import { buildCaseDocument } from './buildDocument';
import { COURT_TEMPLATE_DATA } from './templateData';
import {
  PAPER_DATE_STYLES, applyPaperOrder, causeTitleNumberWords, formatPaperDate, headingBoldFlag, paperChoicesOf,
  paperOrder, paperTemplate, readPaperChoices, splitLeadIn, wantsBreakBeforeFacts, wantsLeadInSplit, PAPER_CHOICES_KEY,
} from './paperChoices';
import type { CourtTemplateV1 } from './courtFormat';
import type { CaseDocument, DocBlock, DocParagraph, DocRun, DocTable } from './document';
import type { MatterBodyV1, Party, SectionDraft } from './matter';
import type { PartContext, PartValues, StandardPartId } from './export';

const NOW = '2030-01-10T10:00:00.000Z';
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over });

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
    party('r1', 'respondent', 1, 'Mirel Tandakar'),
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2026-01-31', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' };

function runPart(id: StandardPartId, m: MatterBodyV1, t: CourtTemplateV1): DocBlock[] {
  let n = 0;
  const ctx: PartContext = { matter: m, template: t, labels: new Map(), values: VALUES };
  return buildPart(id, ctx, () => `id-${++n}`).blocks;
}

const paras = (blocks: readonly DocBlock[]): DocParagraph[] =>
  blocks.filter((b): b is DocParagraph => b.kind === 'paragraph' || b.kind === 'heading');
const texts = (blocks: readonly DocBlock[]): string[] => paras(blocks).map((p) => p.runs.map((r) => r.text).join(''));
const firstRun = (p: DocParagraph): DocRun => p.runs[0] as DocRun;

// -- i) the one form of a date the app writes itself -----------------------------------------------------------------

describe('one form of the dates the app writes itself', () => {
  it('writes the three forms the setting offers', () => {
    expect(formatPaperDate('2026-01-31', 'dmy_dot')).toBe('31.01.2026');
    expect(formatPaperDate('2026-01-31', 'dmy_words')).toBe('31 January 2026');
    expect(formatPaperDate('2026-01-31', 'dmy_slash')).toBe('31/01/2026');
    expect(PAPER_DATE_STYLES).toHaveLength(3);
  });

  it('never rewrites a date that is not a plain stored date', () => {
    expect(formatPaperDate('31.01.2026', 'dmy_words')).toBe('31.01.2026');
    expect(formatPaperDate('on 31 January 2026, at noon', 'dmy_dot')).toBe('on 31 January 2026, at noon');
    expect(formatPaperDate(BLANK_DETAIL, 'dmy_dot')).toBe(BLANK_DETAIL);
    expect(formatPaperDate('2026-13-40', 'dmy_dot')).toBe('2026-13-40');
  });

  it('prints a Hindi word date in the numerals the draft chose', () => {
    expect(formatPaperDate('2030-01-10', 'dmy_words', 'hi')).toBe('10 जनवरी 2030');
    expect(formatPaperDate('2030-01-10', 'dmy_words', 'hi', 'latin')).toBe('10 जनवरी 2030');
    expect(formatPaperDate('2030-01-10', 'dmy_words', 'hi', 'devanagari')).toBe('१० जनवरी २०३०');
    expect(formatPaperDate('2030-01-10', 'dmy_words', 'en', 'devanagari')).toBe('10 January 2030');
  });

  it('keeps the date as it stands when the draft asks for no style', () => {
    expect(formatPaperDate('2026-01-31', undefined)).toBe('2026-01-31');
  });

  it('prints the place and date line of the advocate block in the chosen form', () => {
    const m = matter({ [PAPER_CHOICES_KEY]: { dateStyle: 'dmy_words' } } as Partial<MatterBodyV1>);
    const lines = texts(runPart('advocate_block', m, tpl()));
    expect(lines.some((line) => line.includes('31 January 2026'))).toBe(true);
    expect(lines.some((line) => line.includes('2026-01-31'))).toBe(false);
  });
});

// -- b) the settings, and today's paper as the default --------------------------------------------------------------

describe('the choices kept with the draft', () => {
  it('reads nothing from a draft saved before them', () => {
    expect(paperChoicesOf(matter())).toEqual({});
    expect(wantsBreakBeforeFacts({})).toBe(false);
    expect(wantsLeadInSplit({})).toBe(true);
    expect(paperOrder({})).toEqual(['index', 'memo_of_parties', 'cause_title']);
  });

  it('drops a damaged value on its own and keeps the rest', () => {
    const read = readPaperChoices({ indexPageOne: 'yes', breakBeforeFacts: true, dateStyle: 'dmy_hour',
      order: ['cause_title', 'nonsense', 'cause_title', 'index'] });
    expect(read).toEqual({ breakBeforeFacts: true, order: ['cause_title', 'index'] });
    expect(readPaperChoices('nonsense')).toEqual({});
    expect(readPaperChoices(null)).toEqual({});
  });

  it('counts the index page as page 1 only when asked, and leaves the template alone', () => {
    const t = tpl();
    expect(t.pageNumbers.numberIndexPages).toBe(true);
    expect(paperTemplate(t, { indexPageOne: false }).pageNumbers.numberIndexPages).toBe(false);
    expect(paperTemplate(t, {}).pageNumbers.numberIndexPages).toBe(true);
    expect(t.pageNumbers.numberIndexPages).toBe(true);            // the template given is never changed
  });

  it('puts the three parts in the chosen order and moves nothing else', () => {
    const t = tpl();
    const build = (choices: Record<string, unknown>): CaseDocument => {
      const m = matter({ [PAPER_CHOICES_KEY]: choices } as Partial<MatterBodyV1>);
      let n = 0;
      const part = (id: string, ctx: unknown, newId: () => string) => buildPart(id as StandardPartId,
        ctx as PartContext, newId);
      return buildCaseDocument({
        matter: m, document: 'petition', template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
        title: 'Invented petition', labels: new Map(), values: VALUES, now: NOW, newId: () => `id-${++n}`,
      } as never, {
        refs: (text: string) => ({ text, missingRefs: [], citations: [], damaged: [] }),
        part: part as never, indexPlan: buildIndexPlan,
      } as never);
    };
    const today = build({}).sections.map((s) => s.part ?? s.sectionId);
    expect(today.slice(0, 3)).toEqual(['index', 'memo_of_parties', 'cause_title']);
    const moved = build({ order: ['cause_title', 'index', 'memo_of_parties'] }).sections.map((s) => s.part ?? s.sectionId);
    expect(moved.slice(0, 3)).toEqual(['cause_title', 'index', 'memo_of_parties']);
    expect(moved.slice(3)).toEqual(today.slice(3));
  });

  it('leaves the order alone when no part is named twice over', () => {
    const sections = [{ id: 'a', sectionId: null, part: 'index', startOnNewPage: false, blocks: [] },
      { id: 'b', sectionId: 'facts', part: null, startOnNewPage: false, blocks: [] }]
      .map((s) => ({ ...s, blocks: s.blocks as never }));
    expect(applyPaperOrder(sections, {})).toBe(sections);
  });
});

// -- c) one flag for the bold of the court name, MEMO OF PARTIES, INDEX and FACTS ------------------------------------

describe('one heading style', () => {
  it('reads the one flag the template holds, and the choice of the draft over it', () => {
    const t = tpl();
    expect(headingBoldFlag(t, {})).toBe(false);                 // today: 'heading' is not in the template's bold list
    expect(headingBoldFlag(t, { headingBold: true })).toBe(true);
    expect(headingBoldFlag(paperTemplate(t, { headingBold: true }), {})).toBe(true);
  });

  it('sets the court name, MEMO OF PARTIES, INDEX and FACTS bold together', () => {
    const bold = (t: CourtTemplateV1): boolean[] => {
      const m = matter();
      const cause = paras(runPart('cause_title', m, t)).filter((p) => p.kind === 'paragraph');
      const memo = paras(runPart('memo_of_parties', m, t)).filter((p) => p.kind === 'heading');
      const index = paras(runPart('index', m, t)).filter((p) => p.kind === 'heading');
      return [firstRun(cause[0] as DocParagraph).bold, firstRun(memo[0] as DocParagraph).bold,
        firstRun(index[0] as DocParagraph).bold].concat([headingBoldFlag(t, {})]);
    };
    expect(bold(tpl())).toEqual([false, false, false, false]);
    expect(bold(paperTemplate(tpl(), { headingBold: true }))).toEqual([true, true, true, true]);
  });

  it('gives the FACTs heading the same flag as the other three', () => {
    const on = paperTemplate(tpl(), { headingBold: true });
    const facts = paras(runPart('cause_title', matter(), on))[0] as DocParagraph;
    expect(firstRun(facts).use).toBe('heading');
    const index = paras(runPart('index', matter(), on))[0] as DocParagraph;
    expect(firstRun(index).bold).toBe(firstRun(facts).bold);
  });
});

// -- d) the number line of the cause title ---------------------------------------------------------------------------

describe('the number line of the cause title', () => {
  it('reports that the template holds no words for it, and invents none', () => {
    expect(causeTitleNumberWords(tpl())).toBeNull();            // only {{case_number}}: no wording confirmed anywhere
    const warned = tpl();
    warned.causeTitle = { ...warned.causeTitle, caseNumberLine: 'Writ Petition No. {{case_number}}' };
    expect(causeTitleNumberWords(warned)).toBe('Writ Petition No.');
  });
});

// -- e) Petitioner(s) and Respondent(s) by the number of parties -----------------------------------------------------

describe('the label of a side follows the number of parties', () => {
  it('is singular for one party and plural for more, in either language', () => {
    expect(partyLabel('…Petitioner(s)', 1)).toBe('…Petitioner');
    expect(partyLabel('…Petitioner(s)', 2)).toBe('…Petitioners');
    expect(partyLabel('…Respondent(s)', 3)).toBe('…Respondents');
    expect(partyLabel('…याचिकाकर्ता(गण)', 1)).toBe('…याचिकाकर्ता');
    expect(partyLabel('…याचिकाकर्ता(गण)', 2)).toBe('…याचिकाकर्तागण');
    expect(partyLabel('VERSUS', 2)).toBe('VERSUS');              // a label with no bracket is never touched
  });

  it('keeps the bracketed label the court format prints today when nothing is asked', () => {
    const lines = texts(runPart('memo_of_parties', matter(), tpl()));
    expect(lines).toContain('…Petitioner(s)');
    expect(lines).toContain('…Respondent(s)');
  });

  it('prints the singular side of a writ petition with one petitioner', () => {
    const m = matter({ [PAPER_CHOICES_KEY]: { partyLabelsByCount: true } } as Partial<MatterBodyV1>);
    const lines = texts(runPart('memo_of_parties', m, tpl()));
    expect(lines).toContain('…Petitioner');
    expect(lines).toContain('…Respondent');
    expect(lines).not.toContain('…Petitioners');
  });

  it('prints the plural side when a second petitioner is on the register', () => {
    const m = matter({ [PAPER_CHOICES_KEY]: { partyLabelsByCount: true }, parties: [
      party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('p2', 'petitioner', 2, 'Mirel Tandakar'), party('r1', 'respondent', 1, 'Invented Respondent')] } as Partial<MatterBodyV1>);
    const lines = texts(runPart('memo_of_parties', m, tpl()));
    expect(lines).toContain('…Petitioners');
    expect(lines).toContain('…Respondent');
  });
});

// -- f) the memo of parties prints what was entered ----------------------------------------------------------------

describe('the memo of parties', () => {
  it('prints the address and particulars entered under the party', () => {
    const m = matter({ parties: [
      party('p1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Invented Lane 5', description: 'Invented trader' }),
      party('r1', 'respondent', 1, 'Mirel Tandakar') ] });
    const lines = texts(runPart('memo_of_parties', m, tpl()));
    expect(lines).toContain('Invented Lane 5');
    expect(lines).toContain('Invented trader');
    expect(memoParticularsMissing(m)).toBe(false);
  });

  it('prints nothing about a blank, and says so to the app', () => {
    const m = matter();
    const lines = texts(runPart('memo_of_parties', m, tpl()));
    expect(lines).toEqual(['MEMO OF PARTIES', '1. Zorvan Quillfeather', '…Petitioner(s)', 'VERSUS',
      '1. Mirel Tandakar', '…Respondent(s)']);
    expect(memoParticularsMissing(m)).toBe(true);
    expect(lines.join(' ')).not.toMatch(/not (entered|given)|no particulars/i);
  });

  it('reads a party name of only invisible marks as no named party', () => {
    const parties = [party('p1', 'petitioner', 1, '\u200B')];
    expect(memoParticularsMissing(matter({ parties, paperLayout: 2 }))).toBe(false);
    // A draft from before the new paper layout keeps the note it always had.
    expect(memoParticularsMissing(matter({ parties }))).toBe(true);
  });
});

// -- g) the opening words are a lead-in line above paragraph 1 ------------------------------------------------------

describe('the opening words of the pleading', () => {
  it('splits the line off and leaves the rest for paragraph 1', () => {
    expect(splitLeadIn('The petitioner most respectfully showeth that the order was passed on 2 May.')).toEqual({
      lead: 'The petitioner most respectfully showeth that', rest: 'the order was passed on 2 May.' });
    // Only the petitioner's own opening words are the lead-in: any other sentence is a paragraph as stored.
    expect(splitLeadIn('the respondents most respectfully showeth that a notice came.')).toBeNull();
  });

  it('splits nothing that is not the opening, and nothing with no paragraph after it', () => {
    expect(splitLeadIn('Invented fact one.')).toBeNull();
    expect(splitLeadIn('The petitioner most respectfully showeth that')).toBeNull();
    expect(splitLeadIn('The petitioner states that the order came.')).toBeNull();
  });

  it('prints the lead-in above paragraph 1, unnumbered, without changing the stored text', () => {
    const drafted: SectionDraft = { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [
        { id: 'f1', text: 'The petitioner most respectfully showeth that the notice came on 2 May.', factIds: [], basis: null },
        { id: 'f2', text: 'Invented fact two.', factIds: [], basis: null }] }] };
    const m = matter({ sections: { facts: drafted } });
    expect(m.sections.facts?.revisions[0]?.paragraphs[0]?.text)
      .toBe('The petitioner most respectfully showeth that the notice came on 2 May.');   // stored text is untouched
    let n = 0;
    const doc = buildCaseDocument({
      matter: m, document: 'petition', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
      title: 'Invented petition', labels: new Map([['f1', '1'], ['f2', '2']]), values: VALUES, now: NOW,
      newId: () => `id-${++n}`,
    } as never, {
      refs: (text: string) => ({ text, missingRefs: [], citations: [], damaged: [] }),
      part: ((id: StandardPartId, ctx: PartContext, newId: () => string) =>
        buildPart(id, ctx, newId)) as never,
      indexPlan: buildIndexPlan,
    } as never);
    const facts = doc.sections.find((s) => s.sectionId === 'facts');
    const printed = paras(facts?.blocks ?? []).filter((p) => p.kind === 'paragraph');
    expect(firstRun(printed[0] as DocParagraph).text).toBe('The petitioner most respectfully showeth that');
    expect(printed[0]?.label).toBeNull();
    expect(printed[0]?.keepWithNext).toBe(true);
    expect(firstRun(printed[1] as DocParagraph).text).toBe('the notice came on 2 May.');
    expect(printed[1]?.label).toBe('1.');
    expect(firstRun(printed[2] as DocParagraph).text).toBe('Invented fact two.');
  });

  it('prints the paragraph as stored when the draft asks for no split', () => {
    const drafted: SectionDraft = { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [
        { id: 'f1', text: 'The petitioner most respectfully showeth that the notice came on 2 May.', factIds: [], basis: null }] }] };
    let n = 0;
    const m = matter({ sections: { facts: drafted }, [PAPER_CHOICES_KEY]: { leadInSplit: false } } as Partial<MatterBodyV1>);
    const doc = buildCaseDocument({
      matter: m, document: 'petition', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
      title: 'Invented petition', labels: new Map([['f1', '1']]), values: VALUES, now: NOW, newId: () => `id-${++n}`,
    } as never, {
      refs: (text: string) => ({ text, missingRefs: [], citations: [], damaged: [] }),
      part: ((id: StandardPartId, ctx: PartContext, newId: () => string) => buildPart(id, ctx, newId)) as never,
      indexPlan: buildIndexPlan,
    } as never);
    const facts = doc.sections.find((s) => s.sectionId === 'facts');
    const printed = paras(facts?.blocks ?? []).filter((p) => p.kind === 'paragraph');
    expect(printed).toHaveLength(1);
    expect(firstRun(printed[0] as DocParagraph).text)
      .toBe('The petitioner most respectfully showeth that the notice came on 2 May.');
  });
});

// -- a) the Annexure column, when no row has one -------------------------------------------------------------------

describe('the index of the finished paper', () => {
  const build = (m: MatterBodyV1): CaseDocument => {
    let n = 0;
    return buildCaseDocument({
      matter: m, document: 'petition', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
      title: 'Invented petition', labels: new Map(), values: VALUES, now: NOW, newId: () => `id-${++n}`,
    } as never, {
      refs: (text: string) => ({ text, missingRefs: [], citations: [], damaged: [] }),
      part: ((id: StandardPartId, ctx: PartContext, newId: () => string) => buildPart(id, ctx, newId)) as never,
      indexPlan: buildIndexPlan,
    } as never);
  };
  const indexTable = (doc: CaseDocument): DocTable | null => {
    const index = doc.sections.find((s) => s.part === 'index');
    return (index?.blocks.find((b): b is DocTable => b.kind === 'table') ?? null);
  };

  it('leaves the Annexure column out when no row has one, and fills the width', () => {
    const table = indexTable(build(matter()));
    expect(table?.columns.map((c) => c.label)).toEqual(['Sl. No.', 'Particulars', 'Page No.']);
    const sum = (table?.columns ?? []).reduce((total, c) => total + c.widthPct, 0);
    expect(sum).toBe(100);
  });

  it('keeps the Annexure column when a row carries a label', () => {
    const m = matter({ annexures: [{ id: 'a1', label: 'A-1', description: 'Invented order', date: null,
      attached: true, scanned: false }] });
    const table = indexTable(build(m));
    expect(table?.columns.map((c) => c.label)).toEqual(['Sl. No.', 'Particulars', 'Annexure', 'Page No.']);
  });

  it('lists the memo of parties, which the file prints a name over', () => {
    const table = indexTable(build(matter()));
    const names = (table?.rows ?? []).map((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : '')));
    expect(names.map((row) => row[1])).toContain('MEMO OF PARTIES');
  });
});

// -- b) a page break before FACTS -----------------------------------------------------------------------------------

describe('a page break before FACTS', () => {
  const build = (choices: Record<string, unknown>): CaseDocument => {
    const drafted: SectionDraft = { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'f1', text: 'Invented fact one.', factIds: [], basis: null }] }] };
    let n = 0;
    const m = matter({ sections: { facts: drafted }, [PAPER_CHOICES_KEY]: choices } as Partial<MatterBodyV1>);
    return buildCaseDocument({
      matter: m, document: 'petition', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
      title: 'Invented petition', labels: new Map([['f1', '1']]), values: VALUES, now: NOW, newId: () => `id-${++n}`,
    } as never, {
      refs: (text: string) => ({ text, missingRefs: [], citations: [], damaged: [] }),
      part: ((id: StandardPartId, ctx: PartContext, newId: () => string) => buildPart(id, ctx, newId)) as never,
      indexPlan: buildIndexPlan,
    } as never);
  };
  const startOf = (doc: CaseDocument, key: string): boolean | undefined =>
    doc.sections.find((s) => (s.part ?? s.sectionId) === key)?.startOnNewPage;

  it('runs the facts on after the cause title as the paper does today', () => {
    expect(startOf(build({}), 'facts')).toBe(false);
  });

  it('starts them on a new page when the draft asks for it', () => {
    expect(startOf(build({ breakBeforeFacts: true }), 'facts')).toBe(true);
  });
});

describe('the numerals of a date in a Hindi draft', () => {
  it('follow the draft in the dotted and the slashed form too', () => {
    expect(formatPaperDate('2030-01-09', 'dmy_dot', 'hi', 'devanagari')).toBe('०९.०१.२०३०');
    expect(formatPaperDate('2030-01-09', 'dmy_slash', 'hi', 'devanagari')).toBe('०९/०१/२०३०');
    expect(formatPaperDate('2030-01-09', 'dmy_dot', 'hi', 'latin')).toBe('09.01.2030');
    expect(formatPaperDate('2030-01-09', 'dmy_dot', 'en', 'devanagari')).toBe('09.01.2030');
  });
});
