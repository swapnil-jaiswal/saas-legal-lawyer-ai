import { isOrdinarySentenceStart } from './hindiOrdinaryWords'

// ONE sentence-end rule for the core: the proposition shown for a citation, the quotation check and the self-check
// all cut sentences here with the same stop scan and the same marker attribution, so they can never disagree about
// where a sentence ends.
//
// A sentence ends at a Devanagari danda or double danda, a question or exclamation mark, or an English full stop
// that is not inside a number or dotted word and not the stop of a short form (case names, titles and the references
// of filing text) or an initial. A stop inside an open quotation does not end the sentence while the quotation goes
// on. "etc." keeps the sentence going only before a lower-case word; before a capital letter or at the end it closes
// the sentence. After a stop the next sentence starts past any closing quotes or brackets: at once for a danda or
// double danda, and at a following whitespace character for an English stop.

/** Short forms whose full stop does not end a sentence, matched without regard to case. Stored lower-case. A wrong
 * entry only makes a shown sentence longer, while a missing one cuts "Rovan v. Selk" or "Ld. Counsel" in two. */
export const SENTENCE_SHORT_FORMS: ReadonlySet<string> = new Set([
  'v', 'vs', 'dr', 'mr', 'mrs', 'ms', 'smt', 'sri', 'shri', 'km', 'hon', 'honble', "hon'ble", 'hon\u2019ble',
  'adv', 'advs', 'st', 'sh', 'art', 'arts', 'sec', 'secs', 'cl', 'cls', 'para', 'paras', 'pg', 'pp', 'vol', 'ed',
  'ors', 'anr', 'ltd', 'pvt', 'co', 'corp', 'inc', 'govt', 'dept', 'deptt', 'dt', 'rs', 'ref', 'annex', 'ex', 'exh',
  'viz', 'cf', 'crl', 'cr', 'civ', 'misc', 'appl', 'supp', 'i.e', 'e.g', 'r/w', 'u/s', 'm/s', 'jan', 'feb', 'mar',
  'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec', 'addl', 'asstt', 'asst', 'dy', 'jt', 'sr', 'jr',
  'secy', 'commr', 'distt', 'cri', 'ltr', 'regd', 'retd', 'approx', 'applt', 'resp', 'ch', 'fig',
  'lt', 'maj', 'capt', 'prof', 'er', 'messrs', 'suptd', 'insp', 'spl', 'spl.jdg', 'ct', 'ld', 'advo',
  'brig', 'adm', 'cmde', 'sgt', 'ss', 'kum', 'bros', 'ibid',
  'm.p', 'u.p', 'h.p', 'j.&k', 'p.&h', 'w.p', 's.l.p', 'c.a', 'cr.a', 'cr.p.c', 'c.p.c', 'i.p.c', 'b.n.s', 'b.n.s.s',
  'a.i.r', 's.c.c', 's.c.r', 'sup', 'l.j', 'l.r', 'h.c', 'mohd', 'md', 'pt', 'sch', 'reg', 'regn', 'edn', 'ker',
  'guj', 'kant', 'pat', 'ori', 'punj', 'respt', 'petr', 'appln', 'opp', 'bhd', 'jj', 'cj', 's/o', 'll.b', 'ph.d',
  'u/sec', 'u/ss', 'v/s', 'cr.pc', 'corpn', 'mt', 'slp', 'w.e.f',
  // "the order dtd. 4 May", "Sl. No. 4", "O. XXXIX Rr. 1 and 2": the number or date belongs to the words before it.
  'dtd', 'sl', 'rr',
  // Lower-case "no." and "nos." are always held, as main did: "the no. of days", "suit no. CS/12/2020",
  // "respondent nos. A and B".
  'no', 'nos',
  // Hindi titles, abbreviations and letter names: Devanagari has no case.
  'डॉ', 'श्री', 'श्रीमती', 'मो', 'सं', 'क्र', 'पृ', 'रु', 'एड', 'वि',
  'एस', 'एम', 'एन', 'एल', 'आर', 'एच', 'एफ', 'स्व', 'प्रो', 'न्या', 'प्र', 'डब्ल्यू',
  'म.प्र', 'उ.प्र', 'ए.के', 'एन.आई',
])

// Reporter names that are also ordinary English words: their short form is kept only with citation context
// ("(2020) 3 All. 45", "AIR 1990 Del. 12", "Del. High Court", "Del. HC", "1990 Bom. LR 45", "Mad. L.J."), never
// as bare lower prose ("at all."). "HC" and "LR" are reporter parts themselves, needed after a reporter name.
const REPORTER_SHORT_FORMS: ReadonlySet<string> = new Set(['all', 'bom', 'cal', 'del', 'mad', 'raj', 'hc', 'lr', 'lj'])

// Forms that are short forms only when written capitalised ("Id. at 4", "Sub."); the ordinary lower-case word
// ("id.", "sub.", "pet.", "gen.", "col.") ends its sentence. "dist." is held before "judge" in any case.
const CAPITALISED_SHORT_FORMS: ReadonlySet<string> = new Set(['dist', 'id', 'sub', 'pet', 'gen', 'col'])
// Section, paragraph, order and rule references ("s. 138", "at p. 12", "O. 7 r. 11"): held before a number,
// "(" or a code like A-1, but the ordinary word ("at p. The claim stands") ends its sentence.
const REFERENCE_LETTERS: ReadonlySet<string> = new Set(['s', 'p', 'o', 'r'])
// Common one-cluster Hindi words that are never initials: "नोटिस नहीं दी. अदालत ने माना." ends at दी. as main did.
// Scan 6 H1: the one-letter postpositions and particles end a sentence too. "के." is not listed because it is also
// an initial before a name ("के. क्विल") or a number; the initial test below decides it.
const DEVANAGARI_NON_INITIALS: ReadonlySet<string> = new Set([
  'है', 'हैं', 'हो', 'हूँ', 'हूं', 'था', 'थे', 'थी', 'थीं', 'दी', 'ली', 'की', 'दे', 'दें', 'लें', 'हों',
  'में', 'ने', 'से', 'को', 'का', 'तो', 'भी', 'ही', 'जो',
])
// "add." and "app." are ordinary words in prose, so they hold only as citation titles after "Ld." (scan 6 M2).
const CITATION_TITLE_SHORT_FORMS: ReadonlySet<string> = new Set(['add', 'app'])

const WORD_BEFORE_STOP = /[\p{L}\p{M}./'&\u2019]/u
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
const DOTTED_INITIALS = /^(?:\p{Lu}\.)*\p{Lu}$/u
// One Devanagari letter with any vowel signs, nukta or virama attached: a Hindi initial such as ए. or के.
const DEVANAGARI_INITIAL = /^(?=[\u0900-\u097F])\p{L}\p{M}*$/u
const ALWAYS_ENDS: ReadonlySet<string> = new Set(['?', '!', '\u0964', '\u0965'])
const DANDA = new Set(['\u0964', '\u0965'])

/** Closing marks that may follow a stop and still belong to the sentence that stops there. */
const CLOSING_AFTER_STOP = /["'”’»)\]}»›]/u

/** Characters skipped after a stop before a marker is attributed to the sentence that stopped. */
const CLOSING_MARKS = /["'”’»)\]}»›]/u

const isCapitalised = (word: string): boolean => /^\p{Lu}/u.test(word) && word.slice(1) === word.slice(1).toLowerCase()
const isCapitalOrCaps = (word: string): boolean => isCapitalised(word) || /^\p{Lu}+$/u.test(word)

const nextCharAtOrAfter = (text: string, from: number): string => {
  let i = from
  while (i < text.length && /\s/u.test(text.charAt(i))) i += 1
  return i < text.length ? text.charAt(i) : ''
}

const nextTokenAfter = (text: string, at: number): string => {
  let i = at + 1
  while (i < text.length && /\s/u.test(text.charAt(i))) i += 1
  if (i >= text.length) return ''
  let j = i
  if (text.charAt(j) === '(') return '('
  if (/[\p{N}]/u.test(text.charAt(j))) return text.charAt(j)
  while (j < text.length && /[\p{L}\p{M}.]/u.test(text.charAt(j))) j += 1
  return text.slice(i, j)
}

const nextWordIs = (text: string, at: number, word: string): boolean => {
  let i = at + 1
  while (i < text.length && /\s/u.test(text.charAt(i))) i += 1
  let j = i
  while (j < text.length && /[\p{L}\p{M}]/u.test(text.charAt(j))) j += 1
  return text.slice(i, j).toLowerCase() === word
}

// The word written just before the word that ends at `at`, lower-case without a trailing full stop:
// "Ld. Add." reads "ld" before "Add".
const previousWordIs = (text: string, at: number, word: string): boolean => {
  let i = at - 1
  while (i >= 0 && /[\p{L}\p{M}.&'’]/u.test(text.charAt(i))) i -= 1
  while (i >= 0 && /\s/u.test(text.charAt(i))) i -= 1
  let k = i
  while (k >= 0 && /[\p{L}\p{M}.&'’]/u.test(text.charAt(k))) k -= 1
  const raw = text.slice(k + 1, i + 1).replace(/^['’&]+/u, '').replace(/\.+$/u, '')
  return raw.toLowerCase() === word
}

// Scan 6 H1: a Devanagari single-cluster word before a full stop holds as an initial or a list mark except for the
// listed particles and postpositions. For the ambiguous "के." the word after it, or the one before it, is itself an
// initial written with a stop (a one-cluster letter or a listed Hindi title or abbreviation such as एस or प्र), or
// the next word is a name or a number ("के. क्विल", "के. 5").
const isDevanagariInitialForm = (word: string): boolean =>
  DEVANAGARI_INITIAL.test(word) || SENTENCE_SHORT_FORMS.has(word.toLowerCase())

const nextWordIsDevanagariInitial = (text: string, at: number): boolean => {
  let i = at + 1
  while (i < text.length && /\s/u.test(text.charAt(i))) i += 1
  let j = i
  while (j < text.length && /[\p{L}\p{M}]/u.test(text.charAt(j))) j += 1
  return j > i && text.charAt(j) === '.' && isDevanagariInitialForm(text.slice(i, j))
}

const previousWordIsDevanagariInitial = (text: string, wordStart: number): boolean => {
  let i = wordStart - 1
  while (i >= 0 && /\s/u.test(text.charAt(i))) i -= 1
  if (i < 0 || text.charAt(i) !== '.') return false
  let j = i
  while (j > 0 && /[\p{L}\p{M}]/u.test(text.charAt(j - 1))) j -= 1
  return j < i && (j === 0 || !/[\p{L}\p{M}]/u.test(text.charAt(j - 1))) && isDevanagariInitialForm(text.slice(j, i))
}

// Nouns of court Hindi the ordinary-word list does not hold. They are kept here and not there, because that list also
// decides which words are offered as names.
const HINDI_SENTENCE_NOUNS: ReadonlySet<string> = new Set([
  'सबूत', 'कार्रवाई', 'बेटे',
  'दोष', 'दोषी', 'हुक्म', 'पेश', 'पेशी', 'दलील', 'दलीलें', 'जुर्म', 'जुर्माना', 'सज़ा', 'सजा', 'गवाही', 'बयान', 'बहस', 'फैसला',
  'फ़ैसला', 'मुकदमा', 'मुक़दमा', 'अर्ज़ी', 'अर्जी', 'दावा', 'दस्तावेज़', 'दस्तावेज', 'तारीख', 'तारीख़', 'नोटिस', 'आदेश', 'ज़मानत',
  'जमानत', 'गिरफ्तारी', 'गिरफ़्तारी', 'कब्ज़ा', 'कब्जा', 'क़ब्ज़ा', 'किराया', 'रसीद', 'शपथपत्र', 'वकालतनामा', 'सुनवाई',
  'भवन', 'धन', 'मकान', 'ज़मीन', 'जमीन', 'भूमि', 'संपत्ति', 'सम्पत्ति', 'दुकान', 'खेत', 'पैसे', 'रुपये', 'राशि', 'नाम', 'साथ', 'पास',
  'हिस्से', 'हस्ताक्षर', 'काग़ज़', 'कागज', 'गवाह', 'वारिस', 'भाई', 'बहन', 'पुत्र', 'पुत्री', 'पत्नी', 'माता', 'पिता',
])
// Common endings of a Hindi name, such as सिंह in "धन सिंह".
const HINDI_NAME_ENDINGS: ReadonlySet<string> = new Set(['सिंह', 'कुमार', 'लाल', 'राम', 'प्रसाद', 'देवी', 'नाथ', 'चंद', 'चन्द', 'दास'])

// Scan 6 46d: the next word is a Devanagari word neither list knows, so a name; a number or an ordinary Hindi word
// ends the sentence (as on 95be1b8a).
// A listed noun followed by a name ending is a name too: "के. धन सिंह" is an initial before "धन सिंह". Only at the start
// of a text or after another stop, and never before a role or family word: "वादी के. गवाह राम लाल" ends there.
const ROLE_OR_FAMILY_NOUNS: ReadonlySet<string> = new Set([
  'गवाह', 'वारिस', 'भाई', 'बहन', 'पुत्र', 'पुत्री', 'पत्नी', 'माता', 'पिता', 'बेटे',
])
const startsOrFollowsStop = (text: string, wordStart: number): boolean => {
  let i = wordStart - 1
  while (i >= 0 && (text.charAt(i) === ' ' || text.charAt(i) === '\t')) i -= 1
  if (i < 0) return true
  const before = text.charAt(i)
  return ALWAYS_ENDS.has(before) || before === '.' || before === '\n' || before === '\r'
}
const nounThenNameEndingFollows = (text: string, at: number): boolean => {
  let i = at + 1
  while (i < text.length && /\s/u.test(text.charAt(i))) i += 1
  let j = i
  while (j < text.length && /[\p{L}\p{M}]/u.test(text.charAt(j))) j += 1
  const noun = text.slice(i, j)
  if (!HINDI_SENTENCE_NOUNS.has(noun) || ROLE_OR_FAMILY_NOUNS.has(noun)) return false
  while (j < text.length && /\s/u.test(text.charAt(j))) j += 1
  let k = j
  while (k < text.length && /[\p{L}\p{M}]/u.test(text.charAt(k))) k += 1
  return HINDI_NAME_ENDINGS.has(text.slice(j, k))
}

const nextWordIsDevanagariName = (text: string, at: number): boolean => {
  let i = at + 1
  while (i < text.length && /\s/u.test(text.charAt(i))) i += 1
  if (i >= text.length) return false
  let j = i
  while (j < text.length && /[\p{L}\p{M}]/u.test(text.charAt(j))) j += 1
  if (j === i) return false
  const next = text.slice(i, j)
  const firstCode = next.charCodeAt(0)
  if (firstCode < 0x0900 || firstCode > 0x097F) return false
  return !isOrdinarySentenceStart(next) && !HINDI_SENTENCE_NOUNS.has(next)
}

// The words after a title short form that show the short form truly continues ("App. No.", "Add. Sessions Judge",
// "Add. Public Prosecutor").
const CITATION_TITLE_FOLLOWERS: ReadonlySet<string> = new Set(['no', 'nos', 'sessions', 'judge'])

// Capitalised words that start a new sentence and are no name. After "learned APP." they end the sentence; any other
// capitalised word may be the prosecutor's name, and a wrong cut there could drop a "not".
const SENTENCE_OPENERS: ReadonlySet<string> = new Set([
  'the', 'a', 'an', 'it', 'he', 'she', 'they', 'we', 'i', 'this', 'that', 'these', 'those', 'there', 'no', 'not', 'nothing',
  'neither', 'none', 'in', 'on', 'at', 'by', 'for', 'from', 'to', 'with', 'without', 'after', 'before', 'since', 'when', 'where',
  'while', 'if', 'as', 'but', 'and', 'or', 'however', 'therefore', 'thereafter', 'thus', 'hence', 'moreover', 'further',
  'accordingly', 'both', 'all', 'each', 'every', 'any', 'some', 'his', 'her', 'its', 'their', 'our',
  'my', 'your', 'you', 'what', 'who', 'which', 'here', 'now', 'then', 'later', 'so', 'yet', 'once', 'until', 'under', 'upon',
  'during', 'despite', 'although', 'though', 'because', 'only', 'even', 'also', 'such', 'same', 'other', 'another', 'several',
  'many', 'most', 'few', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'first', 'second',
  'third', 'nobody', 'everyone', 'subsequently', 'consequently', 'finally', 'admittedly', 'meanwhile', 'heard', 'perused', 'having',
  'notice', 'notices', 'summons', 'arguments', 'counsel', 'witness', 'witnesses', 'evidence', 'bail', 'charge', 'charges', 'order',
  'orders', 'judgment', 'court', 'petitioner', 'petitioners', 'respondent', 'respondents', 'accused', 'appellant', 'applicant',
  'complainant', 'prosecution', 'defence', 'copies', 'copy', 'proceedings', 'hearing', 'trial', 'investigation', 'learned',
  'much', 'nor', 'thereupon', 'instead', 'again', 'today', 'yesterday',
])

// Scan 6 46d H1: "Add.", "App." and "APP." hold after Ld., learned or Crl. (unless a
// capitalised word that starts a sentence follows), or when the short form truly continues
// (a bracket, a number, No., Sessions, Judge, Public Prosecutor, or a lower-case continuation word such as
// "submitted"). At a sentence end followed by a new capitalised sentence they end the sentence as on 95be1b8a.
const citationTitleContinues = (text: string, at: number, segmentStart: number): boolean => {
  const titled = previousWordIs(text, segmentStart, 'ld') || previousWordIs(text, segmentStart, 'learned')
    || previousWordIs(text, segmentStart, 'crl')
  let i = at + 1
  while (i < text.length && /\s/u.test(text.charAt(i))) i += 1
  if (i >= text.length) return titled
  const first = text.charAt(i)
  if (first === '(' || first === '[') return true
  if (/[\p{N}]/u.test(first)) return true
  if (/^public\s+prosecutor\b/iu.test(text.slice(i))) return true
  let end = i
  while (end < text.length && /[\p{L}\p{M}]/u.test(text.charAt(end))) end += 1
  if (end === i) return titled
  const next = text.slice(i, end)
  // "No." or "No 12" is a number; "No notice was given." is a new sentence.
  if (/^no$/iu.test(next) && !/^(?:\.|\s*\p{N})/u.test(text.slice(end, end + 20))) return /^\p{Ll}/u.test(first)
  // "No12" or "Nos12" is "No. 12" written without a space: a number after "Crl. App.", but a witness code after
  // "learned APP." or "Ld. APP.".
  if (/^nos?$/iu.test(next) && /^\p{N}/u.test(text.slice(end))) {
    return !(previousWordIs(text, segmentStart, 'ld') || previousWordIs(text, segmentStart, 'learned'))
  }
  // "PW-1", "Ex-3" and "PW1" are a witness or an exhibit, never the prosecutor's name.
  if (/^\p{Lu}[\p{L}]{0,3}-?\p{N}/u.test(text.slice(i))) return false
  // "A. K. Quill" and "I. Quill" are a name's initials, not the words "A" and "I".
  if (titled && !(/^\p{Lu}/u.test(next) && text.charAt(end) !== '.' && SENTENCE_OPENERS.has(next.toLowerCase()))) return true
  if (CITATION_TITLE_FOLLOWERS.has(next.toLowerCase())) return true
  return /^\p{Ll}/u.test(first)
}

const reporterHasContext = (text: string, at: number, wordLower: string): boolean => {
  const token = nextTokenAfter(text, at)
  if (token === '' ) return false
  if (token === '(' || /[\p{N}]/u.test(token.charAt(0))) return true
  const rest = text.slice(at + 1).replace(/^\s+/u, '')
  // A party or exhibit code such as "respondent no. A-1".
  if (/^[\p{L}]{1,3}-[\p{N}]/u.test(rest)) return true
  // "Del. High Court", "Bom. H.C.", "Del. HC" and "Raj. HC".
  if (/^high\s+court\b/iu.test(rest)) return true
  if (/^h\.?c\.?(?![\p{L}])/iu.test(rest)) return true
  // A roman numeral after a reference letter ("O. VII r. XI", "s. II"); never after a reporter word such as "all."
  // (bug 28 round 5 LOW 2: "at all. I have considered" still ends the sentence).
  if (REFERENCE_LETTERS.has(wordLower) && /^[IVXLCDM]+(?![\p{L}])/u.test(rest)) return true
  const bare = token.replace(/\.+$/u, '')
  const lower = bare.toLowerCase()
  if (SENTENCE_SHORT_FORMS.has(lower)) return true
  // Another dotted short form such as "Mad. L.J." or "Del. H.C.".
  if (bare.includes('.')) return true
  if (isCapitalOrCaps(bare) && (REPORTER_SHORT_FORMS.has(lower) || CAPITALISED_SHORT_FORMS.has(lower))) return true
  return false
}

const nextWordIsSmall = (text: string, at: number): boolean => /[\p{Ll}\p{N}\p{Lo}]/u.test(nextCharAtOrAfter(text, at + 1))

/** True when the character at `at` ends a sentence, before quotation context is taken into account. */
export const sentenceEndsAt = (text: string, at: number): boolean => {
  const char = text.charAt(at)
  if (ALWAYS_ENDS.has(char)) return true
  if (char !== '.') return false
  // A full stop inside a number ("1.5"), a dotted word ("a.b"), a "&" short form ("J.&K.") or an ellipsis run
  // ("held... that") is not a stop.
  if (LETTER_OR_DIGIT.test(text.charAt(at + 1)) || text.charAt(at + 1) === '&') return false
  if (text.charAt(at - 1) === '.') return false
  let from = at
  while (from > 0 && at - from < 12 && WORD_BEFORE_STOP.test(text.charAt(from - 1))) from -= 1
  const rawWord = text.slice(from, at)
  const stripLeading = (value: string): string => value.replace(/^['’‘&]+/u, '')
  // An "&" joins two words ("Quill&Co.", "A&B.") and an apostrophe inside a name joins "O'B.": the part after the
  // last joining mark also decides, so "Co." and "B." hold (bug 28 round 4 HIGH 1).
  const word = stripLeading(rawWord)
  if (word === '') return true
  const segmentHolds = (segment: string): boolean => {
    if (segment === '') return false
    if (DOTTED_INITIALS.test(segment)) return true
    const firstCode = segment.charCodeAt(0)
    if (firstCode >= 0x0900 && firstCode <= 0x097F && DEVANAGARI_INITIAL.test(segment)) {
      if (DEVANAGARI_NON_INITIALS.has(segment)) return false
      if (segment === 'के') {
        return nextWordIsDevanagariInitial(text, at)
          || previousWordIsDevanagariInitial(text, at - segment.length)
          || nextWordIsDevanagariName(text, at)
          || (startsOrFollowsStop(text, at - segment.length) && nounThenNameEndingFollows(text, at))
      }
      // Scan 6 46d LOW: a bare consonant or vowel letter (ए., व., क., ख.) is an initial or a list mark; a
      // single-cluster word with a vowel sign (कि., वे., ये., मैं., ना., पे.) ends the sentence unless it is an
      // initial before a name.
      // रु. holds before its sum only: "500 रु. वह नहीं आया" ends there.
      if (segment === 'रु') return /\p{N}/u.test(nextCharAtOrAfter(text, at + 1))
      // दि. (दिनांक) is the Hindi "dt.": held before its date.
      if (segment === 'दि') return /\p{N}/u.test(nextCharAtOrAfter(text, at + 1))
      // धा. (धारा) is the Hindi "s.": held before its number ("धा. 138 के अधीन"), and the ordinary word ends its
      // sentence as before.
      if (segment === 'धा') return /\p{N}/u.test(nextCharAtOrAfter(text, at + 1))
      // A listed title or short form (डॉ., मो.) holds before any word, in either script.
      if (!/\p{M}/u.test(segment) || SENTENCE_SHORT_FORMS.has(segment)) return true
      return nextWordIsDevanagariInitial(text, at)
        || previousWordIsDevanagariInitial(text, at - segment.length)
        || nextWordIsDevanagariName(text, at)
    }
    const lower = segment.toLowerCase()
    if (SENTENCE_SHORT_FORMS.has(lower)) return true
    if (CITATION_TITLE_SHORT_FORMS.has(lower)) return citationTitleContinues(text, at, at - segment.length)
    if (REFERENCE_LETTERS.has(lower)) return reporterHasContext(text, at, lower)
    if (lower === 'dist') return nextWordIs(text, at, 'judge') || nextWordIs(text, at, 'court') || isCapitalised(segment)
    if (CAPITALISED_SHORT_FORMS.has(lower)) return isCapitalised(segment)
    if (REPORTER_SHORT_FORMS.has(lower)) return reporterHasContext(text, at, lower)
    if (lower === 'etc') return nextWordIsSmall(text, at)
    // A slash-joined pair of short forms ("Mr./Ms.") holds.
    if (segment.includes('/')) {
      const tokens = segment.split('/').map((token) => token.replace(/^\.+|\.+$/g, '').toLowerCase())
      if (tokens.every((token) => token === '' || SENTENCE_SHORT_FORMS.has(token))) return true
    }
    const parts = segment.split('.')
    // Dotted single-letter initials are held only in capitals ("A. K.", "S.C.C."); a lower-case pair ("p.m.") ends
    // the sentence as main did (bug 28 review LOW 5).
    if (parts.length > 1 && parts.every((part) => (/^\p{Lu}$/u.test(part) || SENTENCE_SHORT_FORMS.has(part.toLowerCase())
      || (CITATION_TITLE_SHORT_FORMS.has(part.toLowerCase()) && isCapitalOrCaps(part)
        && citationTitleContinues(text, at, at - segment.length))))) {
      return true
    }
    return false
  }
  const lastAmpersand = word.lastIndexOf('&')
  const lastApostrophe = Math.max(word.lastIndexOf("'"), word.lastIndexOf('’'))
  const joinAt = Math.max(lastAmpersand, lastApostrophe)
  if (segmentHolds(word)) return false
  if (joinAt >= 0 && segmentHolds(stripLeading(word.slice(joinAt + 1)))) return false
  return true
}

interface QuotationSpan {
  open: number
  end: number       // index just after the closing mark, or text.length when unclosed
  contentEnd: number // index of the closing mark, or text.length when unclosed
  closed: boolean
}

/** Quotation spans of one pass, straight and curly, with nested marks kept apart. */
function quotationSpans(text: string): QuotationSpan[] {
  const spans: QuotationSpan[] = []
  const stack: { kind: string; open: number }[] = []
  const isLetterOrDigit = (char: string): boolean => char !== '' && /[\p{L}\p{N}]/u.test(char)
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) as number
    const width = cp > 0xFFFF ? 2 : 1
    const char = String.fromCodePoint(cp)
    const top = stack[stack.length - 1]
    const prev = i > 0 ? String.fromCodePoint(text.codePointAt(i - 1) as number) : ''
    const next = i + width < text.length ? String.fromCodePoint(text.codePointAt(i + width) as number) : ''
    let kind = ''
    let opening = false
    let closing = false
    if (char === '"') {
      kind = 'd'
      if (top?.kind === 'd') closing = true
      else if (!/[0-9]/.test(prev)) opening = true // 5" is an inch mark, not a quote
    } else if (char === '\u201c' || char === '\u201e' || char === '\u00ab' || char === '\u2039') {
      kind = 'd'
      opening = true
    } else if (char === '\u201d' || char === '\u201f' || char === '\u00bb' || char === '\u203a') {
      kind = 'd'
      if (top?.kind === 'd') closing = true
    } else if (char === '\u2018') {
      kind = 's'
      opening = true
    } else if (char === '\u2019') {
      kind = 's'
      const between = isLetterOrDigit(prev) && isLetterOrDigit(next)
      if (top?.kind === 's' && !between) closing = true
      else if (top === undefined && !isLetterOrDigit(prev)) opening = true
    } else if (char === "'") {
      kind = 's'
      const between = isLetterOrDigit(prev) && isLetterOrDigit(next)
      const afterStop = /[.!?\u0964\u0965]/.test(prev)
      if (top?.kind === 's') {
        if (!between) closing = true
      } else if (!isLetterOrDigit(prev) && !afterStop && next !== '' && !/\s/u.test(next)) {
        // Opens after a space or opening bracket before a letter; never right after a stop (that one is a closer).
        opening = true
      }
    }
    // A mark before two digits and an s is a decade ("'90s", "’90s"), not a quotation that opens on a number.
    if (opening && kind === 's' && /^[0-9]{2}s(?![\p{L}\p{N}])/u.test(text.slice(i + width, i + width + 4))) opening = false
    if (opening) {
      stack.push({ kind, open: i })
    } else if (closing) {
      const found = stack.length - 1
      if (found >= 0) {
        const item = stack[found] as { kind: string; open: number }
        stack.length = found
        spans.push({ open: item.open, end: i + width, contentEnd: i, closed: true })
      }
    }
    i += width
  }
  for (const item of stack) {
    spans.push({ open: item.open, end: text.length, contentEnd: text.length, closed: false })
  }
  spans.sort((a, b) => a.open - b.open)
  return spans
}

/** True when anything but whitespace or a citation marker follows a closing quotation mark or bracket, so the
 * sentence goes on for English and Devanagari alike: "The plea that \"notice is required.\" Hon'ble Court",
 * "It was not (sic!) Quill", "Quill (Decd.) Through LRs" and "यह नहीं (देखें आदेश!) माना गया" are one sentence
 * each (bug 28 round 4 HIGH 3, round 5 MEDIUM 1; main P kept them whole). Only the end of the text stops it. */
const quoteContinuesAfter = (text: string, from: number): boolean => {
  let at = from
  for (;;) {
    while (at < text.length && /\s/u.test(text.charAt(at))) at += 1
    if (at >= text.length) return false
    // A citation marker is not a word; skip it and look at what follows.
    const rest = text.slice(at)
    const marker = /^\{\{\s*cite\s*:[A-Za-z0-9_-]+\s*#[A-Za-z0-9_-]+\s*\}\}/.exec(rest)
    if (marker !== null) {
      at += marker[0].length
      continue
    }
    return true
  }
}

/** True when a stop does not end the sentence: inside an open quotation, or before a closing quote or bracket
 * whose words carry on. A wrong cut here would drop a "not", so continuation is the default. */
const stopIsSuppressed = (text: string, at: number, char: string, spans: readonly QuotationSpan[],
  prefixMax: readonly number[], opens: ReadonlySet<number>): boolean => {
  let low = 0
  let high = spans.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((spans[middle] as QuotationSpan).open < at) low = middle + 1
    else high = middle
  }
  const lastBefore = low - 1
  if (lastBefore >= 0) {
    let lo = 0
    let hi = lastBefore + 1
    while (lo < hi) {
      const middle = (lo + hi) >>> 1
      if ((prefixMax[middle] as number) > at) hi = middle
      else lo = middle + 1
    }
    if (lo <= lastBefore && (prefixMax[lo] as number) > at) {
      const span = spans[lo] as QuotationSpan
      // An unclosed quote is ignored when judging stops.
      if (!span.closed) return false
      // The stop is inside the quotation. It does not end the sentence when quoted words follow it.
      if (/[^\s]/u.test(text.slice(at + 1, span.contentEnd))) return true
      // A danda just before a closing quote continues by default.
      if (DANDA.has(char)) return true
      return quoteContinuesAfter(text, span.end)
    }
  }
  let next = at + 1
  let closing = false
  // A quote mark that opens the next sentence is not a closing mark of this one.
  while (next < text.length && CLOSING_AFTER_STOP.test(text.charAt(next)) && !opens.has(next)) {
    next += 1
    closing = true
  }
  if (closing && next < text.length) return quoteContinuesAfter(text, next)
  return false
}

interface SentenceIndex {
  stops: number[]
  starts: number[]
  opens: ReadonlySet<number>
}

const computeSentenceIndex = (text: string): SentenceIndex => {
  const stops: number[] = []
  const starts: number[] = [0]
  const spans = quotationSpans(text)
  const opens = new Set<number>()
  const prefixMax: number[] = []
  let maxContentEnd = -1
  for (const span of spans) {
    opens.add(span.open)
    maxContentEnd = Math.max(maxContentEnd, span.contentEnd)
    prefixMax.push(maxContentEnd)
  }
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) as number
    const width = cp > 0xFFFF ? 2 : 1
    const char = String.fromCodePoint(cp)
    const isCandidate = char === '.' || ALWAYS_ENDS.has(char)
    if (isCandidate && sentenceEndsAt(text, i) && !stopIsSuppressed(text, i, char, spans, prefixMax, opens)) {
      let next = i + 1
      while (next < text.length && CLOSING_AFTER_STOP.test(text.charAt(next)) && !opens.has(next)) next += 1
      // Bug 28 round 4 HIGH 2: a full stop, question or exclamation mark ends a sentence only when whitespace
      // follows any closing marks ("rent, tax etc., were paid", "https://x.in/?id=5" stay whole); only a danda
      // starts the next sentence at once.
      if (!DANDA.has(char) && next < text.length && !/\s/u.test(text.charAt(next))) {
        i += width
        continue
      }
      stops.push(i)
      if (next < text.length) starts.push(next)
    }
    i += width
  }
  return { stops, starts, opens }
}

// One index per text: every marker of a long paragraph asks for the same sentence boundaries, so building the
// index again for each of 782 citations is wasted work. A small LRU keeps a few recent texts alive.
const MAX_CACHED_INDEXES = 8
const sentenceIndexCache = new Map<string, SentenceIndex>()
const sentenceIndexFor = (text: string): SentenceIndex => {
  const hit = sentenceIndexCache.get(text)
  if (hit !== undefined) return hit
  const built = computeSentenceIndex(text)
  if (sentenceIndexCache.size >= MAX_CACHED_INDEXES) {
    const oldest = sentenceIndexCache.keys().next().value
    if (oldest !== undefined) sentenceIndexCache.delete(oldest)
  }
  sentenceIndexCache.set(text, built)
  return built
}

/** The stop positions and sentence starts of `text`, with stops inside an open quotation left out. */
export function sentenceBoundaries(text: string): { stops: number[]; starts: number[] } {
  const { stops, starts } = sentenceIndexFor(text)
  return { stops, starts }
}

const lastAtOrBefore = (sorted: readonly number[], value: number): number => {
  let low = 0
  let high = sorted.length - 1
  let found = -1
  while (low <= high) {
    const middle = (low + high) >>> 1
    if ((sorted[middle] as number) <= value) {
      found = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  return found
}

const firstAtOrAfter = (sorted: readonly number[], value: number): number => {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((sorted[middle] as number) < value) low = middle + 1
    else high = middle
  }
  return low
}

const CITE_MARKER_AT = /^\{\{\s*cite\s*:[A-Za-z0-9_-]+\s*#[A-Za-z0-9_-]+\s*\}\}/
const CITE_MARKER_ANY = /\{\{\s*cite\s*:[A-Za-z0-9_-]+\s*#[A-Za-z0-9_-]+\s*\}\}/g
const SPACE_OR_TAB = /[ \t]/

/** The marker whose text ends exactly at `at`, as its start index, or -1. */
const markerEndingAt = (text: string, at: number): number => {
  if (at <= 0) return -1
  const head = text.slice(Math.max(0, at - 200), at)
  const matches = [...head.matchAll(CITE_MARKER_ANY)]
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const hit = matches[i] as RegExpExecArray
    const start = Math.max(0, at - 200) + hit.index
    if (start + hit[0].length === at) return start
  }
  return -1
}

const isMarkerAt = (text: string, at: number): boolean => at >= 0 && at < text.length && text.startsWith('{{', at)
  && CITE_MARKER_AT.test(text.slice(at))

/** Where the sentence that a citation marker at `at` belongs to starts, and where its stop is searched from. A marker
 * that follows a sentence stop with only spaces, tabs and other markers between belongs to the sentence that stops
 * there, and `atStop` is true then: `anchor` is that stop. Any other marker belongs to the sentence holding `at`. */
export function markerAttribution(text: string, at: number): { from: number; anchor: number; atStop: boolean } {
  const { stops, starts, opens } = sentenceIndexFor(text)
  const position = Math.max(0, Math.min(at, text.length))
  const own = { from: starts[Math.max(lastAtOrBefore(starts, position), 0)] ?? 0, anchor: position, atStop: false }
  if (!isMarkerAt(text, position)) return own
  let pos = position
  for (;;) {
    let before = pos
    while (before > 0 && SPACE_OR_TAB.test(text.charAt(before - 1))) before -= 1
    const earlier = markerEndingAt(text, before)
    if (earlier >= 0) {
      pos = earlier
      continue
    }
    let probe = before - 1
    while (probe > 0 && CLOSING_MARKS.test(text.charAt(probe)) && !opens.has(probe)) probe -= 1
    const found = probe >= 0 ? lastAtOrBefore(stops, probe) : -1
    if (probe >= 0 && found >= 0 && stops[found] === probe) {
      return { from: starts[Math.max(lastAtOrBefore(starts, probe), 0)] ?? 0, anchor: probe, atStop: true }
    }
    return own
  }
}

/** The sentence a citation marker or citation position at `at` belongs to, as offsets into `text`. `endAt` is the
 * end of a plain citation occurrence at `at`, so stops inside the citation itself do not cut its sentence. */
export function sentenceSpanForMarker(text: string, at: number, endAt = at): { from: number; to: number } {
  const { stops, opens } = sentenceIndexFor(text)
  const position = Math.max(0, Math.min(at, text.length))
  const through = Math.max(position, Math.min(endAt, text.length))
  const { from, anchor, atStop } = markerAttribution(text, position)
  const fromForStop = atStop ? anchor : Math.max(anchor, through, from)
  const stopAt = firstAtOrAfter(stops, fromForStop)
  let to: number
  if (stopAt < stops.length) {
    const stop = stops[stopAt] as number
    to = stop + 1
    while (to < text.length && CLOSING_AFTER_STOP.test(text.charAt(to)) && !opens.has(to)) to += 1
    for (;;) {
      let probe = to
      while (probe < text.length && SPACE_OR_TAB.test(text.charAt(probe))) probe += 1
      const rest = text.slice(probe)
      const hit = CITE_MARKER_AT.exec(rest)
      if (hit === null) break
      to = probe + hit[0].length
    }
  } else {
    to = text.length
  }
  return { from, to }
}

/** The sentences of `text`, each with its stop, trimmed and with empty pieces left out. */
export function splitSentences(text: string): string[] {
  const out: string[] = []
  const { stops, opens } = sentenceIndexFor(text)
  let from = 0
  for (const stop of stops) {
    let end = stop + 1
    while (end < text.length && CLOSING_AFTER_STOP.test(text.charAt(end)) && !opens.has(end)) end += 1
    const sentence = text.slice(from, end).trim()
    if (sentence !== '') out.push(sentence)
    from = end
  }
  const rest = text.slice(from).trim()
  if (rest !== '') out.push(rest)
  return out
}

/** The last sentence of `text`, trimmed, or '' when there is none. */
export function lastSentence(text: string): string {
  const sentences = splitSentences(text)
  return sentences.length === 0 ? '' : (sentences[sentences.length - 1] as string)
}
