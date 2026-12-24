// Tests for the Indian report formats the scanner recognises and the report name it returns.
// Every citation is joined from its parts at run time, so this file holds no citation text, and every time and page
// is invented. The case titles are invented too.
import { describe, expect, it } from 'vitest'
import type { Authority } from './citations'
import { blockUnlisted, citationReport, findCitations, normalizeCitation, reportName, resolveAuthorities, stripUnlisted } from './citations'

const join = (...parts: (string | number)[]): string => parts.map(String).join(' ')
const scc = (year: number, volume: number, page: number): string => join(`(${year})`, volume, 'SCC', page)
const online = (year: number, court: string, page: number): string => join(year, 'SCC', 'OnLine', court, page)
const air = (year: number, court: string, page: number): string => join('AIR', year, court, page)
const acj = (year: number, page: number): string => join(year, 'ACJ', page)
const rd = (year: number, volume: number, page: number): string => join(year, `(${volume})`, 'RD', page)
const arc = (year: number, volume: number, page: number): string => join(year, `(${volume})`, 'ARC', page)
const liveLaw = (year: number, court: string, page: number): string => join(year, 'LiveLaw', `(${court})`, page)
const adj = (year: number, volume: number, page: number): string => join(year, `(${volume})`, 'ADJ', page)
const neutralBench = (year: number, court: string, number: number, bench: string): string =>
  [year, court, number].join(':') + '-' + bench
const neutralInsc = (year: number, number: number): string => join(year, 'INSC', number)

const cases = (): { report: string; citation: string }[] => [
  { report: 'SCC', citation: scc(2031, 5, 123) },
  { report: 'SCC OnLine', citation: online(2031, 'SC', 456) },
  { report: 'SCC OnLine', citation: online(2030, 'All', 789) },
  { report: 'AIR', citation: air(2032, 'SC', 597) },
  { report: 'ACJ', citation: acj(2033, 1234) },
  { report: 'RD', citation: rd(2030, 108, 345) },
  { report: 'ARC', citation: arc(2032, 1, 678) },
  { report: 'LiveLaw', citation: liveLaw(2033, 'SC', 123) },
  { report: 'LiveLaw', citation: liveLaw(2034, 'AB', 45) },
  { report: 'ADJ', citation: adj(2038, 3, 210) },
  { report: 'neutral', citation: neutralBench(2036, 'AHC', 224293, 'DB') },
  { report: 'neutral', citation: neutralInsc(2033, 456) },
]

const sentence = (citation: string): string =>
  `In Zorvan Quillfeather v. State of Mirel, the court relied on ${citation} and dismissed the petition.`

describe('findCitations: the Indian report formats', () => {
  it.each(cases())('finds the $report citation whole', ({ citation }) => {
    const text = sentence(citation)
    const found = findCitations(text)
    expect(found).toHaveLength(1)
    expect(found[0]!.text).toBe(citation)
    expect(text.slice(found[0]!.start, found[0]!.end)).toBe(citation)
  })

  it.each(cases())('removes the unlisted $report citation whole', ({ citation }) => {
    const text = sentence(citation)
    expect(stripUnlisted(text, [], []).text)
      .toBe(`In Zorvan Quillfeather v. State of Mirel, the court relied on [citation removed] and dismissed the petition.`)
    expect(blockUnlisted(text, []).blocked).toHaveLength(1)
  })

  it.each(cases())('resolves a listed $report citation', ({ citation }) => {
    const authority: Authority = {
      id: 'a1', ikDocId: '1042', title: 'Zorvan Quillfeather v. State of Mirel', citation,
      court: 'High Court', date: null, fetchedAt: '2030-01-01T00:00:00Z',
    }
    expect(resolveAuthorities(findCitations(sentence(citation)), [authority]).map((entry) => entry.authorityId))
      .toEqual(['a1'])
  })
})

describe('normalizeCitation: the Indian report formats', () => {
  it.each(cases())('returns the same $report citation with single spaces and is idempotent', ({ citation }) => {
    const spaced = citation.replace(/ /g, '   ')
    expect(normalizeCitation(spaced)).toBe(citation)
    expect(normalizeCitation(citation)).toBe(citation)
    expect(normalizeCitation(normalizeCitation(citation))).toBe(citation)
  })

  it('folds the case of the reporters new to the scanner', () => {
    expect(normalizeCitation(join(2033, 'acj', 1234))).toBe(acj(2033, 1234))
    expect(normalizeCitation(join(2033, 'livelaw', '(sc)', 123))).toBe(liveLaw(2033, 'SC', 123))
  })

  it('folds the spaces and dashes of a neutral citation', () => {
    const spaced = [2036, ' : ', 'AHC', ' : ', 224293, ' \u2013 ', 'DB'].join('')
    expect(normalizeCitation(spaced)).toBe(neutralBench(2036, 'AHC', 224293, 'DB'))
    expect(normalizeCitation([2036, ':', 'AHC', ':', 224293, ':', 'DB'].join('')))
      .toBe(neutralBench(2036, 'AHC', 224293, 'DB'))
  })
})

describe('neutral citation trailing bench', () => {
  const neutral = (): string => [2036, 'AHC', 224293].join(':')

  it('does not swallow a colon followed by a number', () => {
    const citation = neutral()
    const text = `${citation}: 5 witnesses`
    const found = findCitations(text)
    expect(found).toHaveLength(1)
    expect(found[0]!.text).toBe(citation)
    expect(stripUnlisted(text, [], []).text).toBe('[citation removed]: 5 witnesses')
    expect(normalizeCitation(text)).toBe(text)
  })

  it('does not swallow a dash followed by a year', () => {
    const citation = neutral()
    const text = `${citation} - 2024`
    expect(findCitations(text).map((span) => span.text)).toEqual([citation])
    expect(normalizeCitation(text)).toBe(text)
  })

  it('still keeps a trailing bench letter code joined by a dash or colon', () => {
    expect(findCitations(neutralBench(2036, 'AHC', 224293, 'DB'))[0]?.text)
      .toBe(neutralBench(2036, 'AHC', 224293, 'DB'))
    const colonForm = [2036, 'AHC', 224293, 'DB'].join(':')
    expect(findCitations(colonForm)[0]?.text).toBe(colonForm)
    expect(normalizeCitation(colonForm)).toBe(neutralBench(2036, 'AHC', 224293, 'DB'))
  })
})

describe('citationReport', () => {
  it.each(cases())('returns $report for its citation', ({ citation, report }) => {
    expect(citationReport(citation)).toBe(report)
    expect(reportName(citation)).toBe(report)
  })

  it('reads a dotted or Hindi spelling of a report as that report', () => {
    expect(citationReport(join('A.I.R.', 2032, 'SC', 597))).toBe('AIR')
    expect(citationReport(join('(2031)', 5, 'S.C.C.', 123))).toBe('SCC')
    expect(citationReport(join('2031', 'SCC', 'ONLINE', 'SC', 456))).toBe('SCC OnLine')
  })

  it('returns null when the text names no listed report', () => {
    expect(citationReport('')).toBeNull()
    expect(citationReport('The petition was dismissed on 4 April 2031.')).toBeNull()
    expect(citationReport(join('(2031)', 4, 'SCR', 77))).toBeNull()
  })

  it('classifies a parallel citation by its first citation', () => {
    const sccCit = scc(2024, 5, 123)
    const airCit = air(2024, 'SC', 45)
    const neutralCit = [2024, 'AHC', 224293].join(':')
    expect(citationReport(`${sccCit}; ${airCit}`)).toBe('SCC')
    expect(citationReport(`${airCit}; ${sccCit}`)).toBe('AIR')
    expect(citationReport(`${sccCit}; ${neutralCit}`)).toBe('SCC')
    expect(citationReport(`${neutralCit}; ${sccCit}`)).toBe('neutral')
  })

  it('falls through to the first later citation that names a known report', () => {
    const sccCit = scc(2024, 5, 123)
    const airCit = air(2024, 'SC', 45)
    const unknownCit = join('(2031)', 4, 'SCR', 77)
    // A first citation with an unknown reporter must not hide a later known one.
    expect(citationReport(`${unknownCit}; ${airCit}`)).toBe('AIR')
    expect(citationReport(`${unknownCit}; ${sccCit}`)).toBe('SCC')
    expect(citationReport(`${sccCit} : ${airCit}`)).toBe('SCC')
    expect(citationReport(`${airCit} : ${sccCit}`)).toBe('AIR')
    expect(citationReport(`${unknownCit} : ${airCit}`)).toBe('AIR')
    expect(citationReport(`${airCit} : ${unknownCit}`)).toBe('AIR')
    expect(citationReport(`${unknownCit}; ${unknownCit}`)).toBeNull()
  })
})

// BUG 43: neutral citations whose court code does not end in HC, and a slash separator. Only the Delhi (DHC) and
// Kerala (KER) forms are confirmed; the Rajasthan codes RJ-JD and RJ-JP are unverified.
describe('neutral citations with a fixed court code and slash separators', () => {
  const neutral = (year: number, court: string, number: number | string, sep: string): string =>
    [year, court, number].join(sep)

  it.each(['DHC', 'KER', 'RJ-JD', 'RJ-JP'])('finds %s with colons', (court) => {
    const citation = neutral(2033, court, 1234, ':')
    const text = sentence(citation)
    const found = findCitations(text)
    expect(found).toHaveLength(1)
    expect(found[0]!.text).toBe(citation)
    expect(citationReport(citation)).toBe('neutral')
    expect(normalizeCitation(citation)).toBe(citation)
  })

  it.each(['DHC', 'KER'])('finds %s with slashes and rewrites it canonically', (court) => {
    const citation = neutral(2033, court, '001234', '/')
    const text = sentence(citation)
    const found = findCitations(text)
    expect(found).toHaveLength(1)
    expect(found[0]!.text).toBe(citation)
    expect(stripUnlisted(text, [], []).text)
      .toBe(`In Zorvan Quillfeather v. State of Mirel, the court relied on [citation removed] and dismissed the petition.`)
    expect(normalizeCitation(citation)).toBe(neutral(2033, court, '001234', ':'))
    expect(citationReport(citation)).toBe('neutral')
  })

  it('folds spaces round a slash separator and a bench part', () => {
    const spaced = [2033, ' / ', 'KER', ' / ', 1234, ' / ', 'DB'].join('')
    expect(normalizeCitation(spaced)).toBe(neutral(2033, 'KER', 1234, ':') + '-DB')
  })

  it('leaves a date and a letter number alone', () => {
    for (const text of ['The order was passed on 2023/12/05 by the officer.',
      'Letter No. 28/36/2020 was issued to the petitioner.']) {
      expect(findCitations(text)).toEqual([])
      expect(stripUnlisted(text, [], []).text).toBe(text)
    }
  })
})

// BUG 43 follow-up (rv-s4344): a neutral citation written straight after a slash was lost when the slash work
// widened the look-behind, and citationReport named a neutral citation the scanner does not find.
describe('neutral citation directly after a slash', () => {
  const colon = (year: number, court: string, number: number): string => [year, court, number].join(':')

  it('finds the second of two neutral citations joined by a slash and removes and counts both', () => {
    const first = colon(2033, 'DHC', 1234)
    const second = colon(2034, 'BHC', 5678)
    const text = `The court relied on ${first}/${second}.`
    expect(findCitations(text).map((span) => span.text)).toEqual([first, second])
    const stripped = stripUnlisted(text, [], [])
    expect(stripped.text).toBe('The court relied on [citation removed]/[citation removed].')
    expect(stripped.blocking).toBe(2)
    expect(blockUnlisted(text, []).blocked).toHaveLength(2)
  })

  it('finds a colon-form neutral citation straight after a slash or a word and slash', () => {
    const dhc = colon(2033, 'DHC', 12)
    const fir = colon(2033, 'DHC', 1234)
    expect(findCitations(`filed AIR/${dhc}`).map((span) => span.text)).toEqual([dhc])
    expect(findCitations(`filed FIR/${fir}`).map((span) => span.text)).toEqual([fir])
    expect(stripUnlisted(`filed FIR/${fir} today`, [], []).text).toBe('filed FIR/[citation removed] today')
    const ker = colon(2033, 'KER', 1234)
    const after = colon(2034, 'DHC', 5)
    expect(findCitations(`${ker}/${after}`).map((span) => span.text)).toEqual([ker, after])
  })

  it('never takes the name of the next law report as the bench of a neutral citation', () => {
    const insc = colon(2033, 'INSC', 4)
    const air = ['AIR', 2033, 'SC', 5].join(' ')
    const scc = ['(2033)', 4, 'SCC', 9].join(' ')
    const manu = ['MANU', 'UP', '0012', 2033].join('/')
    expect(findCitations(`${scc}/${insc}/${air}`).map((span) => span.text)).toContain(insc)
    for (const first of [insc, colon(2033, 'AHC', 12345), ['2033:AHC-LKO', 12].join(':'), `${colon(2033, 'AHC', 12)}-DB`,
      `${colon(2033, 'AHC', 12)}\u2013DB`, `${colon(2033, 'AHC', 12)}:DB`, ['2033:AHC\u2013LKO', 12].join(':'), [2033, 'DHC', 1234].join(' : '), [2033, 'DHC', 1234].join(': '), [2033, 'INSC', 1234].join(' ')]) {
      for (const next of [air, scc, manu, [2033, 'SCC OnLine', 'All', 12].join(' '), ['A.I.R.', 2033, 'S.C.', 5].join(' '), ['ILR', 2033, 'KAR', 12].join(' '), ['ए.आई.आर.', 2033, 'एस.सी.', 5].join(' ')]) {
        expect(findCitations(`held in ${first}/${next} that`).map((span) => span.text)).toEqual([first, next])
        // Only the first is on the list, so the second one must be stopped.
        expect(blockUnlisted(`held in ${first}/${next} that`, [{ id: 'a1', ikDocId: '1', title: 'Made up', citation: first, court: 'Made-up Court', date: '2031-01-01', fetchedAt: '' }] as never).blocked).toHaveLength(1)
      }
    }
    // A chain of three is read to its end, with or without spaces round the slash.
    expect(findCitations(`${insc}/${air}/${scc}`).map((span) => span.text)).toEqual([insc, air, scc])
    expect(findCitations(`${insc} / ${air} /${scc}`).map((span) => span.text)).toEqual([insc, air, scc])
    // After a Manupatra id, which ends where the next report begins, and after a citation in brackets.
    for (const next of [air, scc]) {
      expect(findCitations(`held in ${manu}/${next}.`).map((span) => span.text)).toEqual([manu, next])
      expect(findCitations(`held in (${air})/${next}.`).map((span) => span.text)).toEqual([air, next])
    }
    expect(findCitations(`see ${manu} and ${manu}/x`).map((span) => span.text)).toEqual([manu, `${manu}/x`])
    // A file number or a path still starts none.
    for (const court of ['DHC', 'PHC', 'CHC']) for (const report of ['SCR 4', 'AWC 3', 'AIR 3', 'SCC 44']) {
      expect(findCitations(`File No. ${court}/123/2033 ${report} of the Record Room`)).toEqual([])
    }
    expect(findCitations(`FIR/${air} and 12/${scc}`)).toEqual([])
  })

  it('still leaves a date, a letter number, a slash-form year after a slash and a URL path alone', () => {
    for (const text of ['The order was passed on 2023/12/05 by the officer.',
      'Letter No. 28/36/2020 was issued to the petitioner.',
      'filed 12/2033/DHC/45', 'https://example.example/2033/DHC/12']) {
      expect(findCitations(text), text).toEqual([])
      expect(stripUnlisted(text, [], []).text, text).toBe(text)
    }
  })
})

describe('citationReport agrees with findCitations on neutral citations', () => {
  it('gives null for every neutral shape the scanner finds nothing in', () => {
    for (const text of ['filed 12/2033/DHC/45', 'https://example.example/2033/DHC/12',
      '2033/dhc/12', '2033/ker/1234']) {
      expect(findCitations(text), text).toEqual([])
      expect(citationReport(text), text).toBeNull()
    }
  })

  it('names neutral for a neutral citation the scanner finds', () => {
    expect(citationReport('2033:DHC:1234/2034:BHC:5678')).toBe('neutral')
    expect(citationReport('filed AIR/2033:DHC:12')).toBe('neutral')
  })
})
