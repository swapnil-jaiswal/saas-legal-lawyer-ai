import type * as T from './types';
// implemented in quota.ts (P1-CORE-QUOTA)
export type MonthKeyFn = (now: Date) => T.MonthKey;                       // UTC
export type ParseLimitsFn = (raw: string) => T.Limits;                    // throws Error('invalid limits: <field>'); no defaults in code
export type EmptyUsageFn = (month: T.MonthKey) => T.UsageRecord;
export type UsageSnapshotFn = (rec: T.UsageRecord, limits: T.Limits) => T.UsageSnapshot;
export type EvaluateQuotaFn = (input: { kind: T.UsageKind; matterId?: string; record: T.UsageRecord; limits: T.Limits;
  modelSpendMicroUsd: number; estimatedCostMicroUsd: number }) => T.QuotaDecision; // spend checked first
export type IkSpendCheckFn = (record: T.UsageRecord, limits: T.Limits, costMicroUsd: number) => T.QuotaDecision;
export type CostMicroUsdFn = (usage: T.TokenUsage, price: T.ModelPrice) => number; // integer, rounded up
// implemented in drafts.ts (P1-CORE-DRAFTS)
export type DueListFn = (drafts: T.DraftMeta[], today: T.IsoDate, horizonDays: number) => T.DraftMeta[];
export type SortDraftsFn = (drafts: T.DraftMeta[]) => T.DraftMeta[];
export type ValidateMetaFn = (meta: T.DraftMeta) => string[];             // [] means valid
export type MergeDraftsFn = (local: T.DraftRecord | null, remote: T.DraftRecord | null, now: T.IsoDateTime, newId: () => string) => T.MergeResult;
// implemented in backup.ts (P1-CORE-BACKUP)
export type EncryptBackupFn = (payload: T.BackupPayload, password: string, opts?: { iterations?: number }) => Promise<T.BackupFileV1>; // default 600000; password < 10 chars throws weak_password
export type DecryptBackupFn = (file: unknown, password: string) => Promise<T.BackupPayload>; // throws BackupError
