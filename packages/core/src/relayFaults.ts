// N5: what an advocate reads when a relay call fails, on the three routes that call a paid service (model, reading and
// Indian Kanoon). The relay's own message is English and some of it speaks to the owner, so it is never shown: every
// code of ./api.ts (and the three refusals the browser raises itself) is mapped here to one class of plain words, and
// the catalogue says that class in English and Hindi.
//
// Each fault carries the four things the advocate needs: what happened, whether their text is safe, whether the call
// counted against an allowance, and what to do now. A Try again button is offered only where pressing again is worth
// it: the service was busy, took too long, or could not be reached. The app never repeats a paid call on its own
// (automatic is always false), so a press is the advocate's own decision and nothing is charged before it.

export const RELAY_ROUTES = ['model', 'reading', 'ik'] as const;
export type RelayRoute = (typeof RELAY_ROUTES)[number];

/** Every code the browser can receive from the three routes: the relay's own and the refusals raised in the browser. */
export const FAULT_CODES = ['bad_request', 'unauthenticated', 'not_allowed', 'origin_not_allowed', 'not_found',
  'method_not_allowed', 'quota_exceeded', 'spend_ceiling_reached', 'ik_cap_reached', 'service_paused',
  'upstream_unavailable', 'upstream_busy', 'internal',
  'payload_too_large', 'not_configured', 'upstream_error', 'upstream_timeout',
  'network', 'invalid_output', 'unmasked_name', 'truncated', 'extract_cut_off'] as const;
export type FaultCode = (typeof FAULT_CODES)[number];

/** One group of words: what happened and what to do now. */
export type FaultClass = 'busy' | 'busy_uncertain' | 'timeout' | 'no_connection' | 'signed_out' | 'not_allowed' | 'wrong_address'
  | 'unmasked' | 'service' | 'paused' | 'allowance' | 'follow_up' | 'follow_up_uncertain' | 'spend' | 'not_configured'
  | 'too_long' | 'cut_off' | 'cut_off_facts' | 'bad_answer' | 'cap';

/** Whether the call was counted against an allowance: it never was, or the app cannot tell. */
export type CountState = 'not_counted' | 'unknown';

/** Codes whose words are the same on every route: the same thing went wrong and the same step clears it. */
const SHARED_CLASSES: readonly FaultClass[] = ['busy', 'busy_uncertain', 'timeout', 'no_connection', 'signed_out',
  'not_allowed', 'wrong_address', 'unmasked', 'service', 'paused'];

/** Codes whose words depend on the route, because the allowance, the unit and the next step differ. */
export const ROUTE_CLASSES: Readonly<Record<RelayRoute, readonly FaultClass[]>> = {
  model: ['allowance', 'spend', 'not_configured', 'too_long', 'cut_off', 'cut_off_facts', 'bad_answer'],
  reading: ['allowance', 'follow_up', 'follow_up_uncertain', 'spend', 'not_configured', 'too_long', 'cut_off', 'bad_answer'],
  ik: ['cap', 'not_configured', 'too_long', 'bad_answer'],
};

/** Pressing again is worth it only for these: busy, too slow, or no connection. Everything else needs another step. */
const RETRYABLE: ReadonlySet<FaultCode> = new Set<FaultCode>(['network', 'upstream_unavailable', 'upstream_busy',
  'upstream_timeout', 'internal']);

/**
 * Codes refused before any billable work: nothing was drafted, read or searched, so no allowance was used. The rest
 * (a bad answer, a timeout, an error on the app side, or a connection that dropped after the request went out) may
 * have reached the paid service, and the app says it cannot tell instead of pretending. The relay sends
 * upstream_unavailable only when the provider was proven unbilled (or before any claim), so it stays here.
 */
const NEVER_COUNTED: ReadonlySet<FaultCode> = new Set<FaultCode>(['bad_request', 'unauthenticated', 'not_allowed',
  'origin_not_allowed', 'not_found', 'method_not_allowed', 'quota_exceeded', 'spend_ceiling_reached', 'ik_cap_reached',
  'service_paused', 'not_configured', 'payload_too_large', 'upstream_unavailable', 'unmasked_name']);

/** Which words one code reads as on each route. Every code appears in every route: a route can say its own truth. */
const CLASS_OF: Readonly<Record<RelayRoute, Readonly<Record<FaultCode, FaultClass>>>> = {
  model: {
    bad_request: 'wrong_address',
    unauthenticated: 'signed_out',
    not_allowed: 'not_allowed',
    origin_not_allowed: 'wrong_address',
    not_found: 'wrong_address',
    method_not_allowed: 'wrong_address',
    quota_exceeded: 'allowance',
    spend_ceiling_reached: 'spend',
    ik_cap_reached: 'service',
    service_paused: 'paused',
    upstream_unavailable: 'busy',
    upstream_busy: 'busy',
    internal: 'service',
    payload_too_large: 'too_long',
    not_configured: 'not_configured',
    upstream_error: 'bad_answer',
    upstream_timeout: 'timeout',
    network: 'no_connection',
    invalid_output: 'bad_answer',
    unmasked_name: 'unmasked',
    truncated: 'cut_off',
    extract_cut_off: 'cut_off',
  },
  reading: {
    bad_request: 'wrong_address',
    unauthenticated: 'signed_out',
    not_allowed: 'not_allowed',
    origin_not_allowed: 'wrong_address',
    not_found: 'wrong_address',
    method_not_allowed: 'wrong_address',
    quota_exceeded: 'allowance',
    spend_ceiling_reached: 'spend',
    ik_cap_reached: 'service',
    service_paused: 'paused',
    upstream_unavailable: 'busy',
    upstream_busy: 'busy',
    internal: 'service',
    payload_too_large: 'too_long',
    not_configured: 'not_configured',
    upstream_error: 'bad_answer',
    upstream_timeout: 'timeout',
    network: 'no_connection',
    invalid_output: 'bad_answer',
    unmasked_name: 'unmasked',
    truncated: 'cut_off',
    extract_cut_off: 'cut_off',
  },
  ik: {
    bad_request: 'wrong_address',
    unauthenticated: 'signed_out',
    not_allowed: 'not_allowed',
    origin_not_allowed: 'wrong_address',
    not_found: 'wrong_address',
    method_not_allowed: 'wrong_address',
    quota_exceeded: 'service',
    spend_ceiling_reached: 'service',
    ik_cap_reached: 'cap',
    service_paused: 'paused',
    upstream_unavailable: 'busy',
    upstream_busy: 'busy',
    internal: 'service',
    payload_too_large: 'too_long',
    not_configured: 'not_configured',
    upstream_error: 'bad_answer',
    upstream_timeout: 'timeout',
    network: 'no_connection',
    invalid_output: 'bad_answer',
    unmasked_name: 'unmasked',
    truncated: 'bad_answer',
    extract_cut_off: 'bad_answer',
  },
};

/**
 * A code whose words differ from its fault class: the facts reading's cut-off keeps the cut_off class so the notice
 * offers Try again and counts it like a section cut-off, but it has words of its own because no section is involved.
 */
const WORD_CLASS_OF: Readonly<Partial<Record<`${RelayRoute}.${FaultCode}`, FaultClass>>> = {
  'model.extract_cut_off': 'cut_off_facts',
  // A busy answer that may have billed must not say the call was not taken; the counted line says the app cannot tell.
  'model.upstream_busy': 'busy_uncertain',
  'reading.upstream_busy': 'busy_uncertain',
  'ik.upstream_busy': 'busy_uncertain',
};

export const RETRY_KEY = 'relay_fault.try_again';
export const NO_AUTO_KEY = 'relay_fault.no_auto';
export const SAFE_KEY = 'relay_fault.safe';

export interface RelayFault {
  route: RelayRoute;
  /** The code that was read, or 'internal' for a code this build does not know. */
  code: FaultCode;
  faultClass: FaultClass;
  /** A Try again press makes sense: busy, too slow, or no connection. */
  retryable: boolean;
  /** Never true: a paid call is only sent again when the advocate presses. */
  automatic: false;
  counted: CountState;
  keys: {
    happened: string;
    now: string;
    safe: string;
    counted: string;
    tryAgain: string;
    noAuto: string;
  };
}

const isRoute = (route: string): route is RelayRoute => (RELAY_ROUTES as readonly string[]).includes(route);
const isFaultCode = (code: string): code is FaultCode => (FAULT_CODES as readonly string[]).includes(code);
/** True for a code this build knows, so a caller can tell a relay refusal from a stage name of its own. */
export const isKnownFaultCode = isFaultCode;

/** The catalogue key of one part of a class: shared words when the class reads the same on every route. */
const classKey = (route: RelayRoute, faultClass: FaultClass, part: 'happened' | 'now'): string =>
  SHARED_CLASSES.includes(faultClass)
    ? `relay_fault.shared.${faultClass}.${part}`
    : `relay_fault.${route}.${faultClass}.${part}`;

/**
 * The words for one failed call. An unknown route reads as the model route and an unknown code as an error on the
 * app's side, so a code added later still shows plain words and never the relay's own message. `asked` is what was
 * asked of the relay. The relay answers a follow-up question refused with quota_exceeded both when the month's
 * allowance is used up and when this reading's follow-up questions are used up (ledgerDoc.ts). `month` is the month's
 * count the app holds: 'used_up' or 'left' chooses the exact words; null (no count held) says what is true for both.
 */
export const relayFault = (route: RelayRoute | string, code: FaultCode | string | null | undefined,
  asked?: 'summary' | 'review' | 'followup', month?: 'used_up' | 'left' | null): RelayFault => {
  const r: RelayRoute = isRoute(route) ? route : 'model';
  const c: FaultCode = typeof code === 'string' && isFaultCode(code) ? code : 'internal';
  const faultClass = CLASS_OF[r][c];
  const followUp = asked === 'followup' && r === 'reading' && c === 'quota_exceeded';
  const wordClass = (followUp
    ? month === 'used_up' ? 'allowance' : month === 'left' ? 'follow_up' : 'follow_up_uncertain'
    : WORD_CLASS_OF[`${r}.${c}`]) ?? faultClass;
  const counted: CountState = NEVER_COUNTED.has(c) ? 'not_counted' : 'unknown';
  return {
    route: r,
    code: c,
    faultClass,
    retryable: RETRYABLE.has(c),
    automatic: false,
    counted,
    keys: {
      happened: classKey(r, wordClass, 'happened'),
      now: classKey(r, wordClass, 'now'),
      safe: SAFE_KEY,
      counted: `relay_fault.${r}.counted.${counted}`,
      tryAgain: RETRY_KEY,
      noAuto: NO_AUTO_KEY,
    },
  };
};

/** The same answer as relayFault, for a caller that only needs to know whether to offer the button. */
export const isRetryableFault = (code: FaultCode | string | null | undefined): boolean =>
  typeof code === 'string' && isFaultCode(code) && RETRYABLE.has(code);

/** The route of a path, for a caller that holds the path and not the operation. */
export const routeOfPath = (path: string): RelayRoute | null => {
  if (path.startsWith('/v1/model')) return 'model';
  if (path.startsWith('/v1/reading')) return 'reading';
  if (path.startsWith('/v1/ik/')) return 'ik';
  return null;
};
