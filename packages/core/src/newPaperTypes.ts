// Contract of "New paper from this case" (F1): a new draft started from an open draft. Planner-owned: no piece edits
// this file. Everything here is pure and runs in the browser: no model call, no relay call, no clock.
//
// Decisions:
// 1. The body is built from an allow list, field by field. A key that no list names, also one added later, is not
//    copied, neither at the top level nor inside a party, a fact, a row of dates, the order or the case details.
// 2. Hidden words always come along, whatever is ticked, so no carried text can lose its cover.
// 3. When the parties are not ticked, a party whose name or alias stands in a carried text comes along as a hidden
//    word. A name the old case masked therefore never becomes readable by leaving a tick off.
// 4. Ids of parties, facts and rows stay as they are: they are the draft's own, and the links between them hold.
// 5. The builder never writes templateId, docTypeId, draftLanguage, draftNumerals, groundsNumbering or page settings:
//    createDraft does,
//    from the form, so the rule of the new type wins.
// 6. Confirmed facts and rows of dates are offered, and they arrive unconfirmed (status 'proposed'), marked
//    carriedFrom 'earlier_paper'. The advocate confirms them again in the new paper; the source is not changed.
import type { MatterBodyV1, PartyRole } from './matter'

/** Ticked at the start when the source holds something for them. */
export const CARRY_KEYS = ['parties', 'court', 'case_number', 'advocate'] as const
/** Never ticked at the start. */
export const OFFER_KEYS = ['facts', 'chronology', 'impugned_order', 'bare_facts'] as const
export type CarryKey = typeof CARRY_KEYS[number] | typeof OFFER_KEYS[number]
export type CarryPicks = Readonly<Record<CarryKey, boolean>>

/** The role the advocate confirmed on the form, by the id of the party in the source. null: "Role not chosen". */
export type ConfirmedRoles = Readonly<Record<string, PartyRole | null>>

/** One row of the tick list. */
export interface CarryOffer {
  key: CarryKey | 'hidden_words'
  /** False when the source holds nothing for this row: shown disabled. */
  available: boolean
  /** The tick the row starts with. */
  ticked: boolean
  /** True on hidden_words only: the tick cannot be changed. */
  locked: boolean
  /** How many parties, facts, rows or hidden words would come along; 1 or 0 for a row that is not a list. */
  count: number
}

export interface PaperFromCaseInput {
  /** The stored matter of the open draft. Never changed, and the result shares no object or array with it. */
  source: MatterBodyV1
  /** The source draft's meta.id: the new paper's caseLink points at it, and it is the root when the source has none. */
  sourceId: string
  picks: CarryPicks
  roles: ConfirmedRoles
  /** The source draft's title, which the app copies into the new draft's title. Counted as carried text for decision 3. */
  sourceTitle?: string
}

export type CarryOffersFn = (source: MatterBodyV1) => CarryOffer[]
export type BuildPaperFromCaseFn = (input: PaperFromCaseInput) => MatterBodyV1

// newPaperParties.ts
export type CarryPartiesFn = (input: { parties: MatterBodyV1['parties']; ticked: boolean; roles: ConfirmedRoles;
  /** Every text the other ticked rows bring, for decision 3. */
  carriedTexts: readonly string[] }) => MatterBodyV1['parties']
// newPaperFields.ts
export type CarryFieldsFn = (input: { source: MatterBodyV1;
  picks: Pick<CarryPicks, 'court' | 'case_number' | 'advocate' | 'impugned_order' | 'bare_facts'> }) =>
  Pick<MatterBodyV1, 'caseDetails' | 'impugnedOrder' | 'bareFacts'>
// newPaperFacts.ts
export type CarryFactsFn = (input: { source: MatterBodyV1; picks: Pick<CarryPicks, 'facts' | 'chronology'> }) =>
  Pick<MatterBodyV1, 'facts' | 'chronology'>
