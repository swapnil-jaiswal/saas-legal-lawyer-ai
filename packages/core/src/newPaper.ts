// F1: the tick list and the starting body of a paper made from another draft. Contract and decisions: newPaperTypes.ts.
//
// carryOffers: one row for each of CARRY_KEYS, then OFFER_KEYS, then hidden_words, always in that order. parties counts
// the real parties, facts and chronology count confirmed entries only. court is court or bench, advocate is
// advocateName or advocateEnrolment, impugned_order is any filled field of the order. Blank text counts as nothing.
// ticked is `available` on a CARRY row and false on an OFFER row; hidden_words is always ticked and locked.
//
// buildPaperFromCase: emptyMatter() plus what newPaperFields, newPaperFacts and newPaperParties give. A row ticked in
// picks that holds nothing brings nothing. parseMatterBody reads the result back unchanged.
import { paperStateOf } from './caseMembership'
import { hiddenWordsOf, realParties } from './hiddenWords'
import { isSampleMatter } from './sampleCase'
import { emptyMatter } from './matterOps'
import { readCaseLink } from './newPaperCase'
import { carryFacts } from './newPaperFacts'
import { carryFields } from './newPaperFields'
import { carryParties } from './newPaperParties'
import { CARRY_KEYS, OFFER_KEYS } from './newPaperTypes'
import type { MatterBodyV1 } from './matter'
import type { BuildPaperFromCaseFn, CarryKey, CarryOffer, CarryOffersFn } from './newPaperTypes'

export const carryOffers: CarryOffersFn = (source) => {
  // Counted from what the builders would bring with everything ticked, so a row and its body cannot disagree.
  const { caseDetails, impugnedOrder, bareFacts } = carryFields({ source,
    picks: { court: true, case_number: true, advocate: true, impugned_order: true, bare_facts: true } })
  const { facts, chronology } = carryFacts({ source, picks: { facts: true, chronology: true } })
  const one = (held: boolean): number => (held ? 1 : 0)
  const counts: Record<CarryKey, number> = {
    parties: realParties(source.parties).length,
    court: one(caseDetails?.court !== undefined || caseDetails?.bench !== undefined),
    case_number: one(caseDetails?.caseNumber !== undefined),
    advocate: one(caseDetails?.advocateName !== undefined || caseDetails?.advocateEnrolment !== undefined),
    facts: facts.length,
    chronology: chronology.length,
    impugned_order: one(impugnedOrder !== null),
    bare_facts: one(bareFacts !== ''),
  }
  const row = (key: CarryKey, ticked: boolean): CarryOffer =>
    ({ key, available: counts[key] > 0, ticked: ticked && counts[key] > 0, locked: false, count: counts[key] })
  const hidden = hiddenWordsOf(source.parties).length
  // Facts and the list of dates were confirmed in the earlier paper and come along already confirmed, so they are
  // ticked at the start like the rest of the case; the other offers still start unticked.
  const startsTicked = new Set<CarryKey>(['facts', 'chronology']);
  return [...CARRY_KEYS.map((key) => row(key, true)), ...OFFER_KEYS.map((key) => row(key, startsTicked.has(key))),
    { key: 'hidden_words', available: hidden > 0, ticked: true, locked: true, count: hidden }]
}

export const buildPaperFromCase: BuildPaperFromCaseFn = ({ source, sourceId, picks, roles, sourceTitle }) => {
  const fields = carryFields({ source, picks })
  const { facts, chronology } = carryFacts({ source, picks })
  // Every text the new paper takes from the old one, for decision 3. The source title counts because the app copies
  // it into the new draft's title.
  const carriedTexts = [
    ...(sourceTitle === undefined ? [] : [sourceTitle]),
    ...Object.values(fields.caseDetails ?? {}),
    ...Object.values(fields.impugnedOrder ?? {}),
    fields.bareFacts,
    ...facts.flatMap((one) => [one.text, one.quote]),
    ...chronology.flatMap((one) => [one.date, one.dateText, one.event, one.quote]),
    ...hiddenWordsOf(source.parties).flatMap((one) => [one.description, one.age, one.parentage, one.address]),
  ].filter((text): text is string => typeof text === 'string' && text !== '')
  const parties = carryParties({ parties: source.parties, ticked: picks.parties, roles, carriedTexts })
  // The case link is set explicitly in this one place: it is not on the carry lists, and a new paper keeps the root
  // of the source's link, else the source draft's own id, and always names the direct source as sourceDraftId.
  // A source taken out of its case brings no link: the old root, which may be the source itself, would put the new
  // paper into the case the source was taken out of.
  const takenOut = paperStateOf(source as unknown as Record<string, unknown>)?.state === 'taken_out'
  const link = readCaseLink((source as unknown as Record<string, unknown>).caseLink)
  const caseLink = takenOut ? {} : { caseLink: { root: link?.root ?? sourceId, sourceDraftId: sourceId } }
  // A paper made from the sample is a sample in every respect: the mark stays in its body and is also written in
  // its meta row, so it is never listed, synced or Filed, and keeps the sample line on every page.
  const sample = isSampleMatter(source) ? { sample: true as const } : {}
  const body = { ...emptyMatter(), ...fields, facts, chronology, parties, ...caseLink, ...sample }
  return body as MatterBodyV1
}
