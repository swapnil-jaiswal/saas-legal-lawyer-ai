import type * as M from './matter';
import type * as A from './api';
import type * as N from './numbering';
import type * as C from './citations';
import type { CourtTemplate } from './template';
import type * as T from './types';
// implemented in quota.ts (P1-CORE-QUOTA)
export type MonthKeyFn = (now: Date) => T.MonthKey;                       // UTC
export type ParseLimitsFn = (raw: string) => T.Limits;                    // throws Error('invalid limits: <field>'); no defaults in code
export type EmptyUsageFn = (month: T.MonthKey) => T.UsageRecord;
export type UsageSnapshotFn = (rec: T.UsageRecord, limits: T.Limits) => T.UsageSnapshot;
// Judges the per-account counts only. Model spend is the relay's UsageLedger's job, not this function's.
// A draft for a matterId already in record.draftMatterIds is allowed with countsNew false.
export type EvaluateQuotaFn = (input: { kind: T.UsageKind; matterId?: string; record: T.UsageRecord; limits: T.Limits }) => T.QuotaDecision;
// ikSpendCapMicroUsdPerAccount 0 refuses everything (also costMicroUsd 0) with ik_cap_reached; otherwise
// record.ikSpendMicroUsd + costMicroUsd must stay <= the cap. This is the account's own cap only: the owner's
// amount for ALL accounts together (ikSpendCapMicroUsdTotal, 0 or missing means no lookups) is checked beside it,
// against the month's total, by the ledger, in the same atomic step.
export type IkSpendCheckFn = (record: T.UsageRecord, limits: T.Limits, costMicroUsd: number) => T.QuotaDecision;
// Exact integer arithmetic on decimal prices: a price is read as the decimal it is written as (up to six
// decimals), tokens times USD per million tokens is already micro-USD, and the sum is rounded up once, at the
// end. 100 tokens at 0.07 USD per million is 7, and 1.0000001 rounds up to 2. A result past the exactly
// countable whole numbers throws, as does a negative, fractional or non-numeric input.
export type CostMicroUsdFn = (usage: T.TokenUsage, price: T.ModelPrice) => number; // integer, rounded up
// implemented in drafts.ts (P1-CORE-DRAFTS)
export type DueListFn = (drafts: T.DraftMeta[], today: T.IsoDate, horizonDays: number) => T.DraftMeta[];
export type SortDraftsFn = (drafts: T.DraftMeta[]) => T.DraftMeta[];
// [] means valid. Every versions count must be a whole number of at least 1 that can be added to exactly (a
// safe integer: Number.MAX_SAFE_INTEGER is the largest), the sum of the counts must stay in that range, and
// revision must equal that sum. Dates must exist in the calendar, and a draft's own stamps carry milliseconds
// at most.
export type ValidateMetaFn = (meta: T.DraftMeta) => string[];
// drafts.ts: bumpVersion. Records one save on `device`: versions[device] + 1 (1 when absent), revision = the sum
// of the vector, updatedAt = now. Returns a new object; the input is not changed. A save that would leave the
// exactly countable whole numbers, in the count or in the sum, throws an Error that says so rather than
// returning a revision that stands still.
export type BumpVersionFn = (meta: T.DraftMeta, device: T.DeviceId, now: T.IsoDateTime) => T.DraftMeta;
// drafts.ts: mergeDrafts. Compares the two version vectors (a missing device counts as 0):
// - only one side present: that side wins and nothing is copied (winner 'local' or 'remote'); both null: 'none'.
// - equal vectors and equal content: winner 'none', record = local, nothing to write.
//   Equal content always means: the whole records give the same JSON when written with sorted keys.
// - equal vectors but different content (two writers shared a device id, e.g. after a restore): treated as concurrent.
//   The winner then also gets one extra entry, versions["m:" + h] = 1 (counted in revision like every other entry), where h is a 128-bit fixed hash (32 hex characters, pure and
//   synchronous, written in hash.ts, no package or crypto call needed) of both records' sorted-key JSON, the smaller string first. Both
//   devices compute the same entry, and the result is ahead of BOTH sides, so a later edit of the losing text is
//   concurrent with it and not silently ahead of it, and a compare with the old versions (replaceIf, remove) fails.
// - one vector is at least the other in every device (it dominates) and they are not equal: that side wins as it is, no conflict copy.
// - otherwise the edits are concurrent. If exactly one side is a tombstone (deleted), the live edit always wins.
//   Otherwise the later updatedAt wins; on equal updatedAt the side whose versions, written as sorted "id:count"
//   pairs joined by ",", sort last wins, and when these are equal too, the record whose JSON with sorted keys sorts last.
//   This tie-break is fixed so both devices choose the same winner.
//   The winner's record gets the element-wise maximum of both vectors (revision = its sum) and keeps its updatedAt.
//   The loser, unless it is a tombstone, becomes conflictCopy: id = newId(), versions = { [that new id]: 1 },
//   revision 1, createdAt and updatedAt = now, title + " (conflict copy)", body kept. A losing tombstone is dropped.
// The result never depends on which side is called local: swapping the arguments gives the same record contents.
export type MergeDraftsFn = (local: T.DraftRecord | null, remote: T.DraftRecord | null, now: T.IsoDateTime, newId: () => string) => T.MergeResult;
// implemented in backup.ts (P1-CORE-BACKUP)
export type EncryptBackupFn = (payload: T.BackupPayload, password: string, opts?: { iterations?: number }) => Promise<T.BackupFileV1>; // default 600000; password < 10 chars throws weak_password
export type DecryptBackupFn = (file: unknown, password: string) => Promise<T.BackupPayload>; // throws BackupError
// The payload is checked before it is handed back: schemaVersion 1, an exportedAt that is a real date and time
// (any number of fraction digits, unlike a draft's stamps), and drafts whose meta passes validateMeta and whose
// body is an object. Anything else is bad_format.

// matterOps.ts (P2-CORE-MATTER)
export type EmptyMatterFn = () => M.MatterBodyV1;
export type ParseMatterBodyFn = (body: Record<string, unknown>) => { ok: true; matter: M.MatterBodyV1 } | { ok: false; errors: string[] }; // {} → empty matter
export type AnswerQuestionFn = (m: M.MatterBodyV1, questionId: string, answer: string, now: T.IsoDateTime, newId: () => string) => M.MatterBodyV1;
  // marks the question answered, adds a confirmed Fact (source 'answer'), marks sections whose paragraphs need it stale
export type ListOfDatesFn = (m: M.MatterBodyV1) => { dateText: string; event: string; annexureLabel: string | null }[]; // confirmed only; by date; undated last
export type CauseTitleFn = (m: M.MatterBodyV1) => M.CauseTitle;
// Use the selected template's pattern and formatter in list order. Never infer naming from court or role.
export type LabelAnnexuresFn = (a: M.Annexure[], template: CourtTemplate, format: typeof N.formatNumber) => M.Annexure[];
export type MarkStaleFn = (m: M.MatterBodyV1, changedFactIds: string[], reason: string) => M.MatterBodyV1;
// consistency.ts (P2-CORE-CONSIST)
export type FindContradictionsFn = (m: M.MatterBodyV1, template: CourtTemplate, newId: () => string) => M.Contradiction[];
// sections.ts (P2-CORE-SECTIONS); also exports SECTION_CATALOGUE: readonly M.SectionSpec[]
export type ToPromptMatterFn = (m: M.MatterBodyV1) => M.PromptMatter;
export type BuildSectionRequestFn = (i: { m: M.MatterBodyV1; matterId: string; sectionId: M.ModelSectionId; instruction: string | null;
  requestId: string; passageText(authorityId: string, passageId: string): string | null; today?: string }) => A.DraftSectionRequest | A.ReviseSectionRequest; // unmasked
export type AppendRevisionFn = (m: M.MatterBodyV1, sectionId: M.SectionId, paragraphs: M.Paragraph[],
  meta: { instruction: string | null; model: string | null; promptVersion: string | null; at: T.IsoDateTime }) => M.MatterBodyV1;
export type NumberingInputFn = (m: M.MatterBodyV1, doc: M.DocumentId, template: CourtTemplate) => N.NumberingGroup[];
// Catalogue defines dependencies, not numbering. Only confirmed inputs and hash-verified fetched passages.
// Build verification only with an advocate-selected basis for every paragraph sworn to. Never guess a basis.
// Keep source ids, not displayed labels. Append monotonically, keep the latest 20 and invalidate approval.
// grounding.ts (P2-CORE-GROUND)
export type ParseSectionOutputFn = (raw: unknown) => M.SectionOutput | null;
export type ParseExtractOutputFn = (raw: unknown) => M.ExtractOutput | null;
export type ParseSupportOutputFn = (raw: unknown) => M.SupportOutput | null;
export type EnforceGroundingFn = (out: M.SectionOutput, ctx: { sectionId: M.SectionId; requiresFacts: boolean; facts: ReadonlyMap<string, string>;
  knownTokens: ReadonlySet<string>; existingIds: ReadonlySet<string>; now: T.IsoDateTime; newId(): string;
  // Optional and additive: the advocate's other own texts that a figure may stand on — the chronology, the annexure
  // descriptions, the interview answers, the impugned order and this section's instruction. An amount found in one of
  // them is not called invented. Only ever widens what passes; nothing here is sent anywhere, and a figure that none
  // of the cited facts and none of these texts carries is still dropped.
  advocateTexts?: readonly string[] }) => M.GroundingResult;
  // Runs on masked output against confirmed facts only. No rejected paragraph enters any revision. A paragraph is dropped and turned into a question when: requiresFacts and no factIds; an unknown factId;
  // a date not present in its facts' text; an unknown or damaged token. 'new-*' and unknown ids get newId(). Model questions are carried over.
export type GroundExtractionFn = (out: M.ExtractOutput, maskedInput: string, now: T.IsoDateTime, newId: () => string)
  => { facts: M.Fact[]; chronology: M.ChronologyEntry[]; questions: M.Question[] };  // quote not verbatim in the input → question; all 'proposed'
// prices.ts (P2-CORE-PRICES). No defaults. Reject missing, negative, non-finite or unsafe amounts.
export type ParsePricesFn = (raw: string) => T.Prices;                     // throws Error('invalid prices: <field>')
// A configured, provider-enforced input ceiling (including system, schema and overhead), not a bytes heuristic.
// Bound a single uncached call with enforced output cap. Round up; throw if no safe bound is known.
export type EstimateMaxCostFn = (i: { maxInputTokens: number; maxOutputTokens: number; price: T.ModelPrice; cacheWrite?: '5m' | '1h' }) => number;
export type IkCostFn = (op: A.IkOperation, p: T.IkPrices) => number; // upper bound including conversion
// checks.ts (P3-CORE-CHECKS)
export type IdentityFromMetaFn = (claimed: Pick<C.Authority, 'title' | 'citation' | 'court' | 'date'>,
  r: { kind: 'found'; meta: A.IkDocMeta } | { kind: 'not_found' } | { kind: 'failed' }, now: T.IsoDateTime) => Pick<C.CitationCheck, 'identity' | 'differingFields'>;
export type OverallStatusFn = (c: C.CitationCheck) => C.CitationStatus;
  // lookup_failed (identity, passage or support) > not_checked > not_found > found_passage_unsupported (support unsupported) > found_passage_unclear (support unclear) > found_details_differ (identity differs or quotation differs) > found
export type CiteOccurrencesFn = (paragraphs: M.Paragraph[]) => C.CiteOccurrence[];
export type PropositionForFn = (paragraphText: string, markerStart: number) => string;   // the sentence holding the marker, markers removed
export type Sha256HexFn = (text: string) => Promise<string>;                            // WebCrypto
// Normalize real, unnumbered source locally: NFC, trim, collapse whitespace. Preserve stable reference ids.
export type ContextTextFn = (paragraphText: string) => string;
// Compare the occurrence, all ids (including ikDocId) and all three hashes. No session/time expiry.
// Reopen with the stored passage digest until re-fetched; a changed digest lapses, a service error is not a change.
export type ConfirmationStateFn = (c: C.CitationConfirmation | undefined, current: C.ConfirmationFingerprint) => C.ConfirmationState;
// Cover every source occurrence, even if checks haven't run. Never let an empty results list bypass the gate.
export type DownloadGateFn = (checks: C.CitationCheck[], states: ReadonlyMap<string, C.ConfirmationState>,
  unlistedRemaining: number, occurrences: C.CiteOccurrence[]) => C.DownloadGate;
