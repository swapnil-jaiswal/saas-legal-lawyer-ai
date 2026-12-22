// F1: the confirmed facts and rows of dates of a paper made from another draft. Contract and decisions:
// newPaperTypes.ts.
//
// - Only status 'confirmed' comes along, in the order of the source: a proposed fact or row never does.
// - A fact keeps id, text, source, status, quote and createdAt.
// - A row keeps id, date, dateText, event, quote, status and proposedBy (absent when absent). annexureId is always null.
//   factIds holds only the ids of facts that come along in the same call, so it is empty when facts are not ticked.
import type { ChronologyEntry, Fact } from './matter'
import type { CarryFactsFn } from './newPaperTypes'

const factOf = ({ id, text, source, status, quote, createdAt }: Fact): Fact =>
  ({ id, text, source, status, quote, createdAt })

export const carryFacts: CarryFactsFn = ({ source, picks }) => {
  const facts = picks.facts ? source.facts.filter((one) => one.status === 'confirmed').map(factOf) : []
  const carried = new Set(facts.map((one) => one.id))
  const rows = picks.chronology ? source.chronology.filter((one) => one.status === 'confirmed') : []
  const chronology = rows.map((one): ChronologyEntry => ({ id: one.id, date: one.date, dateText: one.dateText,
    event: one.event, factIds: one.factIds.filter((id) => carried.has(id)), annexureId: null, quote: one.quote,
    status: one.status, ...(one.proposedBy !== undefined ? { proposedBy: one.proposedBy } : {}) }))
  return { facts, chronology }
}
