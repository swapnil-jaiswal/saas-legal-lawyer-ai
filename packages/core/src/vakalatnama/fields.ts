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
import { FIELD_PREFIX, type ReadVakalatnamaFieldsFn, type VakalatnamaFields, type VakalatnamaGap, type VakalatnamaGapsFn,
  type WriteVakalatnamaFieldFn } from './contract'

const ROLE_ORDER: readonly PartyRole[] = ['petitioner', 'respondent', 'proforma_respondent']
const TICKS: ReadonlySet<string> = new Set(['settle', 'money', 'witness'])
// A document type a respondent files: its counsel appears for the respondents by default.
const RESPONDENT_FILED: ReadonlySet<string> = new Set(['counter_affidavit', 'interim_order_application'])
/** True when the paper is one a respondent files. */
export const respondentFilesPaper = (docTypeId: string | undefined): boolean =>
  docTypeId !== undefined && RESPONDENT_FILED.has(docTypeId)
// The two sides as an advocate may word them in "counsel for". The side named first is the one appeared for.
const RESPONDENT_COUNSEL = /respondent|opposite\s+part|defendant|non[\s-]*applicant|प्रतिवादी|प्रत्यर्थी|विपक्ष|अनावेदक/i
const PETITIONER_COUNSEL = /petitioner|appellant|applicant|plaintiff|याचिकाकर्ता|याची|अपीलार्थी|आवेदक|वादी/i
// Two papers read "counsel for" by the side named only: "applicant" there does not mean the petitioner.
const SIDE_ONLY_TYPES: ReadonlySet<string> = new Set(['interim_order_application', 'other_party_application'])
const SIDE_ONLY_RESPONDENT = /respondent|opposite\s+party|defendant|प्रतिवादी|प्रत्यर्थी|विपक्ष/i
const SIDE_ONLY_PETITIONER = /petitioner|appellant|plaintiff|याचिकाकर्ता|याची|अपीलार्थी|वादी/i
// A non-applicant is the other side, not the one applying. Counsel named for the non-applicant never makes the
// person to be added the one who applies.
const APPLICANT_COUNSEL = /(?<!non[\s-]*)applicant|आवेदक/i
// A yes or no to "is the person to be added making this application?", typed or ticked, with more words after it allowed.
// "Yes-no", "yes or no" and "yes/no" are both at once, so they are no answer at all.
const PLAIN_YES = /^\s*(yes|y|हाँ|हां)(?![\p{L}\p{M}])(?!\s*(?:[-/]|or\b|no\b))/iu
const PLAIN_NO = /^\s*(no|n(?!\.?\s*a\b)|नहीं|नही)(?![\p{L}\p{M}])(?!\s*(?:[-/]|or\b|yes\b))/iu
// A non-applicant is the other side, whatever the answer says.
const NON_APPLICANT = /non[\s-]*applicant|अनावेदक/i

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

/** A non-blank age value that looks like a date of birth but cannot be read as one, or lies in the future. */
export const isAgeUnknown = (p: Party, today: Date | string = new Date().toISOString()): boolean => {
  const latin = (p.age ?? '').replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
  if (latin.trim() === '') return false
  const day = todayDateOf(today)
  const born = dateOfBirthOf(latin, day)
  if (born !== null) return isAfter(born, day)
  return looksLikeDate(latin)
}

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

// The minors who are ticked and have no signatory typed for them: each needs a guardian or next friend to sign.
export const unguardedMinors = (matter: MatterBodyV1, fields: VakalatnamaFields,
  today: Date | string = new Date().toISOString()): Party[] =>
  vakalatnamaClients(matter).filter((p) => fields.clients.includes(p.id) && isMinor(p, today)
    && !(fields.signatory.trim() !== '' && fields.signatoryFor === p.id))

type StartingSide = 'petitioner' | 'respondent' | 'added' | 'none'
interface StartingChoice { side: StartingSide; numbers?: readonly number[] }

// The numbers written after the side word that won, such as "Respondent No. 2", "Nos. 1 to 3",
// "1, 2, and 3", "No.1 and Respondent No.2", "1 व 2" or "1 से 3". A word such as "against" or a number that cannot be
// read gives no list: the whole side starts ticked.
const NUMBER_PREFIX = /^(?:nos?\.?|no\s*\.?|numbers?|नं\.?|सं\.?|संख्या|respondent|respondents|petitioner|petitioners|opposite\s+part(?:y|ies)|defendant|defendants|applicant|applicants|appellant|appellants|plaintiff|plaintiffs|प्रतिवादी|प्रत्यर्थी|याचिकाकर्ता|अपीलार्थी|आवेदक|वादी)(?![\p{L}\p{M}])[.\s]*/iu
const RESPONDENT_WORDS = /^(?:respondents?|opposite\s+part(?:y|ies)|defendants?|non[\s-]*applicant|प्रतिवादी|प्रत्यर्थी|विपक्ष)(?![\p{L}\p{M}])/iu
const PETITIONER_WORDS = /^(?:petitioners?|appellants?|applicants?|plaintiffs?|याचिकाकर्ता|याची|अपीलार्थी|आवेदक|वादी)(?![\p{L}\p{M}])/iu
const LIST_SEPARATOR = /^[\s,;&/]+/u
const LIST_AND = /^(?:and|व|और)(?![\p{L}\p{M}])/iu
const RANGE_JOIN = /^(?:to|से|-|–)\s*/iu

const numbersAfter = (counselFor: string, at: number, matched: string,
  side: 'petitioner' | 'respondent'): readonly number[] | undefined => {
  const rest = counselFor.slice(at + matched.length).replace(/^[\p{L}]*/u, '').trim()
  if (rest === '') return undefined
  const numbers: number[] = []
  const otherSide = side === 'petitioner' ? RESPONDENT_WORDS : PETITIONER_WORDS
  let i = 0
  let stopped = false
  const skipWords = (): void => {
    for (;;) {
      const before = i
      const sep = LIST_SEPARATOR.exec(rest.slice(i))
      if (sep !== null && sep[0] !== '') i += sep[0].length
      const and = LIST_AND.exec(rest.slice(i))
      if (and !== null) i += and[0].length
      // A party list belongs to the side it started on: the other side's word ends it once a number has been read.
      // Before the first number ("Respondent/Applicant No. 2") it is only a side label for the same list.
      if (numbers.length > 0 && otherSide.test(rest.slice(i))) {
        stopped = true
        return
      }
      const prefix = NUMBER_PREFIX.exec(rest.slice(i))
      if (prefix !== null) i += prefix[0].length
      if (i === before) break
    }
  }
  while (i < rest.length) {
    skipWords()
    if (stopped) break
    if (i >= rest.length) break
    if (/^against\b|^versus\b|^v\.?\s|^ बनाम|^के विरुद्ध/iu.test(rest.slice(i)) && numbers.length === 0) return undefined
    if (/^\d+[\p{L}\p{M}]/u.test(rest.slice(i))) return undefined
    const one = /^(\d+)/u.exec(rest.slice(i))
    if (one === null) {
      if (numbers.length === 0) return undefined
      break
    }
    i += one[0].length
    const afterSpace = /^\s*/u.exec(rest.slice(i))?.[0].length ?? 0
    const join = RANGE_JOIN.exec(rest.slice(i + afterSpace))
    if (join !== null) {
      i += afterSpace + join[0].length
      if (/^\d+[\p{L}\p{M}]/u.test(rest.slice(i))) return undefined
      const two = /^(\d+)/u.exec(rest.slice(i))
      if (two === null) return undefined
      i += two[0].length
      const from = Number(one[1])
      const to = Number(two[1])
      if (from < 1 || to < from || to - from > 999) return undefined
      for (let n = from; n <= to; n += 1) numbers.push(n)
    } else {
      const value = Number(one[1])
      if (!Number.isInteger(value) || value < 1) return undefined
      numbers.push(value)
    }
  }
  return numbers.length === 0 ? undefined : numbers
}

// The side the clients start on. A side the advocate typed wins; the type of the paper answers when neither is named.
// In the two papers that read "counsel for" by side only, a person to be added starts ticked when the question
// made_by_new_party was answered yes, or when counsel for says "applicant" and a person to be added is named.
// A side typed in words the paper does not read (State, Government, CBI, Complainant, Prosecution or any other) ticks
// nobody: no side is guessed.
const startingSide = (matter: MatterBodyV1): StartingChoice => {
  const docType = matter.docTypeId ?? ''
  const sideOnly = SIDE_ONLY_TYPES.has(docType)
  const counselFor = (matter.caseDetails?.counselFor ?? '').trim()
  const named = counselFor !== ''
  const respondent = (sideOnly ? SIDE_ONLY_RESPONDENT : RESPONDENT_COUNSEL).exec(counselFor)
  const petitioner = (sideOnly ? SIDE_ONLY_PETITIONER : PETITIONER_COUNSEL).exec(counselFor)
  if (respondent !== null || petitioner !== null) {
    const respondentFirst = respondent !== null && (petitioner === null || (respondent.index ?? 0) < (petitioner.index ?? 0))
    const won = respondentFirst ? respondent : petitioner
    const side = respondentFirst ? 'respondent' : 'petitioner'
    return { side, numbers: won === null ? undefined : numbersAfter(counselFor, won.index ?? 0, won[0], side) }
  }
  if (docType === 'other_party_application') {
    if (named && !APPLICANT_COUNSEL.test(counselFor) && !NON_APPLICANT.test(counselFor)) return { side: 'none' }
    const answer = docAnswerOf(matter.docAnswers, 'made_by_new_party')
    const yes = answer === true || (typeof answer === 'string' && PLAIN_YES.test(answer))
    const no = answer === false || (typeof answer === 'string' && PLAIN_NO.test(answer))
    if (yes && !NON_APPLICANT.test(counselFor)) return { side: 'added' }
    if (yes || no) return { side: 'petitioner' }
    const namedAdded = matter.parties.some((p) => p.role === 'other_person' && eligible(matter, p))
    return { side: APPLICANT_COUNSEL.test(counselFor) && namedAdded ? 'added' : 'petitioner' }
  }
  if (named) {
    if (docType === 'interim_order_application' && (APPLICANT_COUNSEL.test(counselFor) || NON_APPLICANT.test(counselFor))) return { side: 'respondent' }
    return { side: 'none' }
  }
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
  return {
    clients,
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
  if (vakalatnamaClients(matter).some((p) => fields.clients.includes(p.id) && isAgeUnknown(p))) gaps.push('age_unknown')
  return gaps
}
