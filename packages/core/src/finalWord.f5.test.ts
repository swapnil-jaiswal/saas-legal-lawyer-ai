// Five repairs to the final Word check, and ordinary edits that must stay silent. Invented names and figures only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const paper = (lines: string[], title = 'COUNTER AFFIDAVIT'): string =>
  [title, '1. The deponent is the clerk of the office.', ...lines].join('\n')
const body = (line: string): string[] =>
  [line, ...Array.from({ length: 28 }, (_, at) => `${at + 3}. The fact number ${at + 3} is stated.`)]
const refs = (draft: string[], edited: string[], title = 'COUNTER AFFIDAVIT'): string[] =>
  checkFinalWordFull(paper(draft, title), paper(edited, title)).findings.flatMap((one) => (one.kind === 'reference' ? [one.words] : []))

describe('a bare year near an answered paragraph', () => {
  const draft = '2. That in the year 2030, the contents of para 12 are denied as the wall is old.'
  const edited = '2. That in the year 2030, the contents of para 13 are denied as the wall is old.'
  it('is no cited judgment, so a changed answered number is reported', () => {
    expect(refs(body(draft), body(edited))).toEqual(['para 13'])
  })
  it('is silent when the number stays', () => {
    expect(refs(body(draft), body(draft))).toEqual([])
  })
  it('is silent when only the wording of the year changes', () => {
    expect(refs(body(draft), body(draft.replace('in the year 2030', 'on the date 12.03.2030')))).toEqual([])
  })
  it('still reads a citation as a judgment', () => {
    const cited = '2. That in (2019) 4 INV 100, para 44, notice by post was held good.'
    expect(refs(body(cited), body(cited.replace('44', '45')))).toEqual([])
  })
})

describe('a sub-paragraph list rewritten to one sub-paragraph', () => {
  const draft = '2. That the contents of para 15(a) and para 15(b) are denied as the wall is old.'
  const rewritten = '2. That the contents of para 15(c) are denied as the wall is old.'
  const replaced = '2. That the contents of para 15(a) and para 15(c) are denied as the wall is old.'
  it('gives one finding for the one place', () => {
    expect(refs(body(replaced), body(rewritten))).toEqual([])
    expect(refs(body(draft), body(replaced))).toEqual(['para 15'])
    expect(refs(body(draft), body(rewritten))).toEqual(['para 15'])
  })
  it('gives no finding while the letters stay', () => {
    const kept = '2. That the contents of para 15(a) and para 15(b) are denied since the wall is old.'
    expect(refs(body(draft), body(kept))).toEqual([])
  })
})

describe("this paper's own paragraph named in a reworded line with no cue word", () => {
  const draft = '2. Refer to para 4 above.'
  const edited = '2. Look at para 5 above.'
  // No word here is one the old check looked for: the changed reference is compared whatever the words around it.
  const plain = (line: string): string[] => [line, ...Array.from({ length: 28 }, (_, at) => `${at + 3}. The fact number ${at + 3} stands.`)]
  it('reports the changed own reference', () => {
    expect(refs(plain(draft), plain(edited))).toEqual(['para 5'])
  })
  it('is silent when the line is only reworded', () => {
    expect(refs(plain(draft), plain('2. See para 4 above.'))).toEqual([])
  })
  it('is silent when the line is untouched', () => {
    expect(refs(plain(draft), plain(draft))).toEqual([])
  })
})

describe('a reply whose title ends "of the respondent"', () => {
  const cause = ['IN THE COURT OF THE DISTRICT JUDGE, MEERPUR', 'WRIT PETITION NO. 5 OF 2030', 'PETITIONER', 'versus', 'RESPONDENT']
  const made = (title: string, number: number): string =>
    [...cause, title, '1. The deponent is the clerk of the office.', `2. That the contents of para ${number} are denied as the wall is old.`,
      ...Array.from({ length: 26 }, (_, at) => `${at + 3}. The fact number ${at + 3} is stated.`)].join('\n')
  const answers = (draft: string, edited: string): string[] =>
    checkFinalWordFull(draft, edited).findings.flatMap((one) => (one.kind === 'reference' ? [one.words] : []))
  it.each(['REPLY ON BEHALF OF THE RESPONDENT', 'COUNTER AFFIDAVIT OF THE RESPONDENT'])('is read as a reply: %s', (title) => {
    expect(answers(made(title, 15), made(title, 16))).toEqual(['para 16'])
    // Paragraph 55 stands in no text: a reply's answered paragraph, it is silent; a petition's own it would not be.
    expect(answers(made(title, 55), made(title, 55))).toEqual([])
  })
  it('does not turn an index line naming a respondent into a title', () => {
    const head = ['WRIT PETITION NO. 5 OF 2030', 'INDEX', 'Counter affidavit of the respondent in the earlier petition',
      '1. The shop is open.', '2. The fee was paid.', '3. That the contents of para 9 are wrong and denied.']
    const text = head.join('\n')
    expect(answers(text, text)).toEqual(['para 9'])
  })
})

describe('an Article of the Constitution in Hindi', () => {
  const article = '2. यह कि याचिका में अनुच्छेद 14 का हनन हुआ है।'
  it('is no paragraph of a pleading when the number changes', () => {
    const edited = '2. यह कि याचिका में अनुच्छेद 19 का हनन हुआ है।'
    expect(refs(body(article), body(edited), 'प्रति शपथपत्र')).toEqual([])
  })
  it('is no paragraph of a pleading when the line is untouched', () => {
    expect(refs(body(article), body(article), 'प्रति शपथपत्र')).toEqual([])
  })
  it('is no answered paragraph beside a real answer', () => {
    const draft = body('2. यह कि याचिका के अनुच्छेद 14 का हनन हुआ है और पैरा 12 के कथन अस्वीकार हैं।')
    const edited = body('2. यह कि याचिका के अनुच्छेद 19 का हनन हुआ है और पैरा 12 के कथन अस्वीकार हैं।')
    expect(refs(draft, edited, 'प्रति शपथपत्र')).toEqual([])
  })
  it('still is an answered paragraph: "अनुच्छेद 14 के कथन अस्वीकार हैं"', () => {
    const draft = '2. यह कि याचिका के अनुच्छेद 14 के कथन अस्वीकार हैं क्योंकि दीवार पुरानी है।'
    const edited = '2. यह कि याचिका के अनुच्छेद 15 के कथन अस्वीकार हैं क्योंकि दीवार पुरानी है।'
    expect(refs(body(draft), body(edited), 'प्रति शपथपत्र')).toEqual(['अनुच्छेद 15'])
  })
})

describe('ordinary edited lines stay silent', () => {
  const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was signed by the clerk on 4 March 2030.',
    '3. Under section 12 the notice was served on the tenant.', '4. The fee was Rs. 5,000.'].join('\n')
  it.each([
    ['2. The deed was signed by the clerk on 4 March 2030.', '2. On 4 March 2030 the clerk signed the deed.'],
    ['3. Under section 12 the notice was served on the tenant.', '3. Section 12 governs the notice served on the tenant.'],
    ['4. The fee was Rs. 5,000.', '4. The fee of Rs. 5,000 was paid to the clerk.'],
    ['1. The shop was sealed on 12.03.2030.', '1. The board sealed the shop on 12.03.2030.'],
  ])('reworded with the same facts and figures: %s', (before, after) => {
    expect(checkFinalWordFull(base, base.replace(before, after)).findings).toEqual([])
  })
})