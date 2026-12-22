// F1: the case details, the impugned order and the bare facts of a paper made from another draft. Contract and
// decisions: newPaperTypes.ts.
//
// - caseDetails: court and bench (court), caseNumber (case_number), advocateName and advocateEnrolment (advocate) and
//   nothing else. A blank value is not written, and caseDetails is an absent key when nothing is left in it.
// - impugnedOrder: a new object with text, date, authority and reference, or null.
// - bareFacts: the text as it stands, or ''.
import type { CarryFieldsFn } from './newPaperTypes'

export const carryFields: CarryFieldsFn = () => { throw new Error('not built yet') }
