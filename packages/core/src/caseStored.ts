// C2c-2/C2d-2: the shape a stored or uploaded case record has. Contract: caseTypes.ts.
import type { CaseRecord } from './caseTypes'

// A record kept in the browser store or sent to Drive holds what JSON can hold: no key or list item is left as
// undefined, so the record deep-equals its own JSON round trip. A sound record comes out byte for byte the same.
// A paper's purpose is a stamp or the contract's null; a missing key is that null, never a paper without the key.
export const asStored = (record: CaseRecord): CaseRecord => {
  const stored = JSON.parse(JSON.stringify(record)) as CaseRecord
  return { ...stored, papers: stored.papers.map((paper) => ({ ...paper, purpose: paper.purpose ?? null })) }
}
