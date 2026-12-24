// C1: which papers make a case. Pure. Contract: caseTypes.ts, decisions 1 and 2.
// Once F1 is joined, the piece takes the root through caseOf from './newPaperCase' and never repeats its rule.
import type { CaseItemLink, CaseMatter, CasePaperState, EntryContent, PaperRecord } from './caseTypes'
import { CONFLICT_COPY_SUFFIX, isConflictCopyOf } from './conflictCopies'
import { withoutGuardMarks } from './hiddenWords'
import { caseOf, readCaseLink } from './newPaperCase'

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
  return state === 'in' || (state !== 'taken_out' && isRecord(body) && readCaseLink(body.caseLink) !== null)
}

/** The body with this state under caseRegister; every other key is the same value. */
export const withPaperState = (matter: CaseMatter, state: CasePaperState): CaseMatter =>
  ({ ...(matter as Record<string, unknown>), caseRegister: state }) as unknown as CaseMatter

/** A conflict copy, new or old (conflictCopies.ts), is never a paper of a case. */
const isCopy = (record: PaperRecord, all: readonly PaperRecord[]): boolean => {
  const stored = (record.meta as { conflictOf?: unknown }).conflictOf
  if (isNonEmptyString(stored)) return true
  if (!record.meta.title.endsWith(CONFLICT_COPY_SUFFIX)) return false
  const base = record.meta.title.slice(0, -CONFLICT_COPY_SUFFIX.length)
  for (const draft of all) {
    if (draft.meta.id === record.meta.id || draft.meta.deleted === true) continue
    if (draft.meta.title !== base) continue
    if (isConflictCopyOf({ id: draft.meta.id, title: draft.meta.title }, record, all)) return true
  }
  return false
}

/** The case of a paper, or null for a deleted draft, a conflict copy (conflictCopies.ts) and a paper taken out. A
 *  standalone draft answers its own id. */
export const caseIdOfPaper = (record: PaperRecord, all: readonly PaperRecord[]): string | null => {
  if (record.meta.deleted === true) return null
  if (isCopy(record, all)) return null
  const state = paperStateOf(record.body as Record<string, unknown>)
  if (state?.state === 'taken_out') return null
  return caseOf(record)
}

/** The live papers of a case, in the order given. */
export const papersOfCase = (caseId: string, all: readonly PaperRecord[]): PaperRecord[] =>
  all.filter((record) => caseIdOfPaper(record, all) === caseId)

export type JoinRefusal = 'in_a_case' | 'has_papers' | 'conflict_copy' | 'deleted'
/** null: the draft may join. in_a_case: it holds state 'in' or a caseLink not taken out. has_papers: others root in it. */
export const joinRefusal = (record: PaperRecord, all: readonly PaperRecord[]): JoinRefusal | null => {
  if (record.meta.deleted === true) return 'deleted'
  if (isCopy(record, all)) return 'conflict_copy'
  const body = isRecord(record.body) ? record.body : {}
  const state = paperStateOf(body)
  if (state?.state === 'in') return 'in_a_case'
  const link = readCaseLink(body.caseLink)
  if (link !== null && state?.state !== 'taken_out') return 'in_a_case'
  const rooted = all.some((other) =>
    other.meta.id !== record.meta.id && caseIdOfPaper(other, all) === record.meta.id)
  if (rooted) return 'has_papers'
  return null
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
