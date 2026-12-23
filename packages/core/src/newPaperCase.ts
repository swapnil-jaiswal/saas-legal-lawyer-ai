// F1: the link from a new paper back to the case it came from, kept at the top level of the draft body under
// caseLink: { root, sourceDraftId }. An older build keeps a body key it does not name, so the link survives a save
// by an older build and no meta field is needed.
import type { DraftMeta } from './types'

/** The link of a new paper to its case: root is the first draft of the chain, sourceDraftId the draft it came from. */
export interface CaseLink {
  root: string
  sourceDraftId: string
}

/** Reads a stored caseLink defensively: null unless both fields are non-empty strings. */
export const readCaseLink = (value: unknown): CaseLink | null => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const root = record.root
  const sourceDraftId = record.sourceDraftId
  if (typeof root !== 'string' || root === '' || typeof sourceDraftId !== 'string' || sourceDraftId === '') return null
  return { root, sourceDraftId }
}

/** The case a draft belongs to: the root of its body caseLink when present, else its own id (the first draft). */
export const caseOf = (record: { meta: Pick<DraftMeta, 'id'>; body?: unknown }): string => {
  const body = record.body
  const link = body !== null && typeof body === 'object' && !Array.isArray(body)
    ? readCaseLink((body as Record<string, unknown>).caseLink)
    : null
  return link?.root ?? record.meta.id
}
