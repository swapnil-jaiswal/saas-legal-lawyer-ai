// The hearing sheet: one page for the day in court, made from what the draft already holds. Nothing is written to the
// matter, no clock is read and no word is added. A damaged field reads as empty, so nothing here throws.
import type { AuthorityEntry } from './citations'
import { openEntries, readDiary } from './caseDiary'
import { docAnswerOf } from './docAnswers'
import { suitCourtAnswerText } from './civilCourts'
import { ALL_DEFINITIONS } from './doctypes'
import { acceptedManualConfirmation } from './exportGate'
import { scrubExportText } from './exportRefs'
import { realParties } from './hiddenWords'
import { buildMaskMapFromParties, findPrintedTokens, findUnknownTokens, unmask } from './masking'
import { readWrittenDate } from './notesBeforeDownload'
import { HINDI_ERA } from './hindiEra'
import { shortYearOf } from './shortYear'
import type { CaseDetails, Annexure, ChronologyEntry, DocumentId, MatterBodyV1, Party, PartyRole, SectionDraft, SectionId } from './matter'
import { asciiDigits, printedChronology, sectionsOf } from './printedTexts'
import { MONTH_NAMES, MONTH_NAMES_HI } from './monthNames'
import { revisionInForce } from './sections'
import { HEARING_DATES_MAX } from './hearingSheetTypes'
import type { HearingDate, HearingGap, HearingSheet, HearingSheetInput } from './hearingSheetTypes'
import type { IsoDate } from './types'
import { hasVisibleText } from './visibleText'
import { caseNumberFor } from './caseNumber'

/** The plain note beside a judgment in the sheet: '' when found or confirmed, else what the check says. */
export type HearingSheetCitationNote = '' | 'not_checked' | 'not_found' | 'details_differ'
/** The sheet, with the citation note on each judgment. */
export type HearingSheetWithNotes = Omit<HearingSheet, 'authorities'> & {
  authorities: (HearingSheet['authorities'][number] & { citationNote: HearingSheetCitationNote })[]
  /** How many dated rows of the draft are not on the sheet, named plainly when it holds more than the sheet shows. */
  moreDates?: number
}

/** The translator of the sheet. The web app's T fits this type, so core needs no import from it. */
export type HearingSheetT = (key: string, params?: Record<string, string | number>) => string

/**
 * What a relief or an order says when a stand-in in it could not be turned back into the name. The screen and the
 * copied lines show the words of the language for it (hearing_sheet.name_not_restored); this sentence is the English
 * of that key, so a reader of the sheet object itself knows what happened.
 */
export const NAME_NOT_RESTORED = 'A hidden name could not be put back'

/** The text of a field as a reader sees it: the line of the language when a name could not be put back. */
export const shownText = (text: string, t: HearingSheetT): string =>
  (text === NAME_NOT_RESTORED ? t('hearing_sheet.name_not_restored') : text)

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const PETITIONER_ROLES: PartyRole[] = ['petitioner']
// The paper prints the person to be added after the respondents and the proforma respondents, and only on a
// document type that has that side (the rule parts.ts follows).
const RESPONDENT_ROLES: PartyRole[] = ['respondent', 'proforma_respondent']
// The prayer sections a paper may print: the petition's prayer first, then the interim and the other applications' prayers.
const PRAYER_SECTIONS: SectionId[] = ['prayer', 'application_prayer', 'injunction_prayer', 'interim_prayer']
const INTERIM_PRAYER: SectionId = 'interim_prayer'
// The application papers whose own prayer is an application section rather than a prayer section: a petition's stay
// application and the applications filed in a pending case. Their relief is never the petition's prayer.
const APPLICATION_PRAYER_SECTION: Readonly<Record<string, SectionId>> = {
  stay: 'stay_application',
  misc_application: 'application',
  condonation_application: 'application',
  early_hearing_application: 'application',
  amendment_application: 'application',
  substitution_application: 'application',
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const listOf = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])
const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

// A real calendar day, checked without a Date object so no time zone can move it.
const isoDate = (value: unknown): IsoDate | null => {
  const match = ISO_DATE.exec(textOf(value))
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null
  return `${match[1]}-${match[2]}-${match[3]}`
}

/** dd.mm.yyyy, read from the string itself. */
export const shownDate = (date: IsoDate | null): string => (date === null ? '' : `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`)

const partiesOf = (value: unknown): Party[] => listOf<Party>(value).filter(isRecord)

// The register of names a stand-in stands for, built so a damaged list of parties reads as an empty register.
const registerFor = (value: unknown): ReturnType<typeof buildMaskMapFromParties> => {
  try {
    return buildMaskMapFromParties(partiesOf(value))
  } catch {
    return { entries: [] }
  }
}

// Puts every hidden name standing as a stand-in back from the register, as the paper does. When one cannot be put
// back, the field says so plainly; and no raw export mark leaves this function either (the paper's own sweep).
const putBack = (text: string, register: ReturnType<typeof buildMaskMapFromParties>): string => {
  if (text === '') return ''
  let out = text
  if (findPrintedTokens(text).length > 0) {
    try {
      const back = unmask(text, register)
      out = findPrintedTokens(back).length === 0 && findUnknownTokens(back, register).length === 0 ? back : NAME_NOT_RESTORED
    } catch {
      out = NAME_NOT_RESTORED
    }
  }
  return scrubExportText(out).text
}

const restoreNamesIn = (text: string, partiesInput: unknown): string => putBack(text, registerFor(partiesInput))

/** The same rule the sheet follows on every line, for a caller that shows a draft's words beside it. */
export { restoreNamesIn as restoreNames }

// The export gate's own answer for a manual confirmation: a paragraph number stands in the sheet only when the gate's
// rule accepts the confirmation (one shared function, never a second check that could drift from it).
const acceptedConfirmation = (entry: AuthorityEntry) => {
  try {
    return acceptedManualConfirmation(entry)
  } catch {
    // A damaged record counts as no confirmation, never a throw.
    return null
  }
}

// The order the paper prints the register in: by order, then by id (the rule parts.ts follows).
const byRegisterOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

// The month names a row's words may hold: the full and short English forms and the Hindi months (one shared list,
// monthNames.ts).
const MONTH_NUMBER: Record<string, number> = Object.fromEntries([
  ...MONTH_NAMES.flatMap((names, at) => names.map((name) => [name, at + 1] as const)),
  ...MONTH_NAMES_HI.flatMap((names, at) => names.map((name) => [name, at + 1] as const)),
])
const MONTH_WORDS_IN_TEXT = Object.keys(MONTH_NUMBER).sort((a, b) => b.length - a.length).join('|')
const pad2 = (value: number): string => String(value).padStart(2, '0')
// Every full date the words hold, in text order: day first numbers, year-first, day month year and month day year.
const datesInWords = (text: string): IsoDate[] => {
  const source = asciiDigits(text)
  const out: IsoDate[] = []
  const add = (iso: IsoDate | null): void => { if (iso !== null) out.push(iso) }
  for (const match of source.matchAll(/(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?!\d)/g)) {
    const [, day, month, year] = match
    add(isoDate(`${year}-${pad2(Number(month))}-${pad2(Number(day))}`) ?? isoDate(`${year}-${pad2(Number(day))}-${pad2(Number(month))}`))
  }
  // A two-digit year is read as consistency.ts reads one: 50 to 99 is the last century, 00 to 49 this one.
  for (const match of source.matchAll(/(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](\d{2})(?!\d)/g)) {
    const [, day, month, year] = match
    const full = shortYearOf(Number(year))
    add(isoDate(`${full}-${pad2(Number(month))}-${pad2(Number(day))}`) ?? isoDate(`${full}-${pad2(Number(day))}-${pad2(Number(month))}`))
  }
  for (const match of source.matchAll(/(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g)) {
    add(isoDate(`${match[1]}-${pad2(Number(match[2]))}-${pad2(Number(match[3]))}`))
  }
  const dayMonth = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+|-\\s*)(?:day\\s+of\\s+|of\\s+)?(${MONTH_WORDS_IN_TEXT})\\.?(?![\\p{L}\\p{N}])(?:(?:[\\s,]+|-)\\s*${HINDI_ERA})?(?:[\\s,]+|-)(\\d{4})(?!\\d)`, 'giu')
  for (const match of source.matchAll(dayMonth)) {
    const month = MONTH_NUMBER[(match[2] ?? '').toLowerCase()]
    if (month !== undefined) add(isoDate(`${match[3]}-${pad2(month)}-${pad2(Number(match[1]))}`))
  }
  const monthDay = new RegExp(`(?<![\\p{L}\\p{N}])(${MONTH_WORDS_IN_TEXT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:(?:[\\s,]+|-)\\s*${HINDI_ERA})?(?:[\\s,]+|-)(\\d{4})(?!\\d)`, 'giu')
  for (const match of source.matchAll(monthDay)) {
    const month = MONTH_NUMBER[(match[1] ?? '').toLowerCase()]
    if (month !== undefined) add(isoDate(`${match[3]}-${pad2(month)}-${pad2(Number(match[2]))}`))
  }
  return out
}
// The one full date the words name when every date they hold is the same day; two different dates or a range read as none.
const oneDateInWords = (text: string): IsoDate | null => {
  const found = datesInWords(text)
  const first = found[0]
  if (first === undefined) return null
  return found.every((date) => date === first) ? first : null
}

// The day of a row: the one full date its written words hold anywhere in them, because those are the words the sheet
// prints; with two different dates or a range, or no full date, the whole field only, then the picker date.
export const rowDay = (row: ChronologyEntry): IsoDate | null => {
  const words = asciiDigits(textOf(row.dateText))
  return oneDateInWords(words) ?? isoDate(readWrittenDate(words)) ?? isoDate(row.date)
}

// Dated rows first, oldest to newest; a row without a date last. Equal dates keep the order they are held in.
const byDate = (a: ChronologyEntry, b: ChronologyEntry): number => {
  const x = rowDay(a)
  const y = rowDay(b)
  if (x === y) return 0
  if (x === null) return 1
  if (y === null) return -1
  return x < y ? -1 : 1
}

/** The rows the advocate may choose from: printed rows with visible event words, by date. */
export function choosableDates(matter: MatterBodyV1): ChronologyEntry[] {
  const rows = printedChronology({ ...matter, chronology: listOf<ChronologyEntry>(matter.chronology).filter(isRecord) })
    .filter((row) => hasVisibleText(row.event))
  return [...rows].sort(byDate)
}

export function hearingSheet(input: HearingSheetInput): HearingSheetWithNotes {
  const matter = input.matter
  const parties = partiesOf(matter.parties)
  const real = realParties(parties)
  const docType = textOf(matter.docTypeId) || 'petition'
  const hasOtherPersonSide = ALL_DEFINITIONS.find((definition) => definition.id === docType)
    ?.parties.some((one) => one.role === 'other_person') === true
  // The proforma respondent is a side only of the paper type whose definition holds it (the writ petition and its stay
  // application); on every other type a row left in the register is never printed as a respondent who is none.
  const hasProformaSide = ALL_DEFINITIONS.find((definition) => definition.id === docType)
    ?.parties.some((one) => one.role === 'proforma_respondent') === true
  const secondRoles: PartyRole[] = [
    ...(hasProformaSide ? RESPONDENT_ROLES : (['respondent'] as PartyRole[])),
    ...(hasOtherPersonSide ? (['other_person'] as PartyRole[]) : []),
  ]
  // Each role in the order given, sorted as the paper sorts it, so the sheet and the paper name the sides alike.
  const side = (roles: PartyRole[]): string[] => roles
    .flatMap((role) => real.filter((party) => party.role === role && party.roleChosen !== false).slice().sort(byRegisterOrder))
    .map((party) => textOf(party.name))
    .filter((name) => name !== '')
    .map((name) => restoreNames(name))

  // A name still standing as a stand-in is put back from the register, as the paper does. When it cannot be, the field
  // says so plainly and never prints the stand-in.
  const register = registerFor(parties)
  const restoreNames = (text: string): string => putBack(text, register)

  // The paragraphs of a section's revision in force, joined as the paper prints them: each paragraph on its own line,
  // and whether the section stands approved. A damaged pointer or a damaged paragraph list is no text, never a throw.
  const sectionRead = (sectionId: SectionId): { text: string; approved: boolean } => {
    const sections = isRecord(matter.sections) ? matter.sections : null
    const draft = sections === null ? undefined : (sections as Record<string, unknown>)[sectionId]
    if (!isRecord(draft) || !Array.isArray(draft.revisions)) return { text: '', approved: false }
    try {
      const revision = revisionInForce(draft as unknown as SectionDraft)
      if (revision === null || !Array.isArray(revision.paragraphs)) return { text: '', approved: false }
      const text = revision.paragraphs
        .filter(isRecord)
        .map((paragraph) => textOf(paragraph.text))
        .filter((each) => each !== '')
        .join('\n')
      return { text, approved: draft.status === 'approved' }
    } catch {
      return { text: '', approved: false }
    }
  }

  const annexures = listOf<Annexure>(matter.annexures).filter(isRecord)
  // A label typed on the annexure wins; a blank one takes the label of its place in the list.
  const labelAt = (index: number): string => restoreNames(textOf(annexures[index]?.label)) || input.labelOf(index + 1)
  const annexureList = annexures
    .map((annexure, index) => ({ label: labelAt(index), description: restoreNames(textOf(annexure.description)), typed: textOf(annexure.label) !== '' }))
    .filter((one) => one.typed || one.description !== '')
    .map(({ label, description }) => ({ label, description }))

  const candidates = choosableDates(matter)
  // Without a choice the five newest dated rows stand; with one, the chosen rows that still exist stand, up to the cap.
  const picked = Array.isArray(input.chosen)
    ? candidates.filter((row) => input.chosen?.includes(row.id)).slice(0, HEARING_DATES_MAX)
    : candidates.filter((row) => rowDay(row) !== null).slice(-HEARING_DATES_MAX)
  const dates: HearingDate[] = picked.map((row) => {
    const index = annexures.findIndex((annexure) => annexure.id === row.annexureId)
    return {
      id: row.id,
      dateText: restoreNames(textOf(row.dateText) || shownDate(isoDate(row.date))),
      event: restoreNames(textOf(row.event)),
      annexure: index === -1 ? null : labelAt(index),
    }
  })
  // Dated rows the draft holds but the sheet does not show, named only as a count and never by which.
  const shownIds = new Set(picked.map((row) => row.id))
  const moreDates = candidates.filter((row) => rowDay(row) !== null && !shownIds.has(row.id)).length

  // The newest dated diary entry with an order note. Two entries of one day: the later updatedAt, then the smaller id,
  // as the diary ranks them, so the last order and the next date come from the one entry. An undated one never beats
  // the draft's own order note; the draft's note wins when no dated entry holds one.
  const noted = openEntries(readDiary(matter.diary)).filter((entry) => textOf(entry.orderNote) !== '')
  const stampOf = (value: unknown): number => {
    const stamp = typeof value === 'string' ? Date.parse(value) : Number.NaN
    return Number.isFinite(stamp) ? stamp : Number.NEGATIVE_INFINITY
  }
  const laterFirst = (a: { updatedAt?: unknown; id?: unknown }, b: { updatedAt?: unknown; id?: unknown }): number => {
    const x = stampOf(a.updatedAt)
    const y = stampOf(b.updatedAt)
    if (x !== y) return x > y ? -1 : 1
    const left = String(a.id)
    const right = String(b.id)
    return left < right ? -1 : left > right ? 1 : 0
  }
  const newestDated = noted
    .filter((entry) => isoDate(entry.hearingDate) !== null)
    .sort((a, b) => {
      const x = isoDate(a.hearingDate)
      const y = isoDate(b.hearingDate)
      return x === y ? laterFirst(a, b) : (x ?? '') < (y ?? '') ? 1 : -1
    })[0]
  const newestUndated = noted
    .filter((entry) => isoDate(entry.hearingDate) === null)
    .sort(laterFirst)[0]
  const draftNote = textOf(input.orderNote)
  // The diary entry whose words stand as the last order: the newest dated one, or the undated one when no draft note
  // and no dated entry hold one.
  const lastOrder = newestDated !== undefined
    ? { date: isoDate(newestDated.hearingDate), text: restoreNames(textOf(newestDated.orderNote)), court: restoreNames(textOf(newestDated.courtOrJudge)) }
    : draftNote !== '' ? { date: null, text: restoreNames(draftNote), court: '' }
      : newestUndated !== undefined
        ? { date: null, text: restoreNames(textOf(newestUndated.orderNote)), court: restoreNames(textOf(newestUndated.courtOrJudge)) }
        : null

  const impugnedOrder = isRecord(matter.impugnedOrder) ? matter.impugnedOrder : null
  const impugned = impugnedOrder === null ? null : {
    date: isoDate(impugnedOrder.date),
    authority: restoreNames(textOf(impugnedOrder.authority)),
    reference: restoreNames(textOf(impugnedOrder.reference)),
  }
  const hasImpugned = impugned !== null && (impugned.date !== null || impugned.authority !== '' || impugned.reference !== '')

  const details: Partial<CaseDetails> = isRecord(matter.caseDetails) ? matter.caseDetails : {}
  const stay = isRecord(matter.stay) ? matter.stay : null
  // The prayer of the paper that is open: the prayer section the open document prints. A draft that holds more than
  // one prayer shows the one of the paper on screen; a paper with no prayer of its own falls back to any prayer held.
  const openDocument = (textOf(input.document) || docType) as DocumentId
  const openSections = sectionsOf(openDocument)
  const openPrayers = PRAYER_SECTIONS.filter((id) => openSections.includes(id))
  // An application paper's relief is its own application section, never a petition prayer held in the same draft.
  const ownApplicationPrayer = APPLICATION_PRAYER_SECTION[openDocument]
  const prayerHeld = ownApplicationPrayer !== undefined
    ? [ownApplicationPrayer]
    : openPrayers.length > 0 ? openPrayers : PRAYER_SECTIONS
  const prayerRead = prayerHeld.map(sectionRead).find((read) => read.text !== '')
  const interimRead = sectionRead(INTERIM_PRAYER)
  // A paragraph number and a citation stand in the prayer as the paper prints them, never as their raw marks.
  const render = (text: string): string => {
    if (text === '' || typeof input.renderText !== 'function') return text
    try {
      return input.renderText(text)
    } catch {
      return text
    }
  }
  const typedRelief = render(textOf(matter.reliefSought))
  const prayer = render(prayerRead?.text ?? '')
  const interimPrayer = render(interimRead.text)
  const relief = restoreNames(prayer !== '' ? prayer : typedRelief !== '' ? typedRelief : interimPrayer)
  const typedInterim = stay !== null && stay.sought === true ? render(textOf(stay.interimRelief)) : ''
  const reliefFrom = prayer !== '' ? (prayerRead ?? null) : typedRelief !== '' ? null : interimPrayer !== '' ? interimRead : null
  const shownInterim = restoreNames(interimPrayer !== '' ? interimPrayer : typedInterim)
  // The same prayer never stands under both relief and interim relief. The two are compared before the hidden names
  // are put back, so two different prayers that each lose a name still both print.
  const interim = (interimPrayer !== '' ? interimPrayer : typedInterim) === (prayer !== '' ? prayer : typedRelief !== '' ? typedRelief : interimPrayer)
    ? '' : shownInterim
  const reliefNote: HearingSheet['reliefNote'] = relief !== '' && reliefFrom !== null && !reliefFrom.approved ? 'not_approved' : ''
  const interimNote: HearingSheet['interimNote'] = interim !== '' && interimPrayer !== '' && !interimRead.approved
    ? 'not_approved' : ''
  // Some papers ask for the court and the number as their own questions. An injunction application prints those two
  // answers in its cause title, so they stand first; an application in a pending case names that case in main_case,
  // which stands when the case details hold no number.
  const openDefinition = ALL_DEFINITIONS.find((definition) => definition.id === openDocument)
  const answerOf = (key: string | undefined): string =>
    (key === undefined || !isRecord(matter.docAnswers) ? '' : textOf(docAnswerOf(matter.docAnswers, key)))
  const asked = openDefinition?.causeTitleQuestions
  const court = restoreNames(suitCourtAnswerText(answerOf(asked?.court)) || textOf(details.court) || textOf(input.courtName))
  // The same rule the Word file and the checks read (caseNumber.ts): the typed number wins, else the pending case
  // named in the main_case answer of an application filed in one.
  const caseNumber = restoreNames(caseNumberFor(matter, openDocument))
  // The next date the draft holds, already settled by the app (the diary's rule and a date cleared by hand are the
  // app's). The sheet never reads a diary entry's next date in its place: a date cleared by hand stays cleared.
  const nextDate = isoDate(input.nextDate)

  // Each authority once, by its id. The paragraph is the one the advocate confirmed by hand for that authority.
  const seen = new Set<string>()
  const noteOf = (entry: AuthorityEntry): HearingSheetCitationNote => {
    if (acceptedConfirmation(entry) !== null) return ''
    const identity = typeof entry.identity === 'string' ? entry.identity : ''
    if (identity === 'found') return ''
    if (identity === 'details_differ') return 'details_differ'
    if (identity === 'not_found') return 'not_found'
    return 'not_checked'
  }
  const authorities = listOf<AuthorityEntry>(matter.authorities)
    .filter((entry) => isRecord(entry) && isRecord(entry.authority))
    .flatMap((entry) => {
      const id = textOf(entry.authority.id)
      if (id !== '') {
        if (seen.has(id)) return []
        seen.add(id)
      }
      const record = acceptedConfirmation(entry)
      const paragraph = record !== null ? restoreNames(textOf(record.paragraphNumber)) : ''
      return [{ title: restoreNames(textOf(entry.authority.title)), citation: restoreNames(textOf(entry.authority.citation)), paragraph, citationNote: noteOf(entry) }]
    })
    .filter((one) => one.title !== '' || one.citation !== '')

  type SheetGap = HearingGap | 'party_role'
  const missing: SheetGap[] = []
  if (caseNumber === '') missing.push('case_number')
  if (nextDate === null) missing.push('next_date')
  if (lastOrder === null) missing.push('last_order')
  // Named as missing when the draft has rows but none of them can be shown (no readable date), or when it holds none.
  // An advocate who unticked every dated row is not told the draft lacks dates.
  const anyDated = candidates.some((row) => rowDay(row) !== null)
  if (dates.length === 0 && !anyDated) missing.push('dates')
  if (relief === '') missing.push('relief')
  // A named party whose role the advocate has not chosen yet is named here, never dropped from the sheet in silence.
  // (The gap name widens the lead-owned HearingGap union at runtime only: hearingSheetTypes.ts is not this piece's file.)
  if (real.some((party) => party.roleChosen === false && textOf(party.name) !== '')) missing.push('party_role')

  return {
    title: restoreNames(textOf(input.title)),
    sides: { first: side(PETITIONER_ROLES), second: side(secondRoles) },
    court,
    caseNumber,
    counselFor: restoreNames(textOf(details.counselFor)),
    nextDate,
    lastOrder,
    impugned: hasImpugned ? impugned : null,
    dates,
    ...(moreDates > 0 ? { moreDates } : {}),
    relief,
    reliefNote,
    interim,
    interimNote,
    annexures: annexureList,
    authorities,
    missing: missing as HearingGap[],
  }
}

/** The sheet as plain lines, for copying. A field or part that holds nothing has no line. */
export function hearingSheetText(sheet: HearingSheet, t: HearingSheetT): string {
  const lines: string[] = []
  const add = (line: string) => { if (line !== '') lines.push(line) }
  const field = (key: string, value: string) => (value === '' ? '' : `${t(key)}: ${value}`)
  const part = (key: string, items: string[]) => { if (items.length > 0) lines.push(t(key), ...items) }

  add(shownText(sheet.title, t))
  const sides = [sheet.sides.first.map((name) => shownText(name, t)).join(', '), sheet.sides.second.map((name) => shownText(name, t)).join(', ')]
    .filter((side) => side !== '')
  add(sides.join(` ${t('hearing_sheet.versus')} `))
  add(field('hearing_sheet.court', shownText(sheet.court, t)))
  add(field('hearing_sheet.case_number', shownText(sheet.caseNumber, t)))
  add(field('hearing_sheet.counsel_for', shownText(sheet.counselFor, t)))
  add(field('hearing_sheet.next_date', shownDate(sheet.nextDate)))
  if (sheet.lastOrder !== null) {
    const { date, court, text } = sheet.lastOrder
    add(field('hearing_sheet.last_order', [shownDate(date), shownText(court, t), shownText(text, t)].filter((part) => part !== '').join(', ')))
  }
  if (sheet.impugned !== null) {
    const { date, authority, reference } = sheet.impugned
    add(field('hearing_sheet.impugned', [shownDate(date), shownText(authority, t), shownText(reference, t)].filter((part) => part !== '').join(', ')))
  }
  part('hearing_sheet.relief', sheet.relief === '' ? [] : [shownText(sheet.relief, t), ...(sheet.reliefNote === '' ? [] : [t('hearing_sheet.not_approved')])])
  part('hearing_sheet.interim', sheet.interim === '' ? [] : [shownText(sheet.interim, t), ...(sheet.interimNote === '' ? [] : [t('hearing_sheet.not_approved')])])
  part('hearing_sheet.dates', sheet.dates.map((one) => {
    const when = one.dateText === '' ? '' : `${shownText(one.dateText, t)}: `
    return `${when}${shownText(one.event, t)}${one.annexure === null ? '' : ` (${shownText(one.annexure, t)})`}`
  }))
  const moreDates = (sheet as { moreDates?: number }).moreDates ?? 0
  if (moreDates > 0) add(t('hearing_sheet.more_dates', { count: moreDates }))
  part('hearing_sheet.annexures', sheet.annexures.map((one) => (one.description === ''
    ? shownText(one.label, t) : `${shownText(one.label, t)}: ${shownText(one.description, t)}`)))
  part('hearing_sheet.authorities', sheet.authorities.map((one) => {
    const paragraph = one.paragraph === '' ? '' : t('hearing_sheet.paragraph', { number: shownText(one.paragraph, t) })
    const note = (one as { citationNote?: HearingSheetCitationNote }).citationNote ?? ''
    const citationNote = note === '' ? '' : t(`hearing_sheet.citation_${note}`)
    return [shownText(one.title, t), shownText(one.citation, t), paragraph, citationNote].filter((piece) => piece !== '').join(', ')
  }))
  if (sheet.missing.length > 0) add(t('hearing_sheet.missing', { items: sheet.missing.map((gap) => t(`hearing_sheet.${gap}`)).join(', ') }))
  return lines.join('\n')
}
