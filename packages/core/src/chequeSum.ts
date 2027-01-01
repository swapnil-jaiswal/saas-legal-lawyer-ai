// The sum a section 138 notice demands, beside the sum of the cheque. A notice that demands another sum than the
// cheque amount may be invalid, so a new draft is held back while the two differ. One way through: a part payment is
// endorsed on the cheque and the advocate demands the balance; that confirmation stands for exactly the two sums it
// was given for. Pure: no I/O, no clock, no DOM.
import type { MatterBodyV1 } from './matter';
import { readAmount } from './amountWords';
import { docAnswerOf } from './docAnswers';
import { amountText, demandFigures, toAsciiDigits } from './noticeDemand';
import { isNewPaperLayout } from './paperLayout';
import { revisionInForce } from './sections';

/** Stored beside the answers of the paper, but no question of its own: it never travels to a model. */
export const PART_PAYMENT_KEY = 'cheque_part_payment';

// A sum written in words, or with a word of scale: the figures beside it may not be the whole demand, so the check
// leaves such a demand to its note.
const SUM_BY_WORDS = /(?<![\p{L}\p{M}])(?:hundred|thousands?|lakhs?|lacs?|crores?|सौ|हजार|हज़ार|हज़ार|लाख|करोड|करोड़|करोड़)(?![\p{L}\p{M}])/iu;

export interface ChequeSumMismatch {
  cheque: string; demanded: string;
  /** The notice demands less than the cheque: only then can a part payment explain it. */
  lower: boolean;
  /** The two sums as the confirmation stores them. */
  pair: string;
}

// The sum repeated in words, in brackets straight after its figure: "Rs. 4,000 (Rupees four thousand only)". It
// names no second sum, so the comparison reads the figure alone.
const SUM_IN_WORDS = /([\d\u0966-\u096F](?:\s*\/[-\u2013\u2014=]{1,2})?)\s*\([^()\d\u0966-\u096F]*\)/gu;

/**
 * The sums of a new section 138 notice whose demand does not hold the cheque amount. Interest or costs asked for
 * beside the exact cheque amount are no mismatch, and neither are several figures that add up to it; a figure that
 * cannot be read leaves the matter to the note of the check.
 */
export const chequeSumMismatch = (m: MatterBodyV1, given?: readonly string[]): ChequeSumMismatch | null => {
  if (m.docTypeId !== 'notice_ni_138' || !isNewPaperLayout(m)) return null;
  const typed = docAnswerOf(m.docAnswers, 'cheque_amount');
  if (typeof typed !== 'string' || typed.trim() === '') return null;
  const cheque = readAmount(toAsciiDigits(typed.trim()));
  if (!cheque.complete || cheque.value === null) return null;
  const texts = given ?? (revisionInForce(m.sections.notice_body)?.paragraphs ?? []).map((p) => p.text);
  const read = texts.map((text) => text.replace(SUM_IN_WORDS, '$1')).filter((text) => demandFigures([text]).length > 0);
  if (read.some((text) => SUM_BY_WORDS.test(text))) return null;
  const figures = demandFigures(read);
  const values = figures.map((one) => one.value).filter((value): value is number => value !== null);
  if (values.length === 0 || values.length !== figures.length) return null;
  const sum = Math.round(cheque.value * 100);
  if (values.includes(sum) || values.reduce((total, value) => total + value, 0) === sum) return null;
  return { cheque: amountText(typed.trim()), demanded: figures.map((one) => amountText(one.text)).join(' + '),
    lower: Math.max(...values) < sum, pair: [sum, ...values].join('|') };
};

/** True only while the confirmation was given for exactly the two sums the notice holds now. */
export const partPaymentConfirmed = (m: MatterBodyV1, mismatch: ChequeSumMismatch | null): boolean =>
  mismatch !== null && mismatch.lower && docAnswerOf(m.docAnswers, PART_PAYMENT_KEY) === mismatch.pair;

/** Stores or takes back the confirmation for the two sums of now; nothing is stored where no balance is demanded. */
export const withPartPayment = (m: MatterBodyV1, confirmed: boolean): MatterBodyV1 => {
  const mismatch = chequeSumMismatch(m);
  const answers = { ...(m.docAnswers ?? {}) };
  delete answers[PART_PAYMENT_KEY];
  if (confirmed && mismatch !== null && mismatch.lower) answers[PART_PAYMENT_KEY] = mismatch.pair;
  const next: MatterBodyV1 = { ...m };
  if (Object.keys(answers).length > 0) next.docAnswers = answers;
  else delete next.docAnswers;
  return next;
};
