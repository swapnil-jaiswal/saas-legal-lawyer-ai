// The typed particulars of the vakalatnama, kept in the draft's fieldValues under FIELD_PREFIX so they save and sync
// with the draft. A field never stored starts from the draft; a field stored blank stays blank.
import type { MatterBodyV1, Party, PartyRole } from '../matter'
import { indiaDayOf } from '../indiaTime'
import { docAnswerOf } from '../docAnswers'
import { isHiddenWord } from '../hiddenWords'
import { definitionFor } from '../buildDocument'
import { caseNumberFor } from '../caseNumber'
import { loadCatalogue, resolveTemplate } from '../courtTemplate'
import { DEFAULT_COURT_TEMPLATE_ID, COURT_TEMPLATE_DATA } from '../templateData'
import { templatePrintsCaseDetail } from '../printedTexts'
import { hasVisibleText } from '../visibleText'
import { readWrittenDate } from '../notesBeforeDownload'
import { MONTH_NAMES, MONTH_NAMES_HI } from '../monthNames'
import { hasDraftText } from '../visibleText'
import { isNewPaperLayout } from '../paperLayout'
import { FIELD_PREFIX, type ReadVakalatnamaFieldsFn, type VakalatnamaClientKind, type VakalatnamaFields, type VakalatnamaGap,
  type VakalatnamaGapsFn, type WriteVakalatnamaFieldFn } from './contract'

const ROLE_ORDER: readonly PartyRole[] = ['petitioner', 'respondent', 'proforma_respondent']
const TICKS: ReadonlySet<string> = new Set(['settle', 'money', 'witness'])
// A document type a respondent files: its counsel appears for the respondents by default.
const RESPONDENT_FILED: ReadonlySet<string> = new Set(['counter_affidavit', 'interim_order_application'])
/** True when the paper is one a respondent files. */
export const respondentFilesPaper = (docTypeId: string | undefined): boolean =>
  docTypeId !== undefined && RESPONDENT_FILED.has(docTypeId)
// The two sides as an advocate may word them in "counsel for".
// A yes or no to "is the person to be added making this application?", typed or ticked, with more words after it allowed.
// "Yes-no", "yes or no" and "yes/no" are both at once, so they are no answer at all.
const PLAIN_YES = /^\s*(yes|y|हाँ|हां)(?![\p{L}\p{M}])(?!\s*(?:[-/]|or\b|no\b))/iu
const PLAIN_NO = /^\s*(no|n(?!\.?\s*a\b)|नहीं|नही)(?![\p{L}\p{M}])(?!\s*(?:[-/]|or\b|yes\b))/iu

const byRegisterOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const eligible = (matter: MatterBodyV1, p: Party): boolean => hasDraftText(matter, p.name) && p.roleChosen !== false && !isHiddenWord(p)

// A party under 18 by the register's own age field. The field is read as a date of birth when it holds a full valid
// date, including a month in words and a two-digit year (the century that puts the date in the past nearest today).
// Any other value keeps the older reading: the first number in Latin or Devanagari digits below 18 is a minor, and an
// age in months, weeks or days alone is a small child's. A value that looks like a date but cannot be read is unknown:
// an unknown age is not a minor, and the check warns for it.

const MONTH_WORDS: Readonly<Record<string, number>> = Object.fromEntries([
  ...MONTH_NAMES.flatMap((names, at) => names.map((name) => [name, at + 1] as const)),
  ...MONTH_NAMES_HI.flatMap((names, at) => names.map((name) => [name, at + 1] as const)),
])
const AGE_WORDS = /\b(?:years?|yrs?|months?|weeks?|days?)\b|वर्ष|साल|माह|महीन|महिन|मास|दिन|सप्ताह/iu

const monthOf = (word: string): number => MONTH_WORDS[word.toLowerCase().replace(/\.$/, '')] ?? 0

const validDate = (year: number, month: number, day: number): { year: number; month: number; day: number } | null => {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  const at = new Date(0)
  at.setUTCFullYear(year, month - 1, day)
  if (at.getUTCFullYear() !== year || at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day) return null
  return { year, month, day }
}

// A two-digit year is read as the century that puts the date in the past nearest today; a date later this year stays
// this year, and so is still seen as a date of birth in the future.
const fullYear = (yy: number, month: number, day: number, today: Date): number | null => {
  const near = 2000 + yy
  if (validDate(near, month, day) !== null && near <= today.getFullYear()) return near
  if (validDate(1900 + yy, month, day) !== null) return 1900 + yy
  return validDate(near, month, day) !== null ? near : null
}
type WrittenDate = { year: number; month: number; day: number }

const dateOfBirthOf = (text: string, today: Date): WrittenDate | null => {
  const t = text.trim()
  const fold = (y: string, m: number, d: number): WrittenDate | null => {
    const year = y.length <= 2 ? fullYear(Number(y), m, d, today) : Number(y)
    return year === null ? null : validDate(year, m, d)
  }
  const search = (re: RegExp, pick: (m: RegExpExecArray) => WrittenDate | null): WrittenDate | null => {
    const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
    let m: RegExpExecArray | null
    while ((m = all.exec(t)) !== null) {
      const found = pick(m)
      if (found !== null) return found
    }
    return null
  }
  return search(/(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/u,
    (m) => fold(m[1] ?? '', Number(m[2]), Number(m[3])))
    ?? search(/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?!\d)/u,
      (m) => fold(m[3] ?? '', Number(m[2]), Number(m[1])))
    ?? search(/(?<!\d)(\d{1,2})\s+(\d{1,2})\s+(\d{2,4})(?!\d)/u,
      (m) => fold(m[3] ?? '', Number(m[2]), Number(m[1])))
    ?? search(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)?[\s./-]+([\p{L}\p{M}]+)\.?[\s,./-]+(\d{2,4})(?!\d)/u,
      (m) => {
        const month = monthOf(m[2] ?? '')
        return month > 0 ? fold(m[3] ?? '', month, Number(m[1])) : null
      })
    ?? search(/(?<!\p{L})([\p{L}\p{M}]+)\.?[\s./-]+(\d{1,2})(?:st|nd|rd|th)?[\s,./-]+(\d{2,4})(?!\d)/u,
      (m) => {
        const month = monthOf(m[1] ?? '')
        return month > 0 ? fold(m[3] ?? '', month, Number(m[2])) : null
      })
}

const looksLikeDate = (text: string): boolean => {
  const t = text.trim()
  if (AGE_WORDS.test(t)) return false
  if (/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/.test(t)) return true
  if (/\b\d{1,2}[-.]\d{1,2}[-.]\d{2,4}\b/.test(t)) return true
  if (/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b/.test(t)) return true
  if (/\b\d{1,2}\s+\d{1,2}\s+\d{2,4}\b/.test(t)) return true
  if (/\b\d{1,2}(?:st|nd|rd|th)?[\s-]+[\p{L}\p{M}]+\.?[\s,-]+\d{2,4}\b/u.test(t)) return true
  if (/[\p{L}\p{M}]+\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,\s*|\s+)\d{2,4}\b/u.test(t)) return true
  if (/^\s*(?:born|dob|d\.o\.b)\b/i.test(t)) return true
  return false
}

const isAfter = (born: WrittenDate, today: Date): boolean => {
  const year = today.getFullYear()
  const month = today.getMonth() + 1
  const day = today.getDate()
  return born.year > year || (born.year === year && (born.month > month || (born.month === month && born.day > day)))
}

const isUnder18On = (born: { year: number; month: number; day: number }, today: Date): boolean => {
  const year = today.getFullYear()
  const month = today.getMonth() + 1
  const day = today.getDate()
  if (born.year > year || (born.year === year && (born.month > month || (born.month === month && born.day > day)))) {
    return false
  }
  const age = year - born.year - (month < born.month || (month === born.month && day < born.day) ? 1 : 0)
  return age < 18
}

// A day (YYYY-MM-DD) is taken as written; an instant is read as the day on India's clock, whatever clock this machine
// keeps. A Date handed over is already a calendar day of the caller's.
const todayDateOf = (today: Date | string): Date => {
  if (typeof today !== 'string') return today
  const day = /^\d{4}-\d{2}-\d{2}$/.test(today.trim()) ? today.trim() : indiaDayOf(new Date(today))
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '')
  return found === null ? new Date(today) : new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3]))
}

const completedYears = (born: WrittenDate, today: Date): number => {
  const year = today.getFullYear()
  const month = today.getMonth() + 1
  const day = today.getDate()
  return year - born.year - (month < born.month || (month === born.month && day < born.day) ? 1 : 0)
}

// The age as the vakalatnama reads it: a full valid date of birth in the past, or the whole box as a plain number
// of completed years, with optional Aged or about before it and optional years / year / yrs / वर्ष / साल after it.
// Any other text is not understood: null. An empty box is nothing typed, also null.
// A number above the greatest human age is not understood either: 2010 in the age box is a year of birth.
const GREATEST_AGE = 120
const ageWordsOnly = (text: string): boolean => {
  const cleaned = text.replace(/(\d+)\s*(?:st|nd|rd|th)(?![\p{L}\p{M}])/giu, '$1')
  return !/[\p{L}\p{M}]/u.test(cleaned.replace(/[\p{L}\p{M}]+/gu, (word) =>
    (/^(?:dob|d\.o\.b|born|date|of|birth|approx|about)$/i.test(word) || monthOf(word) > 0 ? ' ' : word)))
}

export const understoodAgeOf = (p: Party, today: Date | string = new Date().toISOString()): number | null => {
  const latin = (p.age ?? '').replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
  const text = latin.trim().replace(/\s+/g, ' ')
  if (text === '') return null
  const day = todayDateOf(today)
  const born = ageWordsOnly(text) ? dateOfBirthOf(latin, day) : null
  if (born !== null) {
    const years = completedYears(born, day)
    // The birthday itself is the last day of the greatest age; a day later the date is no certain one any more.
    const pastGreatest = years > GREATEST_AGE
      || (years === GREATEST_AGE && (born.month !== day.getMonth() + 1 || born.day !== day.getDate()))
    return isAfter(born, day) || pastGreatest ? null : years
  }
  const m = /^(?:(?:aged|about)\s+)?(\d+)(?:\s*(?:years?|yrs?|वर्ष|साल))?\.?$/iu.exec(text)
  if (m === null) return null
  const age = Number(m[1])
  return Number.isInteger(age) && age >= 0 && age <= GREATEST_AGE ? age : null
}

/** A non-blank age value that is not understood as an age or a date of birth, or lies in the future. */
export const isAgeUnknown = (p: Party, today: Date | string = new Date().toISOString()): boolean => {
  if ((p.age ?? '').trim() === '') return false
  return understoodAgeOf(p, today) === null
}

// The older loose reading, kept for callers that only ask about a date of birth or a plain number of months.
// The vakalatnama itself asks understoodAgeOf (see above).
export const isMinor = (p: Party, today: Date | string = new Date().toISOString()): boolean => {
  const latin = (p.age ?? '').replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
  if (latin.trim() === '') return false
  const birthToday = todayDateOf(today)
  const born = dateOfBirthOf(latin, birthToday)
  if (born !== null) return isUnder18On(born, birthToday)
  // A date that cannot be read is unknown: an unknown age is not a minor.
  if (looksLikeDate(latin)) return false
  const found = /\d+/.exec(latin)
  if (found === null) return false
  // An age in months, weeks or days alone is a small child's.
  if (/^[\s-]*(?:months?|mths?\b|mo\b|days?|weeks?|wks?\b|माह|महीन|महिन|मास|दिन|सप्ताह|हफ़?्त)/iu.test(latin.slice(found.index + found[0].length))) return true
  return Number(found[0]) < 18
}

/**
 * The parties who can sign: petitioners, respondents, then proforma respondents, each in register order. The person to
 * be added comes last, and only in the application that adds them: elsewhere an "other person" is no party to the case.
 */
export const vakalatnamaClients = (matter: MatterBodyV1): Party[] =>
  (matter.docTypeId === 'other_party_application' ? [...ROLE_ORDER, 'other_person' as const] : ROLE_ORDER).flatMap((role) => matter.parties.filter((p) => p.role === role && eligible(matter, p)).sort(byRegisterOrder))

/** The first named party whose role the advocate has not chosen yet, or null when every named party has one. */
export const vakalatnamaRoleNotChosen = (matter: MatterBodyV1): string | null => {
  const waiting = matter.parties
    .filter((p) => p.roleChosen === false && hasDraftText(matter, p.name) && !isHiddenWord(p))
    .sort(byRegisterOrder)
  return waiting[0]?.name.trim() ?? null
}

const isClientKind = (value: unknown): value is VakalatnamaClientKind =>
  value === 'adult' || value === 'minor' || value === 'not_answered'

/** The choice a client starts from when the advocate has not chosen one: an understood age sets it, an age that
 * cannot be read asks (not answered), and an empty age box keeps the older reading and signs personally. */
export const startingClientKind = (p: Party, today: Date | string = new Date().toISOString()): VakalatnamaClientKind => {
  if ((p.age ?? '').trim() === '') return 'adult'
  const age = understoodAgeOf(p, today)
  if (age === null) return 'not_answered'
  return age < 18 ? 'minor' : 'adult'
}

/** The advocate marked this client as a minor in the name itself: the word alone in brackets, nothing else in them. */
const markedMinor = (p: Party): boolean => /[([]\s*(?:minor|नाबालिग|अवयस्क)\s*[)\]]/iu.test(p.name)

/** The choice that decides this client's line on the paper and its gaps. A new draft (paperLayout 2) reads the stored
 * choice, else the age, and asks where the age box is empty and the name is marked as a minor's. An old draft has no
 * stored choice and goes by the age alone. */
export const clientKindOf = (matter: MatterBodyV1, p: Party, fields: VakalatnamaFields,
  today: Date | string = new Date().toISOString()): VakalatnamaClientKind => {
  if (!isNewPaperLayout(matter)) return startingClientKind(p, today)
  const stored = fields.clientKinds[p.id]
  if (isClientKind(stored)) return stored
  return (p.age ?? '').trim() === '' && markedMinor(p) ? 'not_answered' : startingClientKind(p, today)
}

/** A stored choice of adult while the age box reads as under 18. */
export const clientAgeConflict = (matter: MatterBodyV1, p: Party, fields: VakalatnamaFields,
  today: Date | string = new Date().toISOString()): boolean => {
  if (!isNewPaperLayout(matter) || fields.clientKinds[p.id] !== 'adult') return false
  const age = understoodAgeOf(p, today)
  return age !== null && age < 18
}

// The minors who are ticked and have no signatory typed for them: each needs a guardian or next friend to sign.
export const unguardedMinors = (matter: MatterBodyV1, fields: VakalatnamaFields,
  today: Date | string = new Date().toISOString()): Party[] =>
  vakalatnamaClients(matter).filter((p) => fields.clients.includes(p.id)
    && (isNewPaperLayout(matter) ? clientKindOf(matter, p, fields, today) === 'minor'
      : (understoodAgeOf(p, today) ?? 99) < 18)
    && !(fields.signatory.trim() !== '' && fields.signatoryFor === p.id))

type StartingSide = 'petitioner' | 'respondent' | 'added' | 'none'
interface StartingChoice { side: StartingSide; numbers?: readonly number[] }

// Counsel for is read only as one whole phrase: an optional Counsel for / Advocate for, an optional the, one side
// word, and then either nothing or No./Nos. and a plain list or range of numbers. Anything else — words left over,
// two sides, a negation, an exception, an ordinal or a number that cannot be read — ticks nobody.
type CounselWord = 'respondent' | 'petitioner' | 'applicant' | 'non_applicant'
const COUNSEL_PREFIX = /^(?:(?:counsel|advocate)s?\s+for\s+)?(?:the\s+)?/iu
const counselWord = (text: string): { word: CounselWord; rest: string } | null => {
  const patterns: readonly (readonly [CounselWord, RegExp])[] = [
    ['non_applicant', /^(?:non[\s-]*applicants?|अनावेदक)(?![\p{L}\p{M}])/iu],
    ['applicant', /^(?:applicants?|आवेदक)(?![\p{L}\p{M}])/iu],
    ['respondent', /^(?:respondents?|opposite\s+part(?:y|ies)|defendants?|प्रतिवादी|प्रत्यर्थी|विपक्षी?)(?![\p{L}\p{M}])/iu],
    ['petitioner', /^(?:petitioners?|appellants?|plaintiffs?|याचिकाकर्ता|याची|अपीलार्थी|वादी)(?![\p{L}\p{M}])/iu],
  ]
  for (const [word, re] of patterns) {
    const m = re.exec(text)
    if (m !== null) return { word, rest: text.slice(m[0].length) }
  }
  return null
}
const SIDE_RE: Readonly<Record<CounselWord, RegExp>> = {
  respondent: /^(?:respondents?|opposite\s+part(?:y|ies)|defendants?|प्रतिवादी|प्रत्यर्थी|विपक्षी?)(?![\p{L}\p{M}])/iu,
  petitioner: /^(?:petitioners?|appellants?|plaintiffs?|याचिकाकर्ता|याची|अपीलार्थी|वादी)(?![\p{L}\p{M}])/iu,
  applicant: /^(?:applicants?|आवेदक)(?![\p{L}\p{M}])/iu,
  non_applicant: /^(?:non[\s-]*applicants?|अनावेदक)(?![\p{L}\p{M}])/iu,
}
const NUM_WORD = /^(?:nos?|no|numbers?|नं|सं|संख्या)\.?/iu
// A new draft reads the number word whole (संख्या before सं) and reads Devanagari digits as numbers.
const NUM_WORD_STRICT = /^(?:numbers?|nos?|no|संख्या|सं|नं)(?![\p{L}\p{M}])\.?/iu
const latinDigits = (text: string): string =>
  text.replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
const LIST_SEP = /^[\s,;&/]+/u
const LIST_AND = /^(?:and|व|और)(?![\p{L}\p{M}])/iu
const RANGE_JOIN = /^(?:to|से|-|–)\s*/iu

// The numbers at the end of the phrase: empty list when nothing follows the side word, null when the tail is not
// purely a plain list or range of numbers.
const numberTail = (tail: string, word: CounselWord, strict = false): readonly number[] | null => {
  const raw = tail.trim().replace(/\.$/, '').trim()
  const text = strict ? latinDigits(raw) : raw
  if (text === '') return []
  const numbers: number[] = []
  const sideRe = SIDE_RE[word]
  const numWord = strict ? NUM_WORD_STRICT : NUM_WORD
  let pending = false
  let i = 0
  for (;;) {
    for (;;) {
      const before = i
      const sep = LIST_SEP.exec(text.slice(i))
      if (sep !== null) i += sep[0].length
      const and = LIST_AND.exec(text.slice(i))
      if (and !== null) {
        i += and[0].length
        if (strict) pending = true
      }
      if (numbers.length > 0) {
        const again = sideRe.exec(text.slice(i))
        if (again !== null) {
          i += again[0].length
          if (strict) pending = true
        }
      }
      const prefix = numWord.exec(text.slice(i))
      if (prefix !== null) i += prefix[0].length
      if (i === before) break
    }
    if (i >= text.length) {
      if (strict && pending) return null
      break
    }
    const one = /^(\d+)/u.exec(text.slice(i))
    if (one === null) return null
    i += one[0].length
    if (/^[\p{L}\p{M}]/u.test(text.slice(i))) return null
    const space = /^\s*/u.exec(text.slice(i))?.[0].length ?? 0
    const join = RANGE_JOIN.exec(text.slice(i + space))
    if (join !== null) {
      i += space + join[0].length
      const two = /^(\d+)/u.exec(text.slice(i))
      if (two === null) return null
      i += two[0].length
      if (/^[\p{L}\p{M}]/u.test(text.slice(i))) return null
      const from = Number(one[1])
      const to = Number(two[1])
      if (from < 1 || to < from || to - from > 999) return null
      for (let n = from; n <= to; n += 1) numbers.push(n)
      pending = false
    } else {
      const value = Number(one[1])
      if (value < 1) return null
      numbers.push(value)
      pending = false
    }
  }
  return numbers.length === 0 ? null : numbers
}

const parseCounselFor = (text: string, strict = false): { word: CounselWord; numbers?: readonly number[] } | null => {
  const start = strict ? latinDigits(text.trim()) : text.trim()
  const pre = COUNSEL_PREFIX.exec(start)
  const atWord = start.slice(pre?.[0].length ?? 0)
  const found = counselWord(atWord)
  if (found === null) return null
  const numbers = numberTail(found.rest, found.word, strict)
  if (numbers === null) return null
  return { word: found.word, ...(numbers.length === 0 ? {} : { numbers }) }
}

// The side for an application that names its sides itself: the answer to the question decides the person to be
// added, and a named applicant word makes them the one who applies.
const otherPartySide = (matter: MatterBodyV1, applicant: boolean, nonApplicant: boolean, typed: boolean): StartingChoice => {
  const answer = docAnswerOf(matter.docAnswers, 'made_by_new_party')
  const yes = answer === true || (typeof answer === 'string' && PLAIN_YES.test(answer))
  const no = answer === false || (typeof answer === 'string' && PLAIN_NO.test(answer))
  if (yes && !nonApplicant && (applicant || !typed)) return { side: 'added' }
  if (yes || no) return { side: 'petitioner' }
  const namedAdded = matter.parties.some((p) => p.role === 'other_person' && eligible(matter, p))
  return { side: applicant && typed && namedAdded ? 'added' : 'petitioner' }
}

// The side the clients start on. A side the advocate typed wins only when the whole phrase reads as that one side;
// the type of the paper answers when nothing is typed.
const startingSide = (matter: MatterBodyV1): StartingChoice => {
  const docType = matter.docTypeId ?? ''
  const counselFor = (matter.caseDetails?.counselFor ?? '').trim()
  if (counselFor !== '') {
    const parsed = parseCounselFor(counselFor, isNewPaperLayout(matter))
    if (parsed === null) return { side: 'none' }
    const nums = parsed.numbers === undefined ? {} : { numbers: parsed.numbers }
    if (parsed.word === 'respondent') return { side: 'respondent', ...nums }
    if (parsed.word === 'petitioner') return { side: 'petitioner', ...nums }
    if (parsed.word === 'non_applicant') {
      if (docType === 'other_party_application') return otherPartySide(matter, false, true, true)
      return { side: 'respondent', ...nums }
    }
    if (docType === 'other_party_application') return otherPartySide(matter, true, false, true)
    if (docType === 'interim_order_application') return { side: 'respondent', ...nums }
    return { side: 'petitioner', ...nums }
  }
  if (docType === 'other_party_application') return otherPartySide(matter, false, false, false)
  return { side: RESPONDENT_FILED.has(docType) ? 'respondent' : 'petitioner' }
}

// The parties who start ticked: the petitioners, the respondents, the person to be added, or the numbered party on a
// named side (see startingSide).
const startingClients = (matter: MatterBodyV1): string[] => {
  const choice = startingSide(matter)
  if (choice.side === 'none') return []
  const clients = vakalatnamaClients(matter)
  if (choice.numbers !== undefined && (choice.side === 'petitioner' || choice.side === 'respondent')) {
    // The cause title numbers a side as it prints it: the petitioners alone, or the respondents and the proforma
    // respondents together, each in register order.
    const onSide = clients.filter((p) => (choice.side === 'petitioner' ? p.role === 'petitioner'
      : p.role !== 'petitioner' && p.role !== 'other_person'))
    if (choice.numbers.some((n) => n < 1 || n > onSide.length)) return []
    return onSide.filter((_, at) => choice.numbers?.includes(at + 1)).map((p) => p.id)
  }
  return clients
    .filter((p) => (choice.side === 'added' ? p.role === 'other_person'
      : choice.side === 'respondent' ? p.role !== 'petitioner' && p.role !== 'other_person' : p.role === 'petitioner'))
    .map((p) => p.id)
}

const trimmedOr = (value: string | undefined): string => (value ?? '').trim()

// A real calendar date in YYYY-MM-DD form; anything else reads as blank.
const isRealDate = (text: string): boolean => {
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (found === null) return false
  const year = Number(found[1])
  const month = Number(found[2])
  const day = Number(found[3])
  // setUTCFullYear, because Date.UTC reads a year under 100 as 19xx: the date box holds such a year while it is typed,
  // and reading it as blank would empty the box under the advocate's fingers.
  const at = new Date(0)
  at.setUTCFullYear(year, month - 1, day)
  return at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day
}

export const readVakalatnamaFields: ReadVakalatnamaFieldsFn = (matter) => {
  const stored = matter.fieldValues ?? {}
  const held = (key: keyof VakalatnamaFields): string | null => {
    const value = stored[`${FIELD_PREFIX}${key}`]
    return typeof value === 'string' ? value : null
  }
  const d = matter.caseDetails ?? {}
  const clientsHeld = held('clients')
  const clients = clientsHeld === null ? startingClients(matter)
    : (() => {
      const ids = new Set(clientsHeld.split('\n').map((id) => id.trim()))
      return vakalatnamaClients(matter).filter((p) => ids.has(p.id)).map((p) => p.id)
    })()
  const dateHeld = held('date')
  const draftDate = trimmedOr(d.date)
  const date = dateHeld !== null ? (isRealDate(dateHeld) ? dateHeld : '')
    : (isRealDate(draftDate) ? draftDate : (readWrittenDate(draftDate) ?? ''))
  // The signatory's client stays only while that client is ticked. A blank stored value starts as nothing stored, so a
  // single ticked client is the one who signs for the signatory.
  const signerHeld = (held('signatoryFor') ?? '').trim()
  const signatoryFor = signerHeld === '' ? (clients.length === 1 ? (clients[0] ?? '') : '')
    : clients.includes(signerHeld) ? signerHeld : ''
  const clientKinds: Record<string, VakalatnamaClientKind> = {}
  for (const line of (held('clientKinds') ?? '').split('\n')) {
    const at = line.indexOf('=')
    if (at <= 0) continue
    const id = line.slice(0, at).trim()
    const kind = line.slice(at + 1).trim()
    if (id !== '' && isClientKind(kind)) clientKinds[id] = kind
  }
  return {
    clients,
    clientKinds,
    advocates: held('advocates') ?? [d.advocateName, d.advocateEnrolment].map(trimmedOr).filter((s) => s !== '').join(', '),
    address: held('address') ?? '',
    mobile: held('mobile') ?? '',
    email: held('email') ?? '',
    signatory: held('signatory') ?? '',
    signatoryFor,
    place: held('place') ?? trimmedOr(d.place),
    date,
    settle: stored[`${FIELD_PREFIX}settle`] === 'yes',
    money: stored[`${FIELD_PREFIX}money`] === 'yes',
    witness: stored[`${FIELD_PREFIX}witness`] === 'yes',
  }
}

export const writeVakalatnamaField: WriteVakalatnamaFieldFn = (matter, key, value) => {
  const text = key === 'clients' ? (value as readonly string[]).join('\n')
    : key === 'clientKinds'
      ? Object.entries(value as Readonly<Record<string, VakalatnamaClientKind>>)
        .filter(([, kind]) => isClientKind(kind)).map(([id, kind]) => `${id}=${kind}`).join('\n')
      : TICKS.has(key) ? (value === true ? 'yes' : 'no')
        : String(value)
  const next = { ...(matter.fieldValues ?? {}), [`${FIELD_PREFIX}${key}`]: text }
  // The one ticked client a signatory stands for is kept before the ticks change, so a company's director never moves
  // to the client ticked next.
  const now = key === 'clients' ? readVakalatnamaFields(matter) : null
  if (now !== null && now.signatory.trim() !== '' && now.signatoryFor !== '') next[`${FIELD_PREFIX}signatoryFor`] = now.signatoryFor
  return next
}

export const vakalatnamaGaps: VakalatnamaGapsFn = (matter, fields, context) => {
  const gaps: VakalatnamaGap[] = []
  const document = context?.document ?? matter.docTypeId ?? 'petition'
  const definition = definitionFor(document)
  const questions = definition?.causeTitleQuestions
  if (questions !== undefined) {
    if (!hasVisibleText(docAnswerOf(matter.docAnswers, questions.court))) gaps.push('court')
    if (!hasVisibleText(docAnswerOf(matter.docAnswers, questions.suitNumber))) gaps.push('case_number')
  } else {
    const template = context?.template
      ?? resolveTemplate(matter.templateId, loadCatalogue(COURT_TEMPLATE_DATA), DEFAULT_COURT_TEMPLATE_ID)?.template
      ?? null
    const d = matter.caseDetails ?? {}
    if (templatePrintsCaseDetail(matter, document, template, 'court') && !hasVisibleText(d.court)) gaps.push('court')
    if (templatePrintsCaseDetail(matter, document, template, 'bench') && !hasVisibleText(d.bench)) gaps.push('bench')
    if (templatePrintsCaseDetail(matter, document, template, 'caseNumber')
      && !hasVisibleText(caseNumberFor(matter, document))) gaps.push('case_number')
  }
  if (fields.clients.length === 0) gaps.push('clients')
  if (fields.advocates.trim() === '') gaps.push('advocates')
  if (fields.address.trim() === '') gaps.push('address')
  if (fields.mobile.trim() === '') gaps.push('mobile')
  if (fields.place.trim() === '') gaps.push('place')
  if (fields.date === '') gaps.push('date')
  if (fields.signatory.trim() !== '' && fields.clients.length > 0 && fields.signatoryFor === '') gaps.push('signatory_for')
  if (unguardedMinors(matter, fields).length > 0) gaps.push('guardian')
  const ticked = vakalatnamaClients(matter).filter((p) => fields.clients.includes(p.id))
  if (isNewPaperLayout(matter)) {
    if (ticked.some((p) => clientKindOf(matter, p, fields) === 'not_answered')) gaps.push('client_unanswered')
    if (ticked.some((p) => clientAgeConflict(matter, p, fields))) gaps.push('client_age_conflict')
  } else if (ticked.some((p) => isAgeUnknown(p))) gaps.push('age_unknown')
  return gaps
}
