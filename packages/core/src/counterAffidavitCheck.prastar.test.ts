// Hindi High Court papers call a paragraph "प्रस्तर" (the final Word check already reads it so). A typed verification
// that uses the word is read like one that says "पैरा".
import { describe, expect, it } from 'vitest'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const template = COURT_TEMPLATE_DATA[0] as CourtTemplateV1
const draft = (sectionId: string, texts: string[]) => ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2030-01-01T00:00:00Z', instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, i) => ({ id: `${sectionId}-${String(i)}`, text, factIds: [], basis: 'records' })) }] })

// Each paper prints paragraphs 1 to 5.
const PAPERS = [
  ['counter_affidavit', 'preliminary_submissions', 'para_wise_reply'],
  ['writ_rejoinder_affidavit', 'rejoinder_preliminary', 'rejoinder_para_wise'],
] as const
const warnings = (paper: readonly [(typeof PAPERS)[number][0], string, string], verification: string): string[] => counterAffidavitVerificationWarnings(
  { sections: { [paper[1]]: draft(paper[1], ['क', 'ख']), [paper[2]]: draft(paper[2], ['ग', 'घ', 'च']),
    verification: draft('verification', [verification]) } } as unknown as MatterBodyV1, paper[0], template)

describe.each(PAPERS)('%s: the word प्रस्तर', (...paper) => {
  it.each([
    'प्रस्तर 1 से 9 तक की अंतर्वस्तु सत्य है।',
    'प्रस्तर संख्या 1 से 9 तक सत्य है।',
    'प्रस्तरों 1 से 9 तक की अंतर्वस्तु सत्य है।',
    'प्रस्तर १ से ९ तक सत्य है।',
  ])('warns about a range the paper no longer has: %s', (text) => {
    expect(warnings(paper, text)).toHaveLength(2)
  })

  it.each([
    'प्रस्तर 1 से 5 तक की अंतर्वस्तु सत्य है।',
    'रिट याचिका के प्रस्तर 24 का उत्तर इस शपथपत्र में है, जो सत्य है।',
    'याचिका के प्रस्तरों 4 से 30 तक को पढ़ लिया है।',
    'याचिका के प्रस्तर संख्या 30 को पढ़ लिया है।',
  ])('says nothing: %s', (text) => {
    expect(warnings(paper, text)).toEqual([])
  })
})

describe('writ_rejoinder_affidavit: the word प्रस्तर and the counter affidavit', () => {
  it('says nothing about a paragraph of the counter affidavit', () => {
    expect(warnings(PAPERS[1], 'प्रति शपथपत्र के प्रस्तर 30 को पढ़ लिया है।')).toEqual([])
  })
})
