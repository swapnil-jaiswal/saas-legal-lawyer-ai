// The search rule on the real masking code; outgoing.test.ts judges the builder with a stand-in.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { buildOutgoing } from './outgoing';

describe('a search that holds a party name in another spelling', () => {
  const map = buildMaskMapFromParties([{ id: 'p1', name: 'Smt. Rafiq Zorvan', aliases: [], order: 0 }])
  it.each(['rafiq-zorvan', 'Rafiq Zorvan notice', 'Raﬁq Zorvan', 'rafiq.zorvan1983', 'rafiq‍zorvan'])('is refused and not masked: %s', (query) => {
    expect(buildOutgoing('search', { query, page: 0 }, map)).toMatchObject({ ok: false, code: 'unmasked_name' })
  })
  it('lets an ordinary search through', () => {
    expect(buildOutgoing('search', { query: 'dismissal without notice', page: 0 }, map).ok).toBe(true)
  })
})
