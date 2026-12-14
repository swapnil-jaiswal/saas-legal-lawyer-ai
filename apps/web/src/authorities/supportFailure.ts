// S2-5: the plain reason a support check did not run, from the refusal the client got. Returns a catalogue key from
// s2CiteWords ('s2cite.support.refused.*'). Never the server's message, never the claim or the passage.
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import type { CallResult } from '../contract';

export type SupportRefusal = Extract<CallResult<unknown>, { ok: false }>;

/** The reason for a refusal this build has no plainer words for: the service gave no usable answer. */
const SERVICE_REASON = 's2cite.support.refused.service';

// The relay's code decides, never its message and never the HTTP status: a sheet handed back at 502 and a fetch that
// never left the browser both carry status 0 and must not be read as the same thing. Three codes mean the same money
// limit, so they share one line. Every code not named here (invalid_output, bad_request, internal, not_found,
// origin_not_allowed, method_not_allowed, and any code added later than this build) means the service did not answer
// in a way that could be used, so it takes SERVICE_REASON: the advocate is told the truth and asked to try later.
const KEY_BY_CODE: Readonly<Partial<Record<SupportRefusal['code'], string>>> = {
  quota_exceeded: 's2cite.support.refused.cap',
  spend_ceiling_reached: 's2cite.support.refused.cap',
  ik_cap_reached: 's2cite.support.refused.cap',
  not_configured: 's2cite.support.refused.not_configured',
  unauthenticated: 's2cite.support.refused.signed_out',
  not_allowed: 's2cite.support.refused.not_allowed',
  unmasked_name: 's2cite.support.refused.unmasked',
  network: 's2cite.support.refused.network',
  upstream_error: 's2cite.support.refused.service',
  upstream_timeout: 's2cite.support.refused.service',
  upstream_unavailable: 's2cite.support.refused.service',
  payload_too_large: 's2cite.support.refused.too_long',
};

/**
 * The catalogue key for this refusal. The row is checked against the catalogue before it is returned: a key with no
 * words would reach the panel as its own name, so a missing one falls back on the service reason instead.
 */
export const supportFailureKey = (r: SupportRefusal): string => {
  const key = KEY_BY_CODE[r?.code] ?? SERVICE_REASON;
  return s2CiteWords[key]?.en ? key : SERVICE_REASON;
};
