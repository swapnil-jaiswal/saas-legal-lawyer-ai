// A reply must not lose an answer, nor excuse its own wrong paragraph by an answered number. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const paper = (lines: string[], title = 'COUNTER AFFIDAVIT'): string =>
  [title, '1. The deponent is the clerk of the office.', ...lines, '30. The deponent says nothing more.'].join('\n')
const found = (draft: string[], edited: string[], title?: string): string[] =>
  checkFinalWordFull(paper(draft, title), paper(edited, title)).findings.flatMap((one) => (one.kind === 'reference' ? [one.line] : []))
const denial = (refs: string, at = 2): string => `${at}. That the contents of ${refs} are denied as the land was never acquired.`

describe('a paragraph that is answered nowhere any more', () => {
  it.each([['paras 15 to 20', 'paras 15 to 16'], ['paras 15 to 20', 'para 18'], ['paras 15, 16 and 17', 'paras 15 and 17'], ['paras 15 and 16', 'para 15']])(
    '%s edited to %s', (from, to) => {
      expect(found([denial(from)], [denial(to)])).toEqual([denial(to)])
    })
  it('is reported in Hindi with Hindi digits', () => {
    const line = (refs: string): string => `2. यह कि याचिका के पैरा ${refs} के कथन असत्य हैं क्योंकि भूमि अर्जित नहीं हुई।`
    expect(found([line('१५ से २०')], [line('१५ से १६')], 'प्रति शपथपत्र')).toEqual([line('१५ से १६')])
  })
  it('is reported when the reference is taken off the line', () => {
    const after = '2. That the claim is denied as the land was never acquired.'
    expect(found([denial('para 15')], [after])).toEqual([after])
  })
  it('stays silent when the number moved to another answer, or the list was split over lines', () => {
    // Line 3 is named for the number put into its list; line 2, which it left, is not.
    const served = (refs: string): string => `3. That the contents of ${refs} are denied as the notice was duly served.`
    expect(found([denial('paras 15 and 16'), served('para 20')], [denial('para 15'), served('paras 20 and 16')])).toEqual([served('paras 20 and 16')])
    expect(found([denial('paras 15 to 17')], [denial('para 15'), '3. That para 16 is denied.', '4. That para 17 is denied.'])).toEqual([])
  })
  it('keeps a deleted line out of the references, as removed paragraphs are not compared', () => {
    expect(found([denial('para 15'), '3. The shop is open.'], ['3. The shop is open.'])).toEqual([])
    expect(found([denial('para 15')], ['2. A school was opened nearby.'])).toEqual([])
  })
})

describe('a reference that reads as the paper\'s own', () => {
  const ten = denial('para 10')
  it.each(['3. For the reasons given in para 10, nothing is due.', '3. As explained in para 10, nothing is due.'])('is not excused on a new line: %s', (line) => {
    expect(found([ten], [ten, line])).toEqual([line])
  })
  it('is not excused when added to the answer itself', () => {
    const after = `${ten} This is so for the reasons given in para 10.`
    expect(found([ten], [after])).toEqual([after])
  })
  it('is not excused in Hindi', () => {
    const answer = '2. यह कि याचिका के पैरा 10 के कथन असत्य हैं।'
    const added = '3. यह कि पैरा 10 में दिए गए कारणों से कोई अनुतोष देय नहीं है।'
    expect(found([answer], [answer, added], 'प्रति शपथपत्र')).toEqual([added])
  })
  it('is silent when this paper has that paragraph', () => {
    const own = '10. The shop is open.'
    expect(found([ten, own], [ten, '3. For the reasons given in para 10, nothing is due.', own])).toEqual([])
  })
})

describe('a split range and a changed sub-letter', () => {
  it('reports a wrong number in a split range', () => {
    const first = denial('para 7')
    const second = '3. That the contents of paras 18 and 9 are denied.'
    expect(found([denial('paras 7 to 9')], [first, second])).toEqual([first, second])
  })
  it.each([['para 15(a)', 'para 15(b)'], ['पैरा 15(क)', 'पैरा 15(ख)']])('%s to %s', (from, to) => {
    const hindi = from.startsWith('पैरा')
    const line = (ref: string): string => (hindi ? `2. यह कि याचिका के ${ref} के कथन असत्य हैं।` : denial(ref))
    expect(found([line(from)], [line(to)], hindi ? 'प्रति शपथपत्र' : undefined)).toEqual([line(to)])
  })
  it('is silent when the sub-letter goes or stays', () => {
    expect(found([denial('para 15(a)')], [denial('para 15')])).toEqual([])
    expect(found([denial('para 15(a)')], ['2. That para 15(a) is wholly denied.'])).toEqual([])
  })
})
