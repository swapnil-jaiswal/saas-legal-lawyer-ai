// The heading of a section is a title, not a sentence: the notes before the download look for no reference in it.
// Invented data only.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1, SectionDraft, SectionId } from './matter'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload, readLeftNotes } from './notesBeforeDownload'

const section = (sectionId: SectionId, text: string): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: '2026-01-05T09:00:00.000Z', paragraphs: [{ id: `${sectionId}-p`, text, factIds: [], basis: null }],
      instruction: null, model: null, promptVersion: null }] })
const notes = (body: string) => {
  const matter = { ...emptyMatter(), docTypeId: 'notice_tpa_106',
    sections: { notice_subject: section('notice_subject', 'Vacant possession of the made-up shop.'), notice_body: section('notice_body', body) } } as MatterBodyV1
  return notesBeforeDownload({ matter, document: 'notice_tpa_106', template: null, left: readLeftNotes(matter) })
    .filter((note) => note.kind === 'reference_undefined')
}

describe('headings and the notes before the download', () => {
  it('"Subject of the notice" and "Body of the notice" are not read as references', () => {
    expect(notes('The tenancy of the made-up shop ends.')).toEqual([])
  })
  it('a sentence of the paper still is', () => {
    expect(notes('The said order is of no effect.').map((note) => note.detail)).toEqual(['order'])
  })
})
