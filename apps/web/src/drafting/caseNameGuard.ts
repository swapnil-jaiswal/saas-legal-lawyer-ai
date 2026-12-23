// C4-3: the guard before each request of a paper that holds register links. Built on withCaseNames.
import type { CasePerson } from '@arzi/core/caseTypes';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { devanagariRunsForHidden, withCaseNames } from '@arzi/core/caseWords';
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

/** Builds the request, looks for the case's names in every text of it, and builds it again from the matter that hides
 *  them when one was missing. people null (no register, or the switch is off): exactly build(matter). */
export const guardRequest = <R>(i: { matter: MatterBodyV1; people: readonly CasePerson[] | null; build(matter: MatterBodyV1): R;
  newId(): string }): { matter: MatterBodyV1; request: R; added: string[] } => {
  let matter = i.matter;
  let request = i.build(matter);
  if (i.people === null) return { matter: i.matter, request, added: [] };
  const added: string[] = [];
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const texts = requestTexts(request);
    // The Devanagari spelling of a Latin-registered hidden person is found by the Hindi name detector, but only a
    // run that matches a hidden person (and no visible party) is passed as a hidden word on the paper.
    const hindi = [...new Set(texts.flatMap((text) => suggestHindiNames(text)))]
    const runs = devanagariRunsForHidden(hindi, i.people, Array.isArray(matter.parties) ? matter.parties : [])
    const guarded = withCaseNames(matter, texts, i.people, i.newId, runs)
    if (guarded.added.length === 0) break;
    added.push(...guarded.added);
    matter = guarded.matter;
    request = i.build(matter);
  }
  return { matter, request, added };
};
