// The sum a section 138 notice demands, beside the sum of the cheque. A notice that demands another sum than the
// cheque amount may be invalid, so a new draft is held back while the two differ. The app never judges from the words
// of the demand what a sum is for: the advocate says so, and the answer stands for exactly the sums it was given for. Pure: no I/O, no clock, no DOM.
import type { MatterBodyV1 } from './matter';
import { readAmount } from './amountWords';
import { docAnswerOf } from './docAnswers';
import { amountText, demandFigures, demandHasUnmarkedSum, toAsciiDigits } from './noticeDemand';
import { isNewPaperLayout } from './paperLayout';
import { revisionInForce } from './sections';

/** Stored beside the answers of the paper, but no question of its own: it never travels to a model. */
export const CHEQUE_SUM_KEY = 'cheque_sum_confirmed';

// A sum written in words, or with a word of scale: the figures beside it may not be the whole demand, so the check
// leaves such a demand to its note.
const SUM_BY_WORDS = /(?<![\p{L}\p{M}])(?:hundred|thousands?|lakhs?|lacs?|crores?|सौ|हजार|हज़ार|हज़ार|लाख|करोड|करोड़|करोड़)(?![\p{L}\p{M}])/iu;

export interface ChequeSumMismatch {
  cheque: string; demanded: string;
  /**
   * What the advocate can confirm. part: all sums together stay below the cheque, so a part payment can explain it.
   * extra: another sum stands beside the exact cheque amount. repeat: only the cheque amount itself stands there more
   * than once. null: nothing can explain the demand, one of the two sums must be corrected.
   */
  reason: 'part' | 'extra' | 'repeat' | null;
  /** The sums as the confirmation stores them. */
  pair: string;
}

// The sum repeated in words, in brackets straight after its figure: "Rs. 4,000 (Rupees four thousand only)". It
// names no second sum, so the comparison reads the figure alone. Only brackets that open with the word for rupees or
// close with "only" or its Hindi count; any other words in brackets stay and are read with the demand.
const SUM_IN_WORDS = /([\d\u0966-\u096F](?:\s*\/[-\u2013\u2014=]{1,2})?)\s*\((?:\s*(?:rupees?|rs\.?|रुपये|रुपए|रु\.?)(?![\p{L}\p{M}])[^()\d\u0966-\u096F]*|[^()\d\u0966-\u096F]*(?<![\p{L}\p{M}])(?:only|मात्र)\.?\s*)\)/giu;

/** The paragraphs whose demand names a figure, without a repetition of the sum in words. */
const demandsRead = (texts: readonly string[]): string[] =>
  texts.map((text) => text.replace(SUM_IN_WORDS, '$1')).filter((text) => demandFigures([text]).length > 0);

/** True when a demand that names a figure also counts in words, or holds a sum without its sign: the figure alone is then never said to be right. */
export const demandNeedsReading = (texts: readonly string[]): boolean =>
  demandsRead(texts).some((text) => SUM_BY_WORDS.test(text) || demandHasUnmarkedSum([text]));

/**
 * The sums of a new section 138 notice whose demand is not simply the cheque amount. Several figures that add up to
 * it are no mismatch; a figure that cannot be read leaves the matter to the note of the check.
 */
export const chequeSumMismatch = (m: MatterBodyV1, given?: readonly string[]): ChequeSumMismatch | null => {
  if (m.docTypeId !== 'notice_ni_138' || !isNewPaperLayout(m)) return null;
  const typed = docAnswerOf(m.docAnswers, 'cheque_amount');
  if (typeof typed !== 'string' || typed.trim() === '') return null;
  const cheque = readAmount(toAsciiDigits(typed.trim()));
  if (!cheque.complete || cheque.value === null) return null;
  const texts = given ?? (revisionInForce(m.sections.notice_body)?.paragraphs ?? []).map((p) => p.text);
  const read = demandsRead(texts);
  if (read.some((text) => SUM_BY_WORDS.test(text))) return null;
  const figures = demandFigures(read);
  const values = figures.map((one) => one.value).filter((value): value is number => value !== null);
  if (values.length === 0 || values.length !== figures.length) return null;
  const sum = Math.round(cheque.value * 100);
  const total = values.reduce((all, value) => all + value, 0);
  if (total === sum) return null;
  const reason = values.every((value) => value === sum) ? 'repeat' : values.includes(sum) ? 'extra' : total < sum ? 'part' : null;
  return { cheque: amountText(typed.trim()), demanded: figures.map((one) => amountText(one.text)).join(' + '),
    reason, pair: [sum, ...values].join('|') };
};

/** True only while the confirmation was given for exactly the sums the notice holds now. */
export const chequeSumConfirmed = (m: MatterBodyV1, mismatch: ChequeSumMismatch | null): boolean =>
  mismatch !== null && mismatch.reason !== null && docAnswerOf(m.docAnswers, CHEQUE_SUM_KEY) === mismatch.pair;

/** Stores or takes back the confirmation for the sums of now; nothing is stored where nothing can explain them. */
export const withChequeSumConfirmed = (m: MatterBodyV1, confirmed: boolean): MatterBodyV1 => {
  const mismatch = chequeSumMismatch(m);
  const answers = { ...(m.docAnswers ?? {}) };
  delete answers[CHEQUE_SUM_KEY];
  if (confirmed && mismatch !== null && mismatch.reason !== null) answers[CHEQUE_SUM_KEY] = mismatch.pair;
  const next: MatterBodyV1 = { ...m };
  if (Object.keys(answers).length > 0) next.docAnswers = answers;
  else delete next.docAnswers;
  return next;
};
