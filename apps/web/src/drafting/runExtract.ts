// Extraction: proposed facts, chronology and questions out of the pasted order and the bare facts.
// The pasted text goes out only masked, the answer is grounded against that same masked text, and
// real names come back only after every check has run.
import type { ExtractRequest } from '@arzi/core/api';
import type * as M from '@arzi/core/matter';
import type { ClientErrorCode, DraftingResult, RunExtract } from '../contract';
import { answersThis, hasStrangeToken } from './answerChecks';

const NO_REGISTER = 'No party name is in the register yet, so no request can be sent';
const NOTHING_PASTED = 'There is no order text and no bare fact yet, so there is nothing to extract';
const LEFT_OUT = 'A fact or date was left out because it named a person who is not in your list of parties. Is everyone in the order listed as a party?';
const CUT_OFF = 'The answer stopped before its end, so facts or dates may be missing. Does the last part of the order hold anything that is not listed here?';
const INVALID_OUTPUT = 'The model answer is not an extraction this app can read';

/** A refusal before or during the call. The matter is never touched on this path. */
const failed = (code: ClientErrorCode, message: string, retryable: boolean): DraftingResult =>
  ({ ok: false, code, message, retryable });

/** The pasted order and the bare facts as one text. An empty part is left out, not padded. */
const pastedText = (matter: M.MatterBodyV1): string =>
  [matter.impugnedOrder?.text.trim() ?? '', matter.bareFacts.trim()]
    .filter((part) => part !== '')
    .join('\n\n');

/**
 * Extracts from the pasted order and bare facts.
 *
 * The order is fixed: mask the whole register, mask the pasted text, build, call, parse, ground on the
 * masked text that was sent, then unmask. Everything grounded is added as proposed; a quote that is not
 * verbatim becomes a question instead of a fact. The given matter is never changed, and nothing is
 * written to storage.
 */
export const runExtract: RunExtract = async ({ matterId, matter }, deps) => {
  const { build, client, core } = deps;

  // An empty register means no name can be masked, so no request is built or sent.
  const map = core.buildMaskMapFromParties(matter.parties);
  if (map.entries.length === 0) return failed('unmasked_name', NO_REGISTER, false);

  const pasted = pastedText(matter);
  if (pasted === '') return failed('bad_request', NOTHING_PASTED, false);

  const maskedText = core.maskDeep(pasted, map);

  const request: ExtractRequest = { task: 'extract', matterId, requestId: deps.newId(), maskedText };
  const body = build('model', request, map);
  if (!body.ok) return failed(body.code, body.message, false);

  // Closed or another account: nothing is sent.
  if (deps.signal?.aborted) return failed('network', '', false);

  const answer = await client.call(body.body);
  if (deps.signal?.aborted) return failed('network', '', false);
  if (!answer.ok) return failed(answer.code, answer.message, answer.retryable);

  if (!answersThis(body.body.json, answer.data)) return failed('invalid_output', INVALID_OUTPUT, false);

  const parsed = core.parseExtractOutput(answer.data.output);
  if (parsed === null) return failed('invalid_output', INVALID_OUTPUT, false);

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

  // Real names come back only here, after grounding has run on the masked text.
  const added = core.unmaskDeep(
    { facts: grounded.facts, chronology: grounded.chronology, questions: [...grounded.questions, ...notices] }, map);

  return {
    ok: true,
    matter: {
      ...matter,
      facts: [...matter.facts, ...added.facts],
      chronology: [...matter.chronology, ...added.chronology],
      questions: [...matter.questions, ...added.questions],
    },
    usage: answer.data.usage,
    addedQuestions: added.questions.length,
  };
};
