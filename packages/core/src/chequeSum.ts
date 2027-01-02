// The sum a section 138 notice demands, beside the sum of the cheque. A notice that does not demand the exact cheque
// amount may be invalid. The app does not judge the demand: a notice is free text, and no rule can tell for certain
// that nothing more is asked in it. So every new notice waits until the advocate has compared the two and says so
// once, for exactly this notice text and this cheque amount. Pure: no I/O, no clock, no DOM.
import type { MatterBodyV1 } from './matter';
import { readAmount, readAmountLegacy } from './amountWords';
import { docAnswerOf } from './docAnswers';
import { amountText, markedFigures, toAsciiDigits } from './noticeDemand';
import { isNewPaperLayout } from './paperLayout';
import { revisionInForce } from './sections';
import { hasVisibleText } from './visibleText';

/** Stored beside the answers of the paper, but no question of its own: it never travels to a model. */
export const CHEQUE_SUM_KEY = 'cheque_sum_confirmed';

/** The first detail of the check in a new draft: still to compare, or compared and confirmed. An old draft has neither. */
export const CHEQUE_COMPARE = 'cheque_compare';
export const CHEQUE_COMPARED = 'cheque_compared';

/**
 * cheque: the amount of the cheque in Indian grouping, or as typed where it is no plain sum. rupees: its whole rupees
 * and paise, where it is one. other: a clearly different sum in the notice or in the demand box, as the released
 * warning finds it. key: what the confirmation is stored for.
 */
export interface ChequeDemandCheck { cheque: string; rupees: number | null; paise: number; other: string | null; key: string }

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const belowHundred = (n: number): string => n < 20 ? SMALL[n] ?? ''
  : `${TENS[Math.floor(n / 10)] ?? ''}${n % 10 === 0 ? '' : ` ${SMALL[n % 10] ?? ''}`}`;
/** Whole rupees in Indian counting, in English words; null where the app does not write them. */
export const rupeesInWords = (rupees: number): string | null => {
  if (!Number.isSafeInteger(rupees) || rupees < 1 || rupees >= 1_000_000_000) return null;
  const parts: string[] = [];
  let rest = rupees;
  for (const [size, word] of [[10_000_000, 'crore'], [100_000, 'lakh'], [1000, 'thousand'], [100, 'hundred']] as const) {
    const count = Math.floor(rest / size);
    if (count > 0) parts.push(`${belowHundred(count)} ${word}`);
    rest %= size;
  }
  if (rest > 0) parts.push(belowHundred(rest));
  return parts.join(' ');
};

const HINDI = ('शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस '
  + 'बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस '
  + 'चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ '
  + 'साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी '
  + 'अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे').split(' '); // translator: check
/** Whole rupees in Indian counting, in Hindi words; null where the app does not write them. */
export const rupeesInHindi = (rupees: number): string | null => {
  if (!Number.isSafeInteger(rupees) || rupees < 1 || rupees >= 1_000_000_000) return null;
  const parts: string[] = [];
  let rest = rupees;
  for (const [size, word] of [[10_000_000, 'करोड़'], [100_000, 'लाख'], [1000, 'हज़ार'], [100, 'सौ']] as const) {
    const count = Math.floor(rest / size);
    if (count > 0) parts.push(`${HINDI[count] ?? ''} ${word}`);
    rest %= size;
  }
  if (rest > 0) parts.push(HINDI[rest] ?? '');
  return parts.join(' ');
};

/** The cheque amount for the screen, in figures and words: 1,25,000 (Rupees one lakh twenty five thousand only). */
export const chequeAmountShown = (check: ChequeDemandCheck, lang: 'en' | 'hi'): string => {
  if (check.rupees === 0 && check.paise > 0) {
    if (lang === 'hi') return `${check.cheque} (${HINDI[check.paise] ?? ''} ${check.paise === 1 ? 'पैसा' : 'पैसे'} मात्र)`; // translator: check
    const words = belowHundred(check.paise);
    return `${check.cheque} (${words.charAt(0).toUpperCase()}${words.slice(1)} ${check.paise === 1 ? 'paisa' : 'paise'} only)`;
  }
  const whole = check.rupees === null ? null : lang === 'hi' ? rupeesInHindi(check.rupees) : rupeesInWords(check.rupees);
  if (whole === null) return check.cheque;
  // One rupee and one paisa stand in the singular.
  if (lang === 'hi') {
    const paise = check.paise > 0 ? ` ${HINDI[check.paise] ?? ''} ${check.paise === 1 ? 'पैसा' : 'पैसे'}` : '';
    return `${check.cheque} (${whole} ${check.rupees === 1 ? 'रुपया' : 'रुपये'}${paise} मात्र)`; // translator: check
  }
  const paise = check.paise > 0 ? ` and ${belowHundred(check.paise)} ${check.paise === 1 ? 'paisa' : 'paise'}` : '';
  return `${check.cheque} (Rupees ${whole}${paise} only)`;
};

// A short mark of a text: 53 bits twice, so the stored answer repeats no word of the notice.
const markOf = (text: string, seed: number): string => {
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};

/** In paise: ten thousand crore rupees. Every sum below is exact to the paisa. */
const LARGEST_SUM = 10_000_000_000_000;

const typedAnswer = (m: MatterBodyV1, key: string): string => {
  const value = docAnswerOf(m.docAnswers, key);
  return typeof value === 'string' ? value.trim() : '';
};

// A clearly different sum: the one marked figure of the notice, compared as the released warning compares it, or the
// amount typed in the demand box.
const otherSum = (m: MatterBodyV1, texts: readonly string[], cheque: number | null): string | null => {
  const figures = markedFigures(texts);
  const typed = readAmountLegacy(docAnswerOf(m.docAnswers, 'cheque_amount'));
  // An amount the released reader does not read, such as one in Hindi digits, is taken as the screen shows it.
  const sum = typed.complete && typed.value !== null ? Math.round(typed.value * 100) : cheque;
  const figure = figures.length === 1 ? figures[0] : undefined;
  if (figure !== undefined && figure.value !== null && sum !== null && sum !== figure.value) return amountText(figure.text);
  const box = typedAnswer(m, 'demand_amount');
  const demanded = readAmount(toAsciiDigits(box));
  if (cheque !== null && demanded.complete && demanded.value !== null && Math.round(demanded.value * 100) !== cheque) return amountText(box);
  return null;
};

/**
 * The cheque amount that the advocate compares with a new section 138 notice. null where there is nothing to compare:
 * an old draft, another paper, no cheque amount typed or a notice without text.
 */
export const chequeDemandCheck = (m: MatterBodyV1, given?: readonly string[]): ChequeDemandCheck | null => {
  if (m.docTypeId !== 'notice_ni_138' || !isNewPaperLayout(m)) return null;
  const typed = typedAnswer(m, 'cheque_amount');
  if (typed === '') return null;
  const texts = given ?? (revisionInForce(m.sections.notice_body)?.paragraphs ?? []).map((p) => p.text);
  if (!texts.some((text) => hasVisibleText(text))) return null;
  const read = readAmount(toAsciiDigits(typed));
  const sum = read.complete && read.value !== null ? Math.round(read.value * 100) : null;
  // Above this size, or with parts of a paisa, the converted figure could differ from the typed one: shown as typed.
  const plain = sum !== null && sum > 0 && sum < LARGEST_SUM && Math.abs((read.value ?? 0) - sum / 100) < 0.00004;
  // The amount and every paragraph count exactly as they stand, so that no change keeps an earlier confirmation.
  const key = JSON.stringify([docAnswerOf(m.docAnswers, 'cheque_amount'), ...texts]);
  return {
    cheque: plain ? (sum / 100).toLocaleString('en-IN', { minimumFractionDigits: sum % 100 === 0 ? 0 : 2 }) : sum === null ? amountText(typed) || typed : typed.replace(/^(?:₹|Rs\.?|INR|रु\.?|रू\.?)\s*/iu, ''),
    rupees: plain ? Math.floor(sum / 100) : null,
    paise: plain ? sum % 100 : 0,
    other: otherSum(m, texts, plain ? sum : null),
    key: `${markOf(key, 1)}.${markOf(key, 2)}.${String(key.length)}`,
  };
};

/** True only while the confirmation was given for exactly the notice text and the cheque amount of now. */
export const chequeDemandConfirmed = (m: MatterBodyV1, check: ChequeDemandCheck | null): boolean =>
  check !== null && docAnswerOf(m.docAnswers, CHEQUE_SUM_KEY) === check.key;

/** Stores or takes back the confirmation for the text and the cheque amount of now. */
export const withChequeDemandConfirmed = (m: MatterBodyV1, confirmed: boolean): MatterBodyV1 => {
  const check = chequeDemandCheck(m);
  const answers = { ...(m.docAnswers ?? {}) };
  delete answers[CHEQUE_SUM_KEY];
  if (confirmed && check !== null) answers[CHEQUE_SUM_KEY] = check.key;
  const next: MatterBodyV1 = { ...m };
  if (Object.keys(answers).length > 0) next.docAnswers = answers;
  else delete next.docAnswers;
  return next;
};

/**
 * Every change of a draft goes through this. The confirmation stays only while it stood for the draft before the change
 * and stands for the draft after it, or was given by this very change. Any other change of the notice text or of the
 * cheque amount takes it out for good, so the old words coming back ask again. Nothing to do: the very same body.
 */
export const settleChequeTick = (before: MatterBodyV1, next: MatterBodyV1): MatterBodyV1 => {
  const stored = docAnswerOf(next.docAnswers, CHEQUE_SUM_KEY);
  if (stored === undefined) return next;
  const stood = docAnswerOf(before.docAnswers, CHEQUE_SUM_KEY) !== stored || chequeDemandConfirmed(before, chequeDemandCheck(before));
  return stood && chequeDemandConfirmed(next, chequeDemandCheck(next)) ? next : withChequeDemandConfirmed(next, false);
};
