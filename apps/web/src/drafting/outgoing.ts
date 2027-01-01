import { MAX_IK_QUERY_CHARS } from '@arzi/core/api';
import type { IkOperation, ModelTask, OutgoingBodies } from '@arzi/core/api';
import { V1_DOC_TYPES } from '@arzi/core/apiNext';
import { DOC_KEY_PATTERN } from '@arzi/core/doctype';
import { findUnmasked, isAliasOnlyEntry, maskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { PAPER_SIDE_WORDS_QUESTION } from '@arzi/core/paperSideWords';
import type { BuildOutgoing, OutgoingBody } from '../contract';
import { isAppWrittenRow } from './docAnswerNames';

/**
 * The one producer of a relay body. Nothing else may build one, so the order
 * below is the whole privacy promise for outgoing text:
 *
 *   1. reject fields the form does not carry (a register, a map or a token is
 *      never forwarded, and the refusal names no field and no value),
 *   2. mask every string value with the map of the WHOLE party register,
 *   3. serialise once,
 *   4. run the last guard on that exact string, case-insensitively.
 *
 * A guard hit refuses locally: no body is returned, so no caller can reach
 * fetch with it. The string is never changed after the guard saw it.
 */

/** Refusals never quote the text they found; a message is shown to the advocate. */
const REFUSAL_MESSAGE = 'A party name would have left the browser, so nothing was sent';
const BAD_REQUEST_MESSAGE = 'The request is not one of the forms the relay accepts';
const UNKNOWN_FIELD_MESSAGE = 'The request carries a field the relay does not accept';
const UNKNOWN_OP_MESSAGE = 'The request names a route the relay does not have';

type Refusal = { ok: false; code: 'unmasked_name' | 'bad_request'; message: string };

const badRequest = (message: string = BAD_REQUEST_MESSAGE): Refusal => ({ ok: false, code: 'bad_request', message });
const refusedUnmasked = (): Refusal => ({ ok: false, code: 'unmasked_name', message: REFUSAL_MESSAGE });

const MODEL_TASKS: readonly ModelTask[] = ['extract', 'draft_section', 'revise_section', 'support_check'];
const IK_OPS: readonly IkOperation[] = ['search', 'meta', 'doc', 'fragment'];

const MODEL_KEYS: Readonly<Record<ModelTask, readonly string[]>> = {
  extract: ['matterId', 'requestId', 'task', 'maskedText', 'today'],
  draft_section: ['matterId', 'requestId', 'task', 'sectionId', 'matter', 'context', 'authorities', 'docType', 'language', 'today'],
  revise_section: ['matterId', 'requestId', 'task', 'sectionId', 'matter', 'context', 'authorities', 'current', 'instruction', 'docType', 'language', 'today', 'reviseVersion'],
  support_check: ['matterId', 'requestId', 'task', 'proposition', 'passage'],
};

const IK_KEYS: Readonly<Record<IkOperation, readonly string[]>> = {
  search: ['query', 'page'],
  meta: ['docId'],
  doc: ['docId'],
  fragment: ['docId', 'query'],
};

/** Only these bodies carry free text; a numeric document id is not text to send. */
const CARRIES_FREE_TEXT: Readonly<Record<keyof OutgoingBodies, boolean>> = {
  model: true,
  search: true,
  fragment: true,
  meta: false,
  doc: false,
};

const DOC_ID = /^[0-9]{1,12}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const hasText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isWholeNumber = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min;

/** Today's date in India (YYYY-MM-DD) as the app sends it; a field a client may leave out. */
const isIsoDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const utc = new Date(Date.UTC(year!, month! - 1, day!));
  return utc.getUTCFullYear() === year && utc.getUTCMonth() === month! - 1 && utc.getUTCDate() === day;
};

const hasUnknownKey = (value: Record<string, unknown>, allowed: readonly string[]): boolean =>
  Object.keys(value).some((key) => !allowed.includes(key));

const isModelTask = (value: unknown): value is ModelTask =>
  typeof value === 'string' && (MODEL_TASKS as readonly string[]).includes(value);
const isIkOperation = (value: unknown): value is IkOperation =>
  typeof value === 'string' && (IK_OPS as readonly string[]).includes(value);

const validateModel = (request: Record<string, unknown>): string | null => {
  const task = request.task;
  if (!isModelTask(task)) return 'The request names a task the relay does not accept';
  if (hasUnknownKey(request, MODEL_KEYS[task])) return UNKNOWN_FIELD_MESSAGE;
  if (!hasText(request.matterId) || !hasText(request.requestId)) return 'The request is missing its matter or request id';
  // Today's date in India belongs to a draft, a revision and an extraction; an older client carries none.
  if (request.today !== undefined && !(task !== 'support_check' && isIsoDay(request.today))) {
    return 'The request carries a date the relay does not accept';
  }

  switch (task) {
    case 'extract':
      return hasText(request.maskedText) ? null : 'The request carries no text to work on';
    case 'draft_section':
      return validateDraftSection(request);
    case 'revise_section':
      return validateReviseSection(request);
    case 'support_check':
      return hasText(request.proposition) && hasText(request.passage) ? null : 'The request is missing its claim or passage';
  }
};

const validateDraftSection = (request: Record<string, unknown>): string | null => {
  if (!hasText(request.sectionId) || !isRecord(request.matter)) return 'The request is missing its section or matter';
  if (!Array.isArray(request.context)) return 'The request carries unreadable context';
  if (!Array.isArray(request.authorities)) return 'The request carries unreadable authorities';
  // The one language a request may ask for is Hindi, as the exact value the relay reads. Anything else is refused here,
  // before the body exists, and an English request carries no field at all.
  if (request.language !== undefined && request.language !== 'hi') {
    return 'The request asks for a language the relay does not accept';
  }
  // A request of a document type after version 1 names its type, and both the type and the section are section
  // keys (apiNext.ts). A version 1 request carries no docType at all and keeps its own rule.
  const docType = request.docType;
  if (docType !== undefined) {
    if (!isText(docType) || !DOC_KEY_PATTERN.test(docType)) return 'The request names a document type the relay does not accept';
    if (!V1_DOC_TYPES.includes(docType) && !DOC_KEY_PATTERN.test(request.sectionId as string)) {
      return 'The request names a section the relay does not accept';
    }
  }
  return null;
};

const validateReviseSection = (request: Record<string, unknown>): string | null => {
  const reason = validateDraftSection(request);
  if (reason !== null) return reason;
  if (!isRecord(request.current)) return 'The request carries no current section';
  return isText(request.instruction) ? null : 'The request carries an instruction that is not text';
};

/** The one refusal that the advocate can put right: the search text is too long. */
export const IK_QUERY_TOO_LONG = 'The search text is longer than the relay accepts';

const validateIk = (op: IkOperation, request: Record<string, unknown>): string | null => {
  if (hasUnknownKey(request, IK_KEYS[op])) return UNKNOWN_FIELD_MESSAGE;
  if (op === 'search' || op === 'fragment') {
    if (!hasText(request.query)) return 'The request carries no search text';
    if ((request.query as string).length > MAX_IK_QUERY_CHARS) return IK_QUERY_TOO_LONG;
  }
  if (op === 'search' && !isWholeNumber(request.page, 0)) return 'The page is not a whole page number';
  if (op === 'meta' || op === 'doc' || op === 'fragment') {
    if (!isText(request.docId) || !DOC_ID.test(request.docId)) return 'The document id is not one the relay accepts';
  }
  return null;
};

/** A map with no entry cannot mask anything, so any text at all is refused. */
// Hidden words are no party: with only those in the register the names in a text are still unknown to the app.
const registerIsEmpty = (map: MaskMap): boolean => !isRecord(map) || !Array.isArray(map.entries)
  || map.entries.every((entry) => isRecord(entry) && entry.hidden === true);

// Canonical spelling for a name comparison: NFC, the space-like no-break characters made one
// space, whitespace collapsed, case folded. The same text written with a combining mark or a
// different space must still match the register.
const canonical = (text: string): string =>
  text.normalize('NFC').replace(/[\u00A0\u2007\u2009\u202F]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * True when the text holds a register name or alias as a whole word: E21 refuses such a query
 * on the device, before any substitution, so a name never reaches the service at all.
 */
const holdsRegisterName = (text: string, map: MaskMap): boolean => {
  if (!isRecord(map) || !Array.isArray(map.entries)) return false;
  const haystack = canonical(text);
  return map.entries.some((entry) => {
    if (!isRecord(entry) || !isText(entry.original)) return false;
    const needle = canonical(entry.original);
    if (needle === '') return false;
    let from = haystack.indexOf(needle);
    while (from !== -1) {
      const before = from === 0 ? '' : haystack.charAt(from - 1);
      const after = haystack.charAt(from + needle.length);
      const boundedBefore = before === '' || !/[^\s.,;:!?'"()[\]-]/.test(before);
      const boundedAfter = after === '' || !/[^\s.,;:!?'"()[\]-]/.test(after);
      if (boundedBefore && boundedAfter) return true;
      from = haystack.indexOf(needle, from + 1);
    }
    return false;
  });
};

// The row is left out only when nothing but an alias of the register meets its words. A party's own name, a hidden
// word, a guard entry and every entry of unknown origin keep the row in, to be read like typed text.
const meetsMoreThanAliases = (texts: readonly string[], map: MaskMap): boolean => {
  if (!isRecord(map) || !Array.isArray(map.entries)) return true;
  const entries = map.entries.filter((entry) => !isAliasOnlyEntry(entry));
  return entries.length > 0 && texts.some((text) => findUnmasked(text, { entries }).length > 0);
};

interface AppRowRef { path: (string | number)[]; row: { readonly question: string; readonly answer: string } }

// Copies the request with every app-written row's fixed text replaced by empty strings, remembering where each row
// stands so it can be put back after the guard, exactly as it was built.
const stripAppRows = (value: unknown, map: MaskMap, path: (string | number)[], rows: AppRowRef[]): unknown => {
  if (Array.isArray(value)) return value.map((item, at) => stripAppRows(item, map, [...path, at], rows));
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value) as unknown;
    if (proto === Object.prototype || proto === null) {
      if (isAppWrittenRow(value) && !meetsMoreThanAliases([value.question, value.answer], map)) {
        rows.push({ path, row: value });
        return { question: '', answer: '' };
      }
      const out: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(value)) out[key] = stripAppRows(item, map, [...path, key], rows);
      return out;
    }
  }
  return value;
};

const restoreAppRows = (root: Record<string, unknown>, rows: readonly AppRowRef[]): void => {
  for (const { path, row } of rows) {
    if (path.length === 0) continue;
    let at: unknown = root;
    for (let i = 0; i < path.length - 1; i += 1) {
      if (at === null || typeof at !== 'object') { at = null; break; }
      at = (at as Record<string | number, unknown>)[path[i]!];
    }
    if (at !== null && typeof at === 'object') {
      (at as Record<string | number, unknown>)[path[path.length - 1]!] = row;
    }
  }
};

const QUERY_NAME_MESSAGE = 'The search text holds a party name, so nothing was sent';

// matter.paperSides holds two plain side words. A party registered under the name of one of them lets masking
// change a word, and the relay refuses the whole draft over the shape.
const sameSideWords = (before: unknown, after: unknown): boolean => {
  if (!isRecord(before) || !isRecord(after)) return false;
  return (['petitioner', 'respondent'] as const).every((side) => {
    const was = before[side];
    const now = after[side];
    return typeof was === 'string' && was === now;
  });
};

// The singular of a printed side word: the title's plural is the label's stem plus 's', 'ies' or 'गण' (partyLabel).
const singularOf = (word: string): string => {
  if (word.endsWith('गण')) return word.slice(0, -'गण'.length);
  if (/[^aeiou]ies$/iu.test(word)) return `${word.slice(0, -3)}y`;
  if (/s$/iu.test(word) && !/ss$/iu.test(word)) return word.slice(0, -1);
  return word;
};

// True when masking would change the word or the guard would read a registered name in it.
const maskChangesOrRefuses = (word: string, map: MaskMap): boolean =>
  (maskDeep(word, map) as unknown) !== word || findUnmasked(JSON.stringify(word), map).length > 0;

type SideRisk = { field: boolean; plural: boolean };

// A party registered under the singular of a printed plural (Applicant beside Applicants, प्रार्थी beside प्रार्थीगण)
// leaves the plural unchanged by masking while the guard still reads the name in it, or the singular is what
// masking would change. Either way the side words cannot travel as they stand.
const sideWordsAtRisk = (sides: unknown, map: MaskMap): SideRisk => {
  const risk: SideRisk = { field: false, plural: false };
  if (!isRecord(sides)) return risk;
  for (const side of ['petitioner', 'respondent'] as const) {
    const word = sides[side];
    if (typeof word !== 'string') continue;
    const singular = singularOf(word);
    const atRisk = maskChangesOrRefuses(word, map)
      || (singular !== word && maskChangesOrRefuses(singular, map));
    if (!atRisk) continue;
    risk.field = true;
    if (singular !== word) risk.plural = true;
  }
  return risk;
};

// The request without the side words at risk: the paperSides field and the app's own side-words row are both left
// out, so neither the guard nor the relay sees a registered name in the plural word.
const withoutSideWords = (request: Record<string, unknown>): Record<string, unknown> => {
  if (!isRecord(request.matter)) return request;
  const matter = { ...request.matter };
  delete matter.paperSides;
  if (Array.isArray(matter.answers)) {
    matter.answers = matter.answers.filter((row) => !(isRecord(row) && row.question === PAPER_SIDE_WORDS_QUESTION));
  }
  return { ...request, matter };
};

// When masking changed either word, or the word or its singular would show a registered name, the whole
// paperSides field is left out of the masked body; the map and every hiding rule stay as they are, so nothing else
// is hidden less than before.
const dropChangedPaperSides = (request: Record<string, unknown>, masked: Record<string, unknown>, map: MaskMap): void => {
  if (!isRecord(request.matter) || !isRecord(masked.matter)) return;
  const before: unknown = request.matter.paperSides;
  const after: unknown = masked.matter.paperSides;
  if (before === undefined || after === undefined
    || (sameSideWords(before, after) && !sideWordsAtRisk(before, map).field)) return;
  const matter = { ...masked.matter };
  delete matter.paperSides;
  masked.matter = matter;
};

export const buildOutgoing: BuildOutgoing = <Op extends keyof OutgoingBodies>(
  op: Op,
  request: OutgoingBodies[Op],
  map: MaskMap,
): { ok: true; body: OutgoingBody<Op> } | Refusal => {
  const raw: unknown = request;
  const kind: unknown = op;
  if (typeof kind !== 'string' || !Object.hasOwn(CARRIES_FREE_TEXT, kind)) return badRequest(UNKNOWN_OP_MESSAGE);
  if (!isRecord(raw)) return badRequest();

  let reason: string | null;
  if (kind === 'model') reason = validateModel(raw);
  else if (isIkOperation(kind)) reason = validateIk(kind, raw);
  else reason = UNKNOWN_OP_MESSAGE;
  if (reason !== null) return badRequest(reason);

  if (CARRIES_FREE_TEXT[kind as keyof OutgoingBodies] && registerIsEmpty(map)) return refusedUnmasked();

  // E21: a search or fragment query that holds a register name is refused before any
  // substitution. Masking would hide the name behind a token; the rule is not to ask at all.
  // The guard reads the spellings that the plain comparison misses ("ravi-das", a ligature, a joiner).
  if ((kind === 'search' || kind === 'fragment')
    && (holdsRegisterName(raw.query as string, map) || findUnmasked(raw.query as string, map).length > 0)) {
    return { ok: false, code: 'unmasked_name', message: QUERY_NAME_MESSAGE };
  }

  // Mask before serialising, never after: the guard must see exactly the bytes
  // that would be sent, and it must see them only once. The day in India is
  // the app's own field, never the advocate's words: it is left out of masking
  // and written into the request after it, so no alias can be masked into it
  // and no alias can refuse the request through it.
  const sideWords = isRecord(raw.matter) ? raw.matter.paperSides : undefined;
  const sidesAtRisk = isRecord(raw.matter) ? sideWordsAtRisk(sideWords, map) : { field: false, plural: false };
  // A plural side word the guard reads as a registered name would refuse the whole request: the app's own
  // side-words row that prints it is left out with the field before masking.
  const safeRaw = sidesAtRisk.plural ? withoutSideWords(raw) : raw;
  const hasToday = Object.hasOwn(safeRaw, 'today');
  const withoutToday = Object.fromEntries(Object.entries(safeRaw).filter(([key]) => key !== 'today'));
  // An app-written row's fixed text follows the same rule: left out of masking and of the guard, then written back
  // just as it was built. A row whose words came from the advocate, or that meets a party's own
  // name or a hidden word, is left in.
  const appRows: AppRowRef[] = [];
  const stripped = stripAppRows(withoutToday, map, [], appRows) as Record<string, unknown>;
  const maskedRest = maskDeep(stripped, map) as Record<string, unknown>;
  dropChangedPaperSides(safeRaw, maskedRest, map);
  const masked: Record<string, unknown> = hasToday ? { ...maskedRest, today: safeRaw.today } : maskedRest;

  // The last guard reads the bytes that would be sent with the app's own day
  // emptied and the app's own rows left empty: neither the guard nor masking
  // ever reads or changes those values.
  const guardJson = JSON.stringify(hasToday ? { ...masked, today: '' } : masked);
  if (findUnmasked(guardJson, map).length > 0) return refusedUnmasked();

  // Nothing may be added after the guard: the branded body holds this string. Putting the app's own row text back
  // restores only what was built, never the advocate's words.
  restoreAppRows(masked, appRows);
  const json = JSON.stringify(masked);
  if (typeof json !== 'string') return badRequest();

  return { ok: true, body: { op, json } as OutgoingBody<Op> };
};
