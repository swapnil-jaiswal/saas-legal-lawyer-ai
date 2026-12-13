// Piece PG1-CORE-PAGES: reading, checking and laying page values over the court template. Pure: no I/O, no clock.
// Contract and decisions: pageFormat.ts. Stubs until the piece is built.
import type { ApplyPageValuesFn, CheckPageValuesFn, ParsePageValuesFn, StandardPageValuesFn } from './pageFormat'

export const parsePageValues: ParsePageValuesFn = () => {
  throw new Error('not built yet')
}

export const checkPageValues: CheckPageValuesFn = () => {
  throw new Error('not built yet')
}

export const applyPageValues: ApplyPageValuesFn = () => {
  throw new Error('not built yet')
}

export const standardPageValues: StandardPageValuesFn = () => {
  throw new Error('not built yet')
}
