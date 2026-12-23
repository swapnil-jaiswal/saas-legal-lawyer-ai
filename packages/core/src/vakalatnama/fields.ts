// The typed particulars of the vakalatnama, kept in the draft's fieldValues under FIELD_PREFIX so they save and sync
// with the draft. A field never stored starts from the draft; a field stored blank stays blank.
import type { MatterBodyV1, Party, PartyRole } from '../matter'
import { docAnswerOf } from '../docAnswers'
import { isHiddenWord } from '../hiddenWords'
import { FIELD_PREFIX, type ReadVakalatnamaFieldsFn, type VakalatnamaFields, type VakalatnamaGap, type VakalatnamaGapsFn,
  type WriteVakalatnamaFieldFn } from './contract'

const ROLE_ORDER: readonly PartyRole[] = ['petitioner', 'respondent', 'proforma_respondent']
const TICKS: ReadonlySet<string> = new Set(['settle', 'money', 'witness'])
// A document type a respondent files: its counsel appears for the respondents by default.
const RESPONDENT_FILED: ReadonlySet<string> = new Set(['counter_affidavit', 'interim_order_application'])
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
const eligible = (p: Party): boolean => p.name.trim() !== '' && p.roleChosen !== false && !isHiddenWord(p)

// A party under 18 by the register's own age field. The first number read in Latin or Devanagari digits decides; an age
// with no number in it is unknown; an unknown age is not a minor.
export const isMinor = (p: Party): boolean => {
  const latin = (p.age ?? '').replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
  const found = /\d+/.exec(latin)
  // An age in months or days alone is a small child's.
  if (found !== null && /^[\s-]*(?:months?|mths?\b|days?|weeks?|wks?\b|माह|महीन|महिन|मास|दिन|सप्ताह|हफ़?्त)/iu.test(latin.slice(found.index + found[0].length))) return true
  return found !== null && Number(found[0]) < 18
}

/**
 * The parties who can sign: petitioners, respondents, then proforma respondents, each in register order. The person to
 * be added comes last, and only in the application that adds them: elsewhere an "other person" is no party to the case.
 */
export const vakalatnamaClients = (matter: MatterBodyV1): Party[] =>
  (matter.docTypeId === 'other_party_application' ? [...ROLE_ORDER, 'other_person' as const] : ROLE_ORDER).flatMap((role) => matter.parties.filter((p) => p.role === role && eligible(p)).sort(byRegisterOrder))

/** The first named party whose role the advocate has not chosen yet, or null when every named party has one. */
export const vakalatnamaRoleNotChosen = (matter: MatterBodyV1): string | null => {
  const waiting = matter.parties
    .filter((p) => p.roleChosen === false && p.name.trim() !== '' && !isHiddenWord(p))
    .sort(byRegisterOrder)
  return waiting[0]?.name.trim() ?? null
}

// The minors who are ticked and have no signatory typed for them: each needs a guardian or next friend to sign.
export const unguardedMinors = (matter: MatterBodyV1, fields: VakalatnamaFields): Party[] =>
  vakalatnamaClients(matter).filter((p) => fields.clients.includes(p.id) && isMinor(p)
    && !(fields.signatory.trim() !== '' && fields.signatoryFor === p.id))

type StartingSide = 'petitioner' | 'respondent' | 'added' | 'none'
interface StartingChoice { side: StartingSide; numbers?: readonly number[] }

// The numbers written after the side word that won, such as "Respondent No. 2" or "Opposite Parties No. 1 and 2".
// A number that belongs to the other side, or a word such as "against", gives no list: the whole side starts ticked.
const numbersAfter = (counselFor: string, at: number, matched: string): readonly number[] | undefined => {
  const rest = counselFor.slice(at + matched.length).replace(/^[\p{L}]*/u, '')
  const found = /^\s*(?:nos?\.?|no\s*\.?|numbers?|नं\.?|संख्या)?\s*(\d+(?:\s*(?:,|and|&|\/|to|-|–)\s*\d+)*)(?![\p{L}\p{M}])/iu.exec(rest)
  if (found === null) return undefined
  const numbers: number[] = []
  for (const part of (found[1] ?? '').split(/\s*(?:,|and|&|\/)\s*/iu)) {
    const range = /^(\d+)\s*(?:to|-|–)\s*(\d+)$/iu.exec(part.trim())
    if (range !== null) {
      const from = Number(range[1])
      const to = Number(range[2])
      if (from < 1 || to < from || to - from > 99) return []
      for (let n = from; n <= to; n += 1) numbers.push(n)
      continue
    }
    const one = Number(part.trim())
    if (!Number.isInteger(one) || one < 1) return []
    numbers.push(one)
  }
  return numbers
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
    return { side, numbers: won === null ? undefined : numbersAfter(counselFor, won.index ?? 0, won[0]) }
  }
  if (docType === 'other_party_application') {
    if (named && !APPLICANT_COUNSEL.test(counselFor) && !NON_APPLICANT.test(counselFor)) return { side: 'none' }
    const answer = docAnswerOf(matter.docAnswers, 'made_by_new_party')
    const yes = answer === true || (typeof answer === 'string' && PLAIN_YES.test(answer))
    const no = answer === false || (typeof answer === 'string' && PLAIN_NO.test(answer))
    if (yes && !NON_APPLICANT.test(counselFor)) return { side: 'added' }
    if (yes || no) return { side: 'petitioner' }
    const namedAdded = matter.parties.some((p) => p.role === 'other_person' && eligible(p))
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
    const sideRole = choice.side === 'petitioner' ? 'petitioner' : 'respondent'
    return clients.filter((p) => p.role === sideRole).filter((_, at) => choice.numbers?.includes(at + 1)).map((p) => p.id)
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
    date: dateHeld !== null && isRealDate(dateHeld) ? dateHeld : '',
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

export const vakalatnamaGaps: VakalatnamaGapsFn = (matter, fields) => {
  const gaps: VakalatnamaGap[] = []
  if (fields.clients.length === 0) gaps.push('clients')
  if (fields.advocates.trim() === '') gaps.push('advocates')
  if (fields.address.trim() === '') gaps.push('address')
  if (fields.mobile.trim() === '') gaps.push('mobile')
  if (fields.place.trim() === '') gaps.push('place')
  if (fields.date === '') gaps.push('date')
  if (fields.signatory.trim() !== '' && fields.clients.length > 0 && fields.signatoryFor === '') gaps.push('signatory_for')
  if (unguardedMinors(matter, fields).length > 0) gaps.push('guardian')
  return gaps
}
