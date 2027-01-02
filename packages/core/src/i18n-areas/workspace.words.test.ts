// What the screen says after "Draft again" on a verification clause the advocate changed by hand.
import { describe, expect, it } from 'vitest'
import { workspaceWords } from './workspace'

describe('workspace words: a verification clause changed by hand', () => {
  const kept = workspaceWords['workspace.msg.verification_hand_kept']

  it('says that the clause stays as it is and never that it was drafted', () => {
    expect(kept?.en).toBe(
      'You changed this clause yourself, so it stays as it is. Check it against the paragraphs and correct it by hand.')
    expect(kept?.en).not.toMatch(/drafted/i)
  })

  it('has a Hindi line of its own, in Devanagari only', () => {
    expect(kept?.hi).toMatch(/[\u0900-\u097F]/)
    expect(kept?.hi).not.toMatch(/[A-Za-z]/)
    expect(kept?.hi).not.toContain('तैयार')
  })
})
