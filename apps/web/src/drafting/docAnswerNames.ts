// The unregistered names a document type's typed answers hold. The send preview offers them the way the masking preview
// offers the names of the facts: the same two suggestion functions, read over the answers that are sent.
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { docAnswerFreeTexts, docAnswerOf } from '@arzi/core/docAnswers';
import { promptMatterFreeTexts, revisionInForce, toPromptMatter } from '@arzi/core/sections';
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
 * The other texts a request may carry that the advocate can type in: the drafted sections, sent as context or as the
 * text to revise, the party descriptions and the authority that made the order. They are hidden like the rest but
 * are no source of suggestions, and no figure may stand on them, so they are not in promptMatterFreeTexts.
 */
const outgoingOtherTexts = (matter: MatterBodyV1): string[] => [
  ...Object.values(matter.sections).flatMap((section) =>
    (revisionInForce(section)?.paragraphs ?? []).map((paragraph) => paragraph.text)),
  ...toPromptMatter(matter).parties.map((party) => party.description),
  matter.impugnedOrder?.authority ?? '',
].filter((text) => text.trim() !== '');

/** The names in the answers that the register does not hold, in the order found; none when the type has no definition. */
export const docAnswerNamesNotInRegister = (definition: DocTypeDefinition | null, answers: DocAnswers | undefined,
  registerNames: readonly string[], interview: readonly { key: string; answer: string }[] = []): string[] => {
  if (definition === null) return [];
  // Each answer is read on its own: two answers side by side would read as one name ("Zorvan Quillfeather Ravi ...").
  return namesNotKnown(docAnswerFreeTexts(definition, answers, interview), registerNames);
};

/** The names in every text the outgoing prompt body carries that the register does not hold. */
export const outgoingNamesNotInRegister = (definition: DocTypeDefinition | null, matter: MatterBodyV1,
  registerNames: readonly string[], instruction: string | null = null): string[] =>
  namesNotKnown(outgoingFreeTexts(definition, matter, instruction), registerNames);

/**
 * The register's map with the personal text of the document answers hidden the way the advocate's own hidden words
 * are hidden: an unregistered name and a phone-like or Aadhaar-like number stand in the outgoing body as a token,
 * never in clear text. The matter and its register are not changed; the entries live only on this request's map.
 */
const hiddenMapWith = (map: MaskMap, definition: DocTypeDefinition | null,
  answers: DocAnswers | undefined, texts: readonly string[]): MaskMap => {
  if (texts.length === 0) return map;
  const held = new Set(map.entries.map((entry) => entry.original.trim().toLowerCase()));
  const add: string[] = [];
  const remember = (text: string): void => {
    const key = text.trim().toLowerCase();
    if (key === '' || held.has(key) || add.some((one) => one.toLowerCase() === key)) return;
    add.push(text.trim());
  };
  for (const text of texts) {
    for (const name of personNameRuns(text)) remember(name);
    for (const contact of personalContactRuns(text)) remember(contact);
  }
  // The suit number is a case identifier: it is hidden whole, the same way the mask map hides a case number, while the
  // court name beside it may stay in clear.
  const suitKey = definition?.causeTitleQuestions?.suitNumber;
  const suitNumber = suitKey === undefined ? undefined : docAnswerOf(answers, suitKey);
  if (typeof suitNumber === 'string' && suitNumber.trim() !== '') remember(suitNumber);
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

export const withDocAnswerHidden = (map: MaskMap, definition: DocTypeDefinition | null,
  answers: DocAnswers | undefined, facts: readonly { text: string; status?: string }[] = [],
  interview: readonly { key: string; answer: string }[] = []): MaskMap => {
  // The same hiding covers the confirmed facts sent beside the answers: they travel in the same masked body.
  // Every free-text answer the type's own questions hold is read, including the interview answer that stands in for
  // a question reusing a version 1 interview topic, so no question (old or new) travels unscanned.
  const texts = [
    ...(definition === null ? [] : docAnswerFreeTexts(definition, answers, interview)),
    ...facts.filter((fact) => fact.status === undefined || fact.status === 'confirmed').map((fact) => fact.text),
  ];
  return hiddenMapWith(map, definition, answers, texts);
};

/**
 * The register's map with every free text the outgoing prompt body carries hidden — built from the same
 * toPromptMatter view the request body is built from (outgoingFreeTexts), so any field sent is scanned: facts,
 * chronology and annexure descriptions, every interview answer, the impugned order text, relief and interim relief,
 * the typed question answers, the document-type answers and the revise instruction, plus the drafted sections, the
 * party descriptions and the authority of the order (outgoingOtherTexts). The same map is used to unmask
 * the reply, so a saved draft restores exactly.
 */
export const withOutgoingHidden = (map: MaskMap, definition: DocTypeDefinition | null, matter: MatterBodyV1,
  instruction: string | null = null): MaskMap =>
  hiddenMapWith(map, definition, matter.docAnswers,
    [...outgoingFreeTexts(definition, matter, instruction), ...outgoingOtherTexts(matter)]);
