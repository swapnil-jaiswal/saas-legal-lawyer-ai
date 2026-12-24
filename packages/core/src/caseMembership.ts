// C1: which papers make a case. Pure. Contract: caseTypes.ts, decisions 1 and 2.
// The root of a paper is rootOfPaper: caseOf from './newPaperCase', and for the copy kept of a deleted paper the root of
// that paper, whose place it takes.
import type { CaseItemLink, CaseMatter, CasePaperState, EntryContent, PaperRecord } from './caseTypes'
import { CONFLICT_COPY_SUFFIX, isConflictCopyOf } from './conflictCopies'
import { withoutGuardMarks } from './hiddenWords'
import { readCaseLink } from './newPaperCase'

const ENTRY_KINDS: readonly string[] = ['fact', 'date', 'order']
const FLAG_CHOICES: readonly string[] = ['use_new', 'keep', 'add_new', 'take_out']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value !== ''

const isEntryContent = (value: unknown): value is EntryContent =>
  isRecord(value) && typeof value.kind === 'string' && ENTRY_KINDS.includes(value.kind)

const isLink = (value: unknown): value is CaseItemLink => {
  if (!isRecord(value)) return false
  if (typeof value.itemKind !== 'string' || !ENTRY_KINDS.includes(value.itemKind)) return false
  if (!isNonEmptyString(value.itemId) || !isNonEmptyString(value.entryId) || !isNonEmptyString(value.versionId)) return false
  if (!isEntryContent(value.words)) return false
  if (value.direction !== 'taken' && value.direction !== 'given') return false
  if (!isNonEmptyString(value.at)) return false
  if (value.decision !== null) {
    if (!isRecord(value.decision)) return false
    if (!isNonEmptyString(value.decision.versionId)) return false
    if (typeof value.decision.choice !== 'string' || !FLAG_CHOICES.includes(value.decision.choice)) return false
    if (!isNonEmptyString(value.decision.at)) return false
  }
  if (value.declined !== null && !isEntryContent(value.declined)) return false
  return true
}

/** body.caseRegister when it can be read, else null. A damaged link is left out of `links`. Never throws. */
export const paperStateOf = (body: Record<string, unknown>): CasePaperState | null => {
  try {
    if (!isRecord(body)) return null
    const value = body.caseRegister
    if (!isRecord(value)) return null
    if (value.version !== 1) return null
    if (value.state !== 'in' && value.state !== 'taken_out') return null
    const links = Array.isArray(value.links) ? value.links.filter(isLink) : []
    return { version: 1, state: value.state, links }
  } catch {
    return null
  }
}

/** True for a paper that stands in a case now: it holds a link or the state 'in', and was not taken out. */
export const standsInCase = (body: Record<string, unknown>): boolean => {
  const state = paperStateOf(body)?.state
  return state === 'in' || (state !== 'taken_out' && isRecord(body) && isRecord(body.caseLink))
}

/** The body with this state under caseRegister; every other key is the same value. */
export const withPaperState = (matter: CaseMatter, state: CasePaperState): CaseMatter =>
  ({ ...(matter as Record<string, unknown>), caseRegister: state }) as unknown as CaseMatter

/** The draft a conflict copy came from, by the id it stores, or undefined. */
const storedOriginal = (record: PaperRecord, all: readonly PaperRecord[]): PaperRecord | undefined => {
  const stored = (record.meta as { conflictOf?: unknown }).conflictOf
  return isNonEmptyString(stored) && stored !== record.meta.id ? all.find((one) => one.meta.id === stored) : undefined
}

// A copy of a copy is followed this far, so records that name each other never loop.
const MAX_STEPS = 20

/** The deleted paper whose place this copy took, or undefined. A deleted draft stays in the store with its words. */
const replacedBy = (record: PaperRecord, all: readonly PaperRecord[]): PaperRecord | undefined => {
  const original = storedOriginal(record, all)
  return original?.meta.deleted === true ? original : undefined
}

/** A conflict copy, new or old (conflictCopies.ts), is no paper of a case while the draft it came from is there. Once
 *  that draft is deleted, the copy takes its place. */
const isCopy = (record: PaperRecord, all: readonly PaperRecord[], steps = MAX_STEPS): boolean => {
  const stored = (record.meta as { conflictOf?: unknown }).conflictOf
  if (isNonEmptyString(stored)) {
    const original = replacedBy(record, all)
    return original === undefined || steps === 0 || isCopy(original, all, steps - 1)
  }
  if (!record.meta.title.endsWith(CONFLICT_COPY_SUFFIX)) return false
  const base = record.meta.title.slice(0, -CONFLICT_COPY_SUFFIX.length)
  for (const draft of all) {
    if (draft.meta.id === record.meta.id || draft.meta.deleted === true) continue
    if (draft.meta.title !== base) continue
    if (isConflictCopyOf({ id: draft.meta.id, title: draft.meta.title }, record, all)) return true
  }
  return false
}

const linkOf = (record: PaperRecord) => readCaseLink((record.body as Record<string, unknown> | null)?.caseLink)

/** The id a paper's case goes by: the root of its link, else the paper's own id. A copy that took the place of a deleted
 *  paper goes by that paper's root, and so do the papers made from the copy. */
export const rootOfPaper = (record: PaperRecord, all: readonly PaperRecord[], steps = MAX_STEPS): string => {
  const link = linkOf(record)
  const next = link === null ? replacedBy(record, all) : all.find((one) => one.meta.id === link.root)
  const own = link?.root ?? record.meta.id
  if (next === undefined || steps === 0) return own
  if (link !== null && (linkOf(next) !== null || replacedBy(next, all) === undefined)) return own
  return rootOfPaper(next, all, steps - 1)
}

/** Whether the paper stands in a case by its own words, or by those of the deleted paper whose place it took. */
const standing = (record: PaperRecord, all: readonly PaperRecord[], steps = MAX_STEPS): 'in' | 'taken_out' | null => {
  const state = paperStateOf(record.body as Record<string, unknown>)?.state
  if (state !== undefined) return state
  if (linkOf(record) !== null) return 'in'
  const before = replacedBy(record, all)
  return before === undefined || steps === 0 ? null : standing(before, all, steps - 1)
}

/** The case of a paper, or null for a deleted draft, a conflict copy (conflictCopies.ts) and a paper taken out. A
 *  standalone draft answers its own id. */
export const caseIdOfPaper = (record: PaperRecord, all: readonly PaperRecord[]): string | null => {
  if (record.meta.deleted === true) return null
  if (isCopy(record, all)) return null
  if (standing(record, all) === 'taken_out') return null
  return rootOfPaper(record, all)
}

/** The live papers of a case, in the order given. */
export const papersOfCase = (caseId: string, all: readonly PaperRecord[]): PaperRecord[] =>
  all.filter((record) => caseIdOfPaper(record, all) === caseId)

export type JoinRefusal = 'in_a_case' | 'has_papers' | 'conflict_copy' | 'deleted'
/** null: the draft may join. in_a_case: it holds state 'in' or a caseLink not taken out. has_papers: others root in it. */
export const joinRefusal = (record: PaperRecord, all: readonly PaperRecord[]): JoinRefusal | null => {
  if (record.meta.deleted === true) return 'deleted'
  if (isCopy(record, all)) return 'conflict_copy'
  if (standing(record, all) === 'in') return 'in_a_case'
  const root = linkOf(record) === null ? rootOfPaper(record, all) : record.meta.id
  // Two copies of one deleted paper make no case by themselves: the other paper has to stand in it by its own words.
  const rooted = all.some((other) =>
    other.meta.id !== record.meta.id && standing(other, all) === 'in' && caseIdOfPaper(other, all) === root)
  if (rooted) return 'has_papers'
  return null
}

/** The case of the draft a conflict copy came from, while that draft is there: the copy itself is in no case, but it
 *  holds words of one. Null for a paper that is no copy, and for the copy of a paper that stands alone. */
export const caseOfCopy = (record: PaperRecord, all: readonly PaperRecord[], steps = MAX_STEPS): string | null => {
  if (!isCopy(record, all) || steps === 0) return null
  const stored = (record.meta as { conflictOf?: unknown }).conflictOf
  const original = storedOriginal(record, all) ?? (isNonEmptyString(stored) ? undefined
    : all.find((one) => one.meta.deleted !== true && isConflictCopyOf({ id: one.meta.id, title: one.meta.title }, record, all)))
  if (original === undefined) {
    // The draft is not in the store at all. Papers that were made from it still tell its case.
    return isNonEmptyString(stored) && all.some((one) => standing(one, all) === 'in' && caseIdOfPaper(one, all) === stored)
      ? stored : null
  }
  const there = original.meta.deleted === true ? { ...original, meta: { ...original.meta, deleted: false } } : original
  if (isCopy(there, all)) return caseOfCopy(there, all, steps - 1)
  const refusal = joinRefusal(there, all)
  return refusal === 'in_a_case' || refusal === 'has_papers' ? caseIdOfPaper(there, all) : null
}

/** Links a paper. caseId equal to draftId: the first paper, no caseLink written. Otherwise caseLink is
 *  { root: caseId, sourceDraftId: caseId }, except that a caseLink already naming this root is kept as it is. */
export const linkPaper = (matter: CaseMatter, draftId: string, caseId: string): CaseMatter => {
  const existing = paperStateOf(matter as Record<string, unknown>)
  const links = existing === null ? [] : existing.links
  const state: CasePaperState = { version: 1, state: 'in', links }
  if (caseId === draftId) {
    const { caseLink: _unused, ...rest } = matter as CaseMatter & { caseLink?: unknown }
    return withPaperState(rest as CaseMatter, state)
  }
  const current = readCaseLink((matter as Record<string, unknown>).caseLink)
  if (current !== null && current.root === caseId) return withPaperState(matter, state)
  return withPaperState({ ...matter, caseLink: { root: caseId, sourceDraftId: caseId } }, state)
}

/** Sets state 'taken_out' and keeps caseLink and every item link. */
export const takeOutPaper = (matter: CaseMatter): CaseMatter => {
  const state = paperStateOf(matter as Record<string, unknown>) ?? { version: 1, state: 'in', links: [] }
  const parties = (matter as { parties?: unknown }).parties
  const plain = (Array.isArray(parties) ? { ...matter, parties: withoutGuardMarks(parties) } : matter) as CaseMatter
  return withPaperState(plain, { ...state, state: 'taken_out' })
}

export const undoTakeOut = (matter: CaseMatter): CaseMatter => {
  const state = paperStateOf(matter as Record<string, unknown>)
  if (state === null) return matter
  return withPaperState(matter, { ...state, state: 'in' })
}

/** "Delete this case": the body without caseRegister and without caseLink. */
export const withoutCase = (matter: CaseMatter): CaseMatter => {
  const { caseRegister: _state, caseLink: _link, ...rest } = matter as CaseMatter & Record<string, unknown>
  const parties = (rest as { parties?: unknown }).parties
  return (Array.isArray(parties) ? { ...rest, parties: withoutGuardMarks(parties) } : rest) as CaseMatter
}
