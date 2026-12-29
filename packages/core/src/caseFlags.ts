// C6a: what changed since a paper took its words. Pure. Contract: caseTypes.ts.
import { takesReason, withReason } from './staleReasons'
import type { CaseMatter, CaseRecord, CaseStamp, CaseItemLink, CaseVersion, EntryContent, EntryKind, FlagChoice } from './caseTypes'
import { CASE_STALE_REASON } from './caseTypes'
import type { ChronologyEntry, Fact, MatterBodyV1, SectionDraft } from './matter'
import { entryState } from './caseState'
import { paperStateOf, withPaperState } from './caseMembership'
import { putRegisterWords } from './caseWords'
import { markStale } from './matterOps'

export type FlagReason = 'corrected' | 'later' | 'varied_by_order' | 'withdrawn' | 'standing' | 'conflict' | 'unreadable' | 'own_words'
export interface CaseFlag { link: CaseItemLink; reason: FlagReason
  /** null when the item is no longer in the paper. */
  paperWords: EntryContent | null
  /** null when the entry is in conflict or unreadable. */
  registerWords: EntryContent | null; versionId: string | null
  /** Empty for a filed paper, for own_words and where the register must be settled first. */
  choices: readonly FlagChoice[]
  decided: boolean
  /** True only for 'corrected' on a filed paper. */
  considerCorrection: boolean }

const factContent = (text: string): EntryContent => ({ kind: 'fact', text, asOn: null })
const dateContent = (row: ChronologyEntry): EntryContent =>
  ({ kind: 'date', text: row.event, date: row.date, dateText: row.dateText, asOn: null })

// The paper item a link points at, resolved by slot and id: itemKind 'order' with id 'order' is the impugned-order
// slot; any other 'order' id is a date row an order was placed in, and so is a 'date' link to a chronology row.
const paperWordsOf = (matter: CaseMatter, itemKind: EntryKind, itemId: string): EntryContent | null => {
  const base = matter as MatterBodyV1
  if (itemKind === 'fact') {
    const found = (Array.isArray(base.facts) ? base.facts : []).find((fact) => fact.id === itemId)
    return found === undefined ? null : factContent(found.text)
  }
  if (itemKind === 'date') {
    const found = (Array.isArray(base.chronology) ? base.chronology : []).find((row) => row.id === itemId)
    return found === undefined ? null : dateContent(found)
  }
  if (itemId === 'order') {
    if (base.impugnedOrder === null || base.impugnedOrder === undefined) return null
    const order = base.impugnedOrder
    // The paper does not say whether the order is final or in force, so neither is guessed.
    return { kind: 'order', text: order.text, court: order.authority, date: order.date, reference: order.reference,
      finality: 'not_known', state: 'not_known' }
  }
  const found = (Array.isArray(base.chronology) ? base.chronology : []).find((row) => row.id === itemId)
  return found === undefined ? null : dateContent(found)
}

// Whether the paper's own words still match the words taken or given. The paper holds no asOn, finality or state of a
// version, so only the words themselves are compared.
const wordsDiffer = (a: EntryContent, b: EntryContent): boolean => {
  try {
    if (a.kind !== b.kind) return true
    if (a.kind === 'fact' && b.kind === 'fact') return a.text !== b.text
    if (a.kind === 'date' && b.kind === 'date') return a.text !== b.text || a.date !== b.date || a.dateText !== b.dateText
    if (a.kind === 'order' && b.kind === 'order') {
      return a.text !== b.text || a.court !== b.court || a.date !== b.date || a.reference !== b.reference
    }
    return true
  } catch {
    return true
  }
}

// An order placed as a date row rests on that row's event and date: the row has no place for the court or reference,
// so only what the row can hold decides whether the paper still matches the words taken.
const sameWords = (paperWords: EntryContent, takenWords: EntryContent): boolean => {
  if (paperWords.kind === takenWords.kind) return !wordsDiffer(paperWords, takenWords)
  if (takenWords.kind === 'order' && paperWords.kind === 'date') {
    return takenWords.text === paperWords.text && takenWords.date === paperWords.date
  }
  return false
}

const choicesFor = (reason: FlagReason): readonly FlagChoice[] => {
  if (reason === 'corrected') return ['use_new', 'keep']
  if (reason === 'later' || reason === 'varied_by_order') return ['add_new', 'keep']
  if (reason === 'withdrawn' || reason === 'standing') return ['take_out', 'keep']
  return []
}

// The reason a version carries, strictest first: withdrawn, standing, corrected, varied_by_order, later.
const reasonOf = (version: CaseVersion, kind: 'usable' | 'withdrawn'): FlagReason | null => {
  if (kind === 'withdrawn' || version.reason === 'withdrawn') return 'withdrawn'
  if (version.standing === 'other_side_says' || version.standing === 'disputed') return 'standing'
  if (version.reason === 'corrected') return 'corrected'
  if (version.reason === 'varied_by_order') return 'varied_by_order'
  if (version.reason === 'later') return 'later'
  return version.reason === null ? null : 'corrected'
}

/** One flag at most for each link; a paper taken out has none. When several versions were added since, the reason is the
 *  strictest: withdrawn, standing, corrected, varied_by_order, later. own_words: only the paper's words changed. */
export const flagsOf = (matter: CaseMatter, record: CaseRecord, filed: boolean): CaseFlag[] => {
  const state = paperStateOf(matter as Record<string, unknown>)
  if (state === null || state.state === 'taken_out') return []
  const flags: CaseFlag[] = []
  for (const link of state.links) {
    const paperWords = paperWordsOf(matter, link.itemKind, link.itemId)
    const entry = Array.isArray(record.entries)
      ? record.entries.find((candidate) => candidate.id === link.entryId)
      : undefined
    const entryStateNow = entryState(entry ?? { id: link.entryId, versions: [] })
    if (entryStateNow.kind === 'conflict' || entryStateNow.kind === 'unreadable') {
      flags.push({ link, reason: entryStateNow.kind, paperWords, registerWords: null, versionId: null, choices: [],
        decided: false, considerCorrection: false })
      continue
    }
    const version = entryStateNow.version
    const inForceNow = entryStateNow.kind
    const changed = inForceNow === 'withdrawn' || version.id !== link.versionId
    if (changed) {
      const reason = reasonOf(version, inForceNow)
      if (reason === null) continue
      const decided = link.decision !== null && link.decision.versionId === version.id
      const baseChoices = choicesFor(reason)
      flags.push({ link, reason, paperWords, registerWords: version.content, versionId: version.id,
        choices: filed ? [] : baseChoices, decided, considerCorrection: filed && reason === 'corrected' })
      continue
    }
    // The register holds the same version the paper took: only the paper's own edit can raise a flag.
    if (paperWords === null || sameWords(paperWords, link.words)) continue
    if (link.declined !== null && sameWords(paperWords, link.declined)) continue
    flags.push({ link, reason: 'own_words', paperWords, registerWords: version.content, versionId: version.id,
      choices: [], decided: false, considerCorrection: false })
  }
  return flags
}

const withLinkDecision = (matter: CaseMatter, link: CaseItemLink, decision: CaseItemLink['decision']): CaseMatter => {
  const state = paperStateOf(matter as Record<string, unknown>)
  if (state === null) return matter
  const links = state.links.map((held) => held === link || (held.itemKind === link.itemKind && held.itemId === link.itemId
    && held.entryId === link.entryId) ? { ...held, decision } : held)
  return withPaperState(matter, { ...state, links })
}

/** Carries out a choice through putRegisterWords and records it. A choice not in flag.choices gives the matter back. */
export const decideFlag = (i: { matter: CaseMatter; record: CaseRecord; flag: CaseFlag; choice: FlagChoice; stamp: CaseStamp }): CaseMatter => {
  const { matter, record, flag, choice, stamp } = i
  if (!flag.choices.includes(choice)) return matter
  const entry = Array.isArray(record.entries)
    ? record.entries.find((candidate) => candidate.id === flag.link.entryId)
    : undefined
  const entryStateNow = entryState(entry ?? { id: flag.link.entryId, versions: [] })
  if (entryStateNow.kind !== 'usable' && entryStateNow.kind !== 'withdrawn') return matter
  const version = entryStateNow.version
  const decision = { versionId: version.id, choice, at: stamp.at }
  const content = version.content

  if (choice === 'use_new' || choice === 'add_new') {
    const replaces = choice === 'use_new' ? flag.link.itemId : null
    const as = content.kind === 'fact' ? 'fact'
      : content.kind === 'date' ? 'date'
        : (replaces !== null && flag.link.itemId === 'order' ? 'impugned_order' : 'date')
    // The slot the words land in, the same rule putRegisterWords writes into the new link. A legacy 'order' link on
    // a chronology row (id not 'order') is the date-row slot, so its replacement replaces that link and keeps its
    // decision there.
    const legacyRow = flag.link.itemKind === 'order' && flag.link.itemId !== 'order'
    const slotKind: EntryKind = legacyRow ? 'date'
      : content.kind === 'fact' ? 'fact' : content.kind === 'date' ? 'date'
        : (as === 'impugned_order' ? 'order' : 'date')
    const put = putRegisterWords(matter, [{ entryId: flag.link.entryId, version, as, replaces }], record.people, stamp)
    let next = put.matter
    // A new date, order or chronology row lands in the paper in both choices, so the sections that rest on it are
    // marked stale in both. A fact names its sections by id, so a new fact marks none.
    const placed = put.items[0]
    if (placed !== undefined) next = markRestingOn(next, slotKind, placed.itemId)
    if (choice === 'use_new') {
      const state = paperStateOf(next as Record<string, unknown>)
      if (state !== null && placed !== undefined) {
        const rowSlot = slotKind !== 'fact' && placed.itemId !== 'order'
        const links = state.links.map((held) =>
          ((held.itemKind === slotKind || (rowSlot && held.itemKind === 'order')) && held.itemId === placed.itemId)
            ? { ...held, decision } : held)
        next = withPaperState(next, { ...state, links })
      }
    } else {
      next = withLinkDecision(next, flag.link, decision)
    }
    return next
  }

  if (choice === 'keep') return withLinkDecision(matter, flag.link, decision)

  // take_out: the item leaves the paper, the link and its recorded choice stay so the decision is remembered. The
  // slot is the link's own: itemKind 'order' with id 'order' is the impugned order, never a chronology row.
  const base = matter as MatterBodyV1
  let next: CaseMatter
  if (flag.link.itemKind === 'fact') {
    const facts = (Array.isArray(base.facts) ? base.facts : []).filter((fact: Fact) => fact.id !== flag.link.itemId)
    next = { ...(base as Record<string, unknown>), facts } as unknown as CaseMatter
  } else if (flag.link.itemKind === 'order' && flag.link.itemId === 'order') {
    next = { ...(base as Record<string, unknown>), impugnedOrder: null } as unknown as CaseMatter
  } else {
    const chronology = (Array.isArray(base.chronology) ? base.chronology : [])
      .filter((row: ChronologyEntry) => row.id !== flag.link.itemId)
    next = { ...(base as Record<string, unknown>), chronology } as unknown as CaseMatter
  }
  return withLinkDecision(next, flag.link, decision)
}

/** Says "No" to "Also put this in the case register?" for the words the paper holds now. */
export const declineOwnWords = (matter: CaseMatter, link: CaseItemLink): CaseMatter => {
  const state = paperStateOf(matter as Record<string, unknown>)
  if (state === null) return matter
  const paperWords = paperWordsOf(matter, link.itemKind, link.itemId)
  if (paperWords === null) return matter
  let found = false
  const links = state.links.map((held) => {
    if (held !== link && !(held.itemKind === link.itemKind && held.itemId === link.itemId && held.entryId === link.entryId)) {
      return held
    }
    found = true
    return { ...held, declined: paperWords }
  })
  if (!found) return matter
  return withPaperState(matter, { ...state, links })
}

/** Marks sections stale with CASE_STALE_REASON. fact: the drafts that name it. date and order: every section a model
 *  drafted, because each request carries all dates and the order. An approved or drafted section changes; no text does. */
export const markRestingOn = (matter: CaseMatter, itemKind: EntryKind, itemId: string): CaseMatter => {
  if (itemKind === 'fact') return markStale(matter, [itemId], CASE_STALE_REASON) as CaseMatter
  const sections: Record<string, SectionDraft | undefined> = { ...(matter.sections ?? {}) }
  let touched = false
  for (const [key, section] of Object.entries(matter.sections ?? {})) {
    if (section === undefined) continue
    if (!Array.isArray(section.revisions) || section.revisions.length === 0) continue
    if (!takesReason(section)) continue
    sections[key] = withReason(section, CASE_STALE_REASON)
    touched = true
  }
  if (!touched) return matter
  return { ...(matter as Record<string, unknown>), sections } as unknown as CaseMatter
}

export interface RegisterBlocks { undecided: number; redraft: string[]; unread?: boolean }
/** For the export gate: flags without a choice (own_words never counts) and the ids of the sections stale with
 *  CASE_STALE_REASON. A filed paper has none. While the case record is unread (null) or missing on this device,
 *  unread says so, so a download never rests on a register the paper could not be checked against. */
export const registerBlocks = (matter: CaseMatter, record: CaseRecord | 'missing' | null, filed: boolean): RegisterBlocks => {
  if (filed) return { undecided: 0, redraft: [] }
  if (record === null || record === 'missing') return { undecided: 0, redraft: [], unread: true }
  const flags = flagsOf(matter, record, filed)
  const undecided = flags.filter((flag) => flag.reason !== 'own_words' && !flag.decided).length
  const redraft: string[] = []
  for (const [key, section] of Object.entries(matter.sections ?? {})) {
    if (section === undefined) continue
    if (section.status === 'stale' && section.staleBecause === CASE_STALE_REASON) redraft.push(key)
  }
  return { undecided, redraft }
}
