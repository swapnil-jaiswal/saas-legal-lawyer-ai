// An authority added from a search hit carries no court or date when the hit has none; that missing detail is not
// known yet, never a difference against the judgment the lookup finds. Invented names only.
import { describe, expect, it } from 'vitest'
import { identityFromMeta } from './checks'

const NOW = '2030-01-15T12:00:00Z'
const claimed = { title: 'Zorvan Quillfeather v. State', citation: '2031 ZZ 101', court: 'Example High Court', date: '2029-05-02' }
const meta = { docId: '12345', title: claimed.title, court: claimed.court, date: claimed.date, citations: ['2031 ZZ 101'] }

describe('identityFromMeta with a detail the search hit did not carry', () => {
  it('does not report a difference for an empty court when the lookup found one', () => {
    for (const empty of ['', '   ', '\t']) {
      expect(identityFromMeta({ ...claimed, court: empty }, { kind: 'found', meta }, NOW))
        .toEqual({ identity: 'found', differingFields: [] })
    }
  })

  it('does not report a difference for a missing date when the lookup found one', () => {
    expect(identityFromMeta({ ...claimed, date: null }, { kind: 'found', meta }, NOW))
      .toEqual({ identity: 'found', differingFields: [] })
  })

  it('still reports a typed court or date that really differs', () => {
    expect(identityFromMeta({ ...claimed, court: 'Other Court', date: '2029-05-03' }, { kind: 'found', meta }, NOW))
      .toEqual({ identity: 'details_differ', differingFields: ['court', 'date'] })
  })
})
