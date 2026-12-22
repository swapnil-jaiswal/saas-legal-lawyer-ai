// C7: the paper list of a case. Pure. Contract: caseTypes.ts.
import type { CaseRecord, CaseStamp, FiledMark, PaperRecord } from './caseTypes'

export interface PaperRow { draftId: string; title: string; docType: string | null
  state: 'being_drafted' | 'ready' | 'filed' | 'removed' | 'taken_out'
  /** Typed by the advocate, '' until then. relief: the paper's own reliefSought, word for word. */
  purpose: string; relief: string; filed: FiledMark
  /** The conflict copies of this paper, by draft id. */
  copies: string[]
  /** Filed and still holding words the register has since corrected. */
  holdsCorrected: boolean }
/** Live papers in the order given, then the rows of record.papers whose draft was removed or taken out. */
export const paperRows = (_record: CaseRecord, _all: readonly PaperRecord[]): PaperRow[] => { throw new Error('not built yet') }
export const setPurpose = (_record: CaseRecord, _draftId: string, _title: string, _purpose: string, _stamp: CaseStamp): CaseRecord => { throw new Error('not built yet') }
/** The mark of a paper: 'changed_after_download' wins when the changes in force disagree. */
export const filedMarkOf = (_record: CaseRecord, _draftId: string): FiledMark => { throw new Error('not built yet') }
export const setFiledMark = (_record: CaseRecord, _draftId: string, _title: string, _mark: FiledMark, _stamp: CaseStamp): CaseRecord => { throw new Error('not built yet') }
