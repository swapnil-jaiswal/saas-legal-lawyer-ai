// The shared state of judgments in the petition: what the Grounds hold and which marked passages are outside them,
// and the one answer to the offer made before the Grounds are drafted. The offer's answer lives here, not in a card,
// so the single draft and a draft-all run read the same answer and the question is never asked twice.
import { useSyncExternalStore } from 'react'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { groundsDrafted, hasMarkedPassage, marksOutsidePetition } from '@arzi/core/petitionJudgments'
import type { MarkedOutsidePetition } from '@arzi/core/petitionJudgments'

export interface PetitionJudgmentsSnapshot {
  matterId: string | null
  /** True when the Grounds hold drafted words. */
  groundsDrafted: boolean
  /** True when at least one judgment has a marked passage. */
  marked: boolean
  /** Marked passages whose cite marker is not in the Grounds in force. */
  outside: readonly MarkedOutsidePetition[]
  /** True once the advocate answered the one offer before the Grounds are drafted. */
  offerAnswered: boolean
  /** A revise asked from a passage that must confirm before it replaces the advocate's own words. */
  replaceAsk: { sectionId: string; instruction: string } | null
  /** A revise asked from a passage that the section card runs through the workspace's own guard. */
  sectionRevise: { sectionId: string; instruction: string } | null
}

const EMPTY: PetitionJudgmentsSnapshot = {
  matterId: null, groundsDrafted: false, marked: false, outside: [], offerAnswered: false, replaceAsk: null,
  sectionRevise: null,
}

let snapshot: PetitionJudgmentsSnapshot = EMPTY
const listeners = new Set<() => void>()
let reviseHandler: ((title: string, passage?: ReviseGroundsPassage) => void) | null = null

const emit = (): void => {
  for (const listener of [...listeners]) listener()
}

const same = (a: PetitionJudgmentsSnapshot, b: PetitionJudgmentsSnapshot): boolean =>
  a.matterId === b.matterId && a.groundsDrafted === b.groundsDrafted && a.marked === b.marked
  && a.offerAnswered === b.offerAnswered && a.replaceAsk?.sectionId === b.replaceAsk?.sectionId
  && a.replaceAsk?.instruction === b.replaceAsk?.instruction
  && a.sectionRevise?.sectionId === b.sectionRevise?.sectionId
  && a.sectionRevise?.instruction === b.sectionRevise?.instruction && a.outside.length === b.outside.length
  && a.outside.every((one, index) => {
    const other = b.outside[index]
    return other !== undefined && one.authorityId === other.authorityId && one.passageId === other.passageId
      && one.title === other.title
  })

/** Keeps the snapshot in step with the open draft. A different draft starts the offer fresh again. */
export const publishPetitionJudgments = (matterId: string, matter: MatterBodyV1): void => {
  const reset = matterId !== snapshot.matterId
  const next: PetitionJudgmentsSnapshot = {
    matterId,
    groundsDrafted: groundsDrafted(matter),
    marked: hasMarkedPassage(matter),
    outside: marksOutsidePetition(matter),
    offerAnswered: reset ? false : snapshot.offerAnswered,
    replaceAsk: reset ? null : snapshot.replaceAsk,
    sectionRevise: reset ? null : snapshot.sectionRevise,
  }
  if (same(snapshot, next)) return
  snapshot = next
  emit()
}

/** Records the advocate's one answer to the offer before the Grounds are drafted. */
export const answerJudgmentsOffer = (): void => {
  if (snapshot.offerAnswered) return
  snapshot = { ...snapshot, offerAnswered: true }
  emit()
}

/** Asks the card to confirm a revise that would replace the advocate's own words. */
export const askReplaceGrounds = (sectionId: string, instruction: string): void => {
  snapshot = { ...snapshot, replaceAsk: { sectionId, instruction } }
  emit()
}

export const clearReplaceAsk = (): void => {
  if (snapshot.replaceAsk === null) return
  snapshot = { ...snapshot, replaceAsk: null }
  emit()
}

/** Hands a passage revise to the section card, so the workspace's guard and papers gate see it. */
export const askSectionRevise = (sectionId: string, instruction: string): void => {
  snapshot = { ...snapshot, sectionRevise: { sectionId, instruction } }
  emit()
}

export const clearSectionRevise = (): void => {
  if (snapshot.sectionRevise === null) return
  snapshot = { ...snapshot, sectionRevise: null }
  emit()
}

export const getPetitionJudgmentsSnapshot = (): PetitionJudgmentsSnapshot => snapshot

/** Identifies the marked passage whose own row asked for the Grounds revision. */
export interface ReviseGroundsPassage {
  id: string
  excerpt: string
}

/** The drafting hook listens here for "revise the Grounds using this passage". */
export const setReviseGroundsHandler = (
  handler: ((title: string, passage?: ReviseGroundsPassage) => void) | null,
): (() => void) => {
  reviseHandler = handler
  return () => {
    if (reviseHandler === handler) reviseHandler = null
  }
}

export const requestReviseGrounds = (title: string, passage?: ReviseGroundsPassage): void => {
  reviseHandler?.(title, passage)
}

/** Moves the open draft to another stage by pressing its own stage tab. */
const pressTab = (id: string): void => {
  const tab = globalThis.document?.getElementById(id)
  if (tab instanceof HTMLElement) tab.click()
}
export const goToAuthoritiesTab = (): void => { pressTab('tab-authorities') }
export const goToDraftTab = (): void => { pressTab('tab-draft') }

// A passage revise needs the draft cards, where the replace confirmation stands: the view switch takes this request
// whether it is already mounted or mounts after the stage changes to Draft.
let cardsViewPending = false
const viewListeners = new Set<() => void>()
export const requestCardsView = (): void => {
  cardsViewPending = true
  for (const listener of [...viewListeners]) listener()
}
export const takeCardsViewRequest = (): boolean => {
  const had = cardsViewPending
  cardsViewPending = false
  return had
}
export const subscribeCardsView = (listener: () => void): (() => void) => {
  viewListeners.add(listener)
  return () => { viewListeners.delete(listener) }
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const usePetitionJudgments = (): PetitionJudgmentsSnapshot =>
  useSyncExternalStore(subscribe, () => snapshot, () => snapshot)

/** For tests only: forget the state one case leaves behind. */
export const resetPetitionJudgments = (): void => {
  snapshot = EMPTY
  reviseHandler = null
  cardsViewPending = false
  emit()
}
