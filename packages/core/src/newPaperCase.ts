// F1: the link from a new paper back to the case it came from. The two optional fields are kept out of types.ts
// so that an older build reads the same record unchanged: its meta validator accepts unknown fields.
import type { DraftMeta } from './types'

declare module './types' {
  export interface DraftMeta {
    /** The id of the case the paper belongs to: the first draft of the chain. Absent on older drafts. */
    caseId?: string
    /** The id of the draft this paper was started from. Absent on older drafts. */
    sourceDraftId?: string
  }
}

/** The case a draft belongs to: its own caseId, or its own id when it is the first draft of the case. */
export const caseOf = (meta: Pick<DraftMeta, 'id' | 'caseId'>): string => meta.caseId ?? meta.id
