// A reply's answered paragraph whose number changed outside the app is reported, however the line was reworded.
// Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const paper = (title: string, ...lines: string[]): string =>
  [title, '1. The deponent is the clerk of the office.', ...lines, '9. The deponent says nothing more.'].join('\n')
const found = (draft: string, edited: string, kind = 'reference'): string[] =>
  checkFinalWordFull(draft, edited).findings.flatMap((one) => (one.kind === kind ? [one.words] : []))
const english = (before: string, after: string): string[] => found(paper('COUNTER AFFIDAVIT', before), paper('COUNTER AFFIDAVIT', after))
const hindi = (before: string, after: string): string[] => found(paper('प्रति शपथपत्र', before), paper('प्रति शपथपत्र', after))

const DENIAL = '2. That the contents of para 15 are denied as the land was never acquired by the State.'

describe('a changed answered paragraph', () => {
  it.each([
    ['2. That the contents of para 51 are wholly denied.', 'para 51'],
    ['2. That the contents of para 51 are denied as the land was never acquired by the State or by any authority under it at any time.', 'para 51'],
    ['2. That what is said in para 51 is not correct.', 'para 51'],
    ['2. That the contents of paragraph 51 are wholly denied.', 'paragraph 51'],
    ['2. That the contents of paras 51 are wholly denied.', 'paras 51'],
    ['2. That para 3 is denied.', 'para 3'],
  ])('is reported: %s', (after, words) => {
    expect(english(DENIAL, after)).toEqual([words])
  })
  it('is reported when it takes the number of another answered paragraph', () => {
    const other = '3. That the contents of para 20 are denied.'
    expect(found(paper('COUNTER AFFIDAVIT', DENIAL, other), paper('COUNTER AFFIDAVIT', '2. That the contents of para 20 are wholly denied.', other)))
      .toContain('para 20')
  })
  it('is reported when several references stand in one line', () => {
    expect(english('2. That in reply to paras 15 and 16, the deponent denies the claim.', '2. That in reply to paras 15 and 61, the claim is wrong.'))
      .toEqual(['paras 15 and 61'])
  })
  it('is reported when this paper was renumbered as well', () => {
    const draft = paper('COUNTER AFFIDAVIT', DENIAL, '3. The shop is open.', '4. As stated in para 3 above, the shop is open.')
    const edited = paper('COUNTER AFFIDAVIT', '2. A new statement of fact is added here.', '3. That the contents of para 51 are wholly denied.',
      '4. The shop is open.', '5. As stated in para 4 above, the shop is open.')
    expect(found(draft, edited)).toEqual(['para 51'])
  })
  it.each([
    ['2. यह कि याचिका के पैरा 15 के कथन असत्य हैं क्योंकि भूमि कभी अर्जित नहीं हुई।', '2. यह कि याचिका के पैरा 51 के कथन पूर्णतः असत्य हैं।', 'पैरा 51'],
    ['2. यह कि याचिका के पैरा १५ के कथन असत्य हैं।', '2. यह कि याचिका के पैरा ५१ का कथन सही नहीं है।', 'पैरा ५१'],
    ['2. यह कि याचिका के अनुच्छेद 15 के कथन असत्य हैं।', '2. यह कि याचिका के अनुच्छेद 51 के कथन पूर्णतः असत्य हैं।', 'अनुच्छेद 51'],
    ['2. यह कि याचिका के अनुच्छेद १५ के कथन असत्य हैं।', '2. यह कि अनुच्छेद ५१ पूर्णतः गलत है।', 'अनुच्छेद ५१'],
  ])('is reported in Hindi: %s', (before, after, words) => {
    expect(hindi(before, after)).toEqual([words])
  })
})

describe('an edit that keeps the answered paragraph', () => {
  it.each([
    '2. That the contents of para 15 are wholly denied.',
    '2. That para 15 is denied, the State never having acquired the land.',
    '2. That what is said in para 15 is not correct.',
    '2. That in reply to para 15, the claim is wrong. The contents of para 15 are denied.',
  ])('gives nothing: %s', (after) => {
    expect(english(DENIAL, after)).toEqual([])
  })
  it('gives nothing in Hindi, also beside an article of the Constitution', () => {
    const line = '2. यह कि याचिका के पैरा 15 के कथन असत्य हैं और अनुच्छेद 226 के अधीन कोई अनुतोष देय नहीं है।'
    expect(hindi(line, '2. यह कि अनुच्छेद 226 के अधीन कोई अनुतोष देय नहीं है, पैरा 15 गलत है।')).toEqual([])
  })
  it('gives nothing when the answer is deleted', () => {
    expect(found(paper('COUNTER AFFIDAVIT', DENIAL), paper('COUNTER AFFIDAVIT'))).toEqual([])
  })
})

describe('other numbers in a reworded answer', () => {
  const before = '2. That the contents of para 15 are denied as section 12 and Annexure CA-1 show the payment of Rs. 5,000 on 4 March 2030.'
  it.each([
    ['section', 'section 12', 'section 21'],
    ['annexure', 'Annexure CA-1', 'Annexure CA-7'],
    ['amount', 'Rs. 5,000', 'Rs. 50,000'],
    ['date', '4 March 2030', '14 March 2030'],
  ])('reports a changed %s', (_kind, from, to) => {
    const after = `2. That para 15 is wrong, see ${before.slice(before.indexOf('section')).replace(from, to)}`
    expect(checkFinalWordFull(paper('COUNTER AFFIDAVIT', before), paper('COUNTER AFFIDAVIT', after)).findings.length).toBeGreaterThan(0)
  })
})