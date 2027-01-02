// The separate, very simple counter of a part's character data. It knows nothing of elements, so the reader does not
// check itself. Piece 1 builds it. See types.ts for the contract.
import type { RawTextCount } from './types'

export const rawTextCount: RawTextCount = () => {
  throw new Error('not built yet')
}
