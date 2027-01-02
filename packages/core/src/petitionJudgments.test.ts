// Judgments in the petition: only marked passages travel, and the app says when a marked passage is not in the
// Grounds yet. Every name and sentence is invented.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1, SectionDraft } from './matter'
import { translate } from './i18n'
import { groundsDrafted, hasMarkedPassage, marksOutsidePetition, offersJudgments } from './petitionJudgments'
import * as petitionModule from './petitionJudgments'

const AT = '2026-12-30T10:00:00.000Z'

const grounds = (text: string): SectionDraft => ({
  sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text, factIds: [], basis: 'legal_advice' }] }],
})

const entry = (id: string, marked: boolean) => ({
  authority: { id, ikDocId: `9${id}`, title: `Invented report ${id}`, citation: '(2031) 4 ZQX 1',
    court: 'Invented Court', date: '2001-01-01', fetchedAt: AT },
  source: 'search' as const, addedAt: AT, identity: 'found' as const,
  passages: marked ? [{ id: 'p1', start: 0, end: 8, sha256: 'ab'.repeat(32) }] : [],
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), parties: [], authorities: [], ...over,
})

describe('judgments in the petition', () => {
  it('offers judgments before the Grounds are drafted, and stops once a passage is marked or Grounds exist', () => {
    const offersFor = (m: MatterBodyV1, sectionId: string): boolean => offersJudgments({
      sectionId, canGenerate: true, hasAuthorityList: true,
      groundsHaveWords: groundsDrafted(m), markedPassages: hasMarkedPassage(m), offerAnswered: false,
    })
    const fresh = matter()
    expect(offersFor(fresh, 'grounds')).toBe(true)
    expect(offersFor({ ...fresh, authorities: [entry('a1', true)] }, 'grounds')).toBe(false)
    expect(offersFor({ ...fresh, sections: { grounds: grounds('Invented ground.') } }, 'grounds')).toBe(false)
    expect(offersFor({ ...fresh, sections: { grounds: grounds('Invented ground.') } }, 'grounds_of_appeal')).toBe(false)
    expect(offersFor(fresh, 'facts')).toBe(false)
  })

  it('uses one predicate for the card condition with the answer passed in', () => {
    const facts = { sectionId: 'grounds', canGenerate: true, hasAuthorityList: true,
      groundsHaveWords: false, markedPassages: false, offerAnswered: false }
    expect(offersJudgments(facts)).toBe(true)
    expect(offersJudgments({ ...facts, offerAnswered: true })).toBe(false)
    expect(offersJudgments({ ...facts, markedPassages: true })).toBe(false)
    expect(offersJudgments({ ...facts, sectionId: 'grounds_of_appeal' })).toBe(true)
  })

  it('names a marked passage that is not cited in the Grounds yet, and drops it once the Grounds cite it', () => {
    const withGrounds = (text: string): MatterBodyV1 =>
      matter({ authorities: [entry('a1', true)], sections: { grounds: grounds(text) } })
    expect(marksOutsidePetition(withGrounds('Invented ground without a cite.')))
      .toEqual([{ authorityId: 'a1', title: 'Invented report a1', passageId: 'p1' }])
    expect(marksOutsidePetition(withGrounds('Invented ground citing {{cite:a1#p1}} here.'))).toEqual([])
    expect(marksOutsidePetition(matter({ authorities: [entry('a1', true)] }))).toEqual([])
    expect(groundsDrafted(matter())).toBe(false)
    expect(groundsDrafted(matter({ sections: { grounds: grounds('Invented ground.') } }))).toBe(true)
    expect(hasMarkedPassage(matter({ authorities: [entry('a1', true)] }))).toBe(true)
    expect(hasMarkedPassage(matter({ authorities: [entry('a1', false)] }))).toBe(false)
  })

  it('has no second key for the passage revise sentence', () => {
    expect(translate('en', 'authorities.petition.revise_instruction', { title: 'Invented report a1' }))
      .toBe('authorities.petition.revise_instruction')
  })

  it('exports no unused shouldOfferJudgments predicate', () => {
    expect('shouldOfferJudgments' in petitionModule).toBe(false)
  })

  it('counts a marked passage cited in another petition section as in the petition', () => {
    const facts: SectionDraft = { ...grounds('Invented fact citing {{cite:a1#p1}} here.'), sectionId: 'facts' }
    const inFacts = matter({
      authorities: [entry('a1', true)],
      sections: { facts, grounds: grounds('Invented ground without a cite.') },
    })
    expect(marksOutsidePetition(inFacts)).toEqual([])
  })

  it('says each new screen line in English and in Hindi', () => {
    const keys = ['authorities.passage_offer', 'authorities.petition.marked_not_in_petition',
      'authorities.petition.revise_grounds', 'authorities.petition.revise_instruction_passage',
      'authorities.offer.add', 'authorities.offer.mark_one', 'authorities.offer.mark_many',
      'authorities.offer.go', 'authorities.offer.without', 'authorities.offer.heading']
    for (const key of keys) {
      const en = translate('en', key, { title: 'Invented report a1', n: 2 })
      const hi = translate('hi', key, { title: 'Invented report a1', n: 2 })
      expect(en, key).not.toBe(key)
      expect(hi, key).not.toBe(key)
      expect(hi, key).not.toBe(en)
      expect(hi, key).toMatch(/[\u0900-\u097F]/)
    }
    expect(translate('en', 'authorities.passage_offer'))
      .toBe('Only passages you mark are used. Select the words, then press Mark passage.')
    expect(translate('en', 'authorities.petition.marked_not_in_petition'))
      .toBe('Marked, but not yet in your petition.')
    expect(translate('en', 'authorities.petition.revise_grounds'))
      .toBe('Revise Grounds using this passage')
  })
})
