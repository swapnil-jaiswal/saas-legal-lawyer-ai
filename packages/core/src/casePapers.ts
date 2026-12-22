// C7: the paper list of a case. Pure. Contract: caseTypes.ts.
import type { CaseMatter, CasePaper, CaseRecord, CaseStamp, Change, FiledMark, PaperRecord, Stamped } from './caseTypes'
import { caseIdOfPaper, paperStateOf } from './caseMembership'
import { changesInForce } from './caseState'
import { flagsOf } from './caseFlags'
import { isConflictCopyOf } from './conflictCopies'
import type { DraftStatus } from './types'

export interface PaperRow { draftId: string; title: string; docType: string | null
  state: 'being_drafted' | 'ready' | 'filed' | 'removed' | 'taken_out'
  /** Typed by the advocate, '' until then. relief: the paper's own reliefSought, word for word. */
  purpose: string; relief: string; filed: FiledMark
  /** The conflict copies of this paper, by draft id. */
  copies: string[]
  /** Filed and still holding words the register has since corrected. */
  holdsCorrected: boolean }

const stateOfStatus = (status: DraftStatus): PaperRow['state'] =>
  status === 'ready' ? 'ready' : status === 'filed' ? 'filed' : 'being_drafted'

const textOf = (body: Record<string, unknown>, key: string): string => {
  const value = body[key]
  return typeof value === 'string' ? value : ''
}

// The given time when it is later than the old one, else the millisecond just after the old one. Only the old stamp
// is used, so no clock is read. caseMerge.ts compares the ISO text first, so the new stamp then always sorts later.
const laterThan = (at: string, old: string | undefined): string => {
  if (old === undefined || at > old) return at
  const past = Date.parse(old)
  return Number.isNaN(past) ? at : new Date(past + 1).toISOString()
}

// The title of a paper: kept while it reads the same, else the given one with a stamp that is later than the old one.
const titled = (paper: CasePaper | undefined, title: string, stamp: CaseStamp): Stamped<string> => {
  const current = paper?.title
  if (current !== undefined && current.value === title) return current
  return { value: title, at: laterThan(stamp.at, current?.at), device: stamp.device }
}

// The paper with this draft id replaced in place, or added at the end.
const withPaper = (record: CaseRecord, paper: CasePaper): CaseRecord => {
  const held = record.papers.some((one) => one.draftId === paper.draftId)
  return { ...record, papers: held ? record.papers.map((one) => (one.draftId === paper.draftId ? paper : one)) : [...record.papers, paper] }
}

/** Live papers in the order given, then the rows of record.papers whose draft was removed or taken out. */
export const paperRows = (record: CaseRecord, all: readonly PaperRecord[]): PaperRow[] => {
  const live = all.filter((paper) => caseIdOfPaper(paper, all) === record.id && paper.meta.status !== 'archived')
  const rows: PaperRow[] = live.map((paper) => {
    const body = paper.body
    const copies = all
      .filter((copy) => copy.meta.id !== paper.meta.id && isConflictCopyOf({ id: paper.meta.id, title: paper.meta.title }, copy, all))
      .map((copy) => copy.meta.id)
    const filed = filedMarkOf(record, paper.meta.id)
    return {
      draftId: paper.meta.id,
      title: paper.meta.title,
      docType: typeof body.docTypeId === 'string' ? body.docTypeId : null,
      state: stateOfStatus(paper.meta.status),
      purpose: record.papers.find((one) => one.draftId === paper.meta.id)?.purpose?.value ?? '',
      relief: textOf(body, 'reliefSought'),
      filed,
      copies,
      holdsCorrected: paper.meta.status === 'filed' && flagsOf(body as CaseMatter, record, true).some((flag) => flag.considerCorrection),
    }
  })
  for (const held of record.papers) {
    const draft = all.find((paper) => paper.meta.id === held.draftId)
    const removed = draft === undefined || draft.meta.deleted === true || draft.meta.status === 'archived'
    const takenOut = draft !== undefined && !removed && paperStateOf(draft.body)?.state === 'taken_out'
    if (!removed && !takenOut) continue
    rows.push({
      draftId: held.draftId,
      title: draft?.meta.title ?? held.title.value,
      docType: draft !== undefined && typeof draft.body.docTypeId === 'string' ? draft.body.docTypeId : null,
      state: takenOut ? 'taken_out' : 'removed',
      purpose: held.purpose?.value ?? '',
      relief: draft === undefined ? '' : textOf(draft.body, 'reliefSought'),
      filed: filedMarkOf(record, held.draftId),
      copies: [],
      holdsCorrected: false,
    })
  }
  return rows
}

/** Sets the purpose line of a paper. The title is the given one, kept when it reads the same. Never fills the purpose by code. */
export const setPurpose = (record: CaseRecord, draftId: string, title: string, purpose: string, stamp: CaseStamp): CaseRecord => {
  if (record.deleted) return record
  const paper = record.papers.find((one) => one.draftId === draftId)
  return withPaper(record, {
    draftId,
    title: titled(paper, title, stamp),
    purpose: { value: purpose, at: laterThan(stamp.at, paper?.purpose?.at), device: stamp.device },
    filed: paper?.filed ?? [],
  })
}

/** The mark of a paper: 'changed_after_download' wins when the changes in force disagree. */
export const filedMarkOf = (record: CaseRecord, draftId: string): FiledMark => {
  const paper = record.papers.find((one) => one.draftId === draftId)
  const marks = changesInForce(paper?.filed ?? []).map((change) => change.value)
  if (marks.includes('changed_after_download')) return 'changed_after_download'
  if (marks.includes('as_it_stands')) return 'as_it_stands'
  return 'not_set'
}

/** Sets the mark of a paper as a change that follows every change in force, so the new mark stands alone. */
export const setFiledMark = (record: CaseRecord, draftId: string, title: string, mark: FiledMark, stamp: CaseStamp): CaseRecord => {
  if (record.deleted) return record
  const paper = record.papers.find((one) => one.draftId === draftId)
  const held = paper?.filed ?? []
  const newest = held.reduce<string | undefined>((most, change) => (most === undefined || change.at > most ? change.at : most), undefined)
  const change: Change<FiledMark> = {
    id: stamp.newId(),
    value: mark,
    after: changesInForce(held).map((one) => one.id),
    at: laterThan(stamp.at, newest),
    device: stamp.device,
  }
  return withPaper(record, { draftId, title: titled(paper, title, stamp), purpose: paper?.purpose ?? null, filed: [...held, change] })
}
