// F1: the tick list and the starting body of a paper made from another draft. Contract and decisions: newPaperTypes.ts.
//
// carryOffers: one row for each of CARRY_KEYS, then OFFER_KEYS, then hidden_words, always in that order. parties counts
// the real parties, facts and chronology count confirmed entries only. court is court or bench, advocate is
// advocateName or advocateEnrolment, impugned_order is any filled field of the order. Blank text counts as nothing.
// ticked is `available` on a CARRY row and false on an OFFER row; hidden_words is always ticked and locked.
//
// buildPaperFromCase: emptyMatter() plus what newPaperFields, newPaperFacts and newPaperParties give. A row ticked in
// picks that holds nothing brings nothing. parseMatterBody reads the result back unchanged.
import type { BuildPaperFromCaseFn, CarryOffersFn } from './newPaperTypes'

export const carryOffers: CarryOffersFn = () => { throw new Error('not built yet') }
export const buildPaperFromCase: BuildPaperFromCaseFn = () => { throw new Error('not built yet') }
