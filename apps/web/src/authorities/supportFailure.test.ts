import { describe, expect, it } from 'vitest';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import type { SupportRefusal } from './supportFailure';
import { supportFailureKey } from './supportFailure';

const r = (code: SupportRefusal['code'], status: number, retryable = false): SupportRefusal =>
  ({ ok: false, code, status, retryable, message: 'Server words that must never show: Zorvan Quillfeather' });

describe('supportFailureKey', () => {
  it.each<[SupportRefusal['code'], number, string]>([
    ['quota_exceeded', 429, 's2cite.support.refused.cap'],
    ['spend_ceiling_reached', 429, 's2cite.support.refused.cap'],
    ['not_configured', 503, 's2cite.support.refused.not_configured'],
    ['unauthenticated', 401, 's2cite.support.refused.signed_out'],
    ['not_allowed', 403, 's2cite.support.refused.not_allowed'],
    ['unmasked_name', 0, 's2cite.support.refused.unmasked'],
    ['network', 0, 's2cite.support.refused.network'],
    ['upstream_error', 502, 's2cite.support.refused.service'],
    ['upstream_timeout', 504, 's2cite.support.refused.service'],
    ['upstream_unavailable', 503, 's2cite.support.refused.service'],
    ['payload_too_large', 413, 's2cite.support.refused.too_long'],
    ['ik_cap_reached', 429, 's2cite.support.refused.cap'],
  ])('%s -> %s', (code, status, key) => {
    expect(supportFailureKey(r(code, status))).toBe(key);
  });
  it('every key it can give is in the catalogue in both languages', () => {
    const codes = ['quota_exceeded', 'not_configured', 'unauthenticated', 'not_allowed', 'unmasked_name', 'network',
      'upstream_error', 'payload_too_large', 'invalid_output', 'bad_request', 'internal'] as SupportRefusal['code'][];
    for (const code of codes) {
      const key = supportFailureKey(r(code, 500));
      expect(s2CiteWords[key]?.en).toBeTruthy();
      expect(s2CiteWords[key]?.hi).toBeTruthy();
    }
  });
  it('an unknown code still gives a plain reason, never the server message', () => {
    const key = supportFailureKey(r('something_new' as SupportRefusal['code'], 500));
    expect(key).toBe('s2cite.support.refused.service');
  });
});
