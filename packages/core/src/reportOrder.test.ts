// Report order: default order, saved order cleanup, ordering separate citations and one citation text.
// Citations are built at run time from invented parts.
import { describe, expect, it } from 'vitest'
import type { CitationReport } from './citations'
import { normalizeReportOrder, orderCitations, orderCitationText, REPORT_ORDER_DEFAULT } from './reportOrder'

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

describe('REPORT_ORDER_DEFAULT', () => {
  it('is SCC, SCC OnLine, LiveLaw, AIR, ADJ, ACJ, RD, ARC, neutral', () => {
    expect(REPORT_ORDER_DEFAULT).toEqual(['SCC', 'SCC OnLine', 'LiveLaw', 'AIR', 'ADJ', 'ACJ', 'RD', 'ARC', 'neutral'])
  })
})

describe('normalizeReportOrder', () => {
  it('keeps a valid saved order as given', () => {
    const saved: CitationReport[] = ['LiveLaw', 'SCC', 'neutral', 'AIR', 'SCC OnLine', 'ADJ', 'ACJ', 'RD', 'ARC']
    expect(normalizeReportOrder(saved)).toEqual(saved)
  })

  it('drops unknown, repeated and non-text entries and puts missing reports back in default order', () => {
    expect(normalizeReportOrder(['LiveLaw', 'LiveLaw', 'SC', 7, null, 'SCC', 'neutral'])).toEqual([
      'LiveLaw', 'SCC', 'neutral', 'SCC OnLine', 'AIR', 'ADJ', 'ACJ', 'RD', 'ARC',
    ])
  })

  it('falls back to the default order for junk', () => {
    for (const junk of [null, undefined, 'SCC', 42, { order: ['SCC'] }]) {
      expect(normalizeReportOrder(junk)).toEqual([...REPORT_ORDER_DEFAULT])
    }
  })
})

describe('orderCitations', () => {
  it('puts the preferred reports first and keeps the relative order within one report', () => {
    const first = scc(2031, 1, 100)
    const second = scc(2032, 2, 200)
    const list = [air(2032, 'SC', 597), liveLaw(2033, 'SC', 123), second, first]
    expect(orderCitations(list)).toEqual([second, first, liveLaw(2033, 'SC', 123), air(2032, 'SC', 597)])
  })

  it('follows a saved order, with unknown reports and unlisted citations last', () => {
    const list = [scc(2031, 1, 100), air(2032, 'SC', 597), '2031 ZZ 101', liveLaw(2033, 'SC', 123)]
    const order: CitationReport[] = ['LiveLaw', 'SCC', 'neutral', 'AIR', 'SCC OnLine', 'ADJ', 'ACJ', 'RD', 'ARC']
    expect(orderCitations(list, order)).toEqual([liveLaw(2033, 'SC', 123), scc(2031, 1, 100), air(2032, 'SC', 597), '2031 ZZ 101'])
  })

  it('places every report in the default order', () => {
    const list = [neutral(2036, 'AHC', 224293), arc(2032, 1, 678), rd(2030, 108, 345), acj(2033, 1234),
      adj(2038, 3, 210), air(2032, 'SC', 597), liveLaw(2033, 'SC', 123), online(2031, 'SC', 456), scc(2031, 5, 123)]
    expect(orderCitations(list)).toEqual([
      scc(2031, 5, 123), online(2031, 'SC', 456), liveLaw(2033, 'SC', 123), air(2032, 'SC', 597),
      adj(2038, 3, 210), acj(2033, 1234), rd(2030, 108, 345), arc(2032, 1, 678), neutral(2036, 'AHC', 224293),
    ])
  })

  it('gives an empty list for junk input', () => {
    expect(orderCitations([])).toEqual([])
    expect(orderCitations(null as unknown as string[])).toEqual([])
  })

  it('ranks a citation that carries parallel citations by its first report', () => {
    const sccCit = scc(2031, 5, 123)
    const airCit = air(2032, 'SC', 597)
    const live = liveLaw(2033, 'SC', 123)
    const sccFirst = `${sccCit}; ${airCit}`
    expect(orderCitations([live, sccFirst, airCit])).toEqual([sccFirst, live, airCit])
    const airFirst = `${airCit}; ${sccCit}`
    expect(orderCitations([sccCit, airFirst])).toEqual([sccCit, airFirst])
  })
})

describe('orderCitationText', () => {
  it('returns text with one citation or none exactly as it is', () => {
    const one = scc(2031, 5, 123)
    expect(orderCitationText(one)).toBe(one)
    expect(orderCitationText('No report here.')).toBe('No report here.')
    expect(orderCitationText('')).toBe('')
  })

  it('reorders several citations inside one authority citation text', () => {
    const text = `${air(2032, 'SC', 597)}; ${scc(2031, 5, 123)}; ${liveLaw(2033, 'SC', 123)}`
    expect(orderCitationText(text)).toBe(`${scc(2031, 5, 123)}; ${liveLaw(2033, 'SC', 123)}; ${air(2032, 'SC', 597)}`)
  })

  it('follows a saved order', () => {
    const text = `${scc(2031, 5, 123)}; ${liveLaw(2033, 'SC', 123)}`
    const order: CitationReport[] = ['LiveLaw', 'SCC', 'neutral', 'AIR', 'SCC OnLine', 'ADJ', 'ACJ', 'RD', 'ARC']
    expect(orderCitationText(text, order)).toBe(`${liveLaw(2033, 'SC', 123)}; ${scc(2031, 5, 123)}`)
  })

  // Decision (review Sol #11): prose between citations means they may be different cases, so nothing is reordered.
  it('leaves a field with prose around or between its citations exactly as typed', () => {
    const airCit = air(2032, 'SC', 597)
    const sccCit = scc(2031, 5, 123)
    const live = liveLaw(2033, 'SC', 123)
    for (const text of [
      `Relied on ${airCit} and ${sccCit}.`,
      `${airCit} (Heard together) and ${sccCit}.`,
      `${airCit}, ${live} and ${sccCit}`,
      `See ${airCit} (Bombay) / ${live}.`,
    ]) expect(orderCitationText(text)).toBe(text)
  })

  it('reorders a plain run across the separators ";" "," and "="', () => {
    const airCit = air(2032, 'SC', 597)
    const sccCit = scc(2031, 5, 123)
    const live = liveLaw(2033, 'SC', 123)
    expect(orderCitationText(`${airCit}, ${live}; ${sccCit}`)).toBe(`${sccCit}, ${live}; ${airCit}`)
    expect(orderCitationText(`${airCit} = ${sccCit}`)).toBe(`${sccCit} = ${airCit}`)
  })
})
