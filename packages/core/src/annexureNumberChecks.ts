// S3A-2-NUMBERS. Contract: annexureRuleFormat.ts. number_duplicate, number_skipped and order_of_mention: what the
// numbers of the list say against each other and against the order the text first names them. A warning, never a stop.
// Pure: no I/O, no clock, no typing of a court's words. Every label comes from the template through the label maker,
// every number is read back from a stored label through annexureLabelNumbers and numberOfLabel, and every place comes
// from annexureReferences, so nothing here reads a draft's text for its own sake.
import {
  annexureLabelNumbers, numberOfLabel,
} from './annexureRuleFormat'
import type { AnnexureNumberWarningsFn, AnnexureWarning } from './annexureRuleFormat'
import { annexureLabelMaker, annexureReferences } from './annexures'
import { warningKey } from './annexureRules'

// One row of the list as these three rules read it: the label as it is stored, and the number that label names, or
// null when the row holds no label or one no template label answers. A row whose number could not be read is left to
// the numbering rule (annexuresToRead): it is never called a repeat and never fills a place on the list.
interface ReadRow {
  readonly id: string
  readonly label: string
  readonly number: number | null
}

const readRow = (numbers: ReadonlyMap<string, number>, annexure: { id: string; label: string }): ReadRow => {
  // A row of a damaged draft may not be an object at all, or hold no label or a label that is not text: it names
  // no number, and nothing here throws.
  const row = (annexure ?? {}) as { id?: unknown; label?: unknown }
  const label = typeof row.label === 'string' ? row.label : ''
  return { id: typeof row.id === 'string' ? row.id : '', label, number: numberOfLabel(numbers, label) }
}

// Two annexures carry one number: one warning, against the later row, naming both labels. The row that took the number
// first is the other one, so the warning always sends the advocate to the row that has to change its number.
const duplicatesOf = (rows: readonly ReadRow[]): AnnexureWarning[] => {
  const out: AnnexureWarning[] = []
  const taken = new Map<number, ReadRow>()
  for (const row of rows) {
    if (row.number === null) continue
    const first = taken.get(row.number)
    if (first === undefined) {
      taken.set(row.number, row)
      continue
    }
    out.push({
      id: 'number_duplicate',
      kind: 'warn',
      // The key holds the other row's label, which the advocate entered as a label and never as draft text.
      key: warningKey('number_duplicate', row.id, first.label),
      wordKey: 'annexure_rules.warn.number_duplicate',
      params: { label: row.label, other: first.label },
      annexureId: row.id,
    })
  }
  return out
}

// Every number from one to the highest the list carries, that no row carries: one warning each, with no row behind it.
// The label named is the template's own label for the missing number, so the words of the warning are never typed here.
const skippedOf = (rows: readonly ReadRow[], labelOf: (n: number) => string): AnnexureWarning[] => {
  let highest = 0
  for (const row of rows) if (row.number !== null && row.number > highest) highest = row.number
  const carried = new Set<number>()
  for (const row of rows) if (row.number !== null) carried.add(row.number)
  const out: AnnexureWarning[] = []
  for (let n = 1; n <= highest; n += 1) {
    if (carried.has(n)) continue
    out.push({
      id: 'number_skipped',
      kind: 'warn',
      key: warningKey('number_skipped', null, n),
      wordKey: 'annexure_rules.warn.number_skipped',
      params: { label: labelOf(n) },
      annexureId: null,
    })
  }
  return out
}

// The order the text first names the numbers, as the order of the places it names them at: a place (one paragraph, one
// row, one field) is ranked once, by the first time a text reaches it, so four mentions in one paragraph are one place
// and one rank. A label named nowhere has no rank.
const firstMentionRanks = (m: Parameters<AnnexureNumberWarningsFn>[0], labelOf: (n: number) => string,
  numbers: ReadonlyMap<string, number>): ReadonlyMap<number, number> => {
  const placeRank = new Map<string, number>()
  const rankOfNumber = new Map<number, number>()
  for (const reference of annexureReferences(m, labelOf)) {
    if (reference.label === '') continue
    const place = `${reference.sectionId ?? '-'}\u0000${reference.paragraphId}`
    let rank = placeRank.get(place)
    if (rank === undefined) {
      rank = placeRank.size
      placeRank.set(place, rank)
    }
    const n = numberOfLabel(numbers, reference.label)
    if (n === null || rankOfNumber.has(n)) continue
    rankOfNumber.set(n, rank)
  }
  return rankOfNumber
}

// The text first names the later number before the earlier one: one warning against the earlier row, naming the later
// number it was named after. Two numbers are compared only when no number is missing between them on the list: a gap is
// number_skipped's warning, and the order of two rows with a hole between them says nothing certain about the draft,
// because the list itself is not complete there yet. A label named once, a label named nowhere and a label named after
// a number that is never named are all left alone.
const orderOfMentionOf = (rows: readonly ReadRow[], ranks: ReadonlyMap<number, number>): AnnexureWarning[] => {
  const out: AnnexureWarning[] = []
  if (ranks.size === 0) return out
  const carried = new Set<number>()
  for (const row of rows) if (row.number !== null) carried.add(row.number)
  // True when the list carries every number from the earlier row's number up to the later row's.
  const unbroken = (from: number, to: number): boolean => {
    for (let n = from + 1; n < to; n += 1) if (!carried.has(n)) return false
    return true
  }
  const takenNumbers = new Set<number>()
  rows.forEach((row, at) => {
    // A row that repeats the number of an earlier one is number_duplicate's warning, and it shares its rank: it is
    // not blamed again for the order of a number it does not hold on its own.
    if (row.number === null || takenNumbers.has(row.number)) return
    takenNumbers.add(row.number)
    const mine = ranks.get(row.number) ?? null
    if (mine === null) return
    let earliest: { row: ReadRow; rank: number } | null = null
    for (const later of rows.slice(at + 1)) {
      // A row that repeats the number of an earlier one is number_duplicate's warning, and it shares its rank.
      if (later.number === null || later.number === row.number) continue
      const rank = ranks.get(later.number)
      if (rank === undefined || rank >= mine) continue
      if (!unbroken(Math.min(row.number, later.number), Math.max(row.number, later.number))) continue
      if (earliest === null || rank < earliest.rank) earliest = { row: later, rank }
    }
    if (earliest === null) return
    out.push({
      id: 'order_of_mention',
      kind: 'warn',
      key: warningKey('order_of_mention', row.id, earliest.row.label),
      wordKey: 'annexure_rules.warn.order_of_mention',
      params: { label: row.label, other: earliest.row.label },
      annexureId: row.id,
    })
  })
  return out
}

export const annexureNumberWarnings: AnnexureNumberWarningsFn = (m, template, format) => {
  const { labelPattern, style } = template.annexures
  const labelOf = annexureLabelMaker(labelPattern, format, style)
  const numbers = annexureLabelNumbers(labelOf)
  // A damaged draft holds no list, or something that is not a list: there is nothing to warn about, and nothing throws.
  // The places are read only when a list is there at all, because the reader of the places reads the list itself.
  const list = Array.isArray(m.annexures) ? m.annexures : []
  const rows = list.map((annexure) => readRow(numbers, annexure))
  // The place reader prints the index of the list, so it is handed only the rows that are objects at all.
  const listed = list.filter((annexure): annexure is (typeof list)[number] =>
    annexure !== null && typeof annexure === 'object')
  const order = rows.length === 0 ? [] : orderOfMentionOf(rows,
    firstMentionRanks({ ...m, annexures: listed }, labelOf, numbers))
  return [...duplicatesOf(rows), ...skippedOf(rows, labelOf), ...order]
}
