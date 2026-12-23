// A paragraph may refer to a paragraph of any section of its document, also one the check itself does not compare
// (the sections of a counter affidavit or a replication). Invented names only.
import { describe, expect, it } from 'vitest'
import { findContradictions } from './consistency'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'
import { emptyMatter } from './matterOps'
import { DEFAULT_TEMPLATE } from './template'

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const drafted = (sectionId: string, revisions: Paragraph[][], currentRev = revisions.length): SectionDraft => ({
  sectionId, status: 'drafted', currentRev, staleBecause: null,
  revisions: revisions.map((paragraphs, at) => ({
    rev: at + 1, createdAt: '2030-01-15T12:00:00Z', paragraphs, instruction: null, model: null, promptVersion: null,
  })),
} as unknown as SectionDraft)
const matterWith = (sections: Record<string, SectionDraft>): MatterBodyV1 =>
  ({ ...emptyMatter(), sections } as unknown as MatterBodyV1)
const kinds = (m: MatterBodyV1): string[] => {
  let n = 0
  return findContradictions(m, DEFAULT_TEMPLATE, () => `id-${String(++n)}`).map((one) => one.kind)
}

describe('references into sections the check does not compare', () => {
  it('knows the paragraphs of a counter affidavit in its verification', () => {
    expect(kinds(matterWith({
      preliminary_submissions: drafted('preliminary_submissions', [[para('p1', 'The deponent is an officer.')]]),
      para_wise_reply: drafted('para_wise_reply', [[para('w1', 'The contents are denied.')]]),
      verification: drafted('verification', [[para('v1', 'Paragraphs {{para:p1}} to {{para:w1}} are based on records.')]]),
    }))).toEqual([])
  })

  it('still flags a paragraph that only an older version of that section holds, and one that stands nowhere', () => {
    expect(kinds(matterWith({
      para_wise_reply: drafted('para_wise_reply', [[para('old', 'An earlier reply.')], [para('w1', 'A reply.')]]),
      verification: drafted('verification', [[
        para('v1', 'Paragraph {{para:old}} is based on records.'), para('v2', 'Paragraph {{para:ghost}} is based on records.'),
      ]]),
    }))).toEqual(['para_ref_unknown', 'para_ref_unknown'])
  })
})
