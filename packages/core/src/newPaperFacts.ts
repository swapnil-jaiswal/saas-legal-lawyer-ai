// F1: the confirmed facts and rows of dates of a paper made from another draft. Contract and decisions:
// newPaperTypes.ts.
//
// - Only status 'confirmed' comes along, in the order of the source: a proposed fact or row never does.
// - A fact keeps id, text, source, status, quote and createdAt.
// - A row keeps id, date, dateText, event, quote, status and proposedBy (absent when absent). annexureId is always null.
//   factIds holds only the ids of facts that come along in the same call, so it is empty when facts are not ticked.
import type { CarryFactsFn } from './newPaperTypes'

export const carryFacts: CarryFactsFn = () => { throw new Error('not built yet') }
