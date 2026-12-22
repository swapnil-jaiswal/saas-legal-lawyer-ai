// The hearing sheet: one page for the day in court, made from what the draft already holds. Nothing is written to the
// matter, no clock is read and no word is added. A damaged field reads as empty, so nothing here throws.
import type { AuthorityEntry } from './citations'
import { openEntries, readDiary } from './caseDiary'
import { hiddenWordsOf, realParties } from './hiddenWords'
import type { CaseDetails, Annexure, ChronologyEntry, MatterBodyV1, Party, PartyRole } from './matter'
import { printedChronology } from './printedTexts'
import { HEARING_DATES_MAX } from './hearingSheetTypes'
import type { HearingDate, HearingGap, HearingSheet, HearingSheetInput } from './hearingSheetTypes'
import type { IsoDate } from './types'
import { hasVisibleText } from './visibleText'

/** The translator of the sheet. The web app's T fits this type, so core needs no import from it. */
export type HearingSheetT = (key: string, params?: Record<string, string | number>) => string

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const PETITIONER_ROLES: PartyRole[] = ['petitioner']
const RESPONDENT_ROLES: PartyRole[] = ['respondent', 'proforma_respondent']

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
const shownDate = (date: IsoDate | null): string => (date === null ? '' : `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`)

const partiesOf = (value: unknown): Party[] => listOf<Party>(value).filter(isRecord)

/** The words a hidden party stands for, lower case. A text with one of them shows nothing of it. */
const hiddenWordList = (parties: Party[]): string[] => hiddenWordsOf(parties)
  .flatMap((party) => [party.name, ...listOf<unknown>(party.aliases)])
  .map(textOf)
  .filter((word) => word !== '')
  .map((word) => word.toLowerCase())

const mentions = (texts: unknown[], hidden: string[]): boolean => texts.some((value) => {
  const text = textOf(value).toLowerCase()
  return hidden.some((word) => text.includes(word))
})

// Dated rows first, oldest to newest; a row without a date last. Equal dates keep the order they are held in.
const byDate = (a: ChronologyEntry, b: ChronologyEntry): number => {
  const x = isoDate(a.date)
  const y = isoDate(b.date)
  if (x === y) return 0
  if (x === null) return 1
  if (y === null) return -1
  return x < y ? -1 : 1
}

/** The rows the advocate may choose from: printed rows with visible event words and no hidden word, by date. */
export function choosableDates(matter: MatterBodyV1): ChronologyEntry[] {
  const hidden = hiddenWordList(partiesOf(matter.parties))
  const rows = printedChronology({ ...matter, chronology: listOf<ChronologyEntry>(matter.chronology).filter(isRecord) })
    .filter((row) => hasVisibleText(row.event) && !mentions([row.dateText, row.event], hidden))
  return [...rows].sort(byDate)
}

export function hearingSheet(input: HearingSheetInput): HearingSheet {
  const matter = input.matter
  const parties = partiesOf(matter.parties)
  const hidden = hiddenWordList(parties)
  const shown = (value: unknown): string => {
    const text = textOf(value)
    return mentions([text], hidden) ? '' : text
  }
  const side = (roles: PartyRole[]): string[] => realParties(parties)
    .filter((party) => roles.includes(party.role) && party.roleChosen !== false)
    .map((party) => shown(party.name))
    .filter((name) => name !== '')

  const annexures = listOf<Annexure>(matter.annexures).filter(isRecord)
  // A label typed on the annexure wins; a blank one takes the label of its place in the list.
  const labelAt = (index: number): string => shown(annexures[index]?.label) || input.labelOf(index + 1)
  const annexureList = annexures
    .map((annexure, index) => ({ label: labelAt(index), description: shown(annexure.description), typed: textOf(annexure.label) !== '' }))
    .filter((one) => one.typed || one.description !== '')
    .map(({ label, description }) => ({ label, description }))

  const candidates = choosableDates(matter)
  // Without a choice the five newest dated rows stand; with one, the chosen rows that still exist stand, up to the cap.
  const picked = Array.isArray(input.chosen)
    ? candidates.filter((row) => input.chosen?.includes(row.id)).slice(0, HEARING_DATES_MAX)
    : candidates.filter((row) => isoDate(row.date) !== null).slice(-HEARING_DATES_MAX)
  const dates: HearingDate[] = picked.map((row) => {
    const index = annexures.findIndex((annexure) => annexure.id === row.annexureId)
    return {
      id: row.id,
      dateText: shown(row.dateText) || shownDate(isoDate(row.date)),
      event: shown(row.event),
      annexure: index === -1 ? null : labelAt(index),
    }
  })

  // The newest diary entry with an order note; a row without a date comes after the dated ones, in the order held.
  const noted = openEntries(readDiary(matter.diary)).filter((entry) => shown(entry.orderNote) !== '')
  const newest = [...noted].sort((a, b) => {
    const x = isoDate(a.hearingDate)
    const y = isoDate(b.hearingDate)
    if (x === y) return 0
    if (x === null) return 1
    if (y === null) return -1
    return x < y ? 1 : -1
  })[0]
  const draftNote = shown(input.orderNote)
  const lastOrder = newest !== undefined
    ? { date: isoDate(newest.hearingDate), text: shown(newest.orderNote), court: shown(newest.courtOrJudge) }
    : draftNote !== '' ? { date: null, text: draftNote, court: '' } : null

  const impugnedOrder = isRecord(matter.impugnedOrder) ? matter.impugnedOrder : null
  const impugned = impugnedOrder === null ? null : {
    date: isoDate(impugnedOrder.date),
    authority: shown(impugnedOrder.authority),
    reference: shown(impugnedOrder.reference),
  }
  const hasImpugned = impugned !== null && (impugned.date !== null || impugned.authority !== '' || impugned.reference !== '')

  const details: Partial<CaseDetails> = isRecord(matter.caseDetails) ? matter.caseDetails : {}
  const stay = isRecord(matter.stay) ? matter.stay : null
  const relief = shown(matter.reliefSought)
  const interim = stay !== null && stay.sought === true ? shown(stay.interimRelief) : ''
  const caseNumber = shown(details.caseNumber)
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
      const paragraph = confirmed ? shown(record.paragraphNumber) : ''
      return [{ title: shown(entry.authority.title), citation: shown(entry.authority.citation), paragraph }]
    })
    .filter((one) => one.title !== '' || one.citation !== '')

  const missing: HearingGap[] = []
  if (caseNumber === '') missing.push('case_number')
  if (nextDate === null) missing.push('next_date')
  if (lastOrder === null) missing.push('last_order')
  if (dates.length === 0) missing.push('dates')
  if (relief === '') missing.push('relief')

  return {
    title: shown(input.title),
    sides: { first: side(PETITIONER_ROLES), second: side(RESPONDENT_ROLES) },
    court: shown(details.court) || shown(input.courtName),
    caseNumber,
    counselFor: shown(details.counselFor),
    nextDate,
    lastOrder,
    impugned: hasImpugned ? impugned : null,
    dates,
    relief,
    interim,
    annexures: annexureList,
    authorities,
    missing,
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
    add(field('hearing_sheet.last_order', [shownDate(date), court, text].filter((part) => part !== '').join(', ')))
  }
  if (sheet.impugned !== null) {
    const { date, authority, reference } = sheet.impugned
    add(field('hearing_sheet.impugned', [shownDate(date), authority, reference].filter((part) => part !== '').join(', ')))
  }
  part('hearing_sheet.relief', sheet.relief === '' ? [] : [sheet.relief])
  part('hearing_sheet.interim', sheet.interim === '' ? [] : [sheet.interim])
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
