// Input checks of the one outgoing producer: a malformed request is refused before any body exists.
import { describe, expect, it } from 'vitest';
import { MAX_IK_QUERY_CHARS } from '@arzi/core/api';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import type { OutgoingBodies } from '@arzi/core/api';
import { buildOutgoing } from './outgoing';

const map = buildMaskMapFromParties([{ id: 'p1', name: 'Zorvan Quillfeather', aliases: [], order: 1 }]);
const ids = { matterId: 'matter-1', requestId: 'request-1' };
const code = (r: ReturnType<typeof buildOutgoing>) => (r.ok ? 'ok' : r.code);
const send = (op: keyof OutgoingBodies, request: unknown) =>
  buildOutgoing(op, request as OutgoingBodies[typeof op], map);

describe('refusing a malformed request', () => {
  it('refuses a request that has no matter id or no request id', () => {
    expect(code(send('model', { ...ids, matterId: '', task: 'extract', maskedText: 'text' }))).toBe('bad_request');
    expect(code(send('model', { ...ids, requestId: '', task: 'extract', maskedText: 'text' }))).toBe('bad_request');
  });

  it('refuses an extract whose text is empty or only whitespace', () => {
    expect(code(send('model', { ...ids, task: 'extract', maskedText: '' }))).toBe('bad_request');
    expect(code(send('model', { ...ids, task: 'extract', maskedText: '   \n\t' }))).toBe('bad_request');
  });

  it('refuses a support check that has no passage', () => {
    expect(code(send('model', { ...ids, task: 'support_check', proposition: 'a claim' }))).toBe('bad_request');
  });

  it('refuses a revision that has no current section', () => {
    const request = { ...ids, task: 'revise_section', sectionId: 'facts', matter: {}, context: [], authorities: [],
      instruction: 'Shorten it' };
    expect(code(send('model', request))).toBe('bad_request');
  });

  it('refuses a search whose text is only whitespace', () => {
    expect(code(send('search', { query: '   ', page: 0 }))).toBe('bad_request');
  });

  it('refuses a fractional page number', () => {
    expect(code(send('search', { query: 'dismissal without notice', page: 1.5 }))).toBe('bad_request');
  });

  it('refuses a fragment with no search text or one longer than the limit', () => {
    expect(code(send('fragment', { docId: '1234', query: '' }))).toBe('bad_request');
    expect(code(send('fragment', { docId: '1234', query: 'x'.repeat(MAX_IK_QUERY_CHARS + 1) }))).toBe('bad_request');
  });

  it('refuses a fragment or a document lookup whose document id is not numeric', () => {
    expect(code(send('fragment', { docId: 'abc', query: 'hearing' }))).toBe('bad_request');
    expect(code(send('meta', { docId: 'abc' }))).toBe('bad_request');
  });

  it('accepts a search text exactly at the length limit', () => {
    expect(code(send('search', { query: 'x'.repeat(MAX_IK_QUERY_CHARS), page: 0 }))).toBe('ok');
  });

  it('accepts a twelve-digit document id', () => {
    expect(code(send('meta', { docId: '123456789012' }))).toBe('ok');
  });
});
