// C4-3: the guard before each request of a paper that holds register links. Built on withCaseNames.
import type { CasePerson } from '@arzi/core/caseTypes';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { withCaseNames } from '@arzi/core/caseWords';
import { requestFreeTexts } from './docAnswerNames';

// The register's own scan leaves cited judgments in clear, but a hidden name of the case that stands in one is still
// the client's: the guard reads those titles and passages too, so the hidden word is on the paper before the send.
const PUBLIC_TEXT_KEY = 'authorities';

const collectStrings = (value: unknown, out: string[]): void => {
  if (typeof value === 'string') {
    if (value.trim() !== '') out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
};

const authorityTexts = (request: unknown): string[] => {
  const out: string[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (value === null || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (key === PUBLIC_TEXT_KEY) collectStrings(item, out);
      else walk(item);
    }
  };
  walk(request);
  return out;
};

/** Every text the built request can send that the guard reads: the free texts the outgoing path scans, and the
 *  cited judgment titles and passages with them. */
const requestTexts = (request: unknown): string[] => {
  const texts = requestFreeTexts(request);
  const extra = authorityTexts(request).filter((text) => !texts.includes(text));
  return [...texts, ...extra];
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
    const guarded = withCaseNames(matter, requestTexts(request), i.people, i.newId);
    if (guarded.added.length === 0) break;
    added.push(...guarded.added);
    matter = guarded.matter;
    request = i.build(matter);
  }
  return { matter, request, added };
};
