// What the wiring of the case register needs beside caseMembership, caseEntries and caseTaking. Pure: ids and time come
// from the stamp, and nothing here reads a store.
import { addEntry, addVersion } from './caseEntries'
import type { EntryInput, EntryProblem, EntryResult, PaperOffer } from './caseEntries'
import { caseIdOfPaper, joinRefusal } from './caseMembership'
import { peopleWithParties } from './casePeople'
import { entryState } from './caseState'
import { linkGiven } from './caseTaking'
import type { CaseMatter, CasePerson, CaseRecord, CaseStamp, CaseVersion, EntryKind, PaperRecord } from './caseTypes'
import { compareForm } from './masking'

/** The case a paper is really in. Unlike caseIdOfPaper, a paper that stands alone answers null and not its own id. */
export const openCaseId = (record: PaperRecord, all: readonly PaperRecord[]): string | null => {
  const refusal = joinRefusal(record, all)
  return refusal === 'in_a_case' || refusal === 'has_papers' ? caseIdOfPaper(record, all) : null
}

export interface GiveItem { offer: PaperOffer; standing: EntryInput['standing']; by: EntryInput['by']
  as: { kind: 'new' } | { kind: 'same' | 'version'; entryId: string } }
/** One item that now stands in the register, for the link on the paper's side. */
export interface Given { itemKind: EntryKind; itemId: string; entryId: string; version: CaseVersion }
export type GiveResult = { ok: true; record: CaseRecord; given: Given[] } | { ok: false; problem: EntryProblem }

const usableIn = (record: CaseRecord, entryId: string): { version: CaseVersion } | { problem: EntryProblem } => {
  const entry = record.entries.find((one) => one.id === entryId)
  if (entry === undefined) return { problem: 'unknown_entry' }
  const state = entryState(entry)
  if (state.kind === 'usable') return { version: state.version }
  return { problem: state.kind === 'conflict' ? 'in_conflict' : state.kind === 'unreadable' ? 'unreadable' : 'unknown_entry' }
}

/** Puts items of a paper into the register, all or none. The paper's parties and hidden words go on the people list in
 *  the same step, so no words of a case are ever stored without the names that may have to be hidden in them. */
export const giveToRegister = (i: { record: CaseRecord; matter: CaseMatter; draftId: string; title: string
  items: readonly GiveItem[]; stamp: CaseStamp }): GiveResult => {
  if (i.record.deleted) return { ok: false, problem: 'deleted' }
  let record: CaseRecord = { ...i.record, people: [...peopleWithParties(i.record.people, i.matter.parties, i.stamp)] }
  const given: Given[] = []
  for (const item of i.items) {
    const { itemKind, itemId, content } = item.offer
    if (item.as.kind === 'same') {
      const held = usableIn(record, item.as.entryId)
      if ('problem' in held) return { ok: false, problem: held.problem }
      given.push({ itemKind, itemId, entryId: item.as.entryId, version: held.version })
      continue
    }
    const input: EntryInput = { content, standing: item.standing, by: item.by,
      source: { kind: 'paper', draftId: i.draftId, title: i.title } }
    const put: EntryResult = item.as.kind === 'new' ? addEntry(record, input, i.stamp)
      : addVersion(record, item.as.entryId, input, 'corrected', i.stamp)
    if (!put.ok) return { ok: false, problem: put.problem }
    record = put.record
    const stored = usableIn(record, put.entryId)
    if ('problem' in stored) return { ok: false, problem: stored.problem }
    given.push({ itemKind, itemId, entryId: put.entryId, version: stored.version })
  }
  return { ok: true, record, given }
}

const holds = (matter: CaseMatter, item: Given): boolean => item.itemKind === 'fact'
  ? matter.facts.some((one) => one.id === item.itemId)
  : item.itemId === 'order' ? matter.impugnedOrder !== null : matter.chronology.some((one) => one.id === item.itemId)

/** The paper's side of giveToRegister. An item taken out of the paper meanwhile gets no link. */
export const applyGiven = (matter: CaseMatter, given: readonly Given[], at: string): CaseMatter =>
  given.filter((item) => holds(matter, item)).reduce((held, item) => linkGiven(held, { ...item, at }), matter)

/** The names ticked in the entry form, on the people list as words. A name already there is not added again. */
export const withTypedNames = (record: CaseRecord, names: readonly string[], stamp: CaseStamp): CaseRecord => {
  const known = new Set(record.people.flatMap((one) => [one.name, ...one.aliases]).map((name) => compareForm(name)))
  const added: CasePerson[] = []
  for (const raw of names) {
    const name = raw.trim()
    const key = compareForm(name)
    if (key === '' || known.has(key)) continue
    known.add(key)
    added.push({ id: stamp.newId(), name, aliases: [], kind: 'word', hide: [] })
  }
  return added.length === 0 ? record : { ...record, people: [...record.people, ...added] }
}

/** "Delete this case": the empty record that stays, or another device would bring the case back (decision 5). */
export const closedCase = (record: CaseRecord, stamp: CaseStamp): CaseRecord => ({ schemaVersion: 1, id: record.id,
  name: { value: '', at: stamp.at, device: stamp.device }, people: [], entries: [], papers: [], deleted: true })
