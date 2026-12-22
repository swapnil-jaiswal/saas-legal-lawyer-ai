// P2-5 GATE. Contract: ../contractReferencePapers.ts. The switch is read first, so a case with it off never looks at the papers.
import { draftBlocks } from '@arzi/core/referencePapers/paperCoverage'
import { paperEntriesOf } from '@arzi/core/referencePapers/paperStore'
import type { PapersGate } from '../contractReferencePapers'

export const papersGate: PapersGate = ({ enabled, stored, loaded, reading }) => {
  if (!enabled) return []
  try {
    return draftBlocks({ entries: paperEntriesOf({ referencePapers: stored }), loaded, reading })
  } catch {
    // Held, not passed over: drafting waits until the advocate removes the entry, as for any damaged one.
    return [{ kind: 'held', key: 'held-0', name: null, reason: 'damaged' }]
  }
}
