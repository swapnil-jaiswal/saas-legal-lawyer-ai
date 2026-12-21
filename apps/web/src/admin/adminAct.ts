// Admin page v1, piece W3: helpers the advocate table, drawer and add form share. Counts only: nothing here ever sees
// a matter id, a document id or a grant.
import type { BonusKind, RefusedBy } from '@arzi/core/apiAdmin';
import { toIndiaTime } from '@arzi/core/indiaTime';
import type { AdminCall } from '../contractAdmin';

const pad = (value: number): string => String(value).padStart(2, '0');

/** Any instant on the Indian clock: dd-mm-yyyy hh:mm IST, the same shape the app uses for sync times. */
export const formatIst = (ms: number): string => {
  const india = toIndiaTime(ms);
  const date = `${pad(india.getUTCDate())}-${pad(india.getUTCMonth() + 1)}-${india.getUTCFullYear()}`;
  return `${date} ${pad(india.getUTCHours())}:${pad(india.getUTCMinutes())} IST`;
};

/** A new idempotency id for one change. The caller keeps it for the retry life of that change. */
export const newIdempotencyId = (): string => crypto.randomUUID();

const KIND_LABEL: Record<BonusKind, string> = {
  drafts: 'Drafts',
  summaryReview: 'Summary review',
  ikMicroUsd: 'IK spend',
  dictationSeconds: 'Dictation',
};

export const kindLabel = (kind: BonusKind): string => KIND_LABEL[kind];

/** Micro-USD as dollars. An amount under one cent keeps its small digits, so it never reads as $0.00. */
export const dollars = (micro: number): string =>
  micro > 0 && micro < 10_000
    ? `$${(micro / 1_000_000).toFixed(6).replace(/0+$/, '')}`
    : `$${(micro / 1_000_000).toFixed(2)}`;

/** A count in its own unit: micro-USD as dollars, everything else as a plain number (unitSuffix names seconds). */
export const formatCount = (kind: BonusKind, value: number): string =>
  kind === 'ikMicroUsd' ? dollars(value) : String(value);

/** ` s` after a figure in seconds, nothing after the others. */
export const unitSuffix = (kind: BonusKind): string => (kind === 'dictationSeconds' ? ' s' : '');

/** An extra as the change log says it: `5 drafts`, `$1.00 of Indian Kanoon spend`. */
export const extraText = (kind: BonusKind, amount: number): string => {
  switch (kind) {
    case 'drafts':
      return amount === 1 ? '1 draft' : `${amount} drafts`;
    case 'summaryReview':
      return amount === 1 ? '1 summary review' : `${amount} summary reviews`;
    case 'ikMicroUsd':
      return `${formatCount(kind, amount)} of Indian Kanoon spend`;
    case 'dictationSeconds':
      return amount === 1 ? '1 second of dictation' : `${amount} seconds of dictation`;
  }
};

/** The unit of the extra amount typed in the drawer, for the kinds where a bare number would mislead. */
export const amountHint = (kind: BonusKind): string | null => {
  if (kind === 'ikMicroUsd') return 'In micro-USD: 1000000 is $1.00.';
  if (kind === 'dictationSeconds') return 'In seconds: 60 is one minute.';
  return null;
};

const REFUSAL_LABEL: Record<NonNullable<RefusedBy>, string> = {
  paused: 'Paused',
  not_allowed: 'Not allowed',
  drafts: 'Drafts limit',
  summaryReview: 'Summary review limit',
  modelSpend: 'Model spend ceiling',
  ikAccount: 'IK account limit',
  ikTotal: 'IK month ceiling',
  dictationAccount: 'Dictation limit',
  dictationTotal: 'Dictation day ceiling',
};

export const refusalLabel = (reason: NonNullable<RefusedBy>): string => REFUSAL_LABEL[reason];

/** A failed admin call in plain words, and whether clicking Retry is safe and useful (the same id is reused then). */
export interface ActFailure {
  text: string;
  retryable: boolean;
}

const refusedText = (code: string): string => {
  // SG7: one allow-list change in flight per email; the relay answers 409 busy while another is still finishing.
  if (code === 'busy') return 'Another change for this advocate is still finishing. Try again in a minute.';
  if (code === 'bonus_cap_reached') return 'That is more extra allowance than can be given. Choose a smaller amount.';
  if (code === 'rate_limited') return 'Too many changes in a short time. Wait a while, then try again.';
  if (code === 'bad_request') return 'The relay did not accept these values. Check them and try again.';
  return `The relay refused the change (${code}).`;
};

export const actFailure = (call: Exclude<AdminCall<unknown>, { ok: true }>): ActFailure => {
  if (call.kind === 'gone') return { text: 'This page is not available.', retryable: false };
  if (call.kind === 'network') {
    return { text: 'The connection failed. Retry is safe; the change is not applied twice.', retryable: true };
  }
  // A 503 after the gate: the write may or may not have been recorded, so the same id is retried.
  if (call.status === 503) {
    // The admin client marks a 200 answer it could not read as 503 with upstream_error (the change may have gone
    // through, so the same id is safe to repeat); the words say the answer could not be read, not that the relay
    // was out of reach.
    if (call.code === 'upstream_error') {
      return { text: "The relay's answer could not be read. Try again.", retryable: true };
    }
    return { text: 'The change did not finish. Retry is safe; it is not applied twice.', retryable: true };
  }
  return { text: refusedText(call.code), retryable: false };
};
