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
// record.ikSpendMicroUsd + costMicroUsd must stay <= the cap.
export type IkSpendCheckFn = (record: T.UsageRecord, limits: T.Limits, costMicroUsd: number) => T.QuotaDecision;
export type CostMicroUsdFn = (usage: T.TokenUsage, price: T.ModelPrice) => number; // integer, rounded up
// implemented in drafts.ts (P1-CORE-DRAFTS)
export type DueListFn = (drafts: T.DraftMeta[], today: T.IsoDate, horizonDays: number) => T.DraftMeta[];
export type SortDraftsFn = (drafts: T.DraftMeta[]) => T.DraftMeta[];
// [] means valid. Also checks that every versions count is a positive whole number and that revision equals their sum.
export type ValidateMetaFn = (meta: T.DraftMeta) => string[];
// drafts.ts: bumpVersion. Records one save on `device`: versions[device] + 1 (1 when absent), revision + 1,
// updatedAt = now. Returns a new object; the input is not changed.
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
