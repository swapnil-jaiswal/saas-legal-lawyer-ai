// C4-3: the guard before each request of a paper that holds register links. Built on withCaseNames.
import type { CasePerson } from '@arzi/core/caseTypes';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type { CaseNameChoices } from '@arzi/core/nameChoices';
import { paperStateOf } from '@arzi/core/caseMembership';
import { decideNames, sentenceKeyOf, type OpenNameWord, type PaperLeaves } from '@arzi/core/caseNameDecisions';
import { devanagariRunsForHidden, devanagariWordsOfName, latinRunsForHidden, withCaseNames } from '@arzi/core/caseWords';
import { hiddenPeople } from '@arzi/core/casePeople';
import { ENDINGS, foldName, wordsOfForms } from '@arzi/core/caseNameForms';
import { addGuardEntries } from '@arzi/core/hiddenWords';
import { buildMaskMapFromParties, compareForm, findUnmaskedPlaces, maskDeep, unmask } from '@arzi/core/masking';
import { suggestNames } from '@arzi/core/masking';
import { suggestHindiNames } from '../features/hindi/hindiNames';

// Fixed app-generated request fields and enum values: ids, keys and the task names, never free text.
const NOT_TEXT_KEYS: ReadonlySet<string> = new Set([
  'task', 'matterId', 'requestId', 'docType', 'sectionId', 'language', 'id', 'factIds', 'role', 'basis',
  'key', 'annexure', 'status', 'kind', 'authorityId', 'passageId', 'docId',
]);

const collectStrings = (value: unknown, key: string | null, out: string[]): void => {
  if (typeof value === 'string') {
    if (key === null || !NOT_TEXT_KEYS.has(key)) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, key, out);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [itemKey, item] of Object.entries(value)) collectStrings(item, itemKey, out);
  }
};

/** Every string the built request carries that can hold free text: the whole body is walked, so a support-check
 *  passage, an authority title or a passage text is read like any other field. Only ids, keys and enum values are
 *  left out. */
const requestTexts = (request: unknown): string[] => {
  const out: string[] = [];
  collectStrings(request, null, out);
  return [...new Set(out.filter((text) => text.trim() !== ''))];
};

const MAX_PASSES = 3;
const DEVANAGARI_SCRIPT = /[\u0900-\u097F]/u;
const sentencesIn = (text: string): string[] =>
  text.split(/(?<=[।॥.!?])\s+|\n+/u).map((part) => part.trim()).filter((part) => part !== '');
const hiddenEntryKeys = (parties: readonly Party[]): Set<string> => {
  const out = new Set<string>();
  for (const party of parties) {
    if (party === null || typeof party !== 'object' || party.hidden !== true) continue;
    for (const raw of [party.name, ...(Array.isArray(party.aliases) ? party.aliases : [])]) {
      if (typeof raw !== 'string') continue;
      const key = foldName(raw).trim();
      if (key !== '') out.add(key);
    }
  }
  return out;
};
const otherScriptRows = (i: { texts: readonly string[]; people: readonly CasePerson[]; parties: readonly Party[];
  leaves: PaperLeaves; have: ReadonlySet<string> }): OpenNameWord[] => {
  const hidden = hiddenPeople(i.people);
  if (hidden.length === 0) return [];
  const rawForms = (raw: unknown): string[] =>
    (typeof raw === 'string' ? [raw] : []);
  const partiesFields = (list: readonly Party[]): string[] => {
    const out: string[] = [];
    for (const party of list) {
      if (party === null || typeof party !== 'object' || party.hidden === true) continue;
      out.push(...rawForms(party.name), ...(Array.isArray(party.aliases) ? party.aliases : []));
    }
    return out;
  };
  const devKeysOf = (raws: readonly string[]): { phrases: Set<string>; words: Set<string> } => {
    const phrases = new Set<string>();
    const words = new Set<string>();
    for (const raw of raws) {
      const key = compareForm(raw.replace(/\s+/gu, ' ').trim());
      if (key !== '') phrases.add(key);
      for (const word of devanagariWordsOfName(raw)) words.add(compareForm(word));
    }
    return { phrases, words };
  };
  const registeredOf = (person: CasePerson): Set<string> => {
    const out = new Set<string>();
    const raws = [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])];
    for (const raw of raws) {
      const folded = foldName(raw).trim();
      if (folded !== '') out.add(folded);
      const key = compareForm(raw.replace(/\s+/gu, ' ').trim());
      if (key !== '') out.add(key);
    }
    for (const word of wordsOfForms({ id: person.id, name: person.name,
      aliases: Array.isArray(person.aliases) ? person.aliases : [] }).words) {
      const folded = foldName(word);
      if (folded !== '') out.add(folded);
      const key = compareForm(word);
      if (key !== '') out.add(key);
    }
    return out;
  };
  const hiddenSets = hidden.map((person) => ({
    person,
    registered: registeredOf(person),
    ...devKeysOf([person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])]),
  }));
  const hiddenPhrases = new Set<string>();
  const hiddenWords = new Set<string>();
  for (const set of hiddenSets) {
    for (const item of set.words) hiddenWords.add(item);
    for (const item of set.phrases) hiddenPhrases.add(item);
  }
  const visible = devKeysOf(partiesFields(i.parties));
  const devMatches = (raw: string): boolean => {
    const phrase = raw.replace(/\s+/gu, ' ').trim();
    const key = compareForm(phrase);
    if (key === '') return false;
    const words = phrase.split(/\s+/u).map(compareForm).filter((word) => word !== '');
    if (visible.phrases.has(key) || (words.length > 0 && words.every((word) => visible.words.has(word)))) return false;
    return hiddenPhrases.has(key) || (words.length > 0 && words.every((word) => hiddenWords.has(word)));
  };
  const devPersons = (raw: string): typeof hiddenSets => {
    const phrase = raw.replace(/\s+/gu, ' ').trim();
    const key = compareForm(phrase);
    const words = phrase.split(/\s+/u).map(compareForm).filter((word) => word !== '');
    const visibleHit = visible.phrases.has(key) || (words.length > 0 && words.every((word) => visible.words.has(word)));
    if (visibleHit) return [];
    return hiddenSets.filter((set) => set.phrases.has(key)
      || (words.length > 0 && words.every((word) => set.words.has(word))));
  };
  const hasDevOnly = hidden.some((person) => {
    const raws = [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])];
    const words = raws.flatMap((raw) => [...raw.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((match) => match[0]));
    return words.length > 0 && words.every((word) => DEVANAGARI_SCRIPT.test(word));
  });
  const devVariants = (raw: string): string[] => {
    const out = [raw];
    const add = (value: string): void => { if (value !== '' && !out.includes(value)) out.push(value) };
    add(raw.replace(/[0-9]+$/u, ''));
    for (const base of [...out]) {
      for (const ending of ENDINGS) {
        if (base.endsWith(ending) && base.length > ending.length) add(base.slice(0, -ending.length));
      }
    }
    return out;
  };
  const latinVariants = (raw: string): string[] => {
    const out = [raw];
    const add = (value: string): void => { if (value !== '' && !out.includes(value)) out.push(value) };
    add(raw.replace(/[0-9]+$/u, ''));
    for (const base of [...out]) {
      if (base.endsWith('ji') && base.length > 2) add(base.slice(0, -2));
      if (base.endsWith('s') && base.length > 1) add(base.slice(0, -1));
      if (base.length > 1 && /^[Xx]/.test(base)) add(base.slice(1));
    }
    return out;
  };
  const devRun = (run: string): boolean => devVariants(run).some((candidate) => devMatches(candidate));
  const latinRun = (run: string): boolean => latinVariants(run).some((candidate) =>
    latinRunsForHidden([candidate], i.people, i.parties).length > 0);
  const runs = new Set<string>();
  for (const text of i.texts) {
    for (const run of suggestHindiNames(text)) if (devRun(run)) runs.add(run);
    for (const match of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      const token = match[0];
      if (DEVANAGARI_SCRIPT.test(token)) {
        if (devRun(token)) runs.add(token);
      } else if (hasDevOnly && /^[A-Z]/u.test(token) && latinRun(token)) {
        runs.add(token);
      }
    }
    if (hasDevOnly) {
      for (const run of suggestNames(text)) if (latinRun(run)) runs.add(run);
    }
  }
  const covered = hiddenEntryKeys(i.parties);
  const rows: OpenNameWord[] = [];
  for (const run of [...runs].sort()) {
    const word = foldName(run);
    if (word === '' || i.have.has(word) || covered.has(word)) continue;
    const isDev = DEVANAGARI_SCRIPT.test(run);
    const matched = isDev
      ? (() => {
        const found: CasePerson[] = [];
        for (const candidate of devVariants(run)) {
          for (const set of devPersons(candidate)) if (!found.includes(set.person)) found.push(set.person);
        }
        return found;
      })()
      : hidden.filter((person) => latinVariants(run).some((candidate) =>
        latinRunsForHidden([candidate], [person], i.parties).length > 0));
    const variants = isDev ? devVariants(run) : latinVariants(run);
    const free = matched.filter((person) => {
      const set = hiddenSets.find((entry) => entry.person.id === person.id)?.registered;
      if (set === undefined) return true;
      return !variants.some((candidate) => set.has(foldName(candidate).trim()) || set.has(compareForm(candidate)));
    });
    if (free.length === 0) continue;
    const sentences: string[] = [];
    for (const text of i.texts) {
      for (const sentence of sentencesIn(text)) {
        if (foldName(sentence).includes(word) && !sentences.includes(sentence)) sentences.push(sentence);
      }
    }
    if (sentences.length === 0) continue;
    const left = new Set(i.leaves[word] ?? []);
    if (sentences.every((sentence) => left.has(sentenceKeyOf(sentence)))) continue;
    rows.push({ word, shown: run, people: free.map((person) => person.name), visibleParty: null,
      sentences, sentenceCounts: sentences.map(() => 1), joined: [run] });
  }
  return rows;
};
const refusedRows = (i: { request: unknown; parties: readonly Party[]; leave: readonly string[];
  have: Set<string> }): OpenNameWord[] => {
  const base = buildMaskMapFromParties([...i.parties]);
  const map = i.leave.length === 0 ? base
    : { ...base, skip: [...new Set([...(base.skip ?? []), ...i.leave.filter((word) => word !== '')])] };
  const masked = maskDeep(i.request, map);
  const places = findUnmaskedPlaces(masked, map);
  const rows: OpenNameWord[] = [];
  for (const hit of places) {
    const piece = hit.piece ?? hit.name;
    const word = foldName(piece);
    if (word === '' || i.have.has(word)) continue;
    i.have.add(word);
    const words = piece.split(/[^\p{L}\p{M}\p{N}]+/u).filter((one) => one !== '');
    rows.push({ word, shown: piece, people: [], visibleParty: null, sentences: [],
      joined: [piece, ...words], place: piece });
  }
  return rows;
};

/** Builds the request, looks for the case's names in every text of it, and builds it again from the matter that hides
 *  them when one was missing. people null (no register, or the switch is off): exactly build(matter). */
export const guardRequest = <R>(i: { matter: MatterBodyV1; people: readonly CasePerson[] | null; build(matter: MatterBodyV1): R;
  newId(): string; names?: { choices: CaseNameChoices | null; leaves: PaperLeaves; hideWords?: readonly string[] } }):
  { matter: MatterBodyV1; request: R; added: string[]; open: OpenNameWord[]; leave: string[] } => {
  let matter = i.matter;
  let request = i.build(matter);
  if (i.people === null) return { matter: i.matter, request, added: [], open: [], leave: [] };
  // The card's sentences are the advocate's own text: the request's stand-in marks are put back on screen only,
  // never in the request. Every text read here (for the rows and their sentence keys) is read the same way.
  const shownTexts = (req: unknown, parties: readonly Party[]): string[] => {
    const map = buildMaskMapFromParties([...parties]);
    return [...new Set(requestTexts(req).map((text) => unmask(text, map)))];
  };
  const added: string[] = [];
  if (i.names !== undefined) {
    if (paperStateOf(matter as unknown as Record<string, unknown>) === null) {
      return { matter: i.matter, request, added: [], open: [], leave: [] };
    }
    const names = i.names;
    const hideWords = (names.hideWords ?? []).filter((word) => typeof word === 'string' && word.trim() !== '');
    let open: OpenNameWord[] = [];
    let leave: string[] = [];
    const partiesOf = (body: MatterBodyV1): readonly Party[] => (Array.isArray(body.parties) ? body.parties : []);
    const decide = (texts: readonly string[]): ReturnType<typeof decideNames> => decideNames({
      texts, people: i.people as readonly CasePerson[], parties: partiesOf(matter),
      choices: names.choices, leaves: names.leaves,
    });
    for (let pass = 0; pass < MAX_PASSES; pass += 1) {
      const decision = decide(shownTexts(request, partiesOf(matter)));
      const before = partiesOf(matter).length;
      const guarded = addGuardEntries(matter, [...decision.hide, ...hideWords], i.newId) as MatterBodyV1;
      const fresh = partiesOf(guarded).slice(before);
      if (fresh.length === 0) {
        open = decision.open;
        leave = decision.leave;
        break;
      }
      added.push(...fresh.map((party) => party.name));
      matter = guarded;
      request = i.build(matter);
      const last = decide(shownTexts(request, partiesOf(matter)));
      open = last.open;
      leave = last.leave;
    }
    const parties = partiesOf(matter);
    const have = new Set(open.map((row) => row.word));
    const extra = otherScriptRows({ texts: shownTexts(request, parties), people: i.people as readonly CasePerson[],
      parties, leaves: names.leaves, have });
    for (const row of extra) { have.add(row.word); open.push(row) }
    const refused = refusedRows({ request, parties, leave, have });
    for (const row of refused) open.push(row);
    return { matter, request, added, open, leave };
  }
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const texts = shownTexts(request, Array.isArray(matter.parties) ? matter.parties : []);
    // The Devanagari spelling of a Latin-registered hidden person is found by the Hindi name detector, but only a
    // run that matches a hidden person (and no visible party) is passed as a hidden word on the paper.
    const hindi = [...new Set(texts.flatMap((text) => suggestHindiNames(text)))];
    const runs = devanagariRunsForHidden(hindi, i.people, Array.isArray(matter.parties) ? matter.parties : []);
    const guarded = withCaseNames(matter, texts, i.people, i.newId, runs);
    if (guarded.added.length === 0) break;
    added.push(...guarded.added);
    matter = guarded.matter;
    request = i.build(matter);
  }
  return { matter, request, added, open: [], leave: [] };
};
