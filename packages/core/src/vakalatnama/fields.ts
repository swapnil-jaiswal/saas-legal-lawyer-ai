// The typed particulars of the vakalatnama, kept in the draft's fieldValues under FIELD_PREFIX so they save and sync
// with the draft. A field never stored starts from the draft; a field stored blank stays blank.
import type { MatterBodyV1, Party, PartyRole } from '../matter'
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

const byRegisterOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const eligible = (p: Party): boolean => p.name.trim() !== '' && p.roleChosen !== false && !isHiddenWord(p)

/**
 * The parties who can sign: petitioners, respondents, then proforma respondents, each in register order. The person to
 * be added comes last, and only in the application that adds them: elsewhere an "other person" is no party to the case.
 */
export const vakalatnamaClients = (matter: MatterBodyV1): Party[] =>
  (matter.docTypeId === 'other_party_application' ? [...ROLE_ORDER, 'other_person' as const] : ROLE_ORDER).flatMap((role) => matter.parties.filter((p) => p.role === role && eligible(p)).sort(byRegisterOrder))

// The parties who start ticked: the petitioners, or the respondents when the advocate appears for them.
const startingClients = (matter: MatterBodyV1): string[] => {
  const counselFor = matter.caseDetails?.counselFor ?? ''
  const respondentAt = counselFor.search(RESPONDENT_COUNSEL)
  const petitionerAt = counselFor.search(PETITIONER_COUNSEL)
  // A side the advocate typed wins; the type of the paper only answers when neither is named.
  const forRespondents = respondentAt === -1 && petitionerAt === -1 ? RESPONDENT_FILED.has(matter.docTypeId ?? '')
    : respondentAt !== -1 && (petitionerAt === -1 || respondentAt < petitionerAt)
  return vakalatnamaClients(matter)
    .filter((p) => (forRespondents ? p.role !== 'petitioner' && p.role !== 'other_person' : p.role === 'petitioner'))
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
  return {
    clients,
    advocates: held('advocates') ?? [d.advocateName, d.advocateEnrolment].map(trimmedOr).filter((s) => s !== '').join(', '),
    address: held('address') ?? '',
    mobile: held('mobile') ?? '',
    email: held('email') ?? '',
    signatory: held('signatory') ?? '',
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
  return { ...(matter.fieldValues ?? {}), [`${FIELD_PREFIX}${key}`]: text }
}

export const vakalatnamaGaps: VakalatnamaGapsFn = (_matter, fields) => {
  const gaps: VakalatnamaGap[] = []
  if (fields.clients.length === 0) gaps.push('clients')
  if (fields.advocates.trim() === '') gaps.push('advocates')
  if (fields.address.trim() === '') gaps.push('address')
  if (fields.mobile.trim() === '') gaps.push('mobile')
  if (fields.place.trim() === '') gaps.push('place')
  if (fields.date === '') gaps.push('date')
  return gaps
}
