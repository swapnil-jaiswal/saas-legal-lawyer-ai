// The unregistered names a document type's typed answers hold. The send preview offers them the way the masking preview
// offers the names of the facts: the same two suggestion functions, read over the answers that are sent.
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { docAnswerFreeTexts, docAnswerOf } from '@arzi/core/docAnswers';
import { promptMatterFreeTexts, toPromptMatter } from '@arzi/core/sections';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { personalContactRuns, suggestLowercaseNames, suggestNames } from '@arzi/core/masking';
import type { MaskEntry, MaskMap } from '@arzi/core/masking';
import { suggestHindiNames } from '../features/hindi/hindiNames';

// Words that name a statute, a forum or an institution, never a person. A capitalised run holding one of these stays
// in clear: "Hindu Succession Act", "Negotiable Instruments Act", "Motor Accident Claims Tribunal", "State Bank of
// India", "Punjab National Bank", "Life Insurance Corporation", court names. A person's name holds none of them.
export const LEGAL_OR_INSTITUTION_WORDS: ReadonlySet<string> = new Set([
  'act', 'acts', 'code', 'codes', 'rule', 'rules', 'order', 'orders', 'section', 'sections', 'regulation',
  'regulations', 'schedule', 'article', 'tribunal', 'tribunals', 'court', 'courts', 'bench', 'bank', 'banks',
  'corporation', 'authority', 'government', 'govt', 'state', 'states', 'union', 'india', 'indian', 'limited', 'ltd',
  'liability', 'llp', 'company', 'co', 'pvt', 'commission', 'commissioner', 'board', 'council', 'ministry',
  'department', 'insurance', 'university', 'institute', 'institution', 'committee', 'society', 'trust', 'municipal',
  'municipality', 'panchayat', 'police', 'judge', 'justice', 'high', 'supreme', 'district', 'sessions',
]);
const normalWord = (word: string): string => word.toLowerCase().replace(/[^a-z]/gu, '');
/** True when a run names or contains a statute, forum or institution rather than a person. */
export const isLegalOrInstitutionRun = (run: string): boolean =>
  run.split(/\s+/u).map(normalWord).some((word) => word !== '' && LEGAL_OR_INSTITUTION_WORDS.has(word));
/** The runs of person names, the legal and institutional phrases left in clear. A run followed by a legal word
 *  ("Negotiable Instruments" before "Act") is part of the phrase, not a name. */
const personNameRuns = (text: string): string[] => {
  const runs = [...suggestNames(text), ...suggestLowercaseNames(text), ...suggestHindiNames(text)];
  const followedByLegal = (run: string): boolean => {
    const escaped = run.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const pattern = new RegExp(`${escaped}\\s+(\\p{L}+)`, 'gu');
    for (const match of text.matchAll(pattern)) {
      const next = normalWord(match[1] ?? '');
      if (next !== '' && LEGAL_OR_INSTITUTION_WORDS.has(next)) return true;
    }
    return false;
  };
  return runs.filter((run) => !isLegalOrInstitutionRun(run) && !followedByLegal(run));
};

const namesNotKnown = (texts: readonly string[], registerNames: readonly string[]): string[] => {
  if (texts.length === 0) return [];
  const known = new Set(registerNames.map((name) => name.toLowerCase()));
  const found = texts.flatMap(personNameRuns);
  return [...new Set(found)].filter((name) => !known.has(name.toLowerCase()));
};

/** Every free text the outgoing prompt body carries: the prompt matter's own fields plus the type's answers. */
export const outgoingFreeTexts = (definition: DocTypeDefinition | null, matter: MatterBodyV1,
  instruction: string | null = null): string[] => [
  ...promptMatterFreeTexts(toPromptMatter(matter)),
  ...(definition === null ? [] : docAnswerFreeTexts(definition, matter.docAnswers)),
  ...(instruction === null ? [] : [instruction]),
].filter((text) => text.trim() !== '');

/**
 * The names the send preview offers for the register, each asking for a look before the send: those in the answers
 * to the document type's own questions, with the interview answer that stands in for one, and those in the words
 * typed for a revision, which no other step shows. A name in any other text
 * is hidden all the same (withRequestHidden) and the facts step offers it for the register, so it does not stop
 * every send of every section again.
 */
export const outgoingNamesNotInRegister = (definition: DocTypeDefinition | null, matter: MatterBodyV1,
  registerNames: readonly string[], instruction: string | null = null): string[] => {
  const typed = instruction === null ? [] : [instruction];
  if (definition === null) return namesNotKnown(typed, registerNames);
  const topics = new Set(definition.questions.map((question) => question.interviewKey ?? question.key));
  return namesNotKnown([...docAnswerFreeTexts(definition, matter.docAnswers,
    matter.interview.filter((entry) => topics.has(entry.key))), ...typed], registerNames);
};

// Fixed app-generated request fields and enum values: never free text the advocate typed.
const EXCLUDED_KEYS: ReadonlySet<string> = new Set([
  'task', 'matterId', 'requestId', 'docType', 'sectionId', 'language', 'id', 'factIds', 'role', 'basis',
  'key', 'annexure', 'status', 'kind',
  // The cited judgment passage of a support check: published text, like authorities below, never the client's.
  'passage',
]);

// The title and the passages of a cited judgment are published text, fetched and checked, not the client's: the names
// of a reported case stay readable. A name of the register or one found elsewhere in the request is masked there too.
const PUBLIC_TEXT_KEY = 'authorities';

const collectStrings = (value: unknown, key: string | null, out: string[]): void => {
  if (typeof value === 'string') {
    if (key === null || !EXCLUDED_KEYS.has(key)) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, key, out);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, item] of Object.entries(value)) if (k !== PUBLIC_TEXT_KEY) collectStrings(item, k, out);
  }
};

/**
 * Every string value in a built request that the relay receives, except cited judgments, fixed app fields and enum values
 * (keys, ids, task/section/role/basis and the like). Walking the built object, not a hand-written list, means a field
 * added to a request is scanned without touching this module.
 */
export const requestFreeTexts = (request: unknown): string[] => {
  const out: string[] = [];
  collectStrings(request, null, out);
  return out.filter((text) => text.trim() !== '');
};

const hiddenMapWith = (map: MaskMap, texts: readonly string[], suitNumber?: string): MaskMap => {
  const held = new Set(map.entries.map((entry) => entry.original.trim()));
  const add: string[] = [];
  const remember = (text: string): void => {
    const trimmed = text.trim();
    if (trimmed === '' || held.has(trimmed) || add.includes(trimmed)) return;
    add.push(trimmed);
  };
  for (const text of texts) {
    for (const name of personNameRuns(text)) {
      remember(name);
      // Every casing of the name in the same text keeps its own spelling, so unmask restores each exactly.
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/\s+/gu, '\\s+');
      for (const match of text.matchAll(new RegExp(escaped, 'giu'))) remember(match[0]);
    }
    for (const contact of personalContactRuns(text)) remember(contact);
  }
  if (suitNumber !== undefined && suitNumber.trim() !== '') remember(suitNumber);
  if (add.length === 0) return map;
  let next = 0;
  for (const entry of map.entries) {
    const match = /^\[\[PARTY_(\d+)\]\]$/.exec(entry.token);
    if (match !== null) next = Math.max(next, Number(match[1]));
  }
  const extra: MaskEntry[] = add.map((original) => {
    next += 1;
    return { original, token: `[[PARTY_${String(next)}]]`, hidden: true };
  });
  return { entries: [...map.entries, ...extra] };
};

const suitNumberOf = (definition: DocTypeDefinition | null, answers: DocAnswers | undefined): string | undefined => {
  const suitKey = definition?.causeTitleQuestions?.suitNumber;
  if (suitKey === undefined) return undefined;
  const suitNumber = docAnswerOf(answers, suitKey);
  return typeof suitNumber === 'string' ? suitNumber : undefined;
};

/**
 * The register's map with every free text of one BUILT request hidden: every string the relay receives (walked from
 * the request object itself, excluding app-generated keys, ids and enum values) is scanned for unregistered person
 * names and phone-like numbers, plus the suit number. The same map is used to unmask the reply, so a saved draft
 * restores exactly.
 */
export const withRequestHidden = (map: MaskMap, definition: DocTypeDefinition | null, matter: MatterBodyV1,
  request: unknown): MaskMap =>
  hiddenMapWith(map, requestFreeTexts(request), suitNumberOf(definition, matter.docAnswers));

/**
 * The register's map with every free text the outgoing prompt body carries hidden. When the built request is known
 * it is walked directly (withRequestHidden), so every field sent is covered; otherwise the toPromptMatter view is read.
 */
export const withOutgoingHidden = (map: MaskMap, definition: DocTypeDefinition | null, matter: MatterBodyV1,
  instruction: string | null = null, request?: unknown): MaskMap =>
  request !== undefined
    ? withRequestHidden(map, definition, matter, request)
    : hiddenMapWith(map, outgoingFreeTexts(definition, matter, instruction), suitNumberOf(definition, matter.docAnswers));
