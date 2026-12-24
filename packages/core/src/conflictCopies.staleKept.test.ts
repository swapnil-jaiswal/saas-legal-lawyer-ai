// Taking one paragraph from Compare redrafts nothing: the paragraphs already there still rest on what changed, so the
// section stays stale and the download stays held for a register change.
import { describe, expect, it } from 'vitest'
import { takeParagraphIntoSection } from './conflictCopies'
import { registerBlocks } from './caseFlags'
import { CASE_STALE_REASON } from './caseTypes'
import { emptyMatter } from './matterOps'
import { appendRevision } from './sections'
import type { MatterBodyV1, Paragraph } from './matter'

const AT = '2026-12-24T00:00:00.000Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })

describe('a paragraph taken into a stale section', () => {
  it('leaves the section stale with its reason', () => {
    const drafted = appendRevision(emptyMatter(), 'facts', [para('p1', 'The order was made on 3 May.')],
      { instruction: null, model: null, promptVersion: null, at: AT })
    const facts = drafted.sections.facts!
    const stale: MatterBodyV1 = { ...drafted,
      sections: { facts: { ...facts, status: 'stale', staleBecause: CASE_STALE_REASON } } }
    const taken = takeParagraphIntoSection(stale, 'facts', para('p2', 'A second paragraph.'), { at: AT }, () => 'n1')
    expect(taken.sections.facts).toMatchObject({ status: 'stale', staleBecause: CASE_STALE_REASON, currentRev: 2 })
    expect(registerBlocks(taken, { entries: [] } as never, false).redraft).toEqual(['facts'])
  })
})
