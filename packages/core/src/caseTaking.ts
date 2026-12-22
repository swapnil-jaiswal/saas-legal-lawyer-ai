// C5a: what may be taken from the register. Waits for PR 98 and C4. Writes only through putRegisterWords.
import type { CaseItemLink, CaseMatter, CaseRecord, CaseStamp, CaseVersion, EntryKind, EntryState } from './caseTypes'
import { entryState } from './caseState'
import { putRegisterWords } from './caseWords'
import { paperStateOf, withPaperState } from './caseMembership'

export type TakeRefusal = 'other_side_says' | 'disputed' | 'conflict' | 'withdrawn' | 'unreadable'
export interface TakeRow { entryId: string; itemKind: EntryKind | null
  /** null when the entry is in conflict or unreadable. */
  version: CaseVersion | null
  /** tick: a tick box. order: only the two choices of an order. none: shown with the refusal. */
  way: 'tick' | 'order' | 'none'; refusal: TakeRefusal | null
  /** New or changed since this paper last took from the register; such rows come first. */
  fresh: boolean }

const allowedStanding = (version: CaseVersion): boolean =>
  version.standing === 'ours' || version.standing === 'admitted'

/** One row for every entry. matter null: a paper that does not exist yet, so no row is fresh. */
export const takeRows = (record: CaseRecord, matter: CaseMatter | null): TakeRow[] => {
  const entries = Array.isArray(record.entries) ? record.entries : []
  const links = matter === null ? null
    : (paperStateOf(matter as Record<string, unknown>)?.links ?? [])
  const rows: TakeRow[] = []
  for (const entry of entries) {
    const state: EntryState = entryState(entry)
    let itemKind: EntryKind | null = null
    let version: CaseVersion | null = null
    let way: TakeRow['way'] = 'none'
    let refusal: TakeRefusal | null = null
    if (state.kind === 'usable') {
      version = state.version
      itemKind = version.content.kind
      if (!allowedStanding(version)) {
        refusal = version.standing === 'other_side_says' ? 'other_side_says' : 'disputed'
      } else if (version.content.kind === 'order') {
        way = 'order'
      } else {
        way = 'tick'
      }
    } else if (state.kind === 'withdrawn') {
      version = state.version
      itemKind = version.content.kind
      refusal = 'withdrawn'
    } else if (state.kind === 'conflict') {
      refusal = 'conflict'
    } else {
      refusal = 'unreadable'
    }
    let fresh = false
    if (links !== null) {
      const taken = version !== null
        && links.some((link) => (link.direction === 'taken' || link.direction === 'given') && link.entryId === entry.id
          && link.versionId === version.id)
      fresh = !taken
    }
    rows.push({ entryId: entry.id, itemKind, version, way, refusal, fresh })
  }
  return [...rows.filter((row) => row.fresh), ...rows.filter((row) => !row.fresh)]
}

export interface Take { entryId: string; versionId: string; as: 'fact' | 'date' | 'impugned_order' }
export type TakeResult = { ok: true; matter: CaseMatter; hiddenAdded: string[] }
  | { ok: false; reason: 'changed' | 'not_allowed' | 'order_held'; entryIds: string[] }

const asAllowed = (kind: EntryKind, as: Take['as']): boolean => {
  if (kind === 'fact') return as === 'fact'
  if (kind === 'date') return as === 'date'
  return as === 'impugned_order' || as === 'date'
}

const hasOrder = (matter: CaseMatter): boolean => {
  const order = matter.impugnedOrder
  return order !== null && order !== undefined && (typeof order.text === 'string' ? order.text.trim() !== '' : false)
}

/** record: read again at the press of Create. All or nothing. changed: the version in force is not the one ticked.
 *  order_held: the paper has an order and replaceOrder is false. */
export const takeFromRegister = (i: { matter: CaseMatter; record: CaseRecord; takes: readonly Take[]; replaceOrder: boolean
  stamp: CaseStamp }): TakeResult => {
  const { matter, record, takes, replaceOrder, stamp } = i
  const entries = Array.isArray(record.entries) ? record.entries : []
  const resolved: { entryId: string; version: CaseVersion; as: Take['as'] }[] = []
  const failures: { entryId: string; reason: 'changed' | 'not_allowed' | 'order_held' }[] = []

  for (const take of takes) {
    const entry = entries.find((one) => one !== null && typeof one === 'object' && one.id === take.entryId)
    if (entry === undefined) {
      failures.push({ entryId: take.entryId, reason: 'not_allowed' })
      continue
    }
    const state = entryState(entry)
    if (state.kind !== 'usable' || !allowedStanding(state.version)) {
      failures.push({ entryId: take.entryId, reason: 'not_allowed' })
      continue
    }
    const version = state.version
    if (version.id !== take.versionId) {
      failures.push({ entryId: take.entryId, reason: 'changed' })
      continue
    }
    if (!asAllowed(version.content.kind, take.as)) {
      failures.push({ entryId: take.entryId, reason: 'not_allowed' })
      continue
    }
    if (take.as === 'impugned_order' && hasOrder(matter) && !replaceOrder) {
      failures.push({ entryId: take.entryId, reason: 'order_held' })
      continue
    }
    resolved.push({ entryId: take.entryId, version, as: take.as })
  }

  if (failures.length > 0) {
    const reason = failures[0]!.reason
    const entryIds: string[] = []
    for (const failure of failures) {
      if (failure.reason === reason && !entryIds.includes(failure.entryId)) entryIds.push(failure.entryId)
    }
    return { ok: false, reason, entryIds }
  }

  const words = resolved.map((one) => ({ entryId: one.entryId, version: one.version, as: one.as, replaces: null }))
  const people = Array.isArray(record.people) ? record.people : []
  const put = putRegisterWords(matter, words, people, stamp)
  return { ok: true, matter: put.matter, hiddenAdded: put.hiddenAdded }
}

/** Writes a 'given' link on the source item after it entered the register. */
export const linkGiven = (matter: CaseMatter, i: { itemKind: EntryKind; itemId: string; entryId: string;
  version: CaseVersion; at: string }): CaseMatter => {
  const state = paperStateOf(matter as Record<string, unknown>) ?? { version: 1, state: 'in' as const, links: [] }
  const link: CaseItemLink = { itemKind: i.itemKind, itemId: i.itemId, entryId: i.entryId, versionId: i.version.id,
    words: i.version.content, direction: 'given', at: i.at, decision: null, declined: null }
  const links = [...state.links]
  const at = links.findIndex((held) => held.itemKind === i.itemKind && held.itemId === i.itemId)
  if (at >= 0) links[at] = link
  else links.push(link)
  return withPaperState(matter, { version: 1, state: state.state, links })
}
