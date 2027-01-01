// Extraction: proposed facts, chronology and questions out of the pasted order and the bare facts.
// The pasted text goes out only masked, the answer is grounded against that same masked text, and
// real names come back only after every check has run.
import type { ExtractRequest } from '@arzi/core/api';
import { EXTRACT_NOTICES } from '@arzi/core/clientQuestions';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import type { ClientErrorCode, DraftingResult, RunExtract } from '../contract';
import { answersThis, hasStrangeToken } from './answerChecks';
import { withRequestHidden } from './docAnswerNames';
import { guardLinkedRequest, withLeaveSkip } from './caseGuardRequest';
import { translate } from '@arzi/core/i18n';
import { indiaDay } from '@arzi/core/indiaTime';
import { sharedWordKeepsOwnMark } from '@arzi/core/paperLayout';

const NO_REGISTER = 'No party name is in the register yet, so no request can be sent';
const NOTHING_PASTED = 'There is no order text and no bare fact yet, so there is nothing to extract';
const LEFT_OUT = EXTRACT_NOTICES.leftOut;
const CUT_OFF = EXTRACT_NOTICES.cutOff;
// A cut-off answer with no readable output: told in the same words the cut-off fault shows, never as a bad answer.
const CUT_OFF_FAILED = 'The answer stopped before its end, so no facts or dates were read. Try again, or paste a shorter order.';
const INVALID_OUTPUT = 'The model answer is not an extraction this app can read';
/** The held failure's words: the hook tells it as a question to answer, never as a refused answer. */
export const NAMES_FIRST = translate('en', 'case_names.answer_first');

/** A refusal before or during the call. The matter is never touched on this path. */
const failed = (code: ClientErrorCode, message: string, retryable: boolean,
  stop?: Extract<DraftingResult, { ok: false }>['stop']): DraftingResult =>
  ({ ok: false, code, message, retryable, ...(stop === undefined ? {} : { stop }) });

/**
 * The pasted order and the bare facts as one text. An empty part is left out, not padded. This is the one place the
 * extraction's text is put together: the confirmation sheet masks this very text for its "Exact text" and the request
 * sends it masked, so what the advocate reads is what is sent, byte for byte.
 */
export const extractText = (matter: M.MatterBodyV1): string =>
  [matter.impugnedOrder?.text.trim() ?? '', matter.bareFacts.trim()]
    .filter((part) => part !== '')
    .join('\n\n');

/**
 * The map the extraction is masked with: the register, and every unregistered name and number in the text as the
 * register leaves it. The confirmation sheet and the request both read it here, so the sheet shows what is sent.
 */
export const extractMaskMap = (matter: M.MatterBodyV1, registerMap: MaskMap,
  maskDeep: <T>(value: T, map: MaskMap) => T): MaskMap => {
  const pasted = extractText(matter);
  const maskedText = maskDeep(pasted, registerMap);
  return withRequestHidden(registerMap, null, matter, { task: 'extract', maskedText }, { task: 'extract', maskedText: pasted });
};

// ---- A quotation is the advocate's own words --------------------------------------------------------
// Masking replaces a registered name with a token and copies every character outside a name as typed. So the masked
// text can be walked beside the paste, and each token put back on the very name it stands for. A quotation is then cut
// from the paste at the span of the masked quote: never rebuilt from the register, which would print the party's main
// spelling where the advocate's paste said something else (an alias, a lowercase form, a line break).

const TOKEN_ANYWHERE = /\[\[PARTY_\d+\]\]/g;

// A name is short. A token whose name cannot be found within this many characters is not placed, and its quotation is
// left out rather than guessed.
const NAME_LIMIT = 400;
// How many places the text after a token is tried in before its name is called uncertain.
const NAME_TRIES = 16;

const escapePattern = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The masked text in pieces: a token, then the text between tokens, in order, both ends included. */
const maskPieces = (masked: string): { token: string | null; text: string }[] => {
  const pieces: { token: string | null; text: string }[] = [];
  let last = 0;
  for (const match of masked.matchAll(TOKEN_ANYWHERE)) {
    const at = match.index ?? 0;
    pieces.push({ token: null, text: masked.slice(last, at) });
    pieces.push({ token: match[0], text: '' });
    last = at + match[0].length;
  }
  pieces.push({ token: null, text: masked.slice(last) });
  return pieces;
};

/**
 * Where the name behind one token ends in the paste: the first place at or after `from` where the text after the
 * token resumes, and where the text between masks to that very token. Null when no such place can be shown, so a
 * quotation is left out instead of pointing at the wrong words.
 */
const nameEnd = (pasted: string, from: number, token: string, after: string,
  masks: (text: string, token: string) => boolean): number | null => {
  const ends: number[] = [];
  if (after === '') {
    // Nothing follows the token: the name runs to the end, or up to the next token.
    ends.push(pasted.length);
    for (let end = from + 1; end < pasted.length && ends.length <= NAME_LIMIT; end += 1) ends.push(end);
  } else {
    let seek = from;
    while (ends.length < NAME_TRIES) {
      const at = pasted.indexOf(after, seek);
      if (at < 0) break;
      ends.push(at);
      seek = at + 1;
    }
  }
  for (const end of ends) {
    if (end > from && masks(pasted.slice(from, end), token)) return end;
  }
  return null;
};

/**
 * Where every point of the masked text sits in the advocate's paste, or null where a token's name could not be
 * placed. Nothing after an unplaced token is placed either, so a span that crosses it is never quoted.
 */
const pasteOffsets = (pasted: string, masked: string, masks: (text: string, token: string) => boolean): (number | null)[] => {
  const offsets: (number | null)[] = new Array<number | null>(masked.length + 1).fill(null);
  const pieces = maskPieces(masked);
  let at = 0;   // point in the masked text
  let inPaste = 0;   // the same point in the paste
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index] as { token: string | null; text: string };
    if (piece.token === null) {
      if (!pasted.startsWith(piece.text, inPaste)) return offsets;
      for (let step = 0; step <= piece.text.length; step += 1) offsets[at + step] = inPaste + step;
      at += piece.text.length;
      inPaste += piece.text.length;
      continue;
    }
    const after = pieces[index + 1]?.text ?? '';
    const end = nameEnd(pasted, inPaste, piece.token, after, masks);
    if (end === null) return offsets;
    offsets[at] = inPaste;
    offsets[at + piece.token.length] = end;
    at += piece.token.length;
    inPaste = end;
  }
  return offsets;
};

/**
 * The spans of the masked text the quote stands at, a run of whitespace standing for each space the model typed.
 * The pattern is looked for at every place it could start, so two passages that overlap are both found. A quote of
 * two tokens side by side in a run of same-named tokens stands at two overlapping passages, and the first one found
 * is not the whole answer: the advocate's words differ at the second, so both are cut and compared.
 */
const quoteSpans = (masked: string, quote: string): { start: number; end: number }[] => {
  const words = quote.replace(/\s+/gu, ' ').trim().split(' ').filter((word) => word !== '');
  if (words.length === 0) return [];
  const pattern = new RegExp(`(?=(${words.map(escapePattern).join('\\s+')}))`, 'gu');
  const spans: { start: number; end: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(masked)) !== null) {
    const found = match[1] ?? '';
    spans.push({ start: match.index, end: match.index + found.length });
    // A lookahead match is empty, so the search is moved on by hand: one whole character past this place. One half of a
    // character of two units (an emoji) would send the search back to where it stands, for ever.
    pattern.lastIndex = match.index + ((masked.codePointAt(match.index) ?? 0) > 0xffff ? 2 : 1);
  }
  return spans;
};

/**
 * The quotation a fact or an entry may show: the advocate's own words at the span of the masked quote. None when the
 * span is not certain, which is when the quote stands nowhere in the paste, at no place that can be shown, or at
 * several places with different words. A fact then keeps its text and carries no quotation, as one typed by the
 * advocate does (matter.ts: Fact.quote) and is shown without a blockquote (FactsAndDates.tsx).
 */
const quotationOf = (masked: string, pasted: string, quote: string, offsets: readonly (number | null)[]): string | null => {
  const found = new Set<string>();
  for (const span of quoteSpans(masked, quote)) {
    const start = offsets[span.start];
    const end = offsets[span.end];
    // A span that cannot be placed leaves the whole quotation uncertain: another place may say it otherwise.
    if (start === null || start === undefined || end === null || end === undefined || end <= start) return null;
    found.add(pasted.slice(start, end));
  }
  return found.size === 1 ? ([...found][0] ?? null) : null;
};

/**
 * Extracts from the pasted order and bare facts.
 *
 * The order is fixed: mask the whole register, mask the pasted text, build, call, parse, ground on the
 * masked text that was sent, then unmask. Everything grounded is added as proposed; a quote that is not
 * verbatim becomes a question instead of a fact. A quotation is cut from the advocate's own paste where the
 * masked quote matched, never put back from the register. The given matter is never changed, and nothing is
 * written to storage.
 */
export const runExtract: RunExtract = async (input, deps) => {
  const { matterId, matter: givenMatter, people } = input;
  const { build, client, core } = deps;

  // An empty register means no name can be masked, so no request is built or sent.
  const registerMap = core.buildMaskMapFromParties(givenMatter.parties, { sharedWordOwnToken: sharedWordKeepsOwnMark(givenMatter) });
  if (registerMap.entries.every((entry) => entry.hidden === true)) return failed('unmasked_name', NO_REGISTER, false);

  const pastedBefore = extractText(givenMatter);
  if (pastedBefore === '') return failed('bad_request', NOTHING_PASTED, false);

  const requestId = deps.newId();
  const firstMap = extractMaskMap(givenMatter, registerMap, core.maskDeep);
  const firstRequest: ExtractRequest = { task: 'extract', matterId, requestId,
    maskedText: core.maskDeep(pastedBefore, firstMap), today: indiaDay(Date.now()) };
  // The guard reads the paste as the advocate typed it: words the party map already covers must not hide a longer name.
  const guarded = guardLinkedRequest({ matter: givenMatter, people: people ?? null,
    build: () => ({ ...firstRequest, maskedText: pastedBefore }),
    newId: deps.newId, names: input.names ?? input.nameGate?.names() ?? { choices: null, leaves: {} } });
  if (guarded.open.length > 0) {
    input.nameGate?.ask(guarded.open, input.retry ?? (() => { void runExtract(input, deps); }));
    return failed('unmasked_name', NAMES_FIRST, false);
  }
  const matter = guarded.matter;

  // The same map masks the body and unmasks the reply, so the advocate's own words come back whole.
  const guardedRegisterMap = core.buildMaskMapFromParties(matter.parties, { sharedWordOwnToken: sharedWordKeepsOwnMark(matter) });
  const map = withLeaveSkip(extractMaskMap(matter, guardedRegisterMap, core.maskDeep), guarded.leave);
  const pasted = extractText(matter);
  const maskedText = core.maskDeep(pasted, map);

  const request: ExtractRequest = { task: 'extract', matterId, requestId, maskedText, today: indiaDay(Date.now()) };
  const body = build('model', request, map);
  if (!body.ok) return failed(body.code, body.message, false);

  // Closed or another account: nothing is sent.
  if (deps.signal?.aborted) return failed('network', '', false);

  const answer = await client.call(body.body);
  if (deps.signal?.aborted) return failed('network', '', false);
  if (!answer.ok) return failed(answer.code, answer.message, answer.retryable, answer.stop);

  // L4: the reply must belong to this very request and task before any of its marks are read, so a cut-off answer
  // meant for another request is refused as a wrong answer, never shown as this request's cut-off.
  if (!answersThis(body.body.json, answer.data)) return failed('invalid_output', INVALID_OUTPUT, false);

  // The cut-off mark is read next: a cut-off reply may carry no output at all, and that must still be told as cut
  // off, not as an answer this app cannot read.
  if (answer.data.truncated && answer.data.output === null) return failed('invalid_output', CUT_OFF_FAILED, false);

  const parsed = core.parseExtractOutput(answer.data.output);
  if (parsed === null) {
    return failed('invalid_output', answer.data.truncated ? CUT_OFF_FAILED : INVALID_OUTPUT, false);
  }

  // A placeholder of no party here stands for nobody, so what carries it is left out and asked about.
  const known = new Set(map.entries.map((entry) => entry.token));
  const isOurs = (item: unknown): boolean => !hasStrangeToken(JSON.stringify(item), known);
  const usable = { facts: parsed.facts.filter(isOurs), chronology: parsed.chronology.filter(isOurs), questions: parsed.questions.filter(isOurs) };
  const leftOut = parsed.facts.length + parsed.chronology.length - usable.facts.length - usable.chronology.length;

  // Grounding judges the masked answer against the very text that was sent, so an ungrounded quote
  // is asked about rather than stored.
  const grounded = core.groundExtraction(usable, maskedText, deps.now(), deps.newId);

  const ask = (text: string): M.Question => ({
    id: deps.newId(), origin: 'extraction', sectionId: null, text, factKey: null, status: 'open', answer: null,
    createdAt: deps.now(), answeredAt: null,
  });
  const notices = [...(leftOut > 0 ? [ask(LEFT_OUT)] : []), ...(answer.data.truncated ? [ask(CUT_OFF)] : [])];

  // Real names come back only here, after grounding has run on the masked text. A quotation is never put back from
  // the register: it is cut from the advocate's own paste, where the masked quote matched.
  const named = core.unmaskDeep(
    { facts: grounded.facts, chronology: grounded.chronology, questions: [...grounded.questions, ...notices] }, map);

  // The offsets are worked out once, and only when something grounded carries a quotation to place.
  let offsets: readonly (number | null)[] | null = null;
  // A short name can have a token of its own beside another person's name ("S/o Balmir Qoshelle"). Read alone it is the
  // party's, so the words are also read against that one token.
  const standsFor = (text: string, token: string): boolean => core.maskDeep(text, map) === token
    || core.maskDeep(text, { entries: map.entries.filter((entry) => entry.token === token) }) === token;
  const offsetsOf = (): readonly (number | null)[] =>
    (offsets ??= pasteOffsets(pasted, maskedText, standsFor));
  const quotation = (quote: string): string | null => quotationOf(maskedText, pasted, quote, offsetsOf());

  return {
    ok: true,
    matter: {
      ...matter,
      facts: [...matter.facts, ...named.facts.map((fact, at) =>
        ({ ...fact, quote: quotation(grounded.facts[at]?.quote ?? '') }))],
      chronology: [...matter.chronology, ...named.chronology.map((entry, at) => {
        const quote = quotation(grounded.chronology[at]?.quote ?? '');
        // Without a quote a row reads as one the advocate typed, and prints: this one is still only proposed.
        return quote === null ? { ...entry, quote, proposedBy: 'model' as const } : { ...entry, quote };
      })],
      questions: [...matter.questions, ...named.questions],
    },
    usage: answer.data.usage,
    addedQuestions: named.questions.length,
  };
};
