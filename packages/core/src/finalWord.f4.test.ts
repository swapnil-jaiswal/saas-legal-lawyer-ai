// Six readings of an edited draft that the final Word check still misses or misreports, and ordinary edits that
// must stay silent. Invented names and figures only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const paper = (lines: string[], title = 'COUNTER AFFIDAVIT'): string =>
  [title, '1. The deponent is the clerk of the office.', ...lines].join('\n')
// Paragraph 2 holds the edited line; the rest of the numbered body is plain.
const body = (line: string): string[] =>
  [line, ...Array.from({ length: 28 }, (_, at) => `${at + 3}. The fact number ${at + 3} is stated.`)]
const refs = (draft: string[], edited: string[], title = 'COUNTER AFFIDAVIT'): string[] =>
  checkFinalWordFull(paper(draft, title), paper(edited, title)).findings.flatMap((one) => (one.kind === 'reference' ? [one.words] : []))
const answer = (prefix: string, number: string, suffix: string, tail: string): string =>
  `2. That ${prefix}${number}${suffix} ${tail}.`

describe('a denial of what is stated in the other side paragraph', () => {
  const forms: [string, string, string][] = [
    ['facts stated in', 'the facts stated in para ', ' are denied'],
    ['averments made in', 'the averments made in para ', ' are denied'],
    ['allegations in', 'the allegations in para ', ' are denied'],
    ['what is stated in', 'what is stated in para ', ' is denied'],
  ]
  it.each(forms)('is read as an answer, so a changed number is reported: %s', (_name, prefix, suffix) => {
    const draft = answer(prefix, '12', suffix, 'as the wall is old')
    const edited = answer(prefix, '13', suffix, 'since the wall is old')
    expect(refs(body(draft), body(edited))).toEqual(['para 13'])
  })
  it.each(forms)('is silent when the answer keeps its number: %s', (_name, prefix, suffix) => {
    const line = answer(prefix, '12', suffix, 'as the wall is old')
    expect(refs(body(line), body(line))).toEqual([])
  })
  it.each(forms)('reports a lost number: %s', (_name, prefix, suffix) => {
    const draft = answer(prefix, '12', suffix, 'as the wall is old')
    const edited = `2. That ${prefix.trimEnd()}${suffix} since the wall is old.`
    const found = refs(body(draft), body(edited))
    expect(found).toEqual(['para 12'])
  })
})

describe("a paragraph of a cited judgment", () => {
  it('is no answered paragraph, so its number may change', () => {
    const draft = '2. That in (2019) 3 INV 100, para 44, notice by post was held good.'
    expect(refs(body(draft), body(draft.replace('44', '45')))).toEqual([])
    expect(refs(body(draft), body(draft))).toEqual([])
  })
})

describe('a sub-paragraph list of answers', () => {
  const draft = '2. That para 15(a) and 15(b) are denied as the wall is old.'
  it('reads both sub-paragraphs and reports the second relettered', () => {
    expect(refs(body(draft), body(draft.replace('15(b)', '15(c)')))).toEqual(['15(c)'])
  })
  it('is silent when both sub-paragraphs keep their letters', () => {
    expect(refs(body(draft), body(draft.replace('as the wall is old', 'since the wall is old')))).toEqual([])
  })
})

describe("this paper's own paragraph named in a reworded line", () => {
  const bodyWith = (line3: string): string[] => [
    '2. The shop is open.', line3,
    ...Array.from({ length: 6 }, (_, at) => `${at + 4}. The shop fact ${at + 4} is stated.`),
    '10. The house is old.', '11. The well is dry.',
  ]
  it('reports the changed own paragraph', () => {
    const draft = bodyWith('3. For the reasons given in para 10, nothing is due.')
    const edited = bodyWith('3. For the reasons set out in para 11, nothing is due.')
    expect(refs(draft, edited)).toEqual(['para 11'])
  })
  it('is silent when it keeps the same paragraph', () => {
    const draft = bodyWith('3. For the reasons given in para 10, nothing is due.')
    const edited = bodyWith('3. The reasons set out in para 10 show nothing is due.')
    expect(refs(draft, edited)).toEqual([])
  })
})

describe('a range rewritten with the word before each number', () => {
  it.each([
    ['2. That the contents of paras 15 to 20 are denied as the wall is old.', '2. That the contents of para 15 to para 20 are denied as the wall is old.'],
    ['2. That the contents of para 15 to para 20 are denied as the wall is old.', '2. That the contents of paras 15 to 20 are denied as the wall is old.'],
    ['2. See paras 15 to 20 above.', '2. See para 15 to para 20 above.'],
    ['2. See para 15 to para 20 above.', '2. See paras 15 to 20 above.'],
  ])('is silent while the range is the same: %s', (before, after) => {
    expect(refs(body(before), body(after))).toEqual([])
  })
})

describe('a signing line with a day and month before the blank', () => {
  const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')
  const blanks = (line: string): string[] => checkFinalWordFull(base, `${base}\n${line}`).findings
    .flatMap((one) => (one.kind === 'blank' ? [one.words] : []))
  it('reports no blank, like a signing line with the blank before the month', () => {
    expect(blanks('Dated: 5 January ____')).toEqual([])
    expect(blanks('Dated: ____ March 2030')).toEqual([])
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
