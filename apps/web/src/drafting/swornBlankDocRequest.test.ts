// A sworn section's blank paragraph (nothing prints after the export clean-up) needs no basis in the document-type
// request either: the same shared test core's buildSectionRequest reads decides it.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1, Paragraph } from '@arzi/core/matter'
import { emptyMatter } from '@arzi/core/matterOps'
import { buildDocRequest } from '../app/useDrafting'

const AT = '2099-01-01T00:00:00.000Z'
const para = (id: string, text: string, basis: Paragraph['basis'] = null): Paragraph => ({ id, text, factIds: [], basis })
const sec = (sectionId: string, paragraphs: Paragraph[]) => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const matter = (paragraphs: Paragraph[]): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'counter_affidavit',
  sections: { verification: sec('verification', paragraphs) } as MatterBodyV1['sections'],
})
const request = (m: MatterBodyV1) => buildDocRequest({
  matter: m, matterId: 'mat-1', docType: 'counter_affidavit', sectionId: 'verification', instruction: null,
  requestId: 'req-1', passageText: () => null,
})

describe('a blank paragraph of a sworn area in the document-type request', () => {
  it.each(['   ', '\u200B', '[[ ]]', '[[]]'])('does not ask for a basis (%j)', (blank) => {
    expect(() => request(matter([para('v1', blank)]))).not.toThrow()
  })

  it('still asks for a basis on a printed paragraph', () => {
    expect(() => request(matter([para('v1', 'Invented sworn text.')]))).toThrow(/needs a basis/)
  })
})
