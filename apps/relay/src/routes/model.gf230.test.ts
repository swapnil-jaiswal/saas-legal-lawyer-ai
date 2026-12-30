// The real relay parser takes the app's own day as it is written after masking, and refuses a day that carries a mark:
// that is why masking must never touch it. The producer's side is apps/web/src/drafting/outgoing.today.test.ts.
import { describe, expect, it } from 'vitest'
import { parseRequest } from './model'

const MATTER = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f'
const TODAY = '2026-12-30'

describe('the app day under today in the relay parser (gf230)', () => {
  it('accepts the unchanged day on an extract request', () => {
    const parsed = parseRequest({ task: 'extract', matterId: MATTER, requestId: 'r-1',
      maskedText: 'The parcel reached the shop.', today: TODAY })
    expect(parsed).not.toBeNull()
    expect(parsed).toMatchObject({ task: 'extract', today: TODAY, maskedText: 'The parcel reached the shop.' })
  })

  it('refuses a day that carries a masked mark instead of the plain date', () => {
    expect(parseRequest({ task: 'extract', matterId: MATTER, requestId: 'r-1',
      maskedText: 'The parcel reached the shop.', today: '2026-12-[[PARTY_1]]' })).toBeNull()
  })
})
