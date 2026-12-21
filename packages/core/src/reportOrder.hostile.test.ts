// A hostile look at report order: one citation text with awkward surroundings and a saved order that is malformed.
// Every citation is joined from invented parts at run time, and every name and sentence is made up. Nothing here
// invents a real judgment citation. A fault found here is fixed in the feature's own code, never excused in the test.
import { describe, expect, it } from 'vitest'
import type { CitationReport } from './citations'
import { normalizeReportOrder, orderCitationText, REPORT_ORDER_DEFAULT } from './reportOrder'

const join = (...parts: (string | number)[]): string => parts.map(String).join(' ')
const scc = (year: number, volume: number, page: number): string => join(`(${year})`, volume, 'SCC', page)
const online = (year: number, court: string, page: number): string => join(year, 'SCC', 'OnLine', court, page)
const air = (year: number, court: string, page: number): string => join('AIR', year, court, page)
const acj = (year: number, page: number): string => join(year, 'ACJ', page)
const rd = (year: number, volume: number, page: number): string => join(year, `(${volume})`, 'RD', page)
const arc = (year: number, volume: number, page: number): string => join(year, `(${volume})`, 'ARC', page)
const liveLaw = (year: number, court: string, page: number): string => join(year, 'LiveLaw', `(${court})`, page)
const adj = (year: number, volume: number, page: number): string => join(year, `(${volume})`, 'ADJ', page)
const neutral = (year: number, court: string, number: number): string => [year, court, number].join(':')
const unknownReporter = (year: number, volume: number, page: number): string => join(`(${year})`, volume, 'ZQX', page)

const sccCit = (): string => scc(2031, 5, 123)
const airCit = (): string => air(2032, 'SC', 597)
const liveCit = (): string => liveLaw(2033, 'SC', 123)

describe('orderCitationText under hostile input', () => {
  it('returns empty and citation-less text exactly as it is', () => {
    for (const text of ['', ' ', '\n\t', 'No report here.', 'न्यायालय ने याचिका खारिज की।', '⚖️😀']) {
      expect(orderCitationText(text)).toBe(text)
    }
    expect(orderCitationText(null as unknown as string)).toBe('')
    expect(orderCitationText(undefined as unknown as string)).toBe('')
  })

  it('returns text with one citation exactly as it is', () => {
    const text = `पर भरोसा किया ⚖️ ${sccCit()} 😀।`
    expect(orderCitationText(text)).toBe(text)
  })

  // Decision (review Sol #11): only a field that is one run of parallel citations of different reports, separated by ";" "," or "=", is reordered; anything else stays exactly as typed.
  it('leaves a field with prose, brackets and punctuation between citations exactly as typed', () => {
    const airOne = airCit()
    const sccOne = sccCit()
    const liveOne = liveCit()
    const text = `  (See ${airOne}, decided with ${sccOne}; noted in ${liveOne} at ¶ 7.)  `
    expect(orderCitationText(text)).toBe(text)
  })

  it('reorders many parallel citations and keeps every gap of punctuation', () => {
    const parts = [
      neutral(2036, 'AHC', 224293), arc(2032, 1, 678), rd(2030, 108, 345), acj(2033, 1234),
      adj(2038, 3, 210), airCit(), liveCit(), online(2031, 'SC', 456), sccCit(),
    ]
    const separators = ['; ', ', ', ' = ', ';', ' , ', ' ; ', '\n; ', ';\t']
    let text = ''
    parts.forEach((part, index) => {
      text += part
      if (index < separators.length) text += separators[index]
    })
    const expectedParts = [
      sccCit(), online(2031, 'SC', 456), liveCit(), airCit(),
      adj(2038, 3, 210), acj(2033, 1234), rd(2030, 108, 345), arc(2032, 1, 678),
      neutral(2036, 'AHC', 224293),
    ]
    let expected = ''
    expectedParts.forEach((part, index) => {
      expected += part
      if (index < separators.length) expected += separators[index]
    })
    expect(orderCitationText(text)).toBe(expected)
  })

  it('leaves a field that repeats one report as typed, because the citations may be of different judgments', () => {
    const first = scc(2030, 1, 11)
    const second = scc(2031, 2, 22)
    const text = `${airCit()} || ${second} || ${liveCit()} || ${first}`
    expect(orderCitationText(text)).toBe(text)
    const semi = `${airCit()}; ${second}; ${first}`
    expect(orderCitationText(semi)).toBe(semi)
  })

  it('leaves unknown reporters in place while ordering known reports around them', () => {
    const unknown = unknownReporter(2031, 4, 77)
    const text = `${airCit()} ; ${unknown} ; ${sccCit()}`
    // A citation of an unknown reporter ranks after every listed report, while the gaps stay where they were.
    expect(orderCitationText(text)).toBe(`${sccCit()} ; ${airCit()} ; ${unknown}`)
    expect(orderCitationText(`Only ${unknown} and ${unknownReporter(2030, 1, 2)}.`))
      .toBe(`Only ${unknown} and ${unknownReporter(2030, 1, 2)}.`)
  })

  // Decision (review Sol #11): only a field that is one run of parallel citations of different reports, separated by ";" "," or "=", is reordered; anything else stays exactly as typed.
  it('keeps Hindi prose and emoji around citations whole and advances over every code point', () => {
    const text = `🙏🏻 न्यायालय ने ${airCit()} और ⚖️👩‍⚖️ ${sccCit()} पर भरोसा किया 😀।`
    expect(orderCitationText(text)).toBe(text)   // Hindi and emoji prose between citations: nothing moves
  })

  it('orders a run that holds a Hindi-letter citation, and leaves emoji and a cite marker untouched', () => {
    const hindiScc = join(`(2031)`, 5, 'एस.सी.सी.', 123)
    const text = `😀 {{cite:a#p}} ने ${airCit()} और ${hindiScc} पर भरोसा किया ⚖️`
    expect(orderCitationText(text)).toBe(text)
    expect(orderCitationText(`${airCit()}; ${hindiScc}`)).toBe(`${hindiScc}; ${airCit()}`)
    expect(orderCitationText(`${airCit()} = ${hindiScc} 😀`)).toBe(`${airCit()} = ${hindiScc} 😀`)
    const inMarker = `{{cite:a#p 😀}} ${airCit()} ; ${sccCit()}`
    expect(orderCitationText(inMarker)).toBe(inMarker)
  })

  it('leaves a very long text with prose and many citations exactly as typed', () => {
    const filler = 'काल्पनिक वाक्य 😀 '.repeat(400)
    const citations: string[] = []
    for (let n = 0; n < 60; n += 1) {
      if (n % 2 === 0) {
        const cit = air(2032, 'SC', 597 + n)
        citations.push(cit)
      } else {
        const cit = scc(2031, 5, 123 + n)
        citations.push(cit)
      }
    }
    const body = citations.map((cit) => `«${cit}»`).join(' ')
    const source = `${filler}${body}${filler}`
    expect(orderCitationText(source)).toBe(source)
  })

  it('follows a malformed saved order the same way as the default order', () => {
    const text = `${airCit()}; ${liveCit()}; ${sccCit()}`
    const ordered = `${sccCit()}; ${liveCit()}; ${airCit()}`
    for (const junk of [null, undefined, 'SCC', 42, { order: ['SCC'] }, [null, 7, 'ZZ', 'SCC', 'SCC']]) {
      expect(orderCitationText(text, junk as unknown as CitationReport[])).toBe(ordered)
    }
  })

  it('follows a saved order that misses reports or repeats names', () => {
    const text = `${airCit()} ; ${liveCit()} ; ${sccCit()}`
    const partial: CitationReport[] = ['LiveLaw', 'LiveLaw', 'ZZ' as unknown as CitationReport]
    expect(orderCitationText(text, partial)).toBe(`${liveCit()} ; ${sccCit()} ; ${airCit()}`)
  })
})

describe('orderCitationText never moves a citation onto other prose (review Sol #11)', () => {
  const air2 = (): string => air(2040, 'SC', 11)
  it('leaves "Follow ... distinguish ..." annotations on their own cases', () => {
    const text = `Follow ${airCit()}; distinguish ${sccCit()}`
    expect(orderCitationText(text)).toBe(text)
    const names = `A v B, ${airCit()}; C v D, ${sccCit()}`
    expect(orderCitationText(names)).toBe(names)
  })
  it('leaves qualifications and parentheticals as typed', () => {
    for (const text of [
      `${airCit()} (followed); ${sccCit()} (distinguished)`,
      `${airCit()}; ${sccCit()} (overruled on another point)`,
      `(per curiam) ${airCit()}; ${sccCit()}`,
      `${airCit()}; ${sccCit()}, para 12`,
      `${airCit()} / ${sccCit()}`,
      `${airCit()} - ${sccCit()}`,
      `${airCit()} and ${sccCit()}`,
      `${airCit()} ${sccCit()}`,
      `${airCit()};; ${sccCit()}`,
    ]) expect(orderCitationText(text)).toBe(text)
  })
  it('does not touch a run that stands beside prose, and keeps every other character', () => {
    for (const text of [
      `सुनवाई: ${airCit()}; ${sccCit()}`,
      `${airCit()}; ${sccCit()} 😀 पर भरोसा`,
      `😀 ${airCit()} = ${sccCit()}`,
      `${airCit()}; ${sccCit()}; और ${liveCit()}`,
      `${airCit()}\n\nदूसरा मामला ${sccCit()}`,
    ]) expect(orderCitationText(text)).toBe(text)
  })
  it('reorders a clean run, keeps its separators and edge spaces, and is stable on a second pass', () => {
    const text = ` ${airCit()} = ${liveCit()}, ${sccCit()}; `
    const once = orderCitationText(text)
    expect(once).toBe(` ${sccCit()} = ${liveCit()}, ${airCit()}; `)
    expect(orderCitationText(once)).toBe(once)
    expect([...once].length).toBe([...text].length)
    expect(orderCitationText(`${airCit()}; ${sccCit()}.`)).toBe(`${sccCit()}; ${airCit()}.`)
  })
  it('leaves two citations of one report alone even when other reports stand in the run', () => {
    const text = `${airCit()}; ${air2()}; ${sccCit()}`
    expect(orderCitationText(text)).toBe(text)
  })
})

describe('stored report-order settings under hostile input', () => {
  it('turns malformed stored values into the full default order', () => {
    const junk: unknown[] = [
      null, undefined, 0, 42, NaN, true, 'SCC', '{bad json', '["SCC"]', { order: ['SCC'] },
      [[]], [null], [undefined], [7], [{}], [['SCC']], new Map([['SCC', 1]]),
    ]
    for (const value of junk) {
      expect(normalizeReportOrder(value)).toEqual([...REPORT_ORDER_DEFAULT])
    }
  })

  it('drops unknown and duplicate names and fills in every missing report once', () => {
    const stored = ['LiveLaw', 'LiveLaw', 'ZZ', 'SCC', '', '  AIR', 'SCC', null, 5, 'neutral', 'neutral']
    const order = normalizeReportOrder(stored)
    expect(order).toEqual(['LiveLaw', 'SCC', 'neutral', 'SCC OnLine', 'AIR', 'ADJ', 'ACJ', 'RD', 'ARC'])
    expect(new Set(order).size).toBe(REPORT_ORDER_DEFAULT.length)
    expect(order).toHaveLength(REPORT_ORDER_DEFAULT.length)
  })

  it('keeps any partial or reordered set complete and free of duplicates', () => {
    const subsets: CitationReport[][] = [
      [],
      ['ARC'],
      ['neutral', 'SCC'],
      [...REPORT_ORDER_DEFAULT].reverse(),
      ['LiveLaw', 'LiveLaw', 'SCC', 'AIR', 'LiveLaw'],
    ]
    for (const subset of subsets) {
      const order = normalizeReportOrder(subset)
      expect(order).toHaveLength(REPORT_ORDER_DEFAULT.length)
      expect(new Set(order)).toEqual(new Set(REPORT_ORDER_DEFAULT))
      for (const report of subset) {
        expect(order.filter((entry) => entry === report)).toHaveLength(1)
      }
    }
  })

  it('handles a very long malformed stored list without changing the result', () => {
    const long: unknown[] = []
    for (let n = 0; n < 5000; n += 1) long.push(n % 3 === 0 ? 'ZZ' : n % 3 === 1 ? 'SCC' : 7)
    expect(normalizeReportOrder(long)).toEqual([...REPORT_ORDER_DEFAULT])
  })

  it('never mutates the saved array and handles a frozen one', () => {
    const saved: readonly CitationReport[] = Object.freeze(['LiveLaw', 'SCC'] as CitationReport[])
    const order = normalizeReportOrder(saved)
    expect(saved).toEqual(['LiveLaw', 'SCC'])
    expect(order).not.toBe(saved)
    expect(order).toEqual(['LiveLaw', 'SCC', 'SCC OnLine', 'AIR', 'ADJ', 'ACJ', 'RD', 'ARC', 'neutral'])
  })
})
