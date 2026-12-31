import type { MonthKey, UsageSnapshot, Limits, UsageCounter, IsoDate } from './types';
import type { ModelSectionId, PromptMatter, PromptSection } from './matter';
export const API_PREFIX = '/v1' as const;
export type ErrorCode = 'bad_request' | 'unauthenticated' | 'not_allowed' | 'origin_not_allowed' | 'not_found'
  | 'method_not_allowed' | 'quota_exceeded' | 'spend_ceiling_reached' | 'ik_cap_reached' | 'upstream_unavailable' | 'upstream_busy' | 'internal'
  | 'payload_too_large' | 'not_configured' | 'upstream_error' | 'upstream_timeout' | 'document_used_up'
  | 'dictation_paused' | 'dictation_service_busy' | 'dictation_piece_failed' | 'service_paused' | 'rate_limited' | 'bonus_cap_reached'
  | 'limit_reached'
// limit_reached (PLAN3 3b): one of the advocate's caps stopped this call; the body is LimitReachedBody (limits.ts):
// ErrorBody plus `limit` and `untilMs` (null: only the administrator can lift it). Nothing answers it while
// draftPeriod.rule is off.
// service_paused: the owner paused this service on the admin page (apiAdmin.ts); it says nothing about the account.
// rate_limited and bonus_cap_reached: admin page only (apiAdmin.ts).
// upstream_unavailable: a service the relay depends on (for example Google's sign-in keys) could not be reached.
// It says nothing about the user's session: the site must not sign the user out on it.
// document_used_up: the reading of this document is complete, which is not a spent month (reading/docUsedUp.ts).
export const ERROR_STATUS: Readonly<Record<ErrorCode, number>> = { bad_request: 400, unauthenticated: 401,
  not_allowed: 403, origin_not_allowed: 403, not_found: 404, method_not_allowed: 405, quota_exceeded: 429,
  spend_ceiling_reached: 429, ik_cap_reached: 429, upstream_unavailable: 503, upstream_busy: 503, internal: 500,
  payload_too_large: 413, not_configured: 503, upstream_error: 502, upstream_timeout: 504, document_used_up: 429,
  dictation_paused: 429, dictation_service_busy: 503, dictation_piece_failed: 409, service_paused: 503, rate_limited: 429, bonus_cap_reached: 409,
  limit_reached: 429 };
export interface ErrorBody { error: { code: ErrorCode; message: string; retryable?: boolean } }
export interface HealthResponse { ok: true; version: string }
export interface MeResponse { email: string; month: MonthKey; usage: UsageSnapshot;
  limits: Pick<Limits, 'pagesPerDocument' | 'followUpsPerDocument' | 'followUpWarnRemaining'>;
  // Whether the owner has set Indian Kanoon up for this account: one true or false and nothing else, never the token,
  // a price or an amount. Absent from an older relay, so absent is read as "not known": the app then learns the answer
  // only from a real lookup that the relay refuses with not_configured, exactly as it did before this field existed.
  ikConnected?: boolean
  /** The dictation block /v1/me carries. enabled false: the site shows no button. Optional so an older relay's answer still reads. */
  dictation?: import('./apiDictation').DictationStatus
  /** The admin's announcement line (apiAdminLater.ts). Present only when the admin is on and a text is set. */
  announcement?: { id: string; text: string }
  /** PLAN3 3b: the advocate's drafting allowance and limits (limits.ts). Absent while periods are not counted. */
  allowance?: import('./limits').AllowanceView
  /** The admin's reference papers switch for this account. Sent only while it is on; absent, or anything but true, is
   *  off (docs/REFERENCE_PAPERS.md, part S). */
  referencePapers?: true }

// POST /v1/model and /v1/ik/{search,meta,doc,fragment}. GET → 405. Generic errors; never echo input.
export const MAX_MODEL_BODY_BYTES = 400000 as const;
export const MAX_IK_QUERY_CHARS = 300 as const;
export type ModelTask = 'extract' | 'draft_section' | 'revise_section' | 'support_check';
export interface PromptAuthority { id: string; title: string; citation: string; passages: { id: string; text: string }[] } // fetched text only
interface ModelReqBase { matterId: string; requestId: string }                    // matterId = DraftMeta.id (UUID); requestId also opaque
// The language the text is asked for in. Only 'hi' exists after version 1: an English draft sends no field at all, so
// its request bytes stay exactly as they were.
interface LanguageChoice { language?: 'hi' }
// India's calendar day (YYYY-MM-DD), the day the advocate is writing on. Sent in its own field with every draft,
// revision and extraction so the model knows which dates are in the future. Optional: an older client sends none.
interface TodayChoice { today?: IsoDate }
export interface ExtractRequest extends ModelReqBase, TodayChoice { task: 'extract'; maskedText: string }
export interface DraftSectionRequest extends ModelReqBase, LanguageChoice, TodayChoice { task: 'draft_section'; sectionId: ModelSectionId; matter: PromptMatter;
  context: PromptSection[]; authorities: PromptAuthority[] }
export interface ReviseSectionRequest extends ModelReqBase, LanguageChoice, TodayChoice { task: 'revise_section'; sectionId: ModelSectionId; matter: PromptMatter;
  context: PromptSection[]; authorities: PromptAuthority[]; current: PromptSection; instruction: string;
  // Piece C2: a change-only revision asks for changed, added and removed paragraphs by id instead of the whole
  // section. Only version 2 exists; a request without the field is version 1 and keeps its rule, so an old tab works.
  reviseVersion?: 2 }
export interface SupportCheckRequest extends ModelReqBase { task: 'support_check'; proposition: string; passage: string }
export type ModelRequest = ExtractRequest | DraftSectionRequest | ReviseSectionRequest | SupportCheckRequest;
export interface ModelUsage { model: string; promptVersion: string; inputTokens: number; outputTokens: number; costMicroUsd: number }
export interface ModelResponse { task: ModelTask; requestId: string; output: unknown; truncated: boolean; usage: ModelUsage; drafts: UsageCounter }
  // output is still masked and is validated in the browser by the grounding.ts parsers
export interface IkAttribution { text: string; url: string }                     // wording from IK_CONFIG_JSON
export interface IkDocMeta { docId: string; title: string; court: string; date: IsoDate | null; citations: string[] }
export interface IkSearchHit { docId: string; title: string; court: string; date: IsoDate | null; citation: string | null; snippet: string }
export interface IkSearchRequest { query: string; page: number }                 // page ≥ 0; query 1..MAX_IK_QUERY_CHARS
export interface IkDocRequest { docId: string }                                  // /^[0-9]{1,12}$/
export interface IkFragmentRequest { docId: string; query: string }
interface IkBase { attribution: IkAttribution; costMicroUsd: number;
  permissions: { allowModelTransfer: boolean; allowSessionCache: boolean } }
export interface IkSearchResponse extends IkBase { hits: IkSearchHit[] }
export type IkMetaResponse = (IkBase & { found: true; meta: IkDocMeta }) | (IkBase & { found: false });
export type IkDocResponse = (IkBase & { found: true; meta: IkDocMeta; text: string }) | (IkBase & { found: false });  // plain text, paragraphs split by \n\n
export type IkFragmentResponse = (IkBase & { found: true; fragments: string[] }) | (IkBase & { found: false });
export interface IkRequests { search: IkSearchRequest; meta: IkDocRequest; doc: IkDocRequest; fragment: IkFragmentRequest }
export type IkOperation = keyof IkRequests;
export type OutgoingBodies = IkRequests & { model: ModelRequest };
