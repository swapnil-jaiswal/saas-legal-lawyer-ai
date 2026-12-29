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

const linkOf = (record: PaperRecord) => readCaseLink((record.body as Record<string, unknown> | null)?.caseLink)

/** Whether the paper stands in a case by its own words, or by those of the deleted paper whose place it took. */
const standing = (record: PaperRecord, all: readonly PaperRecord[], steps = MAX_STEPS): 'in' | 'taken_out' | null => {
  const state = paperStateOf(record.body as Record<string, unknown>)?.state
  if (state !== undefined) return state
  if (linkOf(record) !== null) return 'in'
  const before = replacedBy(record, all)
  return before === undefined || steps === 0 ? null : standing(before, all, steps - 1)
}

/** The draft of an older copy, which stores no id: the title tells it, while that draft is there. */
const titledOriginal = (record: PaperRecord, all: readonly PaperRecord[]): PaperRecord | undefined => {
  if (!record.meta.title.endsWith(CONFLICT_COPY_SUFFIX)) return undefined
  const base = record.meta.title.slice(0, -CONFLICT_COPY_SUFFIX.length)
  for (const draft of all) {
    if (draft.meta.id === record.meta.id || draft.meta.deleted === true) continue
    if (draft.meta.title !== base) continue
    if (isConflictCopyOf({ id: draft.meta.id, title: draft.meta.title }, record, all)) return draft
  }
  return undefined
}

/** The draft that is still there and that this record is a copy of. 'unknown': it names a draft the store doesn't hold.
 *  null: it is no copy, or every draft before it is deleted and it has taken their place. */
const liveOriginal = (record: PaperRecord, all: readonly PaperRecord[]): PaperRecord | 'unknown' | null => {
  let at = record
  for (let step = 0; step < MAX_STEPS; step += 1) {
    if (!isNonEmptyString((at.meta as { conflictOf?: unknown }).conflictOf)) return titledOriginal(at, all) ?? null
    const original = storedOriginal(at, all)
    if (original === undefined) return 'unknown'
    if (original.meta.deleted !== true) return original
    at = original
  }
  return 'unknown'
}

/** A conflict copy, new or old (conflictCopies.ts), is no paper of a case while the draft it came from is there. Once
 *  that draft is deleted, the copy takes its place. A copy that joined a case its draft is not in is a paper too, when it stores that draft's id. */
const isCopy = (record: PaperRecord, all: readonly PaperRecord[]): boolean => {
  const original = liveOriginal(record, all)
  if (original === null) return false
  if (!isNonEmptyString((record.meta as { conflictOf?: unknown }).conflictOf)) return true
  return original === 'unknown' || standing(record, all) !== 'in' || standing(original, all) === 'in'
}

/** The id the case of this draft goes by. A copy goes by the draft it came from, so the papers made from the copy, its
 *  draft and the copy itself stay in one case, whichever of them is deleted, restored or taken out. */
const caseIdOf = (id: string, all: readonly PaperRecord[]): string => {
  let at = id
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const stored = (all.find((one) => one.meta.id === at)?.meta as { conflictOf?: unknown } | undefined)?.conflictOf
    if (!isNonEmptyString(stored) || stored === at) return at
    at = stored
  }
  return at
}

/** The id a paper's case goes by: the root of its link, else that of the draft it is a copy of, else its own. */
export const rootOfPaper = (record: PaperRecord, all: readonly PaperRecord[], steps = MAX_STEPS): string => {
  const link = linkOf(record)
  if (link !== null) return caseIdOf(link.root, all)
  const original = steps === 0 ? undefined : storedOriginal(record, all)
  return original === undefined ? record.meta.id : rootOfPaper(original, all, steps - 1)
}

/** The case of a paper, or null for a deleted draft, a conflict copy (conflictCopies.ts) and a paper taken out. A
 *  standalone draft answers its own id. */
export const caseIdOfPaper = (record: PaperRecord, all: readonly PaperRecord[]): string | null => {
  if (record.meta.deleted === true) return null
  if (isCopy(record, all)) return null
  if (standing(record, all) === 'taken_out') return null
  return rootOfPaper(record, all)
}

/** The id of the case a paper was taken out of, or null when it is not taken out. The link stays in the taken-out
 *  state, so the paper still names the case it may be put back into. */
export const takenOutCaseOf = (record: PaperRecord, all: readonly PaperRecord[]): string | null => {
  if (record.meta.deleted === true) return null
  if (isCopy(record, all)) return null
  return standing(record, all) === 'taken_out' ? rootOfPaper(record, all) : null
}

/** The papers with the drafts their copies came from and the drafts their links name, in the order of all: without them
 *  nobody can say what a copy is, or which case the papers made from it are in. */
export const withOriginals = (papers: readonly PaperRecord[], all: readonly PaperRecord[]): PaperRecord[] => {
  const ids = new Set(papers.map((one) => one.meta.id))
  const wait = [...papers]
  for (let one = wait.pop(); one !== undefined; one = wait.pop()) {
    const link = linkOf(one)
    const named = link === null ? undefined : all.find((other) => other.meta.id === link.root)
    for (const next of [storedOriginal(one, all) ?? titledOriginal(one, all), named]) {
      if (next === undefined || ids.has(next.meta.id)) continue
      ids.add(next.meta.id)
      wait.push(next)
    }
  }
  return all.filter((one) => ids.has(one.meta.id))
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
  if (steps === 0 || !isCopy(record, all)) return null
  const original = liveOriginal(record, all)
  if (original === null) return null
  if (original === 'unknown') {
    // Papers that were made from a draft the store doesn't hold still tell its case.
    const root = caseIdOf(record.meta.id, all)
    return all.some((one) => standing(one, all) === 'in' && caseIdOfPaper(one, all) === root) ? root : null
  }
  // The copy of a copy holds the words of the first draft just the same.
  if (isCopy(original, all)) return caseOfCopy(original, all, steps - 1)
  const refusal = joinRefusal(original, all)
  return refusal === 'in_a_case' || refusal === 'has_papers' ? caseIdOfPaper(original, all) : null
}

/** True when somebody has put this paper's case together: the paper, a draft it is a copy of, or another paper of the
 *  same case holds the state 'in'. False when papers were only made from it: those name it as their root also when
 *  nobody has started a case. */
export const saysInCase = (record: PaperRecord, all: readonly PaperRecord[]): boolean => {
  let at: PaperRecord = record
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const own = standing(at, all)
    if (own !== null) return own === 'in'
    const original = liveOriginal(at, all)
    if (original === null || original === 'unknown') break
    at = original
  }
  const root = rootOfPaper(at, all)
  return all.some((one) => paperStateOf(one.body as Record<string, unknown>)?.state === 'in' && rootOfPaper(one, all) === root)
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
