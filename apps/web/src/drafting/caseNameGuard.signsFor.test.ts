// The person a deponent signs for goes out hidden in a second paper of the case and comes back as his own name,
// never as the deponent's name. Invented names only.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1, Party } from '@arzi/core/matter'
import { matterOf, stampOf } from '@arzi/core/caseFixtures'
import { peopleWithParties } from '@arzi/core/casePeople'
import { buildMaskMapFromParties, mask, unmask } from '@arzi/core/masking'
import { guardRequest } from './caseNameGuard'

const deponent: Party = { id: 'd1', role: 'deponent', order: 1, name: 'Ram Prasad', aliases: [], description: '',
  signingAs: 'guardian', signingFor: 'Aarav Sharma' }
const matter = (): MatterBodyV1 => matterOf({ docTypeId: 'petition', parties: [{ ...deponent }],
  caseRegister: { version: 1, state: 'in', links: [] } } as unknown as Partial<MatterBodyV1>)

describe('the person signed for in a second paper of the case', () => {
  it('goes out hidden and comes back as his own name, never as the deponent', () => {
    const people = peopleWithParties([], [deponent], stampOf())
    const text = 'The minor Aarav Sharma was turned out'
    const guarded = guardRequest({ matter: matter(), people, build: () => ({ texts: [text] }),
      newId: stampOf('g').newId, names: { choices: null, leaves: {} } })
    expect(guarded.added).toContain('Aarav Sharma')
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const masked = mask(text, map)
    expect(masked).not.toContain('Aarav Sharma')
    expect(masked).not.toContain('Ram Prasad')
    expect(masked).toContain('[[PARTY_')
    expect(unmask(masked, map)).toBe(text)
    expect(unmask(masked, map)).not.toContain('Ram Prasad')
  })
})
