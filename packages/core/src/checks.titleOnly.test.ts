// A judgment held by title only cannot be confirmed as the judgment a lookup answers, even when the titles agree.
// Invented names only.
import { describe, expect, it } from 'vitest'
import { identityFromMeta } from './checks'

const NOW = '2030-01-15T12:00:00Z'
const meta = { docId: '12345', title: 'Zorvan Quillfeather v. State', court: 'Example High Court',
  date: '2029-05-02', citations: ['2031 ZZ 101'] }

describe('identityFromMeta with a title-only claim', () => {
  it('does not call it found when the lookup answers a judgment of the same title', () => {
    const result = identityFromMeta({ title: meta.title, citation: '', court: '', date: null },
      { kind: 'found', meta }, NOW)
    expect(result.identity).toBe('details_differ')
    expect(result.differingFields).toEqual(['citation', 'court', 'date'])
  })
})
