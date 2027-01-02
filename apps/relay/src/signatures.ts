import type { TokenUsage, Prices } from '@arzi/core/types';
import type { PaperKey } from '@arzi/core/period'
import type { LimitStop } from '@arzi/core/limits'
import type { ModelSectionId } from '@arzi/core/matter';
import type { ModelRequest, ModelTask, IkAttribution, IkDocMeta, IkSearchHit, IkOperation } from '@arzi/core/api';
import type { EstimateMaxCostFn, CostMicroUsdFn, IkCostFn } from '@arzi/core/signatures';
import type { MonthKey, UsageRecord, Limits, UsageKind, QuotaDenyReason } from '@arzi/core/types';
import type { Env } from './env';
import type { AiBinding } from './env';
import type { DictationConfig, DictationLanguage, DictationLedger, DictationLimits } from '@arzi/core/apiDictation';
import type { ProviderRouteDeps, ThinkingLevel } from './signaturesProvider';
export interface Jwk { kty: 'RSA'; kid: string; n: string; e: string; alg?: string; use?: string }
export interface VerifiedIdentity { email: string; sub: string;   // email lowercased
  // Admin page v1 (signaturesAdmin.ts): the token's `nonce` claim and its `iat` in seconds, when the token has them.
  // Optional so every existing identity still reads; only the admin gate looks at them.
  nonce?: string; iatSec?: number }
// keys_unavailable: Google's keys could not be fetched, or a key id could not be looked for because no new set
// could be fetched (a failed fetch, the minute limit, or too many fetches running). The router answers 503
// upstream_unavailable, never 401, and the site must not sign the user out on it. unknown_kid is only for a key
// id that is missing from a set that WAS fetched: any other failure is 401 unauthenticated.
export type VerifyFailure = 'missing' | 'malformed' | 'bad_signature' | 'unknown_kid' | 'expired' | 'wrong_audience' | 'wrong_issuer'
  | 'email_unverified' | 'keys_unavailable';
export type VerifyResult = { ok: true; identity: VerifiedIdentity } | { ok: false; reason: VerifyFailure };
export interface VerifyDeps { clientId: string; nowMs(): number; fetchJwks(refresh?: boolean): Promise<Jwk[]> }
export type VerifyGoogleIdToken = (token: string | null, deps: VerifyDeps) => Promise<VerifyResult>; // auth.ts: verifyGoogleIdToken
// refresh: ask for a new key set now, as a rotated key id needs it. The source keeps Google's answer for its
// max-age (at least five minutes, at most six hours) and may answer a refresh from the keys it already holds.
// It answers with the VERY SAME ARRAY it holds when no new set arrived (the minute limit, a failed fetch), and
// with a new array only when a newer set arrived, so a caller can tell the two apart. A caller never waits on a fetch
// that another request started (that request may be cancelled): a few may fetch at once, the rest look for the result.
export type FetchGoogleJwks = (refresh?: boolean) => Promise<Jwk[]>;                                // auth.ts: fetchGoogleJwks
// Approved emails only (Workers KV, ARZI_KV). Compared lowercased. One Google account per approved email, kept
// in TWO keys, both under the lowercased address: `allow:` is the owner's approval (a short word, or JSON, and a
// `sub` inside it wins and is the binding); `bind:` holds {"sub": "..."} and is the only key this store writes.
// Allowed means: `allow:` exists AND (`bind:` names this sub, or nothing is bound yet and this call wrote it).
// A store that cannot be read or written throws, and that is never answered as "not approved". An email or a
// sub is never logged.
export interface AllowList { isAllowed(email: string, sub: string): Promise<boolean> }
export type CreateKvAllowList = (kv: KVNamespace) => AllowList;            // allowList.ts: createKvAllowList
// Usage counters, counted matter ids and the spend ledger live together in ONE SQLite-backed Durable Object
// (one instance for all accounts and months), because KV has no atomic read-modify-write.
// AccountId is the Google `sub` from VerifiedIdentity, never the email.
export type AccountId = string;
// kind 'model': model spend against the global monthly ceiling (and the unit counted by claim).
// kind 'ik': Indian Kanoon spend against the per-account monthly cap (claimIk).
// The caller keeps the Reservation as given and hands it back unchanged to settle or release.
// period: n of the period charged (absent = none); paper: what the call was for (absent = 'other'). PLAN3 K8.
// atMs: the clock of the claim (optional; absent on a reservation written before it), so a settle or release
// moves the period's hour and day buckets only when the claim itself fell in them.
export interface Reservation { id: string; kind: 'model' | 'ik'; account: AccountId; month: MonthKey; microUsd: number;
  period?: number; paper?: PaperKey
  // PLAN3 3b (K12): the paper's id (matterId) for paperCost:<account>:<id>, and the claim time for the hour slot and
  // the India day. Absent on a reservation of an older build: settle/release then touch no cap key.
  paperId?: string; atMs?: number }
export type ClaimResult = { ok: true; reservation: Reservation; countsNew: boolean; record: UsageRecord }
  | { ok: false; reason: Extract<QuotaDenyReason, 'quota_exceeded' | 'spend_ceiling_reached'> | ServicePaused; record: UsageRecord }
  // PLAN3 3b: a cap stopped the claim (only while draftPeriod.rule is on; nothing returns it before B4).
  | LimitRefusal;
/** The claim refusal of a cap (C1): the stop with the latest until; the route answers 429 limit_reached. */
export type LimitRefusal = { ok: false; reason: 'limit_reached'; stop: LimitStop; record: UsageRecord }
export type IkClaimResult = { ok: true; reservation: Reservation; record: UsageRecord }
  | { ok: false; reason: Extract<QuotaDenyReason, 'ik_cap_reached'> | ServicePaused; record: UsageRecord };
// Admin page v1: the owner paused the service (`admin:pause`, signaturesAdmin.ts). Checked before every other reason,
// and a paused claim writes nothing. Settle and release never look at the pause or a bonus. The route answers it 503
// service_paused (api.ts).
export type ServicePaused = 'service_paused';
// A rejected claim or claimIk (refusal result or rejected promise) means the caller makes no call at all.
// A rejected settle or release never withholds text that was already produced: the caller still returns it, and the
// outcome is one of three: still reserved (nothing was written), settled at the actual cost, or released, whichever
// write did happen. The caller does not try to correct it. A claim whose answer was lost may stay counted too: that errs on the side of not overspending.
// Every method is one atomic step in the Durable Object. Amounts (maxCostMicroUsd, microUsd, actualMicroUsd)
// must be non-negative safe integers; anything else rejects with RangeError and changes nothing.
// A rejected promise (Durable Object unreachable, storage error) leaves the outcome unknown: the write may or may not
// have happened. Before a call (getUsage, claim, claimIk) the router then answers 503 upstream_unavailable and calls
// nothing; after a call (settle, release) the finished answer goes out as described above.
export interface UsageLedger {
  getUsage(account: AccountId, month: MonthKey): Promise<UsageRecord>;   // unknown account or month: emptyUsage(month)
  // In ONE atomic step: evaluateQuota on the account's record, then the global ceiling
  // (month's total + maxCostMicroUsd must stay <= limits.modelSpendCeilingMicroUsd). On success it holds a place
  // and reserves the money. A place counts like a counted draft for the quota, so two calls at once can never pass
  // limits.draftsPerMonth; a draft itself counts only once an answer came back for it (a settle without 'failed').
  // For a summary or review the claim counts its unit at once, as it always has. On refusal nothing changes.
  // quota_exceeded is checked first. record is the account's record after the step.
  claim(account: AccountId, month: MonthKey, need: UsageNeed, limits: Limits): Promise<ClaimResult>;
  // In ONE atomic step: ikSpendCheck against limits.ikSpendCapMicroUsdPerAccount, then reserves microUsd in the
  // account's ikSpendMicroUsd. Cap 0 refuses everything, also microUsd 0; otherwise ikSpendMicroUsd + microUsd must
  // stay <= cap. microUsd is a conservative upper bound of everything the lookup can be billed, with currency
  // conversion; a caller that cannot work it out makes no lookup. Indian Kanoon spend is not part of totalSpend.
  claimIk(account: AccountId, month: MonthKey, microUsd: number, limits: Limits): Promise<IkClaimResult>;
  // settle and release work for both kinds, always in reservation.month (the month of the claim), and are
  // idempotent: only the first settle or release of a reservation changes anything; unknown ids change nothing.
  // settle replaces the reserved amount with actualMicroUsd, which is recorded in full even above the reservation
  // or the ceiling. A reservation never settled or released stays counted at its reserved amount, and the place it
  // holds for its draft stays held. The ledger stores ONE record per reservation (kind, account, month, matterId
  // for a draft, amount, state); settle and release act on the stored record, and a passed reservation whose id is
  // known but which differs from the stored one in any field (kind, account, month, microUsd) is unknown and
  // changes nothing. A settle whose new total (month's total, or the account's ikSpendMicroUsd) would leave the
  // safe integer range rejects with RangeError, and so does a settle whose word is neither absent nor 'failed'.
  settle(reservation: Reservation, actualMicroUsd: number, failed?: 'failed', call?: { fn: string; model: string; answeredModel?: string }): Promise<void>;
  // Only for a call known not to have been billed. Gives the money back, and for a summary or review the counted
  // unit too. The place the call held for its draft is given back; a draft that already counted stays counted.
  release(reservation: Reservation): Promise<void>;
  totalSpend(month: MonthKey): Promise<number>;                           // model spend only, reserved plus settled
  // Admin page v1: the bonus of this account for /v1/me (op getBonus, signaturesAdmin.ts). Optional so every existing
  // ledger and fake still fits; absent or rejecting, /v1/me shows the limits without a bonus.
  getBonus?(account: AccountId, month: MonthKey, day: string): Promise<import('./signaturesAdmin').Bonus>;
  // Piece M2c: the stored model settings record text (`admin:modelsRecord`, ledgerModelsRecord.ts), or null when none
  // is stored or the stored value is not text. Optional so every existing ledger and fake still fits; absent or
  // rejecting reads as no record (the settings file).
  getModelsRecord?(): Promise<string | null>;
}
// ledger.ts: the pure state logic, no Cloudflare types, testable in node. ledgerDo.ts: UsageLedgerDO (the Durable
// Object class, fetch-based, no import of 'cloudflare:workers') and createDoLedger (the client the router uses).
export type CreateDoLedger = (ns: DurableObjectNamespace) => UsageLedger;  // ledgerDo.ts: createDoLedger
// ledger.ts (pure). Each operation names the storage keys it reads (ledgerKeys, derived from the op alone);
// applyLedgerOp computes the result and the writes from those values alone (a null value in writes deletes the key),
// with no I/O and no clock. It throws RangeError on a bad amount and then writes nothing. A stored value that
// cannot be read (wrong shape), is negative or is not a safe integer makes the op throw (the DO answers 500, the
// client rejects) and write nothing; it is never read as 0 or as empty. The DO supplies
// reservationId (crypto.randomUUID) so applyLedgerOp stays deterministic. Key names and stored shapes are the
// implementation's choice; tests only go through ledgerKeys and applyLedgerOp.
export type LedgerOp =
  | { op: 'getUsage'; account: AccountId; month: MonthKey }
  | { op: 'claim'; account: AccountId; month: MonthKey; need: UsageNeed; limits: Limits; reservationId: string; nowMs?: number }
  | { op: 'claimIk'; account: AccountId; month: MonthKey; microUsd: number; limits: Limits; reservationId: string; nowMs?: number }
  // nowMs: stamped by the Durable Object on every op (a caller's own value is replaced).
  | { op: 'settle'; reservation: Reservation; actualMicroUsd: number; failed?: 'failed'; fn?: string; model?: string; answeredModel?: string; nowMs?: number }
  | { op: 'release'; reservation: Reservation; nowMs?: number }
  | { op: 'totalSpend'; month: MonthKey };
export interface LedgerResults { getUsage: UsageRecord; claim: ClaimResult; claimIk: IkClaimResult; settle: null; release: null;
  totalSpend: number }
export type LedgerKeys = (op: LedgerOp) => string[];                         // ledger.ts: ledgerKeys
export type ApplyLedgerOp = <O extends LedgerOp>(values: ReadonlyMap<string, unknown>, op: O)
  => { result: LedgerResults[O['op']]; writes: Map<string, unknown> };     // ledger.ts: applyLedgerOp
// ledgerDo.ts: `export class UsageLedgerDO { constructor(state: DurableObjectState, env: unknown); fetch(req: Request):
// Promise<Response> }`. It takes a LedgerOp as JSON (POST) and answers 200 { result }, or 400 for a bad amount.
// Atomicity: each op reads its keys, applies, and writes, and no other op may run in between. Do NOT rely on
// input gates alone: the tests use a fake DurableObjectState that offers only asynchronous storage get/put/delete
// (single key, key array, or entries object) and blockConcurrencyWhile, with no gates. Run ops one at a time inside
// the instance (a promise chain), awaiting nothing but storage between read and write; say so in a comment.
// A write is awaited before the op answers, so a new instance over the same storage sees it. All writes of one op
// (puts and deletes) go out in ONE storage call, or are issued together with no await between them.
// createDoLedger uses ONE instance for everything: ns.idFromName(LEDGER_OBJECT_NAME), exported from ledgerDo.ts.
// A non-200 answer or a thrown fetch rejects the promise (RangeError for 400).
// ledger null, or a ledger that rejects before a paid call: every route that needs usage or spend (including /v1/me, which cannot read
// usage without it) answers 503 upstream_unavailable and calls no model. A full ceiling is 429 spend_ceiling_reached.
export interface RouterDeps { verify: VerifyGoogleIdToken; fetchJwks: FetchGoogleJwks; allowList: AllowList; ledger: UsageLedger | null;
  now(): Date
  // PLAN3 3c: called after a Request more is stored (the mail slot). Absent = no-op. Never gets more than the row.
  onMoreRequest?: (row: import('@arzi/core/limits').MoreRequestRow) => Promise<void> }
// matterId is the draft's DraftMeta.id, an opaque UUID, never a title or a name; anything else gives 400 bad_request.
// maxCostMicroUsd must be a non-negative safe integer; anything else gives 400 bad_request before the ledger.
// It is a conservative upper bound, never an estimate: it covers the input size, the output limit the call enforces
// and every billable feature of the call. A caller that cannot work it out refuses the request instead of guessing;
// 0 is only for a call that is really free.
// paper (PLAN3): what the call is for; absent = 'other'. Counted only, never refused on.
export type UsageNeed = { kind: Extract<UsageKind, 'draft'>; matterId: string; maxCostMicroUsd: number; paper?: PaperKey }
  | { kind: Extract<UsageKind, 'summaryReview'>; maxCostMicroUsd: number; paper?: PaperKey };
// ok: account is identity.sub; countsNew and reservation come from ledger.claim (false and null without need, and
// then record comes from ledger.getUsage). The caller settles or releases the reservation.
export type AuthorizeResult = { ok: true; email: string; account: AccountId; month: MonthKey; record: UsageRecord; limits: Limits;
  countsNew: boolean; reservation: Reservation | null } | { ok: false; response: Response };
// Order: sign-in, allow-list, need validation, then one ledger.claim (quota and ceiling in one atomic step, so a
// refusal counts and reserves nothing).
export type Authorize = (req: Request, env: Env, deps: RouterDeps, need?: UsageNeed) => Promise<AuthorizeResult>; // router.ts: authorize
export type HandleRequest = (req: Request, env: Env, deps: RouterDeps) => Promise<Response>;          // router.ts: handleRequest

// Private config only. One bounded non-streaming call, no caching, retries, fallback or server tools.
// maxInputTokens is a verified upper bound on billable input for the configured model, not a local estimate.
export interface ModelConfig {
  drafting: string; light: string; anthropicVersion: string; timeoutMs: number; messagesUrl: string;
  maxInputTokens: Record<string, number>; outputMode: 'json_schema' | 'forced_tool';
}
export type ParseModelConfig = (raw: string | undefined) => ModelConfig | null;                     // config.ts: parseModelConfig
// Messages docs: POST JSON, x-api-key, anthropic-version, system, messages, max_tokens.
// Default output_config.format {type: json_schema, schema} → JSON in a text block. Forced tool_choice
// with tools[].input_schema → tool_use.input ONLY on compatible models (newer models, 5.5 included, reject forced tool_choice).
// Map usage.input_tokens/output_tokens. max_tokens truncation is billed; never accept partial JSON as a draft.
export interface AnthropicTool { name: string; description: string; inputSchema: Record<string, unknown> }
export interface AnthropicCall { model: string; system: string; user: string; tool: AnthropicTool; maxOutputTokens: number }
// cutoff: true on a failed reply whose stop_reason was max_tokens (the answer was cut off at the output limit), kept
// even when the JSON it left behind cannot be parsed, so a reading route can answer it as cut off.
// answeredModel: the reply's own model text (at most 100 characters) on an ok or a billed outcome only; the key is
// absent otherwise. Nothing reads it yet: it is never logged and never sent to the browser.
export type AnthropicOutcome = { ok: true; toolInput: unknown; usage: TokenUsage; truncated: boolean; answeredModel?: string }
  | ({ ok: false; kind: 'http_error' | 'timeout' | 'network' | 'bad_response' | 'refusal'; status: number | null;
      retryable: boolean; cutoff?: true; answeredModel?: string }
      & ({ billing: 'none' | 'unknown' } | { billing: 'usage'; usage: TokenUsage }));
// Messages refusals (HTTP 200): output begun, or pre-output bio/frontier_llm/reasoning_extraction → billed;
// other documented pre-output refusals (including null category) → none. UNVERIFIED: recheck provider policy before release.
// HTTP errors (PROV decision 6): the provider says failed requests are not charged, so a documented error body
// ({type:'error', error:{type}}) with no usage and a status in UNBILLED_ERROR_STATUSES.anthropic (signaturesProvider.ts)
// → none, and the route releases. Any usage → usage; a timeout, a disconnect, 500, any other status and an unreadable
// body → unknown, settle in full.
export interface AnthropicDeps { apiKey: string; version: string; timeoutMs: number; fetchImpl: typeof fetch;
  messagesUrl: string; outputMode: ModelConfig['outputMode']; thinkingLevel?: ThinkingLevel }
export type CallAnthropic = (call: AnthropicCall, deps: AnthropicDeps) => Promise<AnthropicOutcome>;   // upstream/anthropic.ts: callAnthropic
// `doc.<docType>.<sectionKey>`: a section of a document type after version 1 (see signaturesNext.ts).
export type PromptName = 'system.common' | 'system.language.hi' | 'extract' | `section.${ModelSectionId}` | 'revise' | 'revise.changes' | 'support_check'
  | `doc.${string}.${string}` | `reading.${'summary' | 'review' | 'followup' | 'join'}`;  // reading.*: stream S1
export interface PromptRecord { version: string; text: string; tier: 'drafting' | 'light'; maxOutputTokens: number; toolDescription: string }
export interface PromptStore { get(name: PromptName): Promise<PromptRecord | null> }               // invalid JSON → null
export type CreatePromptStore = (kv: KVNamespace | undefined) => PromptStore;                    // prompts.ts
export type PromptNameFor = (req: ModelRequest) => PromptName;                                   // prompts.ts
export type ToolFor = (task: ModelTask, description: string, version?: 2) => AnthropicTool;   // upstream/toolSchemas.ts
// Only ARZI_PROMPTS prompt:<name> JSON. Prepend system.common to the selected task record. No fallback text.
// POST only. Check bytes and shape first. authorize(req, env, deps) WITHOUT need signs in and reads usage;
// return its refusal unchanged. Load config, prompts and prices after sign-in. Missing/unsafe → 503 not_configured.
// Use respond for all new replies. No body logging, storage or upstream error text. Await settlement, also pass
// its caught promise to waitUntil. Never lose a finished answer on settlement failure (see UsageLedger above).
export interface RouteDepsBase extends RouterDeps { authorize: Authorize; respond(status: number, body: unknown): Response; waitUntil(p: Promise<unknown>): void }
// Exactly one claim(account, month, {kind:'draft', matterId, maxCostMicroUsd}, limits) for ALL tasks,
// including extract and support_check. Same UUID across petition, stay and checks. Use claim.record for drafts.
// Refusal → 429; ledger unavailable → 503 upstream_unavailable. No upstream call in either case.
// Order: body check, sign-in, config+prompts+prices, estimate (upper bound), ONE claim, ONE upstream call, then exactly
// one of: billing 'usage' (success, truncation or billed failure) → settle(r, cost(usage)); 'unknown' (timeout,
// disconnect, ambiguous) → settle(r, r.microUsd), the reserved amount; 'none' (proven unbilled) → release(r), which
// gives the matter's draft back if no other claim for it is open or settled. Timeout 504, other failures 502.
export interface ModelRouteDeps extends RouteDepsBase, ProviderRouteDeps {
  prompts: PromptStore; callAnthropic: CallAnthropic; toolFor: ToolFor; promptNameFor: PromptNameFor;
  prices: Prices | null; config: ModelConfig | null; estimate: EstimateMaxCostFn; cost: CostMicroUsdFn; fetchImpl: typeof fetch;
}
export type HandleModel = (req: Request, env: Env, deps: ModelRouteDeps) => Promise<Response>;   // routes/model.ts: handleModel

// IK docs: HTTPS, Authorization: Token, Accept JSON; POST examples. Configure paths for search (formInput,
// zero-based pagenum), docmeta, doc and docfragment (formInput), with {docId} in document paths.
// docs[].tid/title/headline/docsource, doc HTML and fragment headline documented. Exact meta/date/citation
// fields, missing-doc signal, charges and licence terms unverified. Ambiguous replies fail, never not_found.
export interface IkConfig {
  baseUrl: string; paths: Record<IkOperation, string>; timeoutMs: number; attribution: IkAttribution;
  terms: { approved: boolean; allowModelTransfer: boolean; allowSessionCache: boolean };
}
export type ParseIkConfig = (raw: string | undefined) => IkConfig | null;                        // upstream/indianKanoon.ts
export type IkUpstream<T> = { kind: 'found'; value: T } | { kind: 'not_found'; charged: boolean | 'unknown' }
  | { kind: 'failed'; reason: 'http_error' | 'timeout' | 'network' | 'bad_response'; charged: boolean | 'unknown' };
export interface IkApi { search(q: string, page: number): Promise<IkUpstream<IkSearchHit[]>>; meta(docId: string): Promise<IkUpstream<IkDocMeta>>;
  doc(docId: string): Promise<IkUpstream<{ meta: IkDocMeta; text: string }>>; fragment(docId: string, q: string): Promise<IkUpstream<string[]>> }
export type CreateIkApi = (d: { token: string; config: IkConfig; fetchImpl: typeof fetch }) => IkApi;   // upstream/indianKanoon.ts
export type HtmlToText = (html: string) => string;                                                    // upstream/indianKanoon.ts
// One claimIk at the price upper bound before any lookup. Settle full if charged/unknown, zero if known free.
// Cap → 429, unavailable ledger → 503. Only a definite miss returns 200 found:false (search: empty hits).
// Reject unapproved terms. Send attribution and permissions on successes; return plain text only.
export interface IkRouteDeps extends RouteDepsBase { ik: IkApi | null; config: IkConfig | null; prices: Prices | null; ikCost: IkCostFn }
export type HandleIk = (req: Request, env: Env, deps: IkRouteDeps, op: IkOperation) => Promise<Response>; // routes/ik.ts

// Dictation: POST /v1/dictate. One speech call through the Workers AI binding and one claim. The claim is kept
// once the call has started (also on a failure or timeout); it is released only when the call was never made
// ('not_started') or the service refused before working ('allocation_used_up').
// The adapter calls ai.run(model, { audio, language, initial_prompt }) with a time limit and reads only the text field.
export interface SpeechRequest {
  model: string; audio: string; language: string; initialPrompt: string; timeoutMs: number
  /** Personal words from the settings box; optional, appended to the built-in hint within its length cap. */
  words?: string
}
export type SpeechOutcome = { ok: true; text: string }
  | { ok: false; reason: 'failed' | 'not_started' | 'allocation_used_up' };
export type CallSpeech = (ai: AiBinding, request: SpeechRequest) => Promise<SpeechOutcome>;   // upstream/speech.ts: callSpeech
export type PromptForLanguage = (language: DictationLanguage) => string;                       // core dictationWords.ts: promptFor
export interface DictationRouteDeps extends RouteDepsBase {
  ai: AiBinding | null; config: DictationConfig | null; limits: DictationLimits | null;
  dictationLedger: DictationLedger | null; callSpeech: CallSpeech; promptFor: PromptForLanguage;
}
export type HandleDictate = (req: Request, env: Env, deps: DictationRouteDeps) => Promise<Response>; // routes/dictate.ts: handleDictate
