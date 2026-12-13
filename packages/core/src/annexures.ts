// P4-CORE-ANNEX: check the annexures before download, and the one rule that labels them.
// Pure TypeScript: no I/O, no clock, no ids. Every label is built from the template by the label maker the caller
// passes in, so no court's naming is written here.
import type * as E from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type * as M from './matter'
import type { CheckAnnexuresFn } from './signatures45'
import { revisionInForce } from './sections'

// The one placeholder a label pattern may hold.
const SLOT = '{n}'

// How many labels we build to look for in the text. A draft never refers to more annexures than this, and the bound
// is a scan limit, not a court-format value: every label itself still comes from the template and the formatter.
const LABEL_SCAN_TO = 500

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// A pattern such as "<word> <word> {n}" becomes a matcher over the labels the formatter builds. Longest labels come
// first and each must sit on a word boundary, so label 1 is never read out of label 11.
const referenceMatcher = (labelOf: (n: number) => string): RegExp | null => {
  const labels: string[] = []
  for (let n = 1; n <= LABEL_SCAN_TO; n += 1) {
    const label = labelOf(n)
    if (label.length > 0 && !labels.includes(label)) labels.push(label)
  }
  if (labels.length === 0) return null
  labels.sort((a, b) => b.length - a.length)
  return new RegExp(`(?<![\\w])(${labels.map(escapeRegex).join('|')})(?![\\w])`, 'g')
}

// A place in a text in force that names an annexure. One paragraph counts once per label.
export interface AnnexureReference { label: string; sectionId: M.SectionId; paragraphId: string }

// The labels the template builds, numbered from 1 to the scan limit. The caller owns the template and the formatter,
// so this file still names no court.
export const annexureLabelMaker = <S>(pattern: string, format: (n: number, style: S) => string,
  style: S): ((n: number) => string) => (n: number) => pattern.split(SLOT).join(format(n, style))

// The scan every caller shares: the labels referred to by the current revision of each section, in text order.
export const annexureReferences = (sections: M.MatterBodyV1['sections'],
  labelOf: (n: number) => string): AnnexureReference[] => {
  const matcher = referenceMatcher(labelOf)
  const references: AnnexureReference[] = []
  if (!matcher) return references
  for (const section of Object.values(sections)) {
    if (!section) continue
    const current = revisionInForce(section)
    if (!current) continue
    for (const paragraph of current.paragraphs) {
      const seen = new Set<string>()
      for (const match of paragraph.text.matchAll(matcher)) {
        const label = match[1]
        if (label === undefined || seen.has(label)) continue
        seen.add(label)
        references.push({ label, sectionId: section.sectionId, paragraphId: paragraph.id })
      }
    }
  }
  return references
}

// What the list needs to know after the rule has run: the labels in force, the places that refer to a label, whether
// the labels differ from the list order, and the number a new annexure must take.
export interface AnnexureNumbering {
  annexures: M.Annexure[]
  references: readonly AnnexureReference[]
  referencedLabels: readonly string[]
  labelsInForce: boolean
  differs: boolean
  nextNumber: number
}

// The numbers the template's labels carry, so a stored label can be read back as the number it was written with.
const numbersByLabel = (labelOf: (n: number) => string): Map<string, number> => {
  const numbers = new Map<string, number>()
  for (let n = 1; n <= LABEL_SCAN_TO; n += 1) {
    const label = labelOf(n)
    if (label.length > 0 && !numbers.has(label)) numbers.set(label, n)
  }
  return numbers
}

// The one rule every caller uses.
// While no text refers to a label, the list is numbered in its order, as it always was. As soon as a text refers to
// any label, a label that exists stays with its annexure: a move changes the order of the list and of the index, never
// a number, and removing one leaves a gap. A new annexure takes the next number that was never used in the list or in
// a text, so a number a sentence already names is never handed to a different document.
export const numberAnnexures = (annexures: readonly M.Annexure[], references: readonly AnnexureReference[],
  labelOf: (n: number) => string): AnnexureNumbering => {
  const referencedLabels: string[] = []
  for (const reference of references) if (!referencedLabels.includes(reference.label)) referencedLabels.push(reference.label)
  const labelsInForce = referencedLabels.length > 0

  if (!labelsInForce) {
    return {
      annexures: annexures.map((annexure, index) => ({ ...annexure, label: labelOf(index + 1) })),
      references, referencedLabels, labelsInForce: false, differs: false, nextNumber: annexures.length + 1,
    }
  }

  const numbers = numbersByLabel(labelOf)
  let highest = 0
  const note = (label: string): void => {
    const n = numbers.get(label)
    if (n !== undefined && n > highest) highest = n
  }
  // A number a sentence names is used even when no row carries it yet.
  for (const label of referencedLabels) note(label)

  const keep: boolean[] = []
  const taken = new Set<string>()
  for (const annexure of annexures) {
    const label = annexure.label
    const known = label !== '' && !taken.has(label)
    if (known) {
      taken.add(label)
      note(label)
    }
    keep.push(known)
  }

  const resolved = annexures.map((annexure, index) => {
    if (keep[index] === true) return { ...annexure, label: annexure.label }
    highest += 1
    return { ...annexure, label: labelOf(highest) }
  })

  return {
    annexures: resolved, references, referencedLabels, labelsInForce: true,
    differs: resolved.some((annexure, index) => annexure.label !== labelOf(index + 1)),
    nextNumber: highest + 1,
  }
}

// The list as the screen shows it and the file prints it. Stored labels are shown as they are, also when the last text
// that referred to them is gone: they change only when the list itself is changed. Only a list with a missing or a
// repeated label is completed here.
export const annexuresToRead = (annexures: M.Annexure[], references: readonly AnnexureReference[],
  labelOf: (n: number) => string): M.Annexure[] => {
  const labels = new Set(annexures.map((annexure) => annexure.label))
  return labels.size === annexures.length && !labels.has('') ? annexures
    : numberAnnexures(annexures, references, labelOf).annexures
}

// The advocate's second press: number the list in this order again. Every number whose annexure changes is named, so
// the caller can point at the sentences that must be corrected.
export interface AnnexureRenumbering {
  annexures: M.Annexure[]
  changed: readonly { label: string; wasId: string | null; nowId: string | null }[]
}

export const renumberInOrder = (annexures: readonly M.Annexure[],
  labelOf: (n: number) => string): AnnexureRenumbering => {
  const ownerBefore = new Map<string, string>()
  for (const annexure of annexures) if (annexure.label !== '' && !ownerBefore.has(annexure.label)) ownerBefore.set(annexure.label, annexure.id)
  const resolved = annexures.map((annexure, index) => ({ ...annexure, label: labelOf(index + 1) }))
  const ownerAfter = new Map<string, string>()
  for (const annexure of resolved) if (!ownerAfter.has(annexure.label)) ownerAfter.set(annexure.label, annexure.id)

  const numbers = numbersByLabel(labelOf)
  const labels = [...new Set([...ownerBefore.keys(), ...ownerAfter.keys()])]
  const rank = (label: string): number => numbers.get(label) ?? Number.MAX_SAFE_INTEGER
  labels.sort((a, b) => rank(a) - rank(b))
  const changed: { label: string; wasId: string | null; nowId: string | null }[] = []
  for (const label of labels) {
    const wasId = ownerBefore.get(label) ?? null
    const nowId = ownerAfter.get(label) ?? null
    if (wasId !== nowId) changed.push({ label, wasId, nowId })
  }
  return { annexures: resolved, changed }
}

const queryFor = (status: E.AnnexureStatus, label: string): string | null => {
  switch (status) {
    case 'attached':
      return null
    case 'not_attached':
      return `${label} is on the list, but no copy is attached. Attach a copy before the draft is downloaded.`
    case 'scanned_not_read':
      return `${label} is attached as a scanned file, so its text could not be read. Check the page it belongs to by hand.`
    case 'referenced_not_listed':
      return `The text refers to ${label}, which is not on the annexure list. Add it to the list with its copy, or take the reference out of the text.`
    case 'listed_not_referenced':
      return `${label} is on the annexure list, but no section refers to it. Refer to it in the text, or take it off the list.`
  }
}

export const checkAnnexures: CheckAnnexuresFn = (m: M.MatterBodyV1, t: CourtTemplateV1, format) => {
  const { labelPattern, style } = t.annexures
  const labelOf = annexureLabelMaker(labelPattern, format, style)

  // Labels referred to by the current revision of each section, in the order they first appear.
  const references = new Map<string, E.AnnexureReportItem['referencedIn']>()
  for (const reference of annexureReferences(m.sections, labelOf)) {
    const found = references.get(reference.label)
    const where = { sectionId: reference.sectionId, paragraphId: reference.paragraphId }
    if (found) found.push(where)
    else references.set(reference.label, [where])
  }

  const listedByLabel = new Map<string, M.Annexure>()
  for (const annexure of m.annexures) if (!listedByLabel.has(annexure.label)) listedByLabel.set(annexure.label, annexure)

  const items: E.AnnexureReportItem[] = []
  for (const annexure of m.annexures) {
    if (listedByLabel.get(annexure.label) !== annexure) continue
    const referencedIn = references.get(annexure.label) ?? []
    const status: E.AnnexureStatus = !annexure.attached
      ? 'not_attached'
      : annexure.scanned
        ? 'scanned_not_read'
        : referencedIn.length === 0
          ? 'listed_not_referenced'
          : 'attached'
    items.push({ annexureId: annexure.id, label: annexure.label, status, referencedIn: [...referencedIn], query: queryFor(status, annexure.label) })
  }
  for (const [label, referencedIn] of references) {
    if (listedByLabel.has(label)) continue
    items.push({ annexureId: null, label, status: 'referenced_not_listed', referencedIn: [...referencedIn],
      query: queryFor('referenced_not_listed', label) })
  }

  return { items, complete: items.every((i) => i.status === 'attached') }
}
