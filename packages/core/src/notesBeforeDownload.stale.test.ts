// The note on a section marked out of date, and the two marks the download gate already holds the file for.
import { describe, expect, it } from 'vitest'
import { CASE_STALE_REASON } from './caseTypes'
import { PARTY_NAME_REASON } from './exportGate'
import type { MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'

const matter = (status: string, staleBecause: string | null, text = 'Invented words.'): MatterBodyV1 => ({ ...emptyMatter(),
  sections: { facts: { sectionId: 'facts', status, currentRev: 1, staleBecause, revisions: [{ rev: 1,
    createdAt: '2026-12-01T00:00:00Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text, factIds: [], basis: 'records' }] }] } } }) as unknown as MatterBodyV1
const stale = (m: MatterBodyV1, registerStops: string[] = [], left: string[] = []) =>
  notesBeforeDownload({ matter: m, document: 'petition', template: null, registerStops, left })
    .filter((note) => note.kind === 'section_stale')

describe('section_stale', () => {
  it('is given for an out-of-date section, whatever the reason', () => {
    for (const reason of ['a fact changed', 'answered question q1', null, CASE_STALE_REASON]) {
      expect(stale(matter('stale', reason))).toMatchObject([{ sectionId: 'facts', place: 'Facts', itemId: null }])
    }
  })
  it('is not given where the gate already stops, nor for a section redrafted, approved or empty', () => {
    expect(stale(matter('stale', PARTY_NAME_REASON))).toEqual([])
    expect(stale(matter('stale', CASE_STALE_REASON), ['facts'])).toEqual([])
    expect(stale(matter('drafted', null))).toEqual([])
    expect(stale(matter('approved', 'a fact changed'))).toEqual([])
    expect(stale(matter('stale', 'a fact changed', '  '))).toEqual([])
  })
})
