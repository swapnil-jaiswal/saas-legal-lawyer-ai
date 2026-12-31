// An old draft (no paperLayout mark) keeps the rule it shipped with: a name holding only an invisible character
// still reads as a name, as at 1.56.1. A new draft reads it through the wider visible-text rule.
import { describe, expect, it } from 'vitest'
import { causeTitle, emptyMatter } from './matterOps'
import { memoParticularsMissing } from './parts'
import type { MatterBodyV1 } from './matter'

const matter = (layout?: number): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'petition',
  ...(layout === undefined ? {} : { paperLayout: layout }),
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: '\u200b', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '', address: 'Invented address' },
  ],
} as unknown as MatterBodyV1)

describe('an invisible-only name in an old draft', () => {
  it('still counts as a named petitioner in the cause title', () => {
    expect(causeTitle(matter()).petitioners).toHaveLength(1)
    expect(causeTitle(matter(2)).petitioners).toHaveLength(0)
  })

  it('still counts for the memo particulars note', () => {
    const alone = (layout?: number): MatterBodyV1 => ({ ...matter(layout), parties: [matter(layout).parties[0]!] } as MatterBodyV1)
    expect(memoParticularsMissing(alone())).toBe(true)
    expect(memoParticularsMissing(alone(2))).toBe(false)
  })
})
