// C3a-1: writing entries. Pure: the record given is never changed. Contract: caseTypes.ts.
import { CASE_ENTRIES_MAX, CASE_VERSIONS_MAX, type CaseEntry, type CaseItemLink, type CaseMatter, type CaseRecord, type CaseStamp,
  type CaseVersion, type EntryContent, type EntryKind, type EntrySource, type Standing, type VersionReason } from './caseTypes'
import { entryState, readVersion } from './caseState'
import { paperStateOf } from './caseMembership'

export type EntryProblem = 'empty' | 'no_standing' | 'no_source' | 'no_by_whom' | 'no_reason' | 'entry_limit'
  | 'version_limit' | 'unknown_entry' | 'unreadable' | 'in_conflict' | 'other_kind' | 'deleted'
export type EntryResult = { ok: true; record: CaseRecord; entryId: string; versionId: string } | { ok: false; problem: EntryProblem }
/** What the form holds; standing null until the advocate chooses. */
export interface EntryInput { content: EntryContent; standing: Standing | null; by: { who: string; where: string } | null
  source: EntrySource | null }

type Fields = Pick<CaseVersion, 'content' | 'standing' | 'by' | 'source'>
type Checked = { problem: EntryProblem } | { fields: Fields }

/** The form checked and copied into the shape a version holds. by is kept only for admitted and other_side_says. */
const checkInput = (input: EntryInput): Checked => {
  const { standing, source, content } = input
  if (standing === null) return { problem: 'no_standing' }
  if (source === null) return { problem: 'no_source' }
  if (source.kind === 'paper' ? source.draftId.trim() === '' : source.document.trim() === '') return { problem: 'no_source' }
  if (content.text.trim() === '') return { problem: 'empty' }
  if (standing !== 'admitted' && standing !== 'other_side_says') {
    return { fields: { content: { ...content }, standing, by: null, source: { ...source } } }
  }
  const who = input.by?.who.trim() ?? ''
  const where = input.by?.where.trim() ?? ''
  if (who === '' || (standing === 'admitted' && where === '')) return { problem: 'no_by_whom' }
  return { fields: { content: { ...content }, standing, by: { who, where }, source: { ...source } } }
}

/** A version with the given id, reason and parents, or null when it would not read back. */
const versionOf = (fields: Fields, id: string, reason: VersionReason | null, after: string[], stamp: CaseStamp): CaseVersion | null => {
  const version: CaseVersion = { id, ...fields, reason, after, approvedAt: stamp.at, device: stamp.device }
  return readVersion(version) === null ? null : version
}

/** The versions no other version follows, in id order. Only called on an entry that reads in full. */
const inForceIds = (entry: CaseEntry): string[] => {
  const versions = entry.versions.map((raw) => readVersion(raw) as CaseVersion)
  const followed = new Set(versions.flatMap((version) => version.after))
  return [...new Set(versions.filter((version) => !followed.has(version.id)).map((version) => version.id))].sort()
}

const kindOf = (entry: CaseEntry): EntryKind => (readVersion(entry.versions[0]) as CaseVersion).content.kind

/** The record with the version added to one entry. The record given is not changed. */
const appendVersion = (record: CaseRecord, entry: CaseEntry, fields: Fields, reason: VersionReason, after: string[],
  stamp: CaseStamp): EntryResult => {
  const versionId = stamp.newId()
  const version = versionOf(fields, versionId, reason, after, stamp)
  if (version === null) return { ok: false, problem: 'unreadable' }
  const entries = record.entries.map((held) => (held.id === entry.id ? { ...held, versions: [...held.versions, version] } : held))
  return { ok: true, record: { ...record, entries }, entryId: entry.id, versionId }
}

export const emptyCase = (id: string, name: string, stamp: CaseStamp): CaseRecord => ({ schemaVersion: 1, id,
  name: { value: name, at: stamp.at, device: stamp.device }, people: [], entries: [], papers: [], deleted: false })

// A deleted case takes no write: every writer below refuses it with 'deleted'.
export const addEntry = (record: CaseRecord, input: EntryInput, stamp: CaseStamp): EntryResult => {
  if (record.deleted) return { ok: false, problem: 'deleted' }
  const checked = checkInput(input)
  if ('problem' in checked) return { ok: false, problem: checked.problem }
  if (record.entries.length >= CASE_ENTRIES_MAX) return { ok: false, problem: 'entry_limit' }
  const entryId = stamp.newId()
  const versionId = stamp.newId()
  const version = versionOf(checked.fields, versionId, null, [], stamp)
  if (version === null) return { ok: false, problem: 'unreadable' }
  return { ok: true, record: { ...record, entries: [...record.entries, { id: entryId, versions: [version] }] }, entryId, versionId }
}

/** A new version after the one in force. A conflict is refused here ('in_conflict'): settleEntry is its only way. */
export const addVersion = (record: CaseRecord, entryId: string, input: EntryInput, reason: VersionReason | null,
  stamp: CaseStamp): EntryResult => {
  if (record.deleted) return { ok: false, problem: 'deleted' }
  const entry = record.entries.find((held) => held.id === entryId)
  if (entry === undefined) return { ok: false, problem: 'unknown_entry' }
  // Withdrawal has its own road, withdrawEntry.
  if (reason === null || reason === 'withdrawn') return { ok: false, problem: 'no_reason' }
  const state = entryState(entry)
  if (state.kind === 'unreadable') return { ok: false, problem: 'unreadable' }
  if (state.kind === 'conflict') return { ok: false, problem: 'in_conflict' }
  if (entry.versions.length >= CASE_VERSIONS_MAX) return { ok: false, problem: 'version_limit' }
  const checked = checkInput(input)
  if ('problem' in checked) return { ok: false, problem: checked.problem }
  if (checked.fields.content.kind !== kindOf(entry)) return { ok: false, problem: 'other_kind' }
  return appendVersion(record, entry, checked.fields, reason, inForceIds(entry), stamp)
}

/** The version in force again, with reason 'withdrawn'. */
export const withdrawEntry = (record: CaseRecord, entryId: string, stamp: CaseStamp): EntryResult => {
  if (record.deleted) return { ok: false, problem: 'deleted' }
  const entry = record.entries.find((held) => held.id === entryId)
  if (entry === undefined) return { ok: false, problem: 'unknown_entry' }
  const state = entryState(entry)
  if (state.kind === 'unreadable') return { ok: false, problem: 'unreadable' }
  if (state.kind === 'conflict') return { ok: false, problem: 'in_conflict' }
  // Already withdrawn: nothing to add.
  if (state.kind === 'withdrawn') return { ok: true, record, entryId, versionId: state.version.id }
  if (entry.versions.length >= CASE_VERSIONS_MAX) return { ok: false, problem: 'version_limit' }
  const { content, standing, by, source } = state.version
  return appendVersion(record, entry, { content, standing, by, source }, 'withdrawn', inForceIds(entry), stamp)
}

/** One version that follows every version in force. Allowed past every limit; refused only for an unreadable entry. */
export const settleEntry = (record: CaseRecord, entryId: string, chosen: CaseVersion | EntryInput, reason: VersionReason,
  stamp: CaseStamp): EntryResult => {
  if (record.deleted) return { ok: false, problem: 'deleted' }
  const entry = record.entries.find((held) => held.id === entryId)
  if (entry === undefined) return { ok: false, problem: 'unknown_entry' }
  if (reason === 'withdrawn') return { ok: false, problem: 'no_reason' }
  if (entryState(entry).kind === 'unreadable') return { ok: false, problem: 'unreadable' }
  const input: EntryInput = 'id' in chosen ? { content: chosen.content, standing: chosen.standing, by: chosen.by, source: chosen.source }
    : chosen
  const checked = checkInput(input)
  if ('problem' in checked) return { ok: false, problem: checked.problem }
  if (checked.fields.content.kind !== kindOf(entry)) return { ok: false, problem: 'other_kind' }
  // Choosing the withdrawn side keeps the entry withdrawn, whatever reason was given.
  const settledReason: VersionReason = 'id' in chosen && chosen.reason === 'withdrawn' ? 'withdrawn' : reason
  return appendVersion(record, entry, checked.fields, settledReason, inForceIds(entry), stamp)
}

export interface PaperOffer { itemKind: EntryKind; itemId: string; content: EntryContent; link: CaseItemLink | null }
/** The confirmed facts, then the confirmed dates, then the order when it has text. Proposed items never. */
export const offersFromPaper = (matter: CaseMatter): PaperOffer[] => {
  const state = paperStateOf(matter as unknown as Record<string, unknown>)
  const linkOn = (itemKind: EntryKind, itemId: string): CaseItemLink | null =>
    state?.links.find((link) => link.itemKind === itemKind && link.itemId === itemId) ?? null
  const offers: PaperOffer[] = []
  for (const fact of matter.facts) {
    if (fact.status !== 'confirmed' || fact.text.trim() === '') continue
    offers.push({ itemKind: 'fact', itemId: fact.id, content: { kind: 'fact', text: fact.text, asOn: null },
      link: linkOn('fact', fact.id) })
  }
  for (const row of matter.chronology) {
    if (row.status !== 'confirmed' || row.event.trim() === '') continue
    offers.push({ itemKind: 'date', itemId: row.id,
      content: { kind: 'date', text: row.event, date: row.date, dateText: row.dateText, asOn: null }, link: linkOn('date', row.id) })
  }
  const order = matter.impugnedOrder
  if (order !== null && order.text.trim() !== '') {
    // The paper does not say whether the order is final or in force, so neither is guessed.
    offers.push({ itemKind: 'order', itemId: 'order', link: linkOn('order', 'order'),
      content: { kind: 'order', text: order.text, court: order.authority, date: order.date, reference: order.reference,
        finality: 'not_known', state: 'not_known' } })
  }
  return offers
}
