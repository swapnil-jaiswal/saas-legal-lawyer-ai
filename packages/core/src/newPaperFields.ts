// F1: the case details, the impugned order and the bare facts of a paper made from another draft. Contract and
// decisions: newPaperTypes.ts.
//
// - caseDetails: court and bench (court), caseNumber (case_number), advocateName and advocateEnrolment (advocate) and
//   nothing else. A blank value is not written, and caseDetails is an absent key when nothing is left in it.
// - impugnedOrder: a new object with text, date, authority and reference, or null.
// - bareFacts: the text as it stands, or ''.
import type { CaseDetails, ImpugnedOrder } from './matter'
import type { CarryFieldsFn } from './newPaperTypes'

const filled = (text: string | null | undefined): text is string => typeof text === 'string' && text.trim() !== ''

export const carryFields: CarryFieldsFn = ({ source, picks }) => {
  const keys: (keyof CaseDetails)[] = [
    ...(picks.court ? ['court', 'bench'] as const : []),
    ...(picks.case_number ? ['caseNumber'] as const : []),
    ...(picks.advocate ? ['advocateName', 'advocateEnrolment'] as const : []),
  ]
  const details: CaseDetails = {}
  for (const key of keys) {
    const value = source.caseDetails?.[key]
    if (filled(value)) details[key] = value
  }
  const order = picks.impugned_order ? source.impugnedOrder : null
  const impugnedOrder: ImpugnedOrder | null =
    order !== null && [order.text, order.date, order.authority, order.reference].some(filled)
      ? { text: order.text, date: order.date, authority: order.authority, reference: order.reference }
      : null
  return {
    ...(Object.keys(details).length > 0 ? { caseDetails: details } : {}),
    impugnedOrder,
    bareFacts: picks.bare_facts && filled(source.bareFacts) ? source.bareFacts : '',
  }
}
