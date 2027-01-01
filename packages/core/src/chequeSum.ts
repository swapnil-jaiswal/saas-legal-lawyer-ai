// The sum a section 138 notice demands, beside the sum of the cheque. A notice that does not demand the exact cheque
// amount may be invalid. The check never tries to understand an unusual demand: it passes only a whole sentence it
// knows, with one sum it reads for certain, equal to the cheque amount, and with no further sum anywhere else in the
// notice. Everything else in a new draft waits until the advocate has compared the two and says so, for exactly this
// text and this cheque amount. Pure: no I/O, no clock, no DOM.
import type { MatterBodyV1 } from './matter';
import { readAmount } from './amountWords';
import { docAnswerOf } from './docAnswers';
import { amountText, demandParagraph, demandState, toAsciiDigits } from './noticeDemand';
import { isNewPaperLayout } from './paperLayout';
import { revisionInForce } from './sections';
import { hasVisibleText } from './visibleText';

/** Stored beside the answers of the paper, but no question of its own: it never travels to a model. */
export const CHEQUE_SUM_KEY = 'cheque_sum_confirmed';

/** pass: the demand is certainly the cheque amount. ask: the advocate compares the two and confirms. */
export type ChequeDemandCheck =
  | { status: 'pass' }
  | { status: 'ask'; cheque: string; demand: string; key: string };

// One form for comparing: full-width letters and digits folded, invisible characters gone, Hindi digits as figures,
// every run of spaces one space, small letters.
const plainForm = (text: string): string =>
  toAsciiDigits(text.normalize('NFKC').replace(/\p{Cf}/gu, '')).replace(/\s+/g, ' ').trim().toLowerCase();
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// --- One sum, read for certain -------------------------------------------------------------------------------------

const MARK = '(?:rs\\.?|₹|inr|rupees|रु\\.?|रुपये|रुपए)';
const SCALE = '(?:lakhs?|lacs?|crores?|thousand|हजार|हज़ार|लाख|करोड|करोड़)';
const FIGURE = `(?:[1-9][0-9]{0,2}(?:,[0-9]{2,3})*,[0-9]{3}|[1-9][0-9]*)(?:\\.[0-9]{1,2})?(?: ?${SCALE}(?![\\p{L}\\p{M}]))?`;
const TAIL = '(?: ?/[-–—=]{1,2})?';
const ONLY = '(?: (?:only|मात्र))?';
// The brackets hold the sum once more in English words; they are compared with the words of the figure below.
const SUM = `(?:${MARK} ?(${FIGURE})${TAIL}${ONLY}|(${FIGURE})${TAIL} ?(?:rupees|रुपये|रुपए)${ONLY})(?: ?\\(([a-z -]+)\\))?${ONLY}`;

const paiseOf = (figure: string | undefined): number | null => {
  if (figure === undefined) return null;
  const read = readAmount(figure);
  if (!read.complete || read.value === null) return null;
  const paise = Math.round(read.value * 100);
  return Number.isSafeInteger(paise) ? paise : null;
};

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
const wordsForm = (text: string): string => text.replace(/-/g, ' ').replace(/\b(?:rupees|only|and)\b/g, ' ')
  .replace(/\blacs?\b|\blakhs\b/g, 'lakh').replace(/\bcrores\b/g, 'crore').replace(/\s+/g, ' ').trim();
const sumIs = (paise: number, first: string | undefined, second: string | undefined, words: string | undefined): boolean => {
  if (paiseOf(first ?? second) !== paise) return false;
  if (words === undefined) return true;
  const known = paise % 100 === 0 ? rupeesInWords(paise / 100) : null;
  return known !== null && wordsForm(words) === known;
};

// --- The demand sentences the app knows, word for word -------------------------------------------------------------

const DAYS_EN = '(?:15|fifteen|15 ?\\(fifteen\\)|fifteen ?\\(15\\))(?: clear)? days';
const RECEIPT_EN = `within ${DAYS_EN} (?:of|from)(?: the)?(?: date of)?(?: the)? receipt of this (?:legal )?notice`;
const COURT_EN = ', failing which (?:my client|our client|i|we) (?:will|shall) be constrained to (?:start|initiate|institute)'
  + '(?: legal| criminal| appropriate)* proceedings against you(?: under section 138 of the negotiable instruments act, 1881)?'
  + '(?:, at your risk as to costs)?';
const DAYS_HI = '(?:15|पंद्रह|पन्द्रह|15 ?\\((?:पंद्रह|पन्द्रह)\\)|(?:पंद्रह|पन्द्रह) ?\\(15\\)) (?:दिन|दिनों|दिवस)';

// The app's own demand paragraph, in each language and voice, with a place for the sum.
const APP_DEMANDS: readonly string[] = (['en', 'hi'] as const).flatMap((draftLanguage) =>
  [{}, { caseDetails: { advocateName: 'Invented Advocate' } as MatterBodyV1['caseDetails'] }].map((voice) => {
    const text = plainForm(demandParagraph({ ...voice, draftLanguage, docAnswers: { cheque_amount: '7' } }));
    return escaped(text).replace(/(?:rs|रु)\\\. 7\/-/u, () => SUM);
  }));

const knownDemands = (names: readonly string[]): RegExp[] => {
  const named = names.map((name) => escaped(name)).join('|');
  const payeeEn = `(?:my client|our client|me|us${named === '' ? '' : `|(?:my client,? )?(?:${named})`})`;
  const payeeHi = `(?:मेरे मुवक्किल को|हमारे मुवक्किल को|मुझे|हमें${named === '' ? '' : `|(?:मेरे मुवक्किल )?(?:${named}) को`})`;
  const start = '(?:you are (?:hereby )?called upon to pay|i (?:hereby )?call upon you to pay)';
  const what = '(?:the amount of the cheque,? |the (?:said )?cheque amount(?: of|,)? |(?:the|a) (?:sum|amount) of )?';
  return [
    ...APP_DEMANDS,
    `${start}(?: ${payeeEn})? ${what}${SUM},?(?: to ${payeeEn})?,? ${RECEIPT_EN}(?:${COURT_EN})?\\.?`,
    `${start}(?: ${payeeEn})? ${RECEIPT_EN},? ${what}${SUM}(?: to ${payeeEn})?(?:${COURT_EN})?\\.?`,
    `आपसे (?:एतद्द्वारा )?अपेक्षा की जाती है कि आप (?:${payeeHi} )?(?:चेक की राशि )?${SUM} (?:${payeeHi} )?इस (?:सूचना|नोटिस) की प्राप्ति के ${DAYS_HI} के भीतर (?:अदा करें|भुगतान करें|अदा कर दें|भुगतान कर दें) ?।?`,
  ].map((source) => new RegExp(`^${source}$`, 'u'));
};

// --- Every other sentence: silent only when it names no further sum ------------------------------------------------

const SUM_ANYWHERE = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${SUM}(?![\\p{L}\\p{M}\\p{N}])(?![.,][0-9])`, 'gu');
// Numbers that are no sum: dates, the numbers of sections and Acts, a count of days, and a number that is called one.
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
  + '|जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)';
const NO_SUM = new RegExp([
  '\\b[0-9]{1,2}[./-][0-9]{1,2}[./-](?:[0-9]{4}|[0-9]{2})\\b', '\\b[0-9]{4}-[0-9]{2}-[0-9]{2}\\b',
  `\\b[0-9]{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH},? [0-9]{4}\\b`, `${MONTH} [0-9]{1,2}(?:st|nd|rd|th)?,? [0-9]{4}\\b`,
  '\\bsections? [0-9]{1,3}[a-z]?\\b', 'धारा [0-9]{1,3}', '\\bact,? [0-9]{4}\\b', '(?:एक्ट|अधिनियम),? [0-9]{4}',
  '\\b(?:no|nos|number)\\.? ?:? ?[a-z0-9/-]*[0-9][a-z0-9/-]*(?![,.]?[0-9])', '(?:संख्या|क्रमांक|नंबर|सं\\.) ?:? ?[a-z0-9/-]*[0-9][a-z0-9/-]*(?![,.]?[0-9])',
  '\\b(?:[0-9]{1,2}|fifteen|thirty)(?: ?\\([a-z0-9 ]+\\))? (?:clear |working )?days?\\b', '(?:तीस|पंद्रह|पन्द्रह) (?:दिन|दिनों|दिवस)', '[0-9]{1,2} (?:दिन|दिनों|दिवस)',
].join('|'), 'gu');
// Words that count money or stand for a sum without a figure.
const COUNTS_MONEY = /(?<![\p{L}\p{M}])(?:rs|rupees?|inr|paise|hundreds?|thousands?|lakhs?|lacs?|crores?|million|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|रु|रुपये|रुपए|रुपया|पैसे|सौ|हजार|हज़ार|लाख|करोड|करोड़|बीस|तीस|चालीस|पचास|साठ|सत्तर|अस्सी|नब्बे)(?![\p{L}\p{M}])|₹|\/-/u;
// A second request, also without a figure: it can change what the notice demands.
const ASKS = /\b(?:called? upon|hereby demand|demands? (?:from|that|of) you|plus|double|twice|half|payable|interest|costs?|compensation|damages|penalty|charges|further (?:sum|amount)|additional (?:sum|amount)|balance (?:amount|sum|of)|(?:also|further|additionally|please|kindly) (?:pay|remit|deposit|transfer|refund|send|give|settle|clear)|(?:pay|remit|deposit|transfer|refund|give|settle|clear) (?:me|us|my client|our client)|you (?:also |further |again )?(?:shall|must|should|have to|need to|will|are (?:also |further |again )?(?:required|requested|directed|to|liable|bound))\b.*\b(?:pay|remit|deposit|transfer|refund|reimburse|compensate|settle|clear|give|send|return|interest|costs|damages|compensation))\b|अपेक्षा की जाती|(?:माँग|मांग) (?:की जाती|करता|करती|करते|है)|(?:अदा|भुगतान|जमा|वापस|चुकता) (?:करें|कीजिए|कीजिये|कर दें|कर दीजिए|करना होगा)|चुकाएँ|चुकाएं|चुका दें|दोगुन|दुगुन|आधा|आधी|शेष|बकाया|अतिरिक्त|ब्याज|हर्जाना|खर्च|मुआवज|देय(?![\p{L}\p{M}])/u;
// The cheque amount told again is no further sum only where the sentence tells of the cheque or of the debt behind it.
const TELLS = /\b(?:cheques?|loan|debt|liability|borrowed|lent|advanced|owed|owes?|dues?|outstanding|price|goods|invoice)\b|चेक|ऋण|कर्ज|क़र्ज़|उधार|देनदारी|देयता/u;
const STORY = /\b(?:loan|borrowed|lent|advanced|price|goods|invoice)\b|ऋण|कर्ज|क़र्ज़|उधार/u;
const CHEQUE = /\bcheques?\b|चेक/u;
const ONE_MORE = /\b(?:further|another|additional|additionally|also|again|second|more|extra|plus|each|separate(?:ly)?)\b|एक और|दूसरा|दूसरे|दूसरी|भी|फिर|पुनः|अलग/u;

const isSilent = (sentence: string, paise: number, chequeNumber: string): boolean => {
  if (ASKS.test(sentence)) return false;
  let told = 0;
  let other = 0;
  let rest = sentence.replace(SUM_ANYWHERE, (_all, first?: string, second?: string, words?: string) => {
    if (sumIs(paise, first, second, words)) told += 1;
    else other += 1;
    return ' ; ';
  });
  if (told + other > 1) return false;
  // One sum of the loan or the goods behind the cheque is part of the story. A sum of a cheque is not: it must agree.
  if (other === 1 && (!STORY.test(sentence) || CHEQUE.test(sentence) || ONE_MORE.test(sentence))) return false;
  if (told === 1 && (!TELLS.test(sentence) || ONE_MORE.test(sentence))) return false;
  if (chequeNumber !== '') rest = rest.replace(new RegExp(`(?<![0-9,.])${escaped(chequeNumber)}(?![0-9]|[,.][0-9])`, 'gu'), ' ');
  rest = rest.replace(NO_SUM, ' ');
  return !COUNTS_MONEY.test(rest) && !/[0-9]{3}|[0-9][,.][0-9]/u.test(rest) && !/(?![0-9])\p{Nd}/u.test(rest);
};

// A sentence ends at a full stop, a question or exclamation mark or a danda before a space, never at "Rs." or "No.".
const SHORT = /(?:^|[\s(])(?:rs|no|nos|inr|रु|सं|m\/s|mr|mrs|ms|dr|smt|shri|sri|sec|co|ltd|pvt|dt|[a-z])\.$/iu;
const sentencesOf = (paragraph: string): string[] => {
  const out: string[] = [];
  for (const piece of paragraph.split(/\r?\n/).flatMap((line) => line.split(/(?<=[.!?।;])\s+/u))) {
    const last = out[out.length - 1];
    if (last !== undefined && SHORT.test(last)) out[out.length - 1] = `${last} ${piece}`;
    else if (piece.trim() !== '') out.push(piece.trim());
  }
  return out;
};

// --- The check -----------------------------------------------------------------------------------------------------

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

const BOX = new RegExp(`^(?:${MARK} ?)?(${FIGURE})${TAIL}(?: ?(?:rupees|रुपये|रुपए))?${ONLY}$`, 'u');
const typedAnswer = (m: MatterBodyV1, key: string): string => {
  const value = docAnswerOf(m.docAnswers, key);
  return typeof value === 'string' ? value.trim() : '';
};

/**
 * The demand of a new section 138 notice against the cheque amount. null where there is nothing to compare: an old
 * draft, another paper, no cheque amount typed or a notice without text.
 */
export const chequeDemandCheck = (m: MatterBodyV1, given?: readonly string[]): ChequeDemandCheck | null => {
  if (m.docTypeId !== 'notice_ni_138' || !isNewPaperLayout(m)) return null;
  const typed = typedAnswer(m, 'cheque_amount');
  if (typed === '') return null;
  const texts = (given ?? (revisionInForce(m.sections.notice_body)?.paragraphs ?? []).map((p) => p.text))
    .filter((text) => hasVisibleText(text));
  if (texts.length === 0) return null;
  const paise = paiseOf(BOX.exec(plainForm(typed))?.[1]);
  const names = m.parties.filter((party) => party.hidden !== true).map((party) => plainForm(party.name))
    .filter((name) => name !== '' && !/[0-9]/.test(name) && !COUNTS_MONEY.test(name) && !ASKS.test(name));
  const known = knownDemands(names);
  const chequeNumber = plainForm(typedAnswer(m, 'cheque_number'));
  let demands = 0;
  const shown: string[] = [];
  for (const text of texts) {
    let show = false;
    for (const sentence of sentencesOf(text)) {
      const plain = plainForm(sentence);
      const found = known.map((one) => one.exec(plain)).find((one) => one !== null) ?? null;
      if (found !== null && paise !== null && sumIs(paise, found[1], found[2], found[3])) { demands += 1; show = true; continue; }
      if (found !== null || paise === null || !isSilent(plain, paise, chequeNumber)) { show = true; demands += 2; }
    }
    if (show || demandState([text]) !== 'none') shown.push(text);
  }
  if (demands === 1) return { status: 'pass' };
  const demand = (shown.length > 0 ? shown : texts).join('\n');
  const key = JSON.stringify([typed, demand]);
  const cheque = paise === null ? amountText(typed) || typed : (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 === 0 ? 0 : 2 });
  return { status: 'ask', cheque, demand, key: `${markOf(key, 1)}.${markOf(key, 2)}.${String(key.length)}` };
};

/** True only while the confirmation was given for exactly the demand text and the cheque amount of now. */
export const chequeDemandConfirmed = (m: MatterBodyV1, check: ChequeDemandCheck | null): boolean =>
  check !== null && check.status === 'ask' && docAnswerOf(m.docAnswers, CHEQUE_SUM_KEY) === check.key;

/** Stores or takes back the confirmation for the text and the cheque amount of now. */
export const withChequeDemandConfirmed = (m: MatterBodyV1, confirmed: boolean): MatterBodyV1 => {
  const check = chequeDemandCheck(m);
  const answers = { ...(m.docAnswers ?? {}) };
  delete answers[CHEQUE_SUM_KEY];
  if (confirmed && check !== null && check.status === 'ask') answers[CHEQUE_SUM_KEY] = check.key;
  const next: MatterBodyV1 = { ...m };
  if (Object.keys(answers).length > 0) next.docAnswers = answers;
  else delete next.docAnswers;
  return next;
};
