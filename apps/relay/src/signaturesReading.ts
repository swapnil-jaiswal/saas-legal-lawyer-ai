// Relay contract of stream S1: the document ledger and POST /v1/reading. Planner-owned: no piece edits this file.
//
// Ledger decisions (ledgerDoc.ts, pure; ledgerDo.ts runs it inside the same single Durable Object, same queue):
// - The existing ops and stored shapes do not change, so every old record still reads. The new ops are separate:
//   claimDoc, settleDoc, releaseDoc, with their own reservation records ('docReservation:<id>').
// - A document record lives per month and account: key `doc:<month>:<account>:<docId>`, shape
//   { counted: boolean; open: number; settled: number; followUps: number }. A docId of another account is a different
//   key, so a forged or reused id from someone else is simply a new document of this account and costs a unit.
// - claimDoc, one atomic step: read usage, spend and the doc record. When the doc record is missing or not counted, the
//   quota (summaryReview < summaryReviewPerMonth) must pass and the unit is counted (summaryReview + 1, counted true).
//   A month change in the middle: the new month has no record, so the next call counts one unit in the new month (errs
//   on the side of counting). purpose 'followup' needs followUps < followUpsPerDocument and adds 1. Then the ceiling
//   (spend + maxCostMicroUsd <= modelSpendCeilingMicroUsd). quota_exceeded first, then follow_up_limit, then
//   spend_ceiling_reached. A refusal writes nothing.
// - settleDoc: like settle; open - 1, settled + 1. With the optional word 'failed' (a failed or cut call): the money
//   is still recorded, open - 1, settled and reads unchanged, a read lowers tries by 1 and a follow-up lowers
//   followUps by 1, and when open and settled are both 0 the unit is given back (summaryReview - 1, counted false).
//   releaseDoc: money back, a follow-up's count back, open - 1; when open
//   and settled are both 0 the unit is given back (summaryReview - 1, counted false). Only the first settle or release
//   of a reservation changes anything; a passed reservation that differs from the stored one in any field changes
//   nothing. Bad docId (not a UUID), bad amount or another word than 'failed': RangeError, nothing written.
import type { PaperKey } from '@arzi/core/period'
import type { LimitStop } from '@arzi/core/limits'
import type { MonthKey, Limits, UsageRecord } from '@arzi/core/types'
import type { AccountId } from './signatures'

// period/paper/atMs as on Reservation (PLAN3 K8): absent = no period / 'other' / no claim clock.
export interface DocReservation { id: string; account: AccountId; month: MonthKey; microUsd: number; docId: string;
  purpose: DocPurpose; period?: number; paper?: PaperKey
  // PLAN3 3b (K12): paperId (= docId) for paperCost, atMs for the hour slot and the India day; absent touches no cap.
  paperId?: string; atMs?: number }
export type DocPurpose = 'read' | 'followup'
export interface DocNeed { docId: string; purpose: DocPurpose; maxCostMicroUsd: number; paper?: PaperKey }
export type DocClaimResult =
  | { ok: true; reservation: DocReservation; countsNew: boolean; followUpsUsed: number; record: UsageRecord }
  // document_used_up: the document's own calls are used up (its parts, the join and its attempts), which the words of
  // a spent month must not be used for. Its own words are beside its code in core reading/docUsedUp.ts.
  // service_paused (admin page v1, signaturesAdmin.ts): drafting is paused; checked first, nothing written.
  | { ok: false; reason: 'quota_exceeded' | 'spend_ceiling_reached' | 'follow_up_limit' | 'document_used_up' | 'service_paused';
      followUpsUsed: number; record: UsageRecord }
  // PLAN3 3b: a cap stopped the claim (only while draftPeriod.rule is on).
  | DocLimitRefusal
export type DocLedgerOp =
  | { op: 'claimDoc'; account: AccountId; month: MonthKey; need: DocNeed; limits: Limits; reservationId: string; nowMs?: number }
  | { op: 'settleDoc'; reservation: DocReservation; actualMicroUsd: number; failed?: 'failed'; fn?: string; model?: string; answeredModel?: string; nowMs?: number }
  | { op: 'releaseDoc'; reservation: DocReservation; nowMs?: number }
// PLAN3 3b: the cap refusal of claimDoc, a member of DocClaimResult; ledgerDoc.ts's refuse() takes every other reason.
export type DocLimitRefusal = { ok: false; reason: 'limit_reached'; stop: LimitStop; followUpsUsed: number; record: UsageRecord }
export interface DocLedgerResults { claimDoc: DocClaimResult; settleDoc: null; releaseDoc: null }
export type DocLedgerKeys = (op: DocLedgerOp) => string[]                                  // ledgerDoc.ts
export type ApplyDocLedgerOp = <O extends DocLedgerOp>(values: ReadonlyMap<string, unknown>, op: O)
  => { result: DocLedgerResults[O['op']]; writes: Map<string, unknown> }                // ledgerDoc.ts
// ledgerDo.ts adds the three op names to UsageLedgerDO (reservationId made by the object, as for claim) and exports
// createDocLedger(ns): DocLedger, same single instance (LEDGER_OBJECT_NAME), same error mapping as createDoLedger.
export interface DocLedger {
  claimDoc(account: AccountId, month: MonthKey, need: DocNeed, limits: Limits): Promise<DocClaimResult>
  // Piece M1: the optional fn (the prompt name the server chose) and model count this settled call. Absent: nothing counted.
  settleDoc(reservation: DocReservation, actualMicroUsd: number, failed?: 'failed', call?: { fn: string; model: string; answeredModel?: string }): Promise<void>
  releaseDoc(reservation: DocReservation): Promise<void>
}
export type CreateDocLedger = (ns: DurableObjectNamespace) => DocLedger

// routes/reading.ts: the same order as routes/model.ts. Method, bytes (MAX_MODEL_BODY_BYTES) and shape (ReadingRequest,
// pages text total <= READING_PART_MAX_CHARS), sign-in without a need, config, prompts ('system.common' plus the task's
// reading prompt), prices, estimate, ONE claimDoc, ONE upstream call, exactly one settleDoc or releaseDoc, the answer.
// A missing prompt: 503 not_configured with NO_READING_PROMPT_MESSAGE and nothing claimed. follow_up_limit: 429
// quota_exceeded with FOLLOW_UPS_USED_MESSAGE. The prompt names are fixed:
export const READING_PROMPTS = {
  reading_summary: 'reading.summary', reading_review: 'reading.review', reading_followup: 'reading.followup',
  reading_join: 'reading.join',
} as const
export type ReadingPromptName = (typeof READING_PROMPTS)[keyof typeof READING_PROMPTS]
