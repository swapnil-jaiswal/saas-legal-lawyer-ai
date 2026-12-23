// F1: a new paper made from a paper taken out of its case. Invented data only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { buildPaperFromCase } from './newPaper'
import { CARRY_KEYS, OFFER_KEYS } from './newPaperTypes'
import type { CarryPicks } from './newPaperTypes'

const KEYS = [...CARRY_KEYS, ...OFFER_KEYS]
const ALL = Object.fromEntries(KEYS.map((key) => [key, true])) as unknown as CarryPicks
const CASE_ROOT = 'case-root-1'
const SOURCE_ID = 'paper-2'
const LINK = { root: CASE_ROOT, sourceDraftId: CASE_ROOT }

/** A paper of the case that holds the given case state under caseRegister, with its caseLink to the case. */
const paperIn = (state: 'in' | 'taken_out') => ({
  ...emptyMatter(), caseLink: LINK, caseRegister: { version: 1, state, links: [] },
}) as unknown as Parameters<typeof buildPaperFromCase>[0]['source']

const build = (source: ReturnType<typeof paperIn>) =>
  buildPaperFromCase({ source, sourceId: SOURCE_ID, picks: ALL, roles: {} }) as unknown as Record<string, unknown>

describe('buildPaperFromCase: the case of a paper taken out', () => {
  it('roots the new paper at the taken-out source, not at the old case root', () => {
    expect(build(paperIn('taken_out')).caseLink).toEqual({ root: SOURCE_ID, sourceDraftId: SOURCE_ID })
  })

  it('keeps the old root for a paper that is still in its case', () => {
    expect(build(paperIn('in')).caseLink).toEqual({ root: CASE_ROOT, sourceDraftId: SOURCE_ID })
  })
})
