// The hearing sheet: one page for the day in court, made from what the draft already holds. Nothing is written to the
// matter, no clock is read and no word is added. A damaged field reads as empty, so nothing here throws.
import type { AuthorityEntry } from './citations'
import { openEntries, readDiary } from './caseDiary'
import { realParties } from './hiddenWords'
import { buildMaskMapFromParties, findPrintedTokens, findUnknownTokens, unmask } from './masking'
import { readWrittenDate } from './notesBeforeDownload'
import type { CaseDetails, Annexure, ChronologyEntry, MatterBodyV1, Party, PartyRole, SectionDraft, SectionId } from './matter'
import { asciiDigits, printedChronology } from './printedTexts'
import { revisionInForce } from './sections'
import { HEARING_DATES_MAX } from './hearingSheetTypes'
import type { HearingDate, HearingGap, HearingSheet, HearingSheetInput } from './hearingSheetTypes'
import type { IsoDate } from './types'
import { hasVisibleText } from './visibleText'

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
// The paper prints the person to be added after the respondents and the proforma respondents, on the other side.
const RESPONDENT_ROLES: PartyRole[] = ['respondent', 'proforma_respondent', 'other_person']
// The prayer sections a paper may print: the petition's prayer first, then the interim and the other applications' prayers.
const PRAYER_SECTIONS: SectionId[] = ['prayer', 'application_prayer', 'injunction_prayer']
const INTERIM_PRAYER: SectionId = 'interim_prayer'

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

// The order the paper prints the register in: by order, then by id (the rule parts.ts follows).
const byRegisterOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

// The day of a row: the day its written words name in full ("12.03.2030") when they can be read as a date, because
// those are the words the sheet prints; the picker date only when no words are written or they cannot be read.
export const rowDay = (row: ChronologyEntry): IsoDate | null => isoDate(readWrittenDate(asciiDigits(textOf(row.dateText)))) ?? isoDate(row.date)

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

export function hearingSheet(input: HearingSheetInput): HearingSheet {
  const matter = input.matter
  const parties = partiesOf(matter.parties)
  const real = realParties(parties)
  // Each role in the order given, sorted as the paper sorts it, so the sheet and the paper name the sides alike.
  const side = (roles: PartyRole[]): string[] => roles
    .flatMap((role) => real.filter((party) => party.role === role && party.roleChosen !== false).slice().sort(byRegisterOrder))
    .map((party) => textOf(party.name))
    .filter((name) => name !== '')

  // A name still standing as a stand-in is put back from the register, as the paper does. When it cannot be, the field
  // says so plainly and never prints the stand-in.
  const register = ((): ReturnType<typeof buildMaskMapFromParties> => {
    try {
      return buildMaskMapFromParties(parties)
    } catch {
      return { entries: [] }
    }
  })()
  const restoreNames = (text: string): string => {
    if (text === '' || findPrintedTokens(text).length === 0) return text
    try {
      const back = unmask(text, register)
      return findPrintedTokens(back).length === 0 && findUnknownTokens(back, register).length === 0
        ? back : NAME_NOT_RESTORED
    } catch {
      return NAME_NOT_RESTORED
    }
  }

  // The paragraphs of a section's revision in force, joined as the paper prints them: each paragraph on its own line.
  // A damaged pointer or a damaged paragraph list is no text, never a throw.
  const sectionText = (sectionId: SectionId): string => {
    const sections = isRecord(matter.sections) ? matter.sections : null
    const draft = sections === null ? undefined : (sections as Record<string, unknown>)[sectionId]
    if (!isRecord(draft) || !Array.isArray(draft.revisions)) return ''
    try {
      const revision = revisionInForce(draft as unknown as SectionDraft)
      if (revision === null || !Array.isArray(revision.paragraphs)) return ''
      return revision.paragraphs
        .filter(isRecord)
        .map((paragraph) => textOf(paragraph.text))
        .filter((text) => text !== '')
        .join('\n')
    } catch {
      return ''
    }
  }

  const annexures = listOf<Annexure>(matter.annexures).filter(isRecord)
  // A label typed on the annexure wins; a blank one takes the label of its place in the list.
  const labelAt = (index: number): string => textOf(annexures[index]?.label) || input.labelOf(index + 1)
  const annexureList = annexures
    .map((annexure, index) => ({ label: labelAt(index), description: textOf(annexure.description), typed: textOf(annexure.label) !== '' }))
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
      dateText: textOf(row.dateText) || shownDate(isoDate(row.date)),
      event: textOf(row.event),
      annexure: index === -1 ? null : labelAt(index),
    }
  })

  // The newest dated diary entry with an order note. Two entries of one day: the later createdAt stands. An undated one
  // never beats the draft's own order note; the draft's note wins when no dated entry holds one.
  const noted = openEntries(readDiary(matter.diary)).filter((entry) => textOf(entry.orderNote) !== '')
  const timeOf = (value: unknown): string => (typeof value === 'string' ? value : '')
  const laterFirst = (a: { createdAt?: unknown }, b: { createdAt?: unknown }): number => {
    const x = timeOf(a.createdAt)
    const y = timeOf(b.createdAt)
    return x === y ? 0 : x < y ? 1 : -1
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
  const lastOrder = newestDated !== undefined
    ? { date: isoDate(newestDated.hearingDate), text: restoreNames(textOf(newestDated.orderNote)), court: textOf(newestDated.courtOrJudge) }
    : draftNote !== '' ? { date: null, text: restoreNames(draftNote), court: '' }
      : newestUndated !== undefined
        ? { date: null, text: restoreNames(textOf(newestUndated.orderNote)), court: textOf(newestUndated.courtOrJudge) }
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
  // The prayer in force, read from the revision the paper prints. The interim prayer stands for the relief too when
  // the draft has no prayer of its own (an interim relief application), and an older typed relief is the last resort.
  const prayer = PRAYER_SECTIONS.map(sectionText).find((text) => text !== '') ?? ''
  const interimPrayer = sectionText(INTERIM_PRAYER)
  const typedRelief = textOf(matter.reliefSought)
  const relief = restoreNames(prayer !== '' ? prayer : typedRelief !== '' ? typedRelief : interimPrayer)
  const typedInterim = stay !== null && stay.sought === true ? textOf(stay.interimRelief) : ''
  const interim = restoreNames(interimPrayer !== '' ? interimPrayer : typedInterim)
  const caseNumber = textOf(details.caseNumber)
  const nextDate = isoDate(input.nextDate)

  // Each authority once, by its id. The paragraph is the one the advocate confirmed by hand for that authority.
  const seen = new Set<string>()
  const authorities = listOf<AuthorityEntry>(matter.authorities)
    .filter((entry) => isRecord(entry) && isRecord(entry.authority))
    .flatMap((entry) => {
      const id = textOf(entry.authority.id)
      if (id !== '') {
        if (seen.has(id)) return []
        seen.add(id)
      }
      const record = entry.manualConfirmation
      const confirmed = isRecord(record) && record.affirmed === true && record.authorityId === id
      const paragraph = confirmed ? textOf(record.paragraphNumber) : ''
      return [{ title: textOf(entry.authority.title), citation: textOf(entry.authority.citation), paragraph }]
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
    title: textOf(input.title),
    sides: { first: side(PETITIONER_ROLES), second: side(RESPONDENT_ROLES) },
    court: textOf(details.court) || textOf(input.courtName),
    caseNumber,
    counselFor: textOf(details.counselFor),
    nextDate,
    lastOrder,
    impugned: hasImpugned ? impugned : null,
    dates,
    relief,
    interim,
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

  add(sheet.title)
  const sides = [sheet.sides.first.join(', '), sheet.sides.second.join(', ')].filter((side) => side !== '')
  add(sides.join(` ${t('hearing_sheet.versus')} `))
  add(field('hearing_sheet.court', sheet.court))
  add(field('hearing_sheet.case_number', sheet.caseNumber))
  add(field('hearing_sheet.counsel_for', sheet.counselFor))
  add(field('hearing_sheet.next_date', shownDate(sheet.nextDate)))
  if (sheet.lastOrder !== null) {
    const { date, court, text } = sheet.lastOrder
    add(field('hearing_sheet.last_order', [shownDate(date), court, shownText(text, t)].filter((part) => part !== '').join(', ')))
  }
  if (sheet.impugned !== null) {
    const { date, authority, reference } = sheet.impugned
    add(field('hearing_sheet.impugned', [shownDate(date), authority, reference].filter((part) => part !== '').join(', ')))
  }
  part('hearing_sheet.relief', sheet.relief === '' ? [] : [shownText(sheet.relief, t)])
  part('hearing_sheet.interim', sheet.interim === '' ? [] : [shownText(sheet.interim, t)])
  part('hearing_sheet.dates', sheet.dates.map((one) => {
    const when = one.dateText === '' ? '' : `${one.dateText}: `
    return `${when}${one.event}${one.annexure === null ? '' : ` (${one.annexure})`}`
  }))
  part('hearing_sheet.annexures', sheet.annexures.map((one) => (one.description === '' ? one.label : `${one.label}: ${one.description}`)))
  part('hearing_sheet.authorities', sheet.authorities.map((one) => {
    const paragraph = one.paragraph === '' ? '' : t('hearing_sheet.paragraph', { number: one.paragraph })
    return [one.title, one.citation, paragraph].filter((piece) => piece !== '').join(', ')
  }))
  if (sheet.missing.length > 0) add(t('hearing_sheet.missing', { items: sheet.missing.map((gap) => t(`hearing_sheet.${gap}`)).join(', ') }))
  return lines.join('\n')
}
