export type IsoDate = string;      // YYYY-MM-DD
export type IsoDateTime = string;  // ISO 8601, UTC, ends in Z
export type MonthKey = string;     // YYYY-MM, UTC
export type PaperSize = 'A4' | 'legal';
export type DraftStatus = 'in_progress' | 'ready' | 'filed' | 'archived';
export type UsageKind = 'draft' | 'summaryReview';
export interface DraftMeta {
  id: string; title: string; status: DraftStatus;
  dueDate: IsoDate | null; urgent: boolean; nextDate: IsoDate | null;
  orderNote: string;            // max 280 chars
  paperSize: PaperSize;
  createdAt: IsoDateTime; updatedAt: IsoDateTime;
  revision: number;             // +1 on every local save
  deleted: boolean;             // tombstone for sync
}
export interface DraftRecord { schemaVersion: 1; meta: DraftMeta; body: Record<string, unknown> } // body defined in stage 2
export interface Limits {
  draftsPerMonth: number; summaryReviewPerMonth: number;
  pagesPerDocument: number; followUpsPerDocument: number; followUpWarnRemaining: number;
  modelSpendCeilingMicroUsd: number;      // global per month
  ikSpendCapMicroUsdPerAccount: number;   // per account per month
}
export interface UsageRecord { month: MonthKey; draftMatterIds: string[]; summaryReview: number; ikSpendMicroUsd: number }
export interface UsageCounter { used: number; limit: number; remaining: number }
export interface UsageSnapshot { month: MonthKey; drafts: UsageCounter; summaryReview: UsageCounter }
export type QuotaDenyReason = 'quota_exceeded' | 'spend_ceiling_reached' | 'ik_cap_reached';
export type QuotaDecision = { ok: true; countsNew: boolean } | { ok: false; reason: QuotaDenyReason };
export interface TokenUsage { inputTokens: number; outputTokens: number }
export interface ModelPrice { inputUsdPerMTok: number; outputUsdPerMTok: number } // values only in relay config, never in repo
export type MergeResult = { winner: 'local' | 'remote' | 'none'; record: DraftRecord | null; conflictCopy: DraftRecord | null };
export interface BackupPayload { schemaVersion: 1; exportedAt: IsoDateTime; drafts: DraftRecord[] }
export interface BackupFileV1 {
  format: 'arzi-backup'; version: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };  // base64
  cipher: { name: 'AES-GCM'; iv: string };                                      // base64
  data: string;                                                                 // base64 ciphertext
}
export type BackupErrorCode = 'bad_format' | 'unsupported_version' | 'wrong_password' | 'weak_password';
export type BackupError = Error & { code: BackupErrorCode };
