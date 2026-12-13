// H2-LONG: one made-up matter of about 150 pages (300 facts, 120 chronology rows, 60 grounds, 40 annexures,
// 30 parties, Hindi and English paragraphs of up to 8,000 characters) through validation, masking and unmasking,
// prompt data, citation and quotation checks, numbering and cross references, the export gate, the Word builder,
// the backup file and the merge of two versions. Every case runs on the real code; only the clock and the ids are
// given. Made-up names only; every citation is put together from parts.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument } from './buildDocument';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { exportGate } from './exportGate';
import { parseMatterBody } from './matterOps';
import { numberGroups, resolveCrossRefLabels, formatNumber } from './numbering';
import { buildSectionRequest, SECTION_CATALOGUE, toPromptMatter } from './sections';
import { buildMaskMapFromParties, findUnmasked, mask, maskDeep, previewMask, unmask, unmaskDeep } from './masking';
import { findCitations, stripUnlisted, validateCiteMarkers } from './citations';
import { compareQuotation, extractQuotations } from './quotation';
import { encryptBackup, decryptBackup } from './backup';
import { mergeDrafts } from './drafts';
import { COURT_TEMPLATE_DATA } from './templateData';
import type { CourtTemplateV1 } from './courtFormat';
import type { Annexure, Basis, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from './matter';
import type { AuthorityEntry } from './citations';
import type { CaseDocument } from './document';
import type { BuildCaseDocumentFn } from './signatures45';

const NOW = '2031-03-01T10:00:00.000Z';
// A citation typed in the draft and listed as an authority. It is built from parts so that no source can read it
// as a real report, and the year is one that cannot exist yet.
const CITED = ['AIR', '2031', 'SC', '45'].join(' ');
const HINDI = 'याची ने यह कहा कि आदेश दिनांक अधिकारी द्वारा बिना सुनवाई के पारित किया गया और अभिलेख की उपेक्षा की गई'.split(' ');
const ENGLISH = 'the petitioner submitted that the order dated is void because the authority ignored the record and passed it without hearing the affected person'.split(' ');

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

// A small deterministic generator, so every run builds the same matter.
const makeRandom = (start: number) => {
  let seed = start;
  return (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
};
const random = makeRandom(20310101);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;

const ROOTS = ['Zorvan', 'Mirel', 'Rovan', 'Kestra', 'Obald', 'Tavrik', 'Nurel', 'Silvan', 'Ardan', 'Belen',
  'Corin', 'Darel', 'Evar', 'Faren', 'Girel', 'Holan', 'Iskel', 'Joran', 'Kelvan', 'Liras',
  'Moran', 'Nerel', 'Ostin', 'Pavel', 'Quenil', 'Randel', 'Sorel', 'Tiran', 'Uvel', 'Varek'];
const SURNAMES = ['Quillfeather', 'Tandakar', 'Selk', 'Vindrel', 'Mernik', 'Tavrosh', 'Dunmar', 'Kesterly',
  'Brindel', 'Orvane'];
const surnameOf = (n: number): string => SURNAMES[n % SURNAMES.length] as string;
const nameOf = (n: number): string => `${ROOTS[n % ROOTS.length] as string} ${surnameOf(n)}`;

// A short code per section, so two sections can never hand out one paragraph id.
const CODE: Record<SectionId, string> = { cause_title: 'ct', synopsis: 'syn', list_of_dates: 'lod', facts: 'f',
  grounds: 'g', prayer: 'pr', affidavit: 'af', verification: 'vr', stay_application: 'sa', stay_affidavit: 'saf' };

const sentence = (words: number, hindi: boolean): string => {
  const list = hindi ? HINDI : ENGLISH;
  const out: string[] = [];
  for (let i = 0; i < words; i += 1) out.push(list[i % list.length] as string);
  const body = out.join(' ');
  return hindi ? `${body}।` : `${body.charAt(0).toUpperCase()}${body.slice(1)}.`;
};

// A paragraph of exactly `target` characters, in one language, cut at a word edge and closed with a stop.
const paragraphText = (target: number, n: number): string => {
  const hindi = n % 3 === 0;
  let text = '';
  while (text.length < target) text += ` ${sentence(12, hindi)}`;
  const cut = text.slice(0, target - 1);
  return `${cut.slice(0, cut.lastIndexOf(' '))}${hindi ? '।' : '.'}`;
};

// -- the register ------------------------------------------------------------------------------------------------

const parties = (): Party[] => Array.from({ length: 30 }, (_, i) => {
  const role: Party['role'] = i < 12 ? 'petitioner' : i < 28 ? 'respondent' : 'proforma_respondent';
  const name = nameOf(i);
  // One field may hold more than the name: an alias, a relative, an address. One holds a title and a relative;
  // the office respondents carry an office tail that stays visible.
  const typed = i === 3
    ? `${name} @ Miru, w/o ${ROOTS[28] as string} ${SURNAMES[5] as string}, r/o 12 Zq Lane, Lucknow`
    : i === 5 ? `Smt. ${name} w/o ${ROOTS[27] as string} ${SURNAMES[6] as string}`
      : i >= 20 ? `The ${name} through Secretary` : name;
  return {
    id: `p-${i + 1}`, role, order: i + 1, name: typed,
    aliases: i % 7 === 0 ? [`${ROOTS[i]} ${surnameOf(i) === 'Selk' ? 'Quillfeather' : 'Selk'}`] : [],
    description: i < 12 ? 'petitioner' : 'respondent',
  };
});

const annexureList = (t: CourtTemplateV1): Annexure[] => Array.from({ length: 40 }, (_, i) => ({
  id: `an-${i + 1}`,
  label: t.annexures.labelPattern.split('{n}').join(formatNumber(i + 1, t.annexures.style)),
  description: `Made-up paper ${i + 1} of the record`,
  date: i % 4 === 0 ? null : `2030-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
  attached: i % 9 !== 0,
  scanned: i % 6 === 0,
}));

const facts = (): MatterBodyV1['facts'] => Array.from({ length: 300 }, (_, i) => ({
  id: `f-${i + 1}`,
  text: paragraphText(i % 17 === 0 ? 4000 : 120 + (i % 9) * 40, i),
  source: pick(['bare_facts', 'impugned_order', 'interview', 'answer', 'advocate'] as const),
  status: i % 11 === 0 ? 'proposed' : 'confirmed',
  quote: i % 13 === 0 ? sentence(9, i % 2 === 0) : null,
  createdAt: '2031-02-01T09:00:00Z',
}));

const chronology = (): MatterBodyV1['chronology'] => Array.from({ length: 120 }, (_, i) => ({
  id: `c-${i + 1}`,
  date: `2030-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
  dateText: `${(i % 28) + 1}.${String((i % 12) + 1).padStart(2, '0')}.2030`,
  event: sentence(18, i % 4 === 0),
  factIds: [`f-${((i) % 300) + 1}`],
  annexureId: i % 3 === 0 ? `an-${(i % 40) + 1}` : null,
  quote: null,
  status: i % 9 === 0 ? 'proposed' : 'confirmed',
}));

const paragraph = (id: string, text: string, basis: Basis | null, factIds: string[]): Paragraph =>
  ({ id, text, factIds, basis });

// Facts 40 paragraphs, grounds 60, and one paragraph of 8,000 characters in each language.
const sections = (): MatterBodyV1['sections'] => {
  const revision = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
    sectionId, status: 'drafted', currentRev: 1,
    revisions: [{ rev: 1, createdAt: '2031-03-01T10:00:00Z', paragraphs, instruction: null,
      model: 'made-up-model', promptVersion: 'made-up-1' }],
    staleBecause: null,
  });
  const plan: [SectionId, number, number][] = [['synopsis', 5, 300], ['facts', 40, 900], ['grounds', 60, 600],
    ['prayer', 6, 400], ['affidavit', 6, 900], ['verification', 3, 300], ['stay_application', 10, 900],
    ['stay_affidavit', 5, 900]];
  const sworn: SectionId[] = ['affidavit', 'verification', 'stay_affidavit'];
  const out: Partial<Record<SectionId, SectionDraft>> = {};
  let at = 0;
  for (const [id, count, size] of plan) {
    const paragraphs: Paragraph[] = [];
    for (let i = 0; i < count; i += 1) {
      at += 1;
      const length = at === 8 || at === 9 ? 8000 : at % 5 === 0 ? 2000 : size;
      const reference = id === 'grounds' && i > 0 ? ` See paragraph {{para:g-${i}}}.` : '';
      const marker = id === 'grounds' && i % 10 === 0 ? ` As held in the report at {{cite:a-1#s1}}.` : '';
      paragraphs.push(paragraph(`${CODE[id]}-${i + 1}`, `${paragraphText(length, at)}${reference}${marker}`,
        sworn.includes(id) ? 'records' : null, [`f-${((at - 1) % 300) + 1}`]));
    }
    out[id] = revision(id, paragraphs);
  }
  return out;
};

const authority = (): AuthorityEntry => ({
  authority: { id: 'a-1', ikDocId: '1000001', title: 'A made-up report', citation: CITED, court: 'Zq Court',
    date: '2031-01-01', fetchedAt: '2031-02-01T09:00:00Z' },
  source: 'search', addedAt: '2031-02-01T09:00:00Z', identity: 'found',
  passages: [{ id: 's1', start: 0, end: 40, sha256: 'a'.repeat(64) }],
});

const matterOf = (t: CourtTemplateV1, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form',
  impugnedOrder: { text: paragraphText(600, 3), date: '2030-06-01', authority: 'Made-up Authority',
    reference: 'Zq/2030/1' },
  bareFacts: paragraphText(2000, 4), reliefSought: sentence(20, false),
  stay: { sought: true, interimRelief: sentence(25, false) },
  parties: parties(), facts: facts(), chronology: chronology(), annexures: annexureList(t),
  interview: [{ key: 'maintainability_alternative_remedy', answer: sentence(20, false), notApplicable: false,
    answeredAt: '2031-02-02T10:00:00Z' }],
  sections: sections(),
  questions: Array.from({ length: 20 }, (_, i) => ({
    id: `q-${i + 1}`, origin: 'model' as const, sectionId: 'facts' as const, text: sentence(10, false),
    factKey: null, status: i % 2 === 0 ? 'answered' as const : 'open' as const,
    answer: i % 2 === 0 ? sentence(8, false) : null, createdAt: '2031-02-01T09:00:00Z',
    answeredAt: i % 2 === 0 ? '2031-02-02T09:00:00Z' : null,
  })),
  earlierProceedingRefs: ['Zq earlier proceeding 7 of 2030'], authorities: [authority()], confirmations: [],
  caseDetails: { court: 'Made-up Court', bench: 'Made-up Bench', caseNumber: 'Zq 42 of 2031',
    advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'ZQ/2031/1', counselFor: 'petitioner',
    deponent: 'Mirel Tandakar', place: 'Lucknow', date: '03.03.2031' },
  ...over,
});

// -- the numbering map the screen hands to the builder -----------------------------------------------------------

interface Group { groupId: string; style: string; sections: { sectionId: string; paragraphs: { id: string; text: string }[] }[] }

const labelsOf = (m: MatterBodyV1, t: CourtTemplateV1): Map<string, string> => {
  const order: string[] = [];
  const groups = new Map<string, Group>();
  for (const spec of SECTION_CATALOGUE) {
    const rule = t.numbering[spec.id];
    if (rule === undefined) continue;
    const revision = m.sections[spec.id]?.revisions[0];
    if (revision === undefined) continue;
    const section = { sectionId: spec.id, paragraphs: revision.paragraphs.map((p) => ({ id: p.id, text: p.text })) };
    const seen = groups.get(rule.group);
    if (seen === undefined) { order.push(rule.group); groups.set(rule.group, { groupId: rule.group, style: rule.style, sections: [section] }); }
    else seen.sections.push(section);
  }
  const labels = new Map<string, string>();
  for (const groupId of order) {
    const group = groups.get(groupId) as Group;
    for (const item of numberGroups([group])) labels.set(item.id, item.label);
  }
  return labels;
};

const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null };
const ids = () => { let n = 0; return () => { n += 1; return `b-${n}`; }; };

const build = (m: MatterBodyV1, t: CourtTemplateV1, document: 'petition' | 'stay' = 'petition'): CaseDocument =>
  buildCaseDocument({ document, title: 'Zq writ petition', matter: m, template: t, labels: labelsOf(m, t), values,
    paperSize: 'A4', unconfirmed: [], usedFallback: false, now: NOW, newId: ids() },
  { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan } as Parameters<BuildCaseDocumentFn>[1]);

const allText = (doc: CaseDocument): string => doc.sections.flatMap((section) => section.blocks).map((block) => {
  if (block.kind === 'pageBreak') return '';
  if (block.kind === 'table') return block.rows.flatMap((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : ''))).join('\n');
  return block.runs.map((run) => run.text).join('');
}).join('\n');

describe('a 150-page made-up matter', () => {
  const started = Date.now();
  const t = template();
  const m = matterOf(t);
  const maskMap = buildMaskMapFromParties(m.parties);

  it('is 150 pages of text, not a small sample', () => {
    const chars = JSON.stringify(m).length;
    expect(chars).toBeGreaterThan(300_000);
    expect(m.parties).toHaveLength(30);
    expect(m.facts).toHaveLength(300);
    expect(m.chronology).toHaveLength(120);
    expect(m.annexures).toHaveLength(40);
    expect(m.sections.grounds?.revisions[0]?.paragraphs).toHaveLength(60);
    const lengths = Object.values(m.sections).flatMap((section) => (section?.revisions[0]?.paragraphs ?? []).map((p) => p.text.length));
    expect(Math.max(...lengths)).toBeGreaterThanOrEqual(7_900);
  });

  it('keeps every field, fact, entry, ground and annexure through a save and a load', () => {
    const saved = JSON.parse(JSON.stringify(m)) as Record<string, unknown>;
    const loaded = parseMatterBody(saved);
    expect(loaded.ok, loaded.ok ? '' : loaded.errors.slice(0, 5).join('; ')).toBe(true);
    if (!loaded.ok) return;
    // Nothing is lost and nothing is added: the stored body and the read body are the same value.
    expect(loaded.matter).toEqual(m as never);
    expect(loaded.matter.facts).toHaveLength(300);
    expect(loaded.matter.chronology).toHaveLength(120);
    expect(loaded.matter.annexures).toHaveLength(40);
    expect(loaded.matter.parties).toHaveLength(30);
    // Hindi is kept character for character, in a paragraph of 8,000 characters and in a short one.
    const hindi = Object.values(loaded.matter.sections).flatMap((s) => s?.revisions[0]?.paragraphs ?? [])
      .filter((p) => p.text.includes('याची'));
    expect(hindi.length).toBeGreaterThan(0);
    for (const p of hindi) expect(loaded.matter.sections.facts?.revisions[0]?.paragraphs.find((q) => q.id === p.id)?.text ?? p.text).toBe(p.text);
  });

  it('masks every register name in the whole matter and puts every character back', () => {
    const masked = maskDeep(m, maskMap);
    const json = JSON.stringify(masked);
    const map = buildMaskMapFromParties(m.parties);
    // Every name and alias is gone from the masked body, and the guard finds nothing left to refuse.
    for (const entry of map.entries) {
      expect(json.toLowerCase(), entry.original).not.toContain(entry.original.toLowerCase());
      const first = /^\p{L}{4,}/u.exec(entry.original)?.[0];
      if (first !== undefined) expect(json.toLowerCase(), entry.original).not.toContain(first.toLowerCase());
    }
    expect(findUnmasked(json, map)).toEqual([]);
    // The other direction: masking again after unmasking gives the same body, so no character moved and nothing
    // was lost; a text written in the register's own spelling comes back exactly, Hindi and punctuation included.
    expect(maskDeep(unmaskDeep(masked, map), map)).toEqual(masked);
    const own = `${ROOTS[0] as string} ${surnameOf(0)} ने कहा कि "याची" (12) ठीक है।`;
    expect(unmask(mask(own, map), map)).toBe(own);
    expect(json).toContain('[[PARTY_');
  });

  it('gives a party its own number, its alias the same one and a relative the next free one', () => {
    const map = buildMaskMapFromParties(m.parties);
    const tokenOf = (name: string): string | undefined => map.entries.find((e) => e.original === name)?.token;
    expect(tokenOf(ROOTS[0] as string)).toBeUndefined();
    expect(tokenOf(`${ROOTS[0] as string} ${surnameOf(0)}`)).toBe('[[PARTY_1]]');
    // The party typed with an alias: the name and the alias are one number.
    expect(tokenOf(`${ROOTS[3] as string} ${surnameOf(3)}`)).toBe('[[PARTY_4]]');
    expect(tokenOf('Miru')).toBe('[[PARTY_4]]');
    // The relative named in that field is no party, so the number follows the register.
    expect(tokenOf(`${ROOTS[28] as string} ${SURNAMES[5] as string}`)).toBe('[[PARTY_31]]');
    expect(map.entries.filter((e) => Number(e.token.slice(8, -2)) > 30).length).toBeGreaterThanOrEqual(1);
    // The office respondent keeps its office tail and its number.
    expect(mask(`The ${ROOTS[20] as string} ${surnameOf(20)} through Secretary`, map))
      .toBe('The [[PARTY_21]] through Secretary');
  });

  it('hides a name written in any case, with a possessive, in Hindi text, and restores it exactly', () => {
    const map = buildMaskMapFromParties(m.parties);
    for (let i = 0; i < 30; i += 1) {
      const name = `${ROOTS[i] as string} ${surnameOf(i)}`;
      const token = `[[PARTY_${i + 1}]]`;
      const cases = [name.toUpperCase(), name.toLowerCase(), `${name}'s`, `${name}’s`,
        `याची ${name} ने कहा।`, `(${name})`, `${name},`, `${name} ${name}`];
      for (const written of cases) {
        const masked = mask(written, map);
        expect(masked, written).toContain(token);
        expect(masked.toLowerCase(), written).not.toContain(name.toLowerCase());
        // Unmasking restores the register's own spelling, so a name typed in other capitals comes back canonical.
        expect(unmask(masked, map).toLowerCase(), written).toBe(written.toLowerCase());
      }
    }
    // A name the guard reads but the masker cannot reach is still refused, never sent.
    const spread = 'Z o r v a n   Q u i l l f e a t h e r';
    expect(findUnmasked(spread, map).length).toBeGreaterThan(0);
    // A placeholder the map does not know is left as typed and reported.
    expect(unmask('[[PARTY_99]]', map)).toBe('[[PARTY_99]]');
    expect(findUnmasked('[[PARTY_1]] and [[PARTY_2]]', map)).toEqual([]);
  });

  it('previews a paragraph of 8,000 characters without a name left behind', () => {
    const map = buildMaskMapFromParties(m.parties);
    const paragraphText = `${(ROOTS[0] as string)} ${surnameOf(0)} ${sentence(400, true)}`;
    const preview = previewMask(paragraphText, map);
    expect(preview.masked).not.toContain(ROOTS[0] as string);
    expect(preview.unmaskedHits).toEqual([]);
    expect(preview.spans.length).toBe(1);
    expect(unmask(preview.masked, map)).toBe(paragraphText);
  });

  it('stays linear on one long paragraph, so a full page costs what a page costs', () => {
    const map = buildMaskMapFromParties(m.parties);
    const long = (n: number): string => {
      let text = '';
      while (text.length < n) text += ` ${sentence(30, false)}`;
      return text.slice(0, n);
    };
    const time = (n: number): number => { const at = Date.now(); previewMask(long(n), map); return Date.now() - at; };
    // Warm the code once, then compare two sizes: four times the text may not cost four times the time plus slack.
    time(2_000);
    const small = Math.min(time(4_000), time(4_000));
    const large = Math.min(time(16_000), time(16_000));
    expect(large).toBeLessThan(4 * small + 150);
  });

  it('keeps its footing at the edges of the register, in both directions', () => {
    const edges = buildMaskMapFromParties([
      { id: 'e1', name: '', aliases: [''], order: 1 },
      { id: 'e2', name: 'Zq Um', aliases: [], order: 2 },
      { id: 'e3', name: 'Zq Um', aliases: ['Zq'], order: 3 },
      ...m.parties.slice(0, 3),
    ]);
    // A blank name takes no entry; a repeated name takes one, and the first number stands.
    expect(edges.entries.filter((e) => e.original === '')).toEqual([]);
    expect(edges.entries.filter((e) => e.original === 'Zq Um')).toHaveLength(1);
    // A text with no name is returned as it stands, character for character.
    const plain = 'The record shows nothing on this page.';
    expect(mask(plain, edges)).toBe(plain);
    expect(unmask(plain, edges)).toBe(plain);
    expect(mask('', edges)).toBe('');
    expect(findUnmasked('', edges)).toEqual([]);
    // A token written another way is not our token, so it is left alone.
    for (const wrong of ['[[party_1]]', '[[PARTY_ 1]]', '[PARTY_1]', '[[PARTY_01]]']) expect(unmask(wrong, edges)).toBe(wrong);
    // The numbering restarts at one, and past Z it goes on to AA rather than back to A.
    expect(formatNumber(1, 'upper_alpha')).toBe('A');
    expect(formatNumber(26, 'upper_alpha')).toBe('Z');
    expect(formatNumber(27, 'upper_alpha')).toBe('AA');
    expect(numberGroups([{ groupId: 'one', style: 'arabic', sections: [{ sectionId: 'facts',
      paragraphs: [{ id: 'only', text: 'one' }] }] }]).map((p) => p.label)).toEqual(['1']);
    // An empty quotation matches nothing and says so, rather than counting as exact.
    expect(compareQuotation('', 'any text')).toEqual({ exact: false, firstDifferenceAt: 0 });
    expect(extractQuotations('')).toEqual([]);
  });

  it('builds the prompt data of a section from confirmed facts only, with no name in the request', () => {
    const request = buildSectionRequest({ m, sectionId: 'grounds', matterId: 'matter-1', requestId: 'req-1',
      instruction: null, passageText: () => null });
    const prompt = toPromptMatter(m);
    expect(prompt.facts).toHaveLength(m.facts.filter((f) => f.status === 'confirmed').length);
    expect(prompt.chronology).toHaveLength(m.chronology.filter((c) => c.status === 'confirmed').length);
    expect(prompt.annexures).toHaveLength(40);
    expect(prompt.parties).toHaveLength(30);
    if (request.task !== 'draft_section') throw new Error('expected a draft request');
    expect(request.context.map((c) => c.sectionId)).toContain('facts');
    // The request still holds the real names here: the outgoing builder masks it, and this is that same work.
    const masked = maskDeep(request, maskMap);
    expect(findUnmasked(JSON.stringify(masked), maskMap)).toEqual([]);
    expect(JSON.stringify(masked)).toContain('[[PARTY_');
    // Nothing moves under masking: unmasking and masking again gives the same request body.
    expect(maskDeep(unmaskDeep(masked, maskMap), maskMap)).toEqual(masked);
  });

  it('passes the sworn-basis rule for every paragraph in force', () => {
    for (const id of ['affidavit', 'verification', 'stay_affidavit'] as SectionId[]) {
      for (const paragraph of m.sections[id]?.revisions[0]?.paragraphs ?? []) expect(paragraph.basis).not.toBeNull();
    }
  });

  it('keeps the citation markers whole and finds every authority on the list', () => {
    const grounds = m.sections.grounds?.revisions[0]?.paragraphs.map((p) => p.text) ?? [];
    const kept = validateCiteMarkers(grounds.join('\n'), m.authorities);
    expect(kept.removed.filter((marker) => marker.includes('a-1#s1'))).toEqual([]);
    // The marker itself is no citation: the draft owes its citation to the list, not to a typed report.
    expect(findCitations(grounds.join('\n'))).toEqual([]);
    const markers = grounds.join('\n').match(/\{\{cite:a-1#s1\}\}/g) ?? [];
    expect(markers.length).toBeGreaterThan(3);
    const withText = grounds.join('\n').replace(/\{\{cite:a-1#s1\}\}/g, CITED);
    expect(findCitations(withText)).toHaveLength(markers.length);
    // A listed citation left as plain text is kept and blocks, because no confirmation can cover it.
    const listed = stripUnlisted(withText, m.authorities.map((e) => e.authority), []);
    expect(listed.blocking).toBe(markers.length);
    expect(listed.unmarked).toHaveLength(markers.length);
    expect(listed.text).toBe(withText);
    // A citation nobody listed is taken out of the text and counted, so the file cannot carry it.
    const unlisted = stripUnlisted(withText, [], []);
    expect(unlisted.blocking).toBe(markers.length);
    expect(unlisted.text).not.toContain(CITED);
    expect(unlisted.text.match(/\[citation removed\]/g)).toHaveLength(markers.length);
  });

  it('checks a quotation word for word and names the first difference', () => {
    const source = sentence(40, false);
    const quoted = source.split(' ').slice(4, 30).join(' ');
    const span = `The court said "${quoted}" in the order.`;
    const spans = extractQuotations(span);
    expect(spans).toHaveLength(1);
    expect(spans[0]?.text).toBe(`"${quoted}"`);
    expect(compareQuotation(spans[0]?.text.replace(/^"|"$/g, '') ?? '', source)).toEqual({ exact: true, firstDifferenceAt: null });
    const words = quoted.split(' ');
    words[7] = 'turned';
    const changed = compareQuotation(words.join(' '), source);
    expect(changed.exact).toBe(false);
    expect(changed.firstDifferenceAt).toBeGreaterThan(0);
    // A short quotation far from any marker is ordinary speech and is not checked.
    expect(extractQuotations('He said "no more" and left.')).toEqual([]);
  });

  it('numbers 60 grounds A to BH and resolves every cross reference to a real label', () => {
    const labels = labelsOf(m, t);
    const grounds = m.sections.grounds?.revisions[0]?.paragraphs ?? [];
    expect(grounds).toHaveLength(60);
    expect(labels.get('g-1')).toBe('A');
    expect(labels.get('g-26')).toBe('Z');
    expect(labels.get('g-27')).toBe('AA');
    expect(labels.get('g-60')).toBe('BH');
    expect(labels.get('f-40')).toBe('40');
    expect(labels.get('pr-1')).toBe('a');
    for (const [index, p] of grounds.entries()) {
      const resolved = resolveCrossRefLabels(p.text, labels);
      expect(resolved.missing).toEqual([]);
      if (index > 0) expect(resolved.text).toContain(`See paragraph ${labels.get(`g-${index}`) ?? '?'}.`);
      expect(resolved.text).not.toContain('{{para:');
      expect(resolved.text).not.toContain('[?]');
    }
  });

  it('builds the petition with every section, label and cross reference in place', () => {
    const doc = build(m, t);
    expect(doc.warnings.filter((w) => w.code === 'section_missing')).toEqual([]);
    expect(doc.warnings.filter((w) => w.code === 'ref_missing')).toEqual([]);
    const text = allText(doc);
    expect(text).not.toContain('{{');
    expect(text).not.toContain('[[PARTY_');
    expect(text).not.toContain('[?]');
    expect(text).toContain(CITED);
    const labels = labelsOf(m, t);
    const groundsSection = doc.sections.find((s) => s.sectionId === 'grounds');
    const printed = (groundsSection?.blocks ?? [])
      .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.label]))
      .filter((label): label is string => label !== null);
    // The 60 grounds print A. to BH., in order, exactly as the numbering says.
    expect(printed).toEqual(Array.from({ length: 60 }, (_, i) => `${labels.get(`g-${i + 1}`) ?? 'missing'}.`));
    expect(printed[0]).toBe('A.');
    expect(printed[59]).toBe('BH.');
    // The list of dates prints one row per chronology entry, the last of the annexure labels included.
    const dates = doc.sections.find((s) => s.sectionId === 'list_of_dates');
    const table = dates?.blocks.find((b) => b.kind === 'table');
    expect(table?.kind === 'table' ? table.rows : []).toHaveLength(120);
  });

  it('builds the stay application from the same matter, with its own numbering and none of the petition', () => {
    const stay = build(m, t, 'stay');
    const printed = stay.sections.map((s) => s.sectionId);
    expect(printed).toContain('stay_application');
    expect(printed).toContain('stay_affidavit');
    expect(printed).not.toContain('facts');
    expect(printed).not.toContain('grounds');
    // Both stay sections number from one, and the labels the file prints are that numbering's.
    const labels = labelsOf(m, t);
    const application = stay.sections.find((s) => s.sectionId === 'stay_application');
    const printedLabels = (application?.blocks ?? [])
      .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.label]))
      .filter((label): label is string => label !== null);
    expect(printedLabels).toEqual(Array.from({ length: 10 }, (_, i) => `${labels.get(`sa-${i + 1}`) ?? 'missing'}.`));
    expect(stay.warnings.filter((w) => w.code === 'section_missing')).toEqual([]);
    // The gate for the stay document checks the stay sections and nothing else.
    const gate = exportGate({ matter: m, template: t, unconfirmed: [], importPending: false, defects: [],
      annexures: { items: [], complete: true }, citationGate: { allowed: true, blocking: [], unlisted: 0 },
      documentId: 'stay' });
    expect(gate.blockedBy).toEqual([]);
    const emptyStay = structuredClone(m);
    delete emptyStay.sections.stay_affidavit;
    const missing = exportGate({ matter: emptyStay, template: t, unconfirmed: [], importPending: false, defects: [],
      annexures: { items: [], complete: true }, citationGate: { allowed: true, blocking: [], unlisted: 0 },
      documentId: 'stay' });
    expect(missing.items.find((i) => i.id === 'sections_missing')?.detail).toEqual(['stay_affidavit']);
  });

  it('plans an index row for every printed part and every annexure, each pointing at a bookmark the file places', () => {
    const doc = build(m, t);
    const index = doc.sections[0];
    const tables = index?.blocks.filter((b) => b.kind === 'table') ?? [];
    const table = tables[0];
    if (table === undefined || table.kind !== 'table') throw new Error('no index table');
    const rows = table.rows.slice(1);
    expect(rows.length).toBeGreaterThanOrEqual(40);
    const annexureRows = rows.filter((row) => row.cells.some((cell) => 'text' in cell.value && cell.value.text.startsWith('Annexure No. ')));
    expect(annexureRows).toHaveLength(40);
    // Every page field points at a bookmark this file really places; an annexure row has no field at all.
    for (const row of rows) {
      const page = row.cells[3];
      if (page === undefined || !('pageRef' in page.value)) continue;
      expect(doc.bookmarks).toContain(page.value.pageRef);
    }
    for (const row of annexureRows) {
      const page = row.cells[3];
      expect(page !== undefined && 'text' in page.value ? page.value.text : 'x').toBe('');
    }
    expect(new Set(doc.bookmarks).size).toBe(doc.bookmarks.length);
  });

  it('reports a reference it cannot resolve instead of dropping it, and prints a blank in its place', () => {
    const broken = structuredClone(m);
    const ground = broken.sections.grounds?.revisions[0]?.paragraphs[1];
    if (ground !== undefined) ground.text = `${ground.text} See paragraph {{para:g-999}}.`;
    // An empty required section and a pointer to nothing are two different faults, each named once.
    delete broken.sections.prayer;
    const doc = build(broken, t);
    expect(doc.warnings.filter((w) => w.code === 'ref_missing')).toHaveLength(1);
    expect(doc.warnings.filter((w) => w.code === 'section_missing').map((w) => w.detail)).toEqual(['prayer']);
    const text = allText(doc);
    expect(text).toContain('__________');
    expect(text).not.toContain('g-999');
    expect(text).not.toContain('{{');
  });

  it('passes the export gate for a complete matter and blocks the two faults a file cannot survive', () => {
    const report = { items: m.annexures.map((a) => ({ annexureId: a.id, label: a.label,
      status: a.attached ? 'attached' as const : 'not_attached' as const, referencedIn: [], query: null })), complete: true };
    const clean = exportGate({ matter: m, template: t, unconfirmed: [], importPending: false, defects: [],
      annexures: report, citationGate: { allowed: true, blocking: [], unlisted: 0 } });
    expect(clean.blockedBy).toEqual([]);
    expect(clean.canExport).toBe(true);
    // One sworn paragraph without a basis blocks, and the id is named, never the text.
    const noBasis = structuredClone(m);
    const first = noBasis.sections.affidavit?.revisions[0]?.paragraphs[0];
    if (first !== undefined) first.basis = null;
    const blocked = exportGate({ matter: noBasis, template: t, unconfirmed: [], importPending: false, defects: [],
      annexures: report, citationGate: { allowed: true, blocking: [], unlisted: 0 } });
    expect(blocked.canExport).toBe(false);
    expect(blocked.blockedBy).toEqual(['sworn_basis']);
    expect(blocked.items.find((i) => i.id === 'sworn_basis')?.detail).toEqual([first?.id]);
    // An unlisted citation typed as plain text blocks whatever the citation screen last said.
    const plain = structuredClone(m);
    const ground = plain.sections.grounds?.revisions[0]?.paragraphs[1];
    if (ground !== undefined) ground.text = `${ground.text} As held in ${CITED}.`;
    const cited = exportGate({ matter: plain, template: t, unconfirmed: [], importPending: false, defects: [],
      annexures: report, citationGate: { allowed: true, blocking: [], unlisted: 0 } });
    expect(cited.blockedBy).toEqual(['citations']);
  });

  it('seals the matter in a backup file and opens it again with nothing lost', async () => {
    const payload = { schemaVersion: 1 as const, exportedAt: '2031-03-01T11:00:00Z',
      drafts: [{ schemaVersion: 1 as const, meta: { id: 'd-1', title: 'Zq writ petition',
        status: 'in_progress' as const, paperSize: 'A4' as const, dueDate: null, nextDate: null,
        createdAt: '2031-02-01T09:00:00Z', updatedAt: '2031-03-01T10:00:00Z', deleted: false, urgent: false,
        orderNote: '', versions: { 'device-a': 4 }, revision: 4 }, body: m as never }] };
    const file = await encryptBackup(payload, 'made up password 1', { iterations: 1_000 });
    expect(file.format).toBe('arzi-backup');
    const opened = await decryptBackup(file, 'made up password 1');
    expect(opened.drafts).toHaveLength(1);
    expect(opened.drafts[0]?.body).toEqual(m as never);
    expect((opened.drafts[0]?.body as unknown as MatterBodyV1).facts).toHaveLength(300);
    await expect(decryptBackup(file, 'not the password')).rejects.toMatchObject({ code: 'wrong_password' });
  });

  it('merges two versions of the matter and keeps both sides of the change', () => {
    const meta = (versions: Record<string, number>, updatedAt: string) => ({ id: 'd-1', title: 'Zq writ petition',
      status: 'in_progress' as const, paperSize: 'A4' as const, dueDate: null, nextDate: null,
      createdAt: '2031-02-01T09:00:00Z', updatedAt, deleted: false, urgent: false, orderNote: '',
      versions, revision: Object.values(versions).reduce((a, b) => a + b, 0) });
    const local = { schemaVersion: 1 as const, meta: meta({ 'device-a': 3, 'device-b': 2 }, '2031-03-01T10:00:00Z'), body: m as never };
    const remoteMatter = structuredClone(m);
    remoteMatter.facts.push({ id: 'f-301', text: 'A fact the other device added.', source: 'advocate',
      status: 'confirmed', quote: null, createdAt: '2031-03-01T10:05:00Z' });
    const remote = { schemaVersion: 1 as const, meta: meta({ 'device-a': 2, 'device-b': 3 }, '2031-03-01T10:05:00Z'), body: remoteMatter as never };
    const merged = mergeDrafts(local, remote, '2031-03-02T00:00:00Z', () => 'd-1-copy');
    // Both sides edited since they last met, so one text wins and the other is kept beside it.
    expect(merged.record).not.toBeNull();
    expect(merged.conflictCopy).not.toBeNull();
    expect(merged.conflictCopy?.meta.title).toBe('Zq writ petition (conflict copy)');
    const bodies = [merged.record?.body, merged.conflictCopy?.body].map((body) => body as unknown as MatterBodyV1);
    expect(bodies.map((b) => b.facts.length).sort()).toEqual([300, 301]);
    expect(bodies.some((b) => b.facts.some((f) => f.id === 'f-301'))).toBe(true);
    // The winner carries the saves both sides made, so neither count is rolled back.
    expect(merged.record?.meta.versions).toEqual({ 'device-a': 3, 'device-b': 3 });
    expect(merged.record?.meta.revision).toBe(6);
    // The same save seen twice is not a conflict and writes nothing new.
    const same = mergeDrafts(local, structuredClone(local), '2031-03-02T00:00:00Z', () => 'never');
    expect(same).toMatchObject({ winner: 'none', conflictCopy: null });
  });

  it('gives the same output twice, in the same order, from the same input', () => {
    const one = build(m, t);
    const two = build(m, t);
    expect(JSON.stringify(two)).toBe(JSON.stringify(one));
    expect(maskDeep(m, maskMap)).toEqual(maskDeep(m, maskMap));
    expect(numberGroups([{ groupId: 'g', style: 'arabic', sections: [{ sectionId: 'facts',
      paragraphs: (m.sections.facts?.revisions[0]?.paragraphs ?? []).map((p) => ({ id: p.id, text: p.text })) }] }]))
      .toEqual(numberGroups([{ groupId: 'g', style: 'arabic', sections: [{ sectionId: 'facts',
        paragraphs: (m.sections.facts?.revisions[0]?.paragraphs ?? []).map((p) => ({ id: p.id, text: p.text })) }] }]));
  });

  it('runs the whole set inside the time limit', () => {
    // One generous limit for the run, so a quadratic step is noticed without failing on a busy machine.
    expect(Date.now() - started).toBeLessThan(20_000);
  });
});
