// The demand a section 138 notice must carry: pay within fifteen days of the receipt of the notice (proviso (b)).
// Three outcomes only: 'clear' for the app's own demand paragraph or one strict pattern per language, 'none' when
// the paper does not mention 15 days at all, and 'unclear' for everything else. No word lists judge the wording:
// an unclear demand never blocks and drafting never adds a second demand beside it.
// Pure: no wire, no clock.
import { docAnswerOf } from './docAnswers'
import type { DocAnswers } from './docAnswers'
import { readAmount } from './amountWords'
import { BLANK_DETAIL } from './parts'
import { revisionInForce } from './sections'
import { afterSnapshotOf, snapshotOf } from './paragraphEdit'
import type { ParagraphSnapshot } from './paragraphEdit'
import type { MatterBodyV1, Paragraph } from './matter'
import type { IsoDateTime } from './types'
import { hasVisibleText } from './visibleText'

export interface DemandMatter {
  draftLanguage?: 'en' | 'hi'
  docAnswers?: DocAnswers
  caseDetails?: MatterBodyV1['caseDetails']
}

/** A clear demand, neither a clear demand nor no demand at all (unclear), or no 15 days anywhere in the paper. */
export type DemandState = 'clear' | 'unclear' | 'none'

// Devanagari digits read like the European ones, so १५ days and ₹९,००,००० are numbers too.
export const toAsciiDigits = (text: string): string =>
  text.replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))

// A full stop after an abbreviation does not end a sentence (Rs. 5,00,000, M/s. Kaveri and Mr. Sharma stay whole).
const ABBREVIATION = /\b(?:Rs|Inr|No|Nos|Sec|Smt|Shri|Sri|Mr|Mrs|Ms|M\/s|Messrs|Dr|Co|Ltd|Pvt|Vs|Viz|Etc|Sr|Jr|Dt|S\/o|D\/o|W\/o|C\/o)\./gi
const STOP = '\u0001'
// A single line break inside a paragraph is not the end of a sentence: the words of the sentence go on.
// A full stop that belongs to a mark (Rs., रु., M/s.) is not the end of a sentence or of an amount's words.
const guardMarkDots = (text: string): string =>
  text.replace(ABBREVIATION, (all) => all.replace('.', STOP)).replace(/(रु)\./g, `$1${STOP}`)
const splitSentences = (text: string): string[] => {
  const guarded = guardMarkDots(text.replace(/\r?\n+/g, ' '))
    .replace(/\.{2,}/g, (all) => all.split('.').join(STOP))
  return guarded
    .split(/(?<=[.!?।])\s+/u)
    .map((part) => part.split(STOP).join('.').trim())
    .filter((part) => part !== '')
}
// The words of an amount after its currency mark, up to a word that ends them or a comma, semicolon or full stop.
// A full stop inside the mark itself is no end, and "and" stays to let two word sums add up together.
const currencyTailOf = (text: string): string =>
  (guardMarkDots(text).split(/\s+(?:to|towards|within|as|by|for)\b|[,;.]/i)[0] ?? '').split(STOP).join('.').trim()

// 15 as digits, words or both together (15 (fifteen), पंद्रह (15), (fifteen)), then day words, with clear,
// calendar or working days allowed and no space or a hyphen needed between the number and the day word.
const DAYS_NUM = '(?:15|fifteen|पंद्रह|पन्द्रह)'
const DAYS_NUMBER = `(?:\\(\\s*${DAYS_NUM}\\s*\\)|${DAYS_NUM}(?:\\s*\\(\\s*${DAYS_NUM}\\s*\\))?)`
const DAYS_GAP = '\\s*(?:-\\s*)?'
const DAYS_WORD = '(?:(?:clear|calendar|working)\\s+)*(?:days?|(?:दिन|दिवस)(?:ों)?)'
// 'none' is a paper with no 15 or fifteen days (१५, पंद्रह) anywhere in it.
const has15Days = (text: string): boolean => {
  const s = toAsciiDigits(text)
  const fifteen = new RegExp(`(?<![\\p{L}\\p{M}0-9])${DAYS_NUMBER}${DAYS_GAP}${DAYS_WORD}`, 'iu')
  return fifteen.test(s)
}

// A word of asking beside 15 days: a paper with no such sentence has no demand at all.
const DEMAND_CUE = /\b(?:pay|pays|paid|payment|payments|remit|remittance|demand|demanded|demands|called\s+upon|call\s+upon|require|requires|required|make\s+good|discharge)\b|भुगतान|अदा|मांग|माँग|अपेक्षा|चुका|निवेदन/iu

// Every day count in a sentence (digits, English or Hindi words, also in brackets): the demand may name no other period.
const COUNT_NUMBERS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  'ग्यारह': 11, 'बारह': 12, 'पंद्रह': 15, 'पन्द्रह': 15, 'बीस': 20, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60,
  'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
}
const DAY_TOKEN_SRC = `(?:[0-9]+|${Object.keys(COUNT_NUMBERS).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`
const DAY_MENTION_RE = new RegExp(
  `(?<![\\p{L}\\p{M}0-9])(?:\\(\\s*${DAY_TOKEN_SRC}\\s*\\)|${DAY_TOKEN_SRC}(?:\\s*\\(\\s*${DAY_TOKEN_SRC}\\s*\\))?)${DAYS_GAP}(?:(?:clear|calendar|working)\\s+)*(?:days?|दिन|दिवस|दिनों|दिवसों)`, 'giu')
const countValueOf = (token: string): number | null =>
  /^[0-9]+$/.test(token) ? Number(token) : COUNT_NUMBERS[token.toLowerCase()] ?? null
const hasOtherPeriod = (sentence: string): boolean => {
  const s = toAsciiDigits(sentence)
  for (const match of s.matchAll(new RegExp(DAY_MENTION_RE.source, DAY_MENTION_RE.flags))) {
    const numbers = [...match[0].matchAll(new RegExp(`(?<![\\p{L}\\p{M}0-9])${DAY_TOKEN_SRC}`, 'gu'))]
      .map((one) => countValueOf(one[0])).filter((value): value is number => value !== null)
    if (numbers.some((value) => value !== 15)) return true
  }
  return false
}

// The app's own demand paragraphs, written by demandParagraph below, as the fixed words around the sum and names.
const APP_EN: { readonly segments: readonly string[]; readonly sumSlot: number; readonly verbSlot: number | null } = {
  segments: [
    'you are hereby called upon to pay the amount of the cheque, ',
    ', to ',
    ' within 15 days of the receipt of this notice, failing which ',
    ' will be constrained to start proceedings against you under section 138 of the negotiable instruments act, 1881, at your risk as to costs.',
  ],
  sumSlot: 1,
  verbSlot: null,
}
const APP_HI: { readonly segments: readonly string[]; readonly sumSlot: number; readonly verbSlot: number | null } = {
  segments: [
    'आपसे एतद्द्वारा अपेक्षा की जाती है कि आप ',
    ' चेक की राशि ',
    ' इस सूचना की प्राप्ति के 15 दिन के भीतर ',
    ', अन्यथा ',
    ' आपके विरुद्ध नेगोशिएबल इंस्ट्रूमेंट्स एक्ट, 1881 की धारा 138 के अंतर्गत कार्यवाही आरंभ करने के लिए विवश होंगे और इसका जोखिम व खर्च आपका होगा।',
  ],
  sumSlot: 2,
  verbSlot: 3,
}
// Plain demand verbs the app's own Hindi paragraph may carry in its verb slot; any other word there is unclear.
const APP_HI_VERB = /^(?:अदा\s+करें|अदा\s+कर\s+दीजिए|अदा\s+कीजिए|अदा\s+कीजिये|अदा\s+कर\s+दें|अदा\s+करना\s+होगा|भुगतान\s+करें|भुगतान\s+कीजिए|भुगतान\s+कीजिये|भुगतान\s+कर\s+दें|भुगतान\s+करना\s+होगा|भुगतान\s+करना\s+है|चुका\s+दें|चुकाना\s+होगा|चुकाएं|चुकाएँ|दें|भरें)$/u
// Compare the paragraph with the app's own words, apart from the sum, the names and the verb it carries.
// सूचना and नोटिस are the same word here; the sender acting for themself says होऊँगा where an advocate says होंगे.
const normalizeForMatch = (text: string): string =>
  text.replace(/\s+/g, ' ').trim().toLowerCase().replace(/सूचना|नोटिस/g, 'सूचना').replace(/होऊँगा/g, 'होंगे')
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const appMatch = (paragraph: string): { sumSlot: string; verbOk: boolean } | null => {
  const text = normalizeForMatch(paragraph)
  for (const app of [APP_EN, APP_HI]) {
    const pattern = new RegExp(`^${app.segments.map(escapeRegExp).join('(.+?)')}$`, 'iu')
    const match = pattern.exec(text)
    if (match === null) continue
    const slots = app.segments.slice(1).map((_, at) => match[at + 1] ?? '')
    const others = slots.filter((_, at) => at + 1 !== app.sumSlot)
    if (app.verbSlot === null) {
      const bad = others.some((slot) => NEG_EN.test(slot) || COND_EN.test(slot) || NEG_HI.test(slot) || COND_HI.test(slot))
      return { sumSlot: match[app.sumSlot] ?? '', verbOk: !bad }
    }
    const verbOk = APP_HI_VERB.test((match[app.verbSlot] ?? '').trim()) &&
      !others.filter((_, at) => at + 1 !== app.verbSlot).some((slot) => NEG_HI.test(slot) || COND_HI.test(slot))
    return { sumSlot: match[app.sumSlot] ?? '', verbOk }
  }
  return null
}

// The strict English pattern: begins 'You are (hereby) called upon to pay' or 'I call upon you to pay', names the
// sum, says 'within 15 days of (the) receipt of this notice' or 'from the date of receipt of this (legal) notice',
// and holds no negative word, no condition and no other period.
const STRICT_EN_START = /^\s*(?:you\s+are\s+(?:hereby\s+)?called\s+upon\s+to\s+pay|i\s+call\s+upon\s+you\s+to\s+pay)\b/i
const STRICT_EN_RECEIPT = new RegExp(
  `\\bwithin\\s+${DAYS_NUMBER}${DAYS_GAP}(?:(?:clear|calendar|working)\\s+)*days?\\s+(?:of\\s+(?:the\\s+)?receipt|from\\s+the\\s+date\\s+of\\s+receipt)\\s+of\\s+this\\s+(?:legal\\s+)?notice\\b`, 'iu')
// The strict Hindi pattern: begins आपसे ... भुगतान करने की माँग / अपेक्षा की जाती है and says
// इस सूचना/नोटिस की प्राप्ति के 15 दिन (or पंद्रह (15) दिन, दिवस, दिनों, clear/working days, a hyphen) के भीतर.
const STRICT_HI_START = /^\s*आपसे(?:(?!।).)*?(?:भुगतान\s+करने\s+की\s+(?:माँग|मांग)|अपेक्षा\s+की\s+जाती\s+है)/u
const STRICT_HI_RECEIPT = new RegExp(
  `इस\\s+(?:सूचना|नोटिस)\\s+की\\s+प्राप्ति\\s+के\\s+${DAYS_NUMBER}${DAYS_GAP}(?:(?:clear|calendar|working)\\s+)*(?:दिन|दिवस)(?:ों)?\\s+के\\s+भीतर`, 'u')

// Negative words and conditions: a sentence holding one is never a clear demand.
const NEG_EN = /\b(?:not|no|never|nor|neither|none|nothing|cannot|can't|won't|don't|doesn't|didn't|needn't|except)\b/i
const NEG_HI = /नहीं|नही|बिना|(?<![\p{L}\p{M}])(?:न|मत|ना|बिन)(?![\p{L}\p{M}])/u
const COND_EN = /\b(?:if|unless|in\s+case|in\s+the\s+event|should\s+you|in\s+default|in\s+failure|failing|on\s+(?:your\s+)?fail\w*|upon\s+(?:your\s+)?fail\w*|fail(?:ure|s|ed|ing)?\s+to|subject\s+to|provided\s+that|otherwise)\b/i
const COND_HI = /यदि|अगर|अन्यथा|(?<![\p{L}\p{M}])न\s*(?:करने|होने|किया|किए|करें)|(?<![\p{L}\p{M}])नहीं\s*(?:करने|किया)|(?<![\p{L}\p{M}])होने\s+पर|(?<![\p{L}\p{M}])करने\s+पर/u

const BLANK_SRC = '(?:_{2,}|\\.{2,}|…{2,}|-{2,}|\\[\\s*amount\\s*\\])'
const CURRENCY_SRC = '(?:rs\\.?|inr|₹|rupees?|रु\\.?|रुपये|रुपए)'
const FIGURE_SRC = '(?:[0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]+)(?:\\.[0-9]+)?'
const SCALE_SRC = '(?:lakhs?|lacs?|crores?|thousands?|k(?![A-Za-z]))'

// A sum in words after the mark (fifty, पचास, lakh ...) is a sum, not a blank.
const AMOUNT_WORD = /^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|thousands|lakh|lakhs|lac|lacs|crore|crores|million|billion|zero|एक|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस|ग्यारह|बारह|पंद्रह|पन्द्रह|बीस|तीस|चालीस|पचास|साठ|सत्तर|अस्सी|नब्बे|सौ|हजार|हज़ार|लाख|करोड़|करोड|रुपये|रुपए|रु)/iu
const blankAfterCurrency = (text: string): boolean => {
  const blank = new RegExp(`${CURRENCY_SRC}[^\\S\\r\\n]*${BLANK_SRC}`, 'iu')
  if (blank.test(text)) return true
  for (const mark of text.matchAll(new RegExp(CURRENCY_SRC, 'giu'))) {
    const rest = text.slice((mark.index ?? 0) + mark[0].length)
    const word = /^[^\S\r\n]*([\p{L}][\p{L}\p{M}]*)/u.exec(rest)
    if (word !== null && !AMOUNT_WORD.test(word[1] ?? '')) return true
  }
  return false
}

// Does the sentence name a sum, and is that sum position left blank? A blank in the sum position is still the place
// the sum should stand (it clears the wording, then the amount check blocks it).
const sumSlotOf = (sentence: string): { present: boolean; blank: boolean } | null => {
  const s = toAsciiDigits(sentence)
  if (blankAfterCurrency(s)) return { present: true, blank: true }
  const amountWordBlank = new RegExp(`(?:\\bamount\\b|\\bsum\\b|राशि|धनराशि)[^.;\\n]{0,30}?${BLANK_SRC}`, 'iu')
  if (amountWordBlank.test(s)) return { present: true, blank: true }
  if (new RegExp(`${CURRENCY_SRC}\\s*${FIGURE_SRC}`, 'iu').test(s)) return { present: true, blank: false }
  if (new RegExp(`${FIGURE_SRC}\\s*${SCALE_SRC}`, 'iu').test(s)) return { present: true, blank: false }
  if (new RegExp(`${FIGURE_SRC}(?:\\s*${SCALE_SRC})?\\s*(?:rupees?|रुपये|रुपए|\\/-)`, 'iu').test(s)) {
    return { present: true, blank: false }
  }
  if (/[0-9]{1,3}(?:,[0-9]{2,3})+/.test(s)) return { present: true, blank: false }
  // A sum written in words after a currency mark: "Rupees five lakh only".
  const currency = new RegExp(CURRENCY_SRC, 'iu').exec(s)
  if (currency !== null) {
    const tail = currencyTailOf(s.slice(currency.index))
    if (tail !== '' && amountValue(tail) !== null) return { present: true, blank: false }
  }
  return null
}

const strictMatch = (sentence: string): { present: boolean; blank: boolean } | null => {
  const s = toAsciiDigits(sentence).replace(/\s+/g, ' ').trim()
  if (s === '') return null
  const en = STRICT_EN_START.test(s)
  const hi = !en && STRICT_HI_START.test(s)
  if (!en && !hi) return null
  if (en && !STRICT_EN_RECEIPT.test(s)) return null
  if (hi && !STRICT_HI_RECEIPT.test(s)) return null
  if (NEG_EN.test(s) || NEG_HI.test(s) || COND_EN.test(s) || COND_HI.test(s)) return null
  if (hasOtherPeriod(s)) return null
  const sum = sumSlotOf(s)
  return sum !== null && sum.present ? sum : null
}

// The app's sum slot is blank only with two or more underscores or dots there, or nothing between the mark and the
// next word: a sum in words is a sum, not a blank.
const blankSumSlot = (slot: string): boolean => new RegExp(BLANK_SRC, 'iu').test(slot) || blankAfterCurrency(slot)

const clearDemandOfParagraph = (paragraph: string): { blank: boolean } | null => {
  const app = appMatch(paragraph)
  if (app !== null) {
    if (!app.verbOk) return null
    return { blank: blankSumSlot(app.sumSlot) }
  }
  const sentences = splitSentences(paragraph)
  for (const sentence of sentences) {
    const strict = strictMatch(sentence)
    if (strict !== null) return { blank: strict.blank }
  }
  return null
}

// A blank that can be seen, in every form the demand reader knows, right after a currency mark that stands as a word of
// its own. The letters "rs" at the end of an ordinary word are no currency mark.
const SEEN_BLANK = new RegExp(`(?<![\\p{L}\\p{M}])${CURRENCY_SRC}[^\\S\\r\\n]*${BLANK_SRC}`, 'iu')

/** True when the body holds a recognized demand and the blank for its sum can be seen in that paragraph. */
export const demandAmountBlank = (texts: readonly string[]): boolean =>
  texts.some((text) => SEEN_BLANK.test(text) && clearDemandOfParagraph(text)?.blank === true);

// The demand itself: the app's own demand paragraph, or the strict demand sentences clearDemandOfParagraph reads.
const demandSegmentsOf = (paragraph: string): string[] => {
  const app = appMatch(paragraph)
  if (app !== null && app.verbOk) return [paragraph]
  return splitSentences(paragraph).filter((sentence) => strictMatch(sentence) !== null)
}

/** True when the demand also holds a figure written as money ("500/-", "3,000") that carries no sign of rupees. */
export const demandHasUnmarkedSum = (texts: readonly string[]): boolean => {
  const segments = texts.flatMap(demandSegmentsOf)
  const money = segments.flatMap((text) => toAsciiDigits(text).match(/\d[\d,]*(?:\.\d+)?\s*\/[-\u2013\u2014=]|\d{1,3}(?:,\d{2,3})+/gu) ?? [])
  return money.length > markedFigures(segments).length
}

/** The marked figures that stand in the demand itself, never a figure elsewhere in the body. */
export const demandFigures = (texts: readonly string[]): { text: string; value: number | null }[] =>
  markedFigures(texts.flatMap(demandSegmentsOf))

/** Clear, unclear or none, judged over the whole body. */
export const demandState = (texts: readonly string[]): DemandState => {
  if (!has15Days(texts.join('\n'))) return 'none'
  // No demand sentence at all (no paragraph names the days beside a word of asking) is none, never unclear.
  if (!texts.some((text) => appMatch(text) !== null
    || (has15Days(text) && DEMAND_CUE.test(toAsciiDigits(text))))) return 'none'
  for (const text of texts) {
    if (clearDemandOfParagraph(text) !== null) return 'clear'
  }
  return 'unclear'
}

/** True only when the body holds a clear demand. */
export const hasDemand = (texts: readonly string[]): boolean => demandState(texts) === 'clear'

// Closing paragraphs, recognised at the start of a line: a closing word, a place, a date or a signature.
const CLOSING_START: readonly RegExp[] = [
  /^(?:yours\s+(?:faithfully|sincerely|truly)|sincerely|regards|with\s+(?:best\s+|warm\s+|kind\s+)?regards|best\s+regards|kind\s+regards|warm\s+regards|thanking\s+you|thanks|thank\s+you)\b/i,
  /^(?:my\s+client\s+reserves?|all\s+rights\s+(?:are\s+)?reserved|rights?\s+(?:are\s+)?reserved)\b/i,
  /^(?:a?\s*copy\s+of\s+this\s+notice[\s\S]{0,80}?\b(?:retained|kept|preserved)\b|copy\s+(?:retained|kept|preserved)\b)/i,
  /^(?:place|date|dated|दिनांक|स्थान)\s*[:\-–]/i,
  /^(?:counsel|advocate|sd\/-|s\/d|signature|signed)(?:\s+for\s+the\b|\b)/i,
  /^(?:भवदीय|धन्यवाद|सादर|प्रति\s+सुरक्षित|सभी\s+अधिकार\s+सुरक्षित|सर्वाधिकार\s+सुरक्षित|अधिकार\s+सुरक्षित|हस्ताक्षर)/u,
  /^नोटिस\s+की\s+एक\s+प्रति[\s\S]*सुरक्षित/u,
]
export const isClosingParagraph = (text: string): boolean =>
  text.split(/\r?\n/).some((line) => CLOSING_START.some((re) => re.test(line.trim())))

/** Where the demand paragraph goes: before the first line that begins with a closing word, place, date or signature. */
export const demandInsertIndex = (texts: readonly string[]): number => {
  for (let at = 0; at < texts.length; at += 1) {
    if (isClosingParagraph(texts[at] ?? '')) return at
  }
  for (let at = texts.length - 1; at >= 0; at -= 1) {
    if ((texts[at] ?? '').trim() !== '') return at + 1
  }
  return 0
}

/** The index of the paragraph that names 15 days, or -1 when none does. */
export const demandDayParagraphIndex = (texts: readonly string[]): number => {
  for (let at = 0; at < texts.length; at += 1) {
    if (has15Days(texts[at] ?? '')) return at
  }
  return -1
}

// The currency mark before an amount: Rs., Rs, ₹, Rupees, रु., रुपये.
const CURRENCY_FRONT = /^(?:rs\.?|inr|₹|rupees?|रुपये|रुपए|रु\.?)\s*/iu
// A currency word after the figure too: "9,00,000 rupees".
const CURRENCY_BACK = /\s*(?:rupees?|only|रुपये|रुपए)\s*\.?\s*$/iu
// A stray full stop, comma or "/-" at the end, taken off once as one tail.
const CURRENCY_TAIL = /(?:\s*\/-)?[\s.,]*$/u
const trimAmount = (raw: string): string => {
  let value = toAsciiDigits(raw.trim())
  value = value.replace(CURRENCY_FRONT, '').replace(CURRENCY_TAIL, '')
  value = value.replace(CURRENCY_BACK, '').replace(CURRENCY_TAIL, '')
  return value.trim()
}
const LEADING_WORDS = /^(?:(?:the\s+)?(?:a\s+)?(?:sum|amount)\s+of\s+)+/iu
const stripLeadingWords = (raw: string): string => raw.trim().replace(LEADING_WORDS, '')
const prefixed = (language: 'en' | 'hi' | undefined, value: string): string =>
  `${language === 'hi' ? 'रु. ' : 'Rs. '}${value}`
// A figure in India or plain writing: 1,25,000; 1, 25, 000; 125000; 5.5.
const FIGURE_SRC_AMOUNT = '(?:[0-9]{1,3}(?:,\\s*[0-9]{2,3})+|[0-9]+)(?:\\.[0-9]+)?'
const isDigitAmount = (value: string): boolean => new RegExp(`^${FIGURE_SRC_AMOUNT}$`).test(value)

/**
 * The cheque amount as the demand paragraph prints it: words alone as typed without a currency mark, "5 lakh" as
 * typed after the mark, a figure of digits with "/-", and the blank when none is typed.
 */
export const demandAmountText = (raw: unknown, language?: 'en' | 'hi'): string => {
  const typed = typeof raw === 'string' ? raw.trim() : ''
  if (typed === '') return prefixed(language, BLANK_DETAIL)
  if (!/[0-9]/.test(toAsciiDigits(typed))) return typed
  const value = trimAmount(typed)
  if (value === '') return prefixed(language, BLANK_DETAIL)
  if (isDigitAmount(value)) return prefixed(language, `${value.replace(/\s+/g, '')}/-`)
  return prefixed(language, value)
}

// One reader for typed amounts: a scale word after the figures (lakh, lac, thousand, crore, हजार, लाख, करोड़, and a
// lone k with no letter after it). Whole paise or rupees as integers, never floating point. Number words and
// percentages are left to the shared reader in amountWords.
const SCALE_ZEROS: Readonly<Record<string, number>> = {
  thousand: 3, thousands: 3, k: 3, हजार: 3, हज़ार: 3,
  lakh: 5, lakhs: 5, lac: 5, lacs: 5, लाख: 5,
  crore: 7, crores: 7, करोड़: 7, करोड: 7,
}
// A whole figure in Indian or plain grouping: lengths of its digit groups.
const isValidDigitGroups = (lengths: readonly number[]): boolean => {
  if (lengths.length === 1) return true
  const last = lengths[lengths.length - 1]
  const first = lengths[0]
  if (last !== 3 || first === undefined || first < 1 || first > 3) return false
  return lengths.slice(1, -1).every((length) => length === 2 || length === 3)
}
// Reads one figure (digits in any grouping, with an optional decimal part) as its whole rupees and the fraction
// digits after the point, and where it ends. It never converts the fraction to paise here: the scale word, read
// after the figure, decides where the decimal point falls.
const readFigureRupees = (text: string, start: number): { whole: number; fraction: string; end: number } | null => {
  const head = /^[0-9][0-9,\s]*(?:\.[0-9]+)?/.exec(text.slice(start))
  if (head === null) return null
  const candidate = head[0]
  const dot = candidate.indexOf('.')
  const integerPart = dot === -1 ? candidate : candidate.slice(0, dot)
  const groups = [...integerPart.matchAll(/[0-9]+/g)]
  if (groups.length === 0) return null
  // The longest prefix of whole digit groups that is a valid grouping is the figure; what follows ("15 days") is not.
  let best = 0
  for (let count = 1; count <= groups.length; count += 1) {
    const lengths = groups.slice(0, count).map((match) => match[0].length)
    if (isValidDigitGroups(lengths)) best = count
  }
  const kept = groups.slice(0, best)
  const last = kept[kept.length - 1]
  if (last === undefined) return null
  const whole = Number(kept.map((match) => match[0]).join(''))
  if (!Number.isSafeInteger(whole)) return null
  const fraction = best === groups.length && dot !== -1 ? candidate.slice(dot + 1) : ''
  const end = fraction !== ''
    ? start + candidate.length
    : start + (last.index ?? 0) + last[0].length
  return { whole, fraction, end }
}
// Whole paise of one figure at a scale of ten's powers: exact integer arithmetic on the digits, never floating
// point. A value finer than one paisa is not read: null, so the phrase is left alone rather than read wrong.
const toPaise = (whole: number, fraction: string, zeros: number): number | null => {
  const decimals = zeros + 2
  if (fraction.length > decimals && /[1-9]/.test(fraction.slice(decimals))) return null
  const wholePaise = whole * 10 ** decimals
  const fractionPaise = Number(fraction.slice(0, decimals).padEnd(decimals, '0'))
  const paise = wholePaise + fractionPaise
  return Number.isSafeInteger(paise) ? paise : null
}
const CONNECT = /^(?:and(?![\p{L}])|और|\+)\s*/iu
const CURRENCY_NEXT = /^(?:rs\.?|inr|₹|rupees?|रुपये|रुपए|रु\.?)\s*/iu
const SCALE_WORD = /^\s*([a-z]+|[\u0900-\u097F]+)/iu
const SPACE_RUN = /^[\s,]*/u
const parseAmountPaise = (raw: string): number | null => {
  const value = trimAmount(stripLeadingWords(raw))
  if (value === '' || !/^[0-9]/.test(value)) return null
  let cursor = 0
  let total = 0
  let read = false
  for (let part = 0; part < 8; part += 1) {
    let connector = false
    if (part > 0) {
      cursor += SPACE_RUN.exec(value.slice(cursor))?.[0].length ?? 0
      const joined = CONNECT.exec(value.slice(cursor))
      if (joined !== null) { connector = true; cursor += joined[0].length }
      const currency = CURRENCY_NEXT.exec(value.slice(cursor))
      if (currency !== null) cursor += currency[0].length
    }
    const figure = readFigureRupees(value, cursor)
    if (figure === null) return connector ? null : (read ? total : null)
    const scaleMatch = SCALE_WORD.exec(value.slice(figure.end))
    const scaleKey = scaleMatch === null ? '' : (scaleMatch[1] ?? '').toLowerCase()
    const scaleZeros = SCALE_ZEROS[scaleKey]
    const scale = scaleZeros === undefined ? '' : scaleKey
    // A later figure without a scale belongs in the sum only when and, + or और joins it.
    if (part > 0 && !connector && scale === '') break
    const paise = toPaise(figure.whole, figure.fraction, scale === '' ? 0 : scaleZeros ?? 0)
    if (paise === null) return null
    total += paise
    if (!Number.isSafeInteger(total)) return null
    read = true
    const slash = /^\s*\/-/.exec(value.slice(figure.end))
    if (scale === '') {
      cursor = figure.end + (slash?.[0].length ?? 0)
    } else {
      cursor = figure.end + scaleMatch![0].length
      const slashAfter = /^\s*\/-/.exec(value.slice(cursor))
      if (slashAfter !== null) cursor += slashAfter[0].length
    }
    if (cursor >= value.length) break
  }
  return read ? total : null
}

/**
 * The value of an amount in any written form in paise, an integer: 5,00,000 = 5 lakh = 1.1 lakh; number words read
 * through the shared reader in amountWords; null for a phrase that is not an amount (words cannot be read, a
 * percentage).
 */
export const amountValue = (raw: unknown): number | null => {
  if (typeof raw !== 'string') return null
  if (/%|percent|प्रतिशत/iu.test(raw)) return null
  const exact = parseAmountPaise(raw)
  if (exact !== null) return exact
  const read = readAmount(stripLeadingWords(raw))
  if (!read.complete || read.value === null) return null
  return Math.round(read.value * 100)
}

/** The amount as a short label for a message: no currency mark and no stray tail (never matter text beyond it). */
export const amountText = (raw: unknown): string => (typeof raw === 'string' ? trimAmount(raw) : '')

/** Sentinel in the detail of the amount check when the cheque amount box is empty. */
export const ENTER_CHEQUE_AMOUNT = 'enter_cheque_amount'
/** Sentinel in the detail of the amount check when the demand paragraph itself still holds a blank. */
export const DEMAND_AMOUNT_BLANK = 'demand_amount_blank'

/** The ready demand paragraph in the draft's language, with the cheque amount as it prints. It speaks for the
 * advocate's client only when an advocate is named on the matter; a sender acting for themself speaks in their own
 * voice ("me", "I"). */
export const demandParagraph = (m: DemandMatter): string => {
  const language = m.draftLanguage === 'hi' ? 'hi' : 'en'
  const amount = demandAmountText(docAnswerOf(m.docAnswers, 'cheque_amount'), language)
  const advocate = hasVisibleText(m.caseDetails?.advocateName)
  if (language === 'hi') {
    if (advocate) {
      // translator: check
      return `आपसे एतद्द्वारा अपेक्षा की जाती है कि आप मेरे मुवक्किल को चेक की राशि ${amount} इस नोटिस की प्राप्ति के 15 दिन के भीतर अदा करें, अन्यथा मेरे मुवक्किल आपके विरुद्ध नेगोशिएबल इंस्ट्रूमेंट्स एक्ट, 1881 की धारा 138 के अंतर्गत कार्यवाही आरंभ करने के लिए विवश होंगे और इसका जोखिम व खर्च आपका होगा।`
    }
    // translator: check
    return `आपसे एतद्द्वारा अपेक्षा की जाती है कि आप मुझे चेक की राशि ${amount} इस नोटिस की प्राप्ति के 15 दिन के भीतर अदा करें, अन्यथा मैं आपके विरुद्ध नेगोशिएबल इंस्ट्रूमेंट्स एक्ट, 1881 की धारा 138 के अंतर्गत कार्यवाही आरंभ करने के लिए विवश होऊँगा और इसका जोखिम व खर्च आपका होगा।`
  }
  if (advocate) {
    return `You are hereby called upon to pay the amount of the cheque, ${amount}, to my client within 15 days of the receipt of this notice, failing which my client will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.`
  }
  return `You are hereby called upon to pay the amount of the cheque, ${amount}, to me within 15 days of the receipt of this notice, failing which I will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.`
}

// A figure with a currency mark (Rs., ₹, रु. or रुपये) before or after it: the only sum the amount check reads.
// Whitespace of any kind (spaces, line breaks, no-break spaces) may stand between the mark and the figure, and
// between the figure and a trailing mark with or without '/-'. The section is read once, only its first 20,000
// characters, and every mark is visited once, so a pasted numeric schedule costs its own length and no more.
const MARKED_LIMIT = 20000
// The letter boundary belongs to the word marks (Rs., रु., रुपये) only: the ₹ sign stands apart and counts
// after any character ("postage₹90,000" is a second sum).
const CURRENCY_MARK_AT = /₹|(?<![\p{L}\p{M}])(?:rs\.?|रुपये|रु\.?)(?![\p{L}\p{M}])/giu
const FIGURE_AT = /[0-9][0-9,]*(?:[ ][0-9][0-9,]*)*(?:\.[0-9]+)?/y
const SPACE_AT = /\s*/y
const SCALE_AFTER = /\s*(?:lakhs?|lacs?|crores?|thousands?|k(?![A-Za-z])|हजार|हज़ार|लाख|करोड़|करोड)/iuy
const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= '0' && ch <= '9'
const isFigureChar = (ch: string | undefined): boolean => isDigit(ch) || ch === ','
const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch)
const skipSpacesAt = (text: string, at: number): number => {
  SPACE_AT.lastIndex = at
  return at + (SPACE_AT.exec(text)?.[0].length ?? 0)
}
const skipSpacesBack = (text: string, at: number): number => {
  let p = at
  while (p > 0 && isSpace(text[p - 1])) p -= 1
  return p
}
const readFigureAt = (text: string, at: number): { raw: string; end: number } | null => {
  FIGURE_AT.lastIndex = at
  const match = FIGURE_AT.exec(text)
  return match === null ? null : { raw: match[0], end: at + match[0].length }
}
// The longest figure ending at `end`: digit groups separated by a single space, an optional decimal part.
const readFigureBack = (text: string, end: number): { raw: string; start: number } | null => {
  let cursor = end
  if (cursor > 0 && isDigit(text[cursor - 1])) {
    let whole = cursor
    while (whole > 0 && isDigit(text[whole - 1])) whole -= 1
    if (whole > 1 && text[whole - 1] === '.' && isDigit(text[whole - 2])) cursor = whole - 1
  }
  let best: number | null = null
  while (true) {
    let start = cursor
    while (start > 0 && isFigureChar(text[start - 1])) start -= 1
    while (start < cursor && !isDigit(text[start])) start += 1
    if (start >= cursor) break
    best = start
    if (start >= 2 && text[start - 1] === ' ' && isFigureChar(text[start - 2])) { cursor = start - 1; continue }
    break
  }
  return best === null ? null : { raw: text.slice(best, end), start: best }
}
export const markedFigures = (texts: readonly string[]): { text: string; value: number | null }[] => {
  const joined = texts.join('\n')
  const text = toAsciiDigits(joined.length > MARKED_LIMIT ? joined.slice(0, MARKED_LIMIT) : joined)
  const found: { start: number; end: number; figureEnd: number; raw: string; negative: boolean }[] = []
  const isMinusAt = (at: number): boolean => text[at] === '-' || text[at] === '−'
  for (const mark of text.matchAll(CURRENCY_MARK_AT)) {
    const markStart = mark.index ?? 0
    const markEnd = markStart + mark[0].length
    // A minus sign straight before the mark or the figure makes the sum negative: "-₹50,000", "Rs. -50,000".
    const minusBefore = skipSpacesBack(text, markStart)
    const minusBeforeMark = isMinusAt(minusBefore - 1) && !isFigureChar(text[minusBefore - 2])
    // The mark before a figure.
    const figureAt = skipSpacesAt(text, markEnd)
    const dashAfterMark = isMinusAt(figureAt)
    const figureAtAfterDash = dashAfterMark ? skipSpacesAt(text, figureAt + 1) : figureAt
    const figure = readFigureAt(text, figureAtAfterDash)
    if (figure !== null) {
      found.push({ start: markStart, end: figure.end, figureEnd: figure.end, raw: figure.raw,
        negative: minusBeforeMark || dashAfterMark })
    }
    // The mark after a figure, with or without a '/-' between them.
    let before = skipSpacesBack(text, markStart)
    if (before >= 2 && text[before - 2] === '/' && text[before - 1] === '-') before = skipSpacesBack(text, before - 2)
    const back = readFigureBack(text, before)
    if (back !== null) {
      const minusBack = isMinusAt(back.start - 1) && !isFigureChar(text[back.start - 2])
      found.push({ start: minusBack ? back.start - 1 : back.start, end: markEnd, figureEnd: before, raw: back.raw,
        negative: minusBack })
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const sums: { text: string; value: number | null }[] = []
  let cursor = 0
  for (const one of found) {
    if (one.start < cursor) continue
    cursor = one.end
    SCALE_AFTER.lastIndex = one.figureEnd
    if (SCALE_AFTER.test(text)) { sums.push({ text: one.negative ? `-${one.raw}` : one.raw, value: null }); continue }
    const signed = one.negative ? `-${one.raw}` : one.raw
    const value = Number(signed.replace(/[,\s]/g, ''))
    if (!Number.isFinite(value)) continue
    sums.push({ text: signed, value: Math.round(value * 100) })
  }
  // A sum in words in brackets after a figure ("Rs. 50,000 (Rupees Sixty Thousand only)") is a second sum: the
  // two cannot be compared by value here, so the gate gives its soft check note.
  if (/\(\s*(?:rupees?|inr)\.?\s+[^)]*[a-z][^)]*\)/iu.test(text)) sums.push({ text: '', value: null })
  return sums
}
/** True when the app may add its own demand: neither a currency figure nor 15 days with days / दिन is there. */
export const needsAppDemand = (texts: readonly string[]): boolean =>
  markedFigures(texts).length === 0 && !has15Days(texts.join('\n'))
const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim()
const APP_BLANK_DEMANDS = [
  demandParagraph({}), demandParagraph({ draftLanguage: 'hi' }),
  demandParagraph({ caseDetails: { advocateName: 'Invented Advocate' } }),
  demandParagraph({ caseDetails: { advocateName: 'Invented Advocate' }, draftLanguage: 'hi' }),
]
/** The app's own demand paragraph, word for word, with underscores still in the sum's place. */
export const isBlankAppDemand = (text: string): boolean =>
  APP_BLANK_DEMANDS.some((one) => collapse(one) === collapse(text))

/** One insertion of the demand paragraph in the notice body, with the undo step of the paragraph it stands beside. */
export interface DemandInsertion { matter: MatterBodyV1; hostId: string; id: string; text: string; before: ParagraphSnapshot }

/**
 * Adds the demand paragraph to the notice body's revision in force as an ordinary paragraph, before the first
 * closing line. Nothing is added when the body holds a currency figure or 15 days, or is empty. A stale section stays
 * stale with its reason; any other section is left drafted, as on any change of its paragraphs.
 */
export const insertDemandParagraph = (m: MatterBodyV1, opts: { id: string; at: IsoDateTime }): DemandInsertion | null => {
  const draft = m.sections.notice_body
  if (draft === undefined) return null
  const revision = revisionInForce(draft)
  if (revision === null) return null
  const texts = revision.paragraphs.map((p) => p.text)
  if (!texts.some((text) => text.trim() !== '')) return null
  if (!needsAppDemand(texts)) return null
  const at = demandInsertIndex(texts)
  const text = demandParagraph(m)
  const added: Paragraph = { id: opts.id, text, factIds: [], basis: null }
  const host = revision.paragraphs[at - 1] ?? revision.paragraphs[0]
  if (host === undefined) return null
  const paragraphs = [...revision.paragraphs.slice(0, at), added, ...revision.paragraphs.slice(at)]
  const revisions = draft.revisions.map((one) => one.rev === revision.rev ? { ...one, paragraphs } : one)
  const section = draft.status === 'stale'
    ? { ...draft, revisions }
    : { ...draft, status: 'drafted' as const, staleBecause: null, revisions }
  const matter: MatterBodyV1 = { ...m, sections: { ...m.sections, notice_body: section } }
  const before: ParagraphSnapshot = { ...snapshotOf(host, draft), added: [{ id: opts.id, text }],
    after: afterSnapshotOf(matter, 'notice_body') }
  return { matter, hostId: host.id, id: opts.id, text, before }
}
