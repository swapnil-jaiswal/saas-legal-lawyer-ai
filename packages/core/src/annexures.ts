// P4-CORE-ANNEX: check the annexures before download.
// Pure TypeScript: no I/O, no clock, no ids. Every label is built from template.annexures through the formatter the
// caller passes in, so no court's naming is written here.
import type * as E from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type * as M from './matter'
import type { CheckAnnexuresFn } from './signatures45'

// The one placeholder a label pattern may hold.
const SLOT = '{n}'

// How many labels we build to look for in the text. A draft never refers to more annexures than this, and the bound
// is a scan limit, not a court-format value: every label itself still comes from the template and the formatter.
const LABEL_SCAN_TO = 500

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// A pattern such as "<word> <word> {n}" becomes a matcher over the labels the formatter builds. Longest labels come
// first and each must sit on a word boundary, so label 1 is never read out of label 11.
const referenceMatcher = (pattern: string, labelOf: (n: number) => string): RegExp | null => {
  const labels: string[] = []
  for (let n = 1; n <= LABEL_SCAN_TO; n += 1) {
    const label = labelOf(n)
    if (label.length > 0 && !labels.includes(label)) labels.push(label)
  }
  if (labels.length === 0) return null
  labels.sort((a, b) => b.length - a.length)
  return new RegExp(`(?<![\\w])(${labels.map(escapeRegex).join('|')})(?![\\w])`, 'g')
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
  const labelOf = (n: number): string => labelPattern.split(SLOT).join(format(n, style))
  const matcher = referenceMatcher(labelPattern, labelOf)

  // Labels referred to by the current revision of each section, in the order they first appear.
  const references = new Map<string, E.AnnexureReportItem['referencedIn']>()
  if (matcher) {
    for (const section of Object.values(m.sections)) {
      if (!section) continue
      const current: M.SectionRevision | undefined = section.revisions.find((r) => r.rev === section.currentRev)
      if (!current) continue
      for (const paragraph of current.paragraphs) {
        const seen = new Set<string>()
        for (const match of paragraph.text.matchAll(matcher)) {
          const label = match[1]
          if (label === undefined || seen.has(label)) continue
          seen.add(label)
          const found = references.get(label)
          const where = { sectionId: section.sectionId, paragraphId: paragraph.id }
          if (found) found.push(where)
          else references.set(label, [where])
        }
      }
    }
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
