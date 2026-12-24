// Contract of the hearing sheet: one page for the day in court, made in the browser from what the draft already holds.
// Lead-owned: no piece edits this file. No model call, no relay call, no clock, and nothing of it is stored.
//
// Decisions:
// 1. The sheet repeats words that stand in the draft. It never writes a summary, works out a date or adds a word.
// 2. A row of dates that waits for the advocate (chronologyPrints) never stands on it, and a hidden word is never named
//    as a party. Hiding is for requests: words of the draft that hold a hidden word are shown whole, because this page goes to nobody.
// 3. At most five dates. The advocate chooses them; the five newest are only the start.
// 4. What the draft does not hold is named as missing, never left out in silence and never guessed.
import type { DocumentId, MatterBodyV1 } from './matter'
import type { IsoDate } from './types'

export const HEARING_DATES_MAX = 5

export interface HearingSheetInput {
  matter: MatterBodyV1
  title: string
  /** DraftMeta.nextDate and DraftMeta.orderNote. */
  nextDate: IsoDate | null
  orderNote: string
  /** The court's name as the draft prints it, '' when none is known. */
  courtName: string
  /** The printed label of the n-th annexure, for one whose own label is blank. */
  labelOf(n: number): string
  /** The rows of dates chosen, by id. null: the advocate has not chosen yet, so the five newest stand. */
  chosen: readonly string[] | null
  /** The paper open in the workspace (the DocumentId). Its prayer stands when the draft holds more than one. */
  document?: DocumentId
  /**
   * A text of the draft as the paper prints it, with a paragraph number in place of {{para:...}} and the citation in
   * place of {{cite:...}} (the workspace's own renderText). Left out, a mark is swept to the paper's blank.
   */
  renderText?(text: string): string
}
export interface HearingDate { id: string; dateText: string; event: string; annexure: string | null }
export type HearingGap = 'case_number' | 'next_date' | 'last_order' | 'dates' | 'relief'
export interface HearingSheet {
  title: string
  /** The names of the two sides as typed: the petitioners and appellants, and the respondents. [] when none. */
  sides: { first: string[]; second: string[] }
  court: string
  caseNumber: string
  counselFor: string
  nextDate: IsoDate | null
  /** The newest diary entry that holds an order note, or the draft's own note. */
  lastOrder: { date: IsoDate | null; text: string; court: string } | null
  /** The impugned order, without its text. */
  impugned: { date: IsoDate | null; authority: string; reference: string } | null
  dates: HearingDate[]
  relief: string
  /** 'not_approved' when the prayer shown stands in a section not yet approved or out of date; '' otherwise. */
  reliefNote: 'not_approved' | ''
  /** '' when no interim relief is sought. */
  interim: string
  /** 'not_approved' when the interim prayer shown stands in such a section; '' otherwise. */
  interimNote: 'not_approved' | ''
  annexures: { label: string; description: string }[]
  authorities: { title: string; citation: string; paragraph: string }[]
  missing: HearingGap[]
}
