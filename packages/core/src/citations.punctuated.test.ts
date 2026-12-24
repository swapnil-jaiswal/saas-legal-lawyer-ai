// Citations typed with commas, colons and page words. Made-up citations only, put together at run time.
import { describe, expect, it } from 'vitest'
import { citationKey, findCitations } from './citations'

const join = (...parts: (string | number)[]): string => parts.join('')
const found = (text: string): string[] => findCitations(text).map((match) => match.text)
const plain = join('(2031) 4 ', 'SCC', ' 912')
const air = join('AIR', ' 1987 ', 'SC', ' 123')

const reads = (spelling: string, as: string): void => {
  expect(found(`As held in ${spelling}, it fails.`)).toEqual([spelling])
  expect(citationKey(spelling)).toBe(citationKey(as))
}

describe('a comma or colon after the year or the volume', () => {
  it.each([
    join('(2031), 4 ', 'SCC', ' 912'), join('(2031): 4 ', 'SCC', ' 912'),
    join('(2031) 4, ', 'SCC', ' 912'), join('[2031] 4: ', 'SCC', ' 912'),
  ])('%s', (spelling) => reads(spelling, spelling.replace(/[,:]/, '')))
  it('reads Hindi', () => reads(join('(2031), 4 ', 'एस.सी.सी.', ' 912'), plain))
  it.each([
    'In 2031, 4 SCC cases were filed.', 'In 2031: 4 SCC suits, 12 appeals.', 'Sections 2031, 4 and 912 apply.',
    join('In 2031, 4 ', 'SCC', ' 12 of 2030 was heard.'), join('Dated 12.03.2031, 4 ', 'SCC', ' 912'),
    join('Between 2015 and 2031, 4 ', 'SCC', ' 9 judge benches sat.'), join('dated 12 March 2031, 4 ', 'SCC', ' 45'),
    '2031,\n4 SCC 912', 'In (2031), 4 Form 912 was used.',
  ])('leaves %s', (text) => expect(found(text)).toEqual([]))
  it('does not cut into a citation already found', () => {
    const first = join('(2030) 5 ', 'SCC', ' 2031')
    expect(found(join(first, ', 4 ', 'SCC', ' 912'))).toEqual([first])
  })
})

describe('AIR with a comma', () => {
  it.each([join('AIR', ' 1987, ', 'SC', ' 123'), join('AIR', ', 1987 ', 'SC', ' 123'), join('A.I.R.', ', 1987, ', 'S.C.', ' 123')])(
    '%s', (spelling) => reads(spelling, air))
  it('reads Hindi', () => reads(join('ए.आई.आर.', ' 1987, ', 'एस.सी.', ' 123'), air))
  it.each(['He heard it on AIR, 1987 was the year.', 'AIR, 1987, 12 flights.', 'ए.आई.आर., 1987 से 12 बजे', 'AIR, 1987. SC 12',
    'On AIR, 1987 All 5 stations', 'AIR, 1987 Del 12 flights landed.'])(
    'leaves %s', (text) => expect(found(text)).toEqual([]))
})

describe('a page word or a comma before the page', () => {
  it.each([
    join('(2031) 4 ', 'SCC', ' p. 912'), join('(2031) 4 ', 'SCC', ' page 912'), join('(2031) 4 ', 'SCC', ', 912'),
    join('(2031) 4 ', 'SCC', ', p. 912'), join('(2031) 4 ', 'SCC', ' p 912'),
  ])('%s', (spelling) => reads(spelling, plain))
  it('reads AIR', () => reads(join('AIR', ' 1987 ', 'SC', ', p. 123'), air))
  it.each([
    'In 2031, 4 SCC, 12 HC and 3 other matters.', '2031, 4, SCC, 912', 'In (2031) SCC, 12 were listed.',
    'The 2031 SCC page 5 is blank.', join('(2031) 4 ', 'SCC', ' pages 912'),
  ])('leaves %s', (text) => expect(found(text)).toEqual([]))
  it('does not take the next volume for a page', () => {
    expect(found(join('(2031) 4 ', 'SCC', ', 3 ', 'SCR', ' 45'))).toEqual([])
  })
})

describe('a page that a comma carries on', () => {
  // "1,145" may be page 1 with the page the quotation stands on: read as page 1145, a listed citation would be removed.
  it('leaves the page before the comma', () => {
    for (const page of ['1,145', '1,012', '12,145', '12,145,150', '12, 145']) {
      expect(found(join('(2031) 4 ', 'SCC', ' ', page, ' and'))).toEqual([join('(2031) 4 ', 'SCC', ' ', page.split(',')[0]!)])
    }
  })
  it('reads no new spelling over it', () => expect(found(join('AIR', ' 1987, ', 'SC', ' 3,011 on this'))).toEqual([]))
})

describe('a date, an amount or another number after the report is no page', () => {
  it.each([
    join('(2031) 4 ', 'SCC', ', 15.01.2030'), join('(2031) 4 ', 'SCC', ' p. 15/01/2030'), join('(2031) 4 ', 'SCR', ', 1,00,000'),
    join('(2031) 4 ', 'SCC', ', 2032 (1) and'),
    join('(2031) 4 ', 'SCC', ', 45 ', 'ALR', ' 12.'), join('(2031) 4 ', 'SCC', ', 15 March 2030'), join('(2031) 4 ', 'SCC', ', 25,000 rupees'), 'AIR: 2031 All 5 stations.', 'AIR, 1987: SC 12',
  ])('leaves %s', (text) => expect(found(text)).toEqual([]))
  it('keeps court letters out, so a listed citation is not removed', () => {
    const cited = [join('(2031) 4 ', 'SCC', ' p. 912'), join('(2031), 4 ', 'SCC', ' 912'), join('AIR', ' 1987, ', 'SC', ' 123')]
    for (const one of cited) expect(found(join(one, ' (FB) and'))).toEqual([one])
    expect(found(join('AIR', ' (1987) ', 'SC', ', 123'))).toEqual([])
  })
  it('keeps a paragraph letter out of the citation', () => {
    const cited = join('(2031) 4 ', 'SCC', ' p. 912')
    expect(found(join(cited, ' (a) the rule'))).toEqual([cited])
  })
})
