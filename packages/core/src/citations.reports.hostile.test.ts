// Hostile tests for the Indian report formats and citationReport added by l2/q3-citation-reports:
// SCC, SCC OnLine, AIR, ACJ, RD, ARC, LiveLaw, ADJ and neutral citations.
//
// Every citation is joined from its parts at run time and every year, volume, page and name is invented
// (Zorvan Quillfeather, Mirel Tandakar, Rovan Selk). Nothing here changes the product: a test that fails is a real
// defect and the defect is fixed in ./citations.ts rather than excused here.
import { describe, expect, it } from 'vitest'
import {
  blockUnlisted, citationKey, citationReport, findCitations, normalizeCitation, reportName, reportOfCitation,
  stripUnlisted,
} from './citations'

const REMOVED = '[citation removed]'
const join = (...parts: (string | number)[]): string => parts.map(String).join(' ')
const scc = (year: number, volume: number, page: number): string => join(`(${year})`, volume, 'SCC', page)
const online = (year: number, court: string, page: number): string => join(year, 'SCC', 'OnLine', court, page)
const air = (year: number, court: string, page: number): string => join('AIR', year, court, page)
const acj = (year: number, page: number): string => join(year, 'ACJ', page)
const rd = (year: number, volume: number, page: number): string => join(year, `(${volume})`, 'RD', page)
const arc = (year: number, volume: number, page: number): string => join(year, `(${volume})`, 'ARC', page)
const liveLaw = (year: number, court: string, page: number): string => join(year, 'LiveLaw', `(${court})`, page)
const adj = (year: number, volume: number, page: number): string => join(year, `(${volume})`, 'ADJ', page)
const neutral = (year: number, court: string, number: number, bench?: string): string =>
  [year, court, number].join(':') + (bench === undefined ? '' : `-${bench}`)
const neutralSpaced = (year: number, number: number): string => join(year, 'INSC', number)

const sentence = (citation: string): string =>
  `In Zorvan Quillfeather v. State of Mirel, the court relied on ${citation} and dismissed the petition.`

const devDigits = (text: string): string => text.replace(/[0-9]/g, (digit) => '०१२३४५६७८९'.charAt(Number(digit)))
const wideDigits = (text: string): string =>
  text.replace(/[0-9]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 0xFEE0))

interface FormatCase { report: string; citation: string }

// One well formed citation of every report format the piece owns. The years, volumes and pages are invented.
const formats = (): FormatCase[] => [
  { report: 'SCC', citation: scc(2031, 5, 123) },
  { report: 'SCC OnLine', citation: online(2031, 'SC', 456) },
  { report: 'SCC OnLine', citation: online(2030, 'All', 789) },
  { report: 'AIR', citation: air(2032, 'SC', 597) },
  { report: 'ACJ', citation: acj(2033, 1234) },
  { report: 'RD', citation: rd(2030, 108, 345) },
  { report: 'ARC', citation: arc(2032, 1, 678) },
  { report: 'LiveLaw', citation: liveLaw(2033, 'SC', 123) },
  { report: 'ADJ', citation: adj(2038, 3, 210) },
  { report: 'neutral', citation: neutral(2036, 'AHC', 224293, 'DB') },
  { report: 'neutral', citation: neutral(2036, 'AHC-LKO', 1234) },
  { report: 'neutral', citation: neutral(2036, 'DHC', 777) },
  { report: 'neutral', citation: neutralSpaced(2033, 456) },
]

const stripAll = (text: string): { text: string; removed: number; blocking: number } => {
  const result = stripUnlisted(text, [], [])
  return { text: result.text, removed: result.removed.length, blocking: result.blocking }
}

// ---- citationReport: the aliases and non-string input ----------------------------------------------------------

describe('citationReport: aliases and non-string input', () => {
  it.each(formats())('returns the same $report from all three exported names', ({ citation, report }) => {
    expect(citationReport(citation)).toBe(report)
    expect(reportName(citation)).toBe(report)
    expect(reportOfCitation(citation)).toBe(report)
  })

  it('returns null or empty for values that are not strings and never throws', () => {
    for (const value of [null, undefined, 42, true, {}, [], () => 'SCC']) {
      const raw = value as unknown as string
      expect(citationReport(raw)).toBeNull()
      expect(normalizeCitation(raw)).toBe('')
      expect(findCitations(raw)).toEqual([])
    }
  })
})

// ---- citationReport: empty, malformed and boundary input -------------------------------------------------------

describe('citationReport: empty, malformed and boundary input', () => {
  it.each(['', ' ', '   \t\n', '\u00A0', '\u200B', '\u200D', '...', '—', '🔥', 'निर्णय', 'The petition was dismissed on 4 April 2031.'])
  ('returns null for empty or report-less input %j', (text) => {
    expect(citationReport(text)).toBeNull()
  })

  it('returns null for malformed neutral citations that lack a whole case number', () => {
    // A neutral citation is year, court code and a case number. A court code beside a year without its number is
    // not a neutral citation, and a number longer than the eight digits the scanner reads is not one either.
    for (const text of [
      [2036, 'AHC'].join(':'), [2036, 'INSC'].join(':'), [2036, 'AHC', ''].join(':'),
      [2036, 'AHC'].join(':') + '-', [2036, 'AHC-LKO'].join(':'), [2036, 'DHC'].join(':'),
      [2036, 'INSC', 123456789].join(':'), [2036, 'AHC', 123456789].join(':'),
      [2033, 'INSC', 123456789].join(' '),
      'The year 2036:AHC was mentioned in the order.', 'The number 2036:INSC stood alone.',
    ]) expect(citationReport(text), text).toBeNull()
  })

  it('returns null for malformed reporter tokens that only contain a token as a fragment', () => {
    for (const text of [
      'SCCX 123', 'XSCC 2031', 'SCCX', '2031 SCCX 123', 'AIRPORT 2032', 'AIRPLANE', 'LIVELAWX 2033',
      '2033 LIVELAWX 123', 'ACJX 2033', '2033 ACJX 1234', 'RDX 2030', '2030 RDX 345',
      'ARCX 2032', '2032 ARCX 678', 'ADJX 2038', '2038 ADJX 210', 'SCC OnLineX',
    ]) expect(citationReport(text), text).toBeNull()
  })

  it('returns null for ordinary prose that mentions an ambiguous reporter abbreviation', () => {
    // ADJ, RD and ARC are also ordinary abbreviations. They count only in a citation shape: a round- or
    // square-bracketed year before them, or a volume in round brackets after a bare year. A bare year alone is
    // never enough.
    for (const text of [
      'The Additional District Judge (ADJ) decided the suit.',
      'The matter came up before the ADJ on 4 April 2031.',
      '2019 ADJ Court No. 3 was listed before him.',
      '2038 ADJ 210',
      'A revenue deposit (RD) of Rs. 450 was made by the assessee.',
      '2030 RD 345',
      'The ARC committee met in 2032.',
      '2032 ARC 678',
    ]) expect(citationReport(text), text).toBeNull()
  })
})

// ---- citationReport: mixed case, dots, spacing, Hindi and digits ----------------------------------------------

describe('citationReport: every report in mixed case, dotted, spaced and Hindi spellings', () => {
  const rows = (): [string, string][] => [
    ['SCC', scc(2031, 5, 123)],
    ['SCC', join('(2031)', 5, 'S.C.C.', 123)],
    ['SCC', join('(2031)', 5, 's.c.c.', 123)],
    ['SCC', join('(2031)', 5, 'scc', 123)],
    ['SCC', join('(२०३१)', '५', 'एस.सी.सी.', '१२३')],
    ['SCC', join('(२०३१)', '५', 'एस. सी. सी.', '१२३')],
    ['SCC', join('(२०३१)', '५', 'एससीसी', '१२३')],
    ['SCC OnLine', online(2031, 'SC', 456)],
    ['SCC OnLine', join(2031, 'SCC', 'ONLINE', 'SC', 456)],
    ['SCC OnLine', join(2031, 'SCC', 'Online', 'SC', 456)],
    ['SCC OnLine', join(2031, 'S.C.C.', 'OnLine', 'SC', 456)],
    ['SCC OnLine', join(2031, 'scc', 'online', 'sc', 456)],
    ['SCC OnLine', join(2031, 'Scc', 'OnLiNe', 'Sc', 456)],
    ['SCC OnLine', `निर्णय ${online(2031, 'SC', 456)}`],
    ['AIR', air(2032, 'SC', 597)],
    ['AIR', join('air', 2032, 'sc', 597)],
    ['AIR', join('Air', 2032, 'Sc', 597)],
    ['AIR', join('A.I.R.', 2032, 'SC', 597)],
    ['AIR', join('A. I. R.', 2032, 'SC', 597)],
    ['AIR', join('AIRONLINE', 2032, 'SC', 597)],
    ['AIR', join('ए.आई.आर.', '२०३२', 'एस.सी.', '५९७')],
    ['ACJ', acj(2033, 1234)],
    ['ACJ', join(2033, 'acj', 1234)],
    ['ACJ', join(2033, 'Acj', 1234)],
    ['ACJ', join('(2033)', 1, 'A.C.J.', 1234)],
    ['ACJ', join('(2033)', 1, 'a. c. j.', 1234)],
    ['RD', rd(2030, 108, 345)],
    ['RD', join(2030, '(108)', 'rd', 345)],
    ['RD', join('[2030]', 108, 'R.D.', 345)],
    ['RD', join('(2030)', 108, 'r. d.', 345)],
    ['ARC', arc(2032, 1, 678)],
    ['ARC', join(2032, '(1)', 'arc', 678)],
    ['ARC', join('[2032]', 1, 'A.R.C.', 678)],
    ['ARC', join(2032, '(1)', 'a. r. c.', 678)],
    ['LiveLaw', liveLaw(2033, 'SC', 123)],
    ['LiveLaw', join(2033, 'livelaw', '(sc)', 123)],
    ['LiveLaw', join(2033, 'LIVELAW', '(SC)', 123)],
    ['LiveLaw', join(2033, 'Livelaw', '(Sc)', 123)],
    ['LiveLaw', join(2033, 'lIvElAw', '(sC)', 123)],
    ['LiveLaw', join(2033, 'LiveLaw', 'SC', 123)],
    ['LiveLaw', `निर्णय ${liveLaw(2033, 'SC', 123)}`],
    ['ADJ', adj(2038, 3, 210)],
    ['ADJ', join(2038, '(3)', 'adj', 210)],
    ['ADJ', join('[2038]', 3, 'A.D.J.', 210)],
    ['ADJ', join('(2038)', 3, 'a. d. j.', 210)],
    ['neutral', neutral(2036, 'AHC', 224293, 'DB')],
    ['neutral', neutral(2036, 'DHC', 777)],
    ['neutral', [2036, 'AHC', 224293].join(':')],
    ['neutral', neutral(2036, 'AHC', 224293) + ':DB'],
    ['neutral', [2036, ' : ', 'AHC', ' : ', 224293, ' \u2013 ', 'DB'].join('')],
    ['neutral', [2036, ' : ', 'AHC', ' \u2013 ', 'LKO', ' : ', 1234].join('')],
    ['neutral', [2036, ':', 'ahc', ':', 224293, '-', 'db'].join('')],
    ['neutral', [2036, ':', 'Ahc', '-', 'Lko', ':', 1234].join('')],
    ['neutral', neutralSpaced(2033, 456)],
    ['neutral', join(2033, 'insc', 456)],
    ['neutral', devDigits(neutral(2036, 'AHC', 224293))],
    ['neutral', `निर्णय ${neutral(2036, 'AHC', 224293, 'DB')}`],
  ]

  it.each(rows())('reads $1 from %j', (report, citation) => {
    expect(citationReport(citation)).toBe(report)
  })
})

// ---- scanning and stripping every format in hostile contexts ----------------------------------------------------

describe('findCitations, stripUnlisted and blockUnlisted: hostile contexts for every report format', () => {
  it.each(formats())('finds and strips the $report citation between emoji, Hindi and punctuation', ({ citation }) => {
    const contexts: [string, string][] = [
      [`As held in ${citation}, the order fails.`, `As held in ${REMOVED}, the order fails.`],
      [`निर्णय ${citation} के अनुसार`, `निर्णय ${REMOVED} के अनुसार`],
      [`🔥${citation}🔥`, `🔥${REMOVED}🔥`],
      [`निर्णय${citation}कहा`, `निर्णय${REMOVED}कहा`],
      [`"${citation}"`, `"${REMOVED}"`],
      [`${citation}\nand the sentence goes on.`, `${REMOVED}\nand the sentence goes on.`],
    ]
    for (const [text, expected] of contexts) {
      const found = findCitations(text)
      expect(found, text).toHaveLength(1)
      expect(found[0]!.text, text).toBe(citation)
      expect(found[0]!.start, text).toBe(text.indexOf(citation))
      expect(text.slice(found[0]!.start, found[0]!.end), text).toBe(citation)
      expect(stripUnlisted(text, [], []).text, text).toBe(expected)
      expect(blockUnlisted(text, []).blocked, text).toHaveLength(1)
    }
  })

  it('keeps UTF-16 offsets right when emoji and combining marks stand before a citation', () => {
    for (const citation of [scc(2031, 5, 123), liveLaw(2033, 'SC', 123), neutral(2036, 'AHC', 224293, 'DB')]) {
      const text = `🔥😀 e\u0301 निर्णय ${citation} के अनुसार`
      const found = findCitations(text)
      expect(found).toHaveLength(1)
      expect(found[0]!.start).toBe(text.indexOf(citation))
      expect(found[0]!.end).toBe(text.indexOf(citation) + citation.length)
      expect(text.slice(found[0]!.start, found[0]!.end)).toBe(citation)
    }
  })

  it('refuses a citation split by an emoji inside it', () => {
    for (const text of [
      `(2031) 5 🔥 SCC 123`, `(2031) 5 SCC🔥 123`, `AIR 2032 🔥SC 597`, `2033 LiveLaw 🔥(SC) 123`,
      `2038 (3) 🔥ADJ 210`, `2036:AHC:🔥1234`, `2036:AHC🔥:1234`,
    ]) expect(findCitations(text), text).toEqual([])
  })

  it('reads full-width and Devanagari digits as the same places in the source', () => {
    const wide = wideDigits(scc(2031, 5, 123))
    const foundWide = findCitations(`${wide} here`)
    expect(foundWide.map((match) => match.text)).toEqual([wide])
    expect(stripUnlisted(`${wide} here`, [], []).text).toBe(`${REMOVED} here`)

    const hindiDigits = devDigits(neutral(2036, 'AHC', 224293))
    const foundHindi = findCitations(`निर्णय ${hindiDigits} के अनुसार`)
    expect(foundHindi.map((match) => match.text)).toEqual([hindiDigits])
    expect(stripUnlisted(`निर्णय ${hindiDigits} के अनुसार`, [], []).text).toBe(`निर्णय ${REMOVED} के अनुसार`)
  })

  it('finds a bracket part written straight against the reporter name', () => {
    // The reporter run allows no space before a bracketed part, so LiveLaw(SC) is one citation like LiveLaw (SC).
    for (const citation of [
      join(2033, 'LiveLaw(SC)', 123), join(2031, 'SCC(SC)', 123), join(2033, 'ACJ(Cri)', 1234),
    ]) {
      const text = sentence(citation)
      expect(findCitations(text).map((match) => match.text), citation).toEqual([citation])
      expect(stripUnlisted(text, [], []).text, citation).toBe(sentence(REMOVED))
    }
  })

  it('refuses a citation broken over a line break in every new format', () => {
    for (const pieces of [
      [scc(2031, 5, 123).slice(0, 6), scc(2031, 5, 123).slice(7)],
      [join(2033, 'LiveLaw'), '(SC) 123'],
      [join(2030, '(108)'), 'RD 345'],
      [join(2036, 'AHC', 224293, 'DB').slice(0, 9), neutral(2036, 'AHC', 224293, 'DB').slice(10)],
    ]) {
      for (const gap of ['\n', '\r\n', '\r']) {
        const text = pieces.join(gap)
        expect(findCitations(text), text).toEqual([])
      }
    }
  })
})

// ---- mixed case in the scanner; all lower case in citationReport only -----------------------------------------

describe('findCitations and citationReport: mixed case', () => {
  it.each([
    ['SCC', join('(2031)', 5, 'Scc', 123)],
    ['SCC', join('(2031)', 5, 'scc', 123)],
    ['ACJ', join(2033, 'Acj', 1234)],
    ['ACJ', join(2033, 'acj', 1234)],
    ['LiveLaw', join(2033, 'LiveLaw', '(SC)', 123)],
    ['LiveLaw', join(2033, 'LiVeLaW', '(SC)', 123)],
    ['LiveLaw', join(2033, 'livelaw', '(sc)', 123)],
    ['RD', join('[2030]', 108, 'R.D.', 345)],
    ['RD', join(2030, '(108)', 'rd', 345)],
    ['ADJ', join(2038, '(3)', 'Adj', 210)],
    ['ADJ', join(2038, '(3)', 'adj', 210)],
  ])('citationReport reads %s as the report, whatever its case', (report, citation) => {
    expect(citationReport(citation)).toBe(report)
  })

  it('finds a mixed-case reporter token that starts with a capital', () => {
    for (const citation of [
      join('(2031)', 5, 'Scc', 123), join('(2031)', 5, 'SCC', 123),
      join(2033, 'LiVeLaW', '(SC)', 123), join(2033, 'LiveLaw', '(sc)', 123),
      join(2033, 'Acj', 1234), join(2030, '(108)', 'Rd', 345), join(2038, '(3)', 'Adj', 210),
    ]) {
      const text = sentence(citation)
      expect(findCitations(text).map((match) => match.text), citation).toEqual([citation])
      expect(stripUnlisted(text, [], []).text, citation).toBe(sentence(REMOVED))
    }
  })

  it('leaves a wholly lower-case token to citationReport, as the decided scanner limit says', () => {
    // The scanner's reporter token must start with a capital. citationReport still names the report from the key.
    for (const [report, citation] of [
      ['SCC', join('(2031)', 5, 'scc', 123)], ['ACJ', join(2033, 'acj', 1234)],
      ['LiveLaw', join(2033, 'livelaw', '(sc)', 123)], ['ADJ', join(2038, '(3)', 'adj', 210)],
    ] as const) {
      expect(citationReport(citation), citation).toBe(report)
      expect(findCitations(citation), citation).toEqual([])
    }
  })
})

// ---- very long input and loops over text ------------------------------------------------------------------------

describe('findCitations and citationReport: long hostile strings', () => {
  const filler = 'Zorvan Quillfeather '.repeat(5000)

  it('finds a citation buried in a long line at the right offsets', () => {
    for (const citation of [scc(2031, 5, 123), online(2031, 'SC', 456), air(2032, 'SC', 597), liveLaw(2033, 'SC', 123),
      adj(2038, 3, 210), neutral(2036, 'AHC', 224293, 'DB')]) {
      const text = `${filler}${citation} ${filler}`
      const found = findCitations(text)
      expect(found, citation).toHaveLength(1)
      expect(found[0]!.text, citation).toBe(citation)
      expect(found[0]!.start, citation).toBe(text.indexOf(citation))
      expect(stripUnlisted(text, [], []).removed, citation).toHaveLength(1)
    }
  })

  it('reads a citation after a long run of emoji without stepping into half a character', () => {
    const text = `${'🔥'.repeat(20000)} ${scc(2031, 5, 123)} ${'😀'.repeat(20000)}`
    const found = findCitations(text)
    expect(found).toHaveLength(1)
    expect(found[0]!.text).toBe(scc(2031, 5, 123))
    expect(text.slice(found[0]!.start, found[0]!.end)).toBe(scc(2031, 5, 123))
    expect(stripUnlisted(text, [], []).text).toBe(`${'🔥'.repeat(20000)} ${REMOVED} ${'😀'.repeat(20000)}`)
  })

  it('returns null or nothing for a very long string that holds no citation', () => {
    const junk = `${'Zorvan '.repeat(20000)}${'🔥'.repeat(20000)}${'x'.repeat(50000)}`
    expect(findCitations(junk)).toEqual([])
    expect(citationReport(junk)).toBeNull()
    expect(normalizeCitation(junk)).toBe(junk)
  })

  it('reads a report from a long string that carries one citation in the middle', () => {
    const citation = liveLaw(2033, 'SC', 123)
    const text = `${filler}${citation}${filler}`
    expect(citationReport(text)).toBe('LiveLaw')
    expect(citationKey(text)).toContain('LIVELAW')
  })
})

// ---- boundary inputs ------------------------------------------------------------------------------------------

describe('findCitations: boundary inputs for every report format', () => {
  it('refuses a page that runs into another digit, a letter or an ordinal suffix', () => {
    for (const text of [
      join('(2031)', 5, 'SCC', '123X'), join('(2031)', 5, 'SCC', '123th'),
      join(2033, 'LiveLaw', '(SC)', '123abc'), join(2033, 'ACJ', '1234567'),
      join(2030, '(108)', 'RD', '3456a'), join(2032, '(1)', 'ARC', '6789x'),
      join(2038, '(3)', 'ADJ', '210th'), join(2036, 'AHC', 224293, 'DB') + 'X',
      'AIR 2032 SC 597X', join(2031, 'SCC', '1234567'),
    ]) expect(findCitations(text), text).toEqual([])
  })

  it('accepts a page of six digits and a neutral number of eight digits, and no longer', () => {
    expect(findCitations(join(2031, 'SCC', 123456)).map((m) => m.text)).toEqual([join(2031, 'SCC', 123456)])
    expect(findCitations(neutral(2036, 'AHC', 12345678)).map((m) => m.text)).toEqual([neutral(2036, 'AHC', 12345678)])
    expect(findCitations(join(2031, 'SCC', 1234567))).toEqual([])
    expect(findCitations(neutral(2036, 'AHC', 123456789))).toEqual([])
  })

  it('refuses a year that is part of a longer number or not a 19xx or 20xx year', () => {
    for (const text of [
      join(12031, 'SCC', 123), join(20312, 'SCC', 123), join(1899, 'SCC', 123), join(2100, 'SCC', 123),
      join(2031, 'SCC', 123).slice(1), join(999, 'SCC', 123),
    ]) expect(findCitations(text), text).toEqual([])
  })

  it('refuses a citation attached straight to a letter or a slash before its year', () => {
    for (const citation of [scc(2031, 5, 123), air(2032, 'SC', 597), liveLaw(2033, 'SC', 123), adj(2038, 3, 210)]) {
      expect(findCitations(`A${citation}`), citation).toEqual([])
      expect(findCitations(`x${citation}`), citation).toEqual([])
    }
    for (const citation of [scc(2031, 5, 123), liveLaw(2033, 'SC', 123), adj(2038, 3, 210)]) {
      expect(findCitations(`/${citation}`), citation).toEqual([])
    }
    expect(findCitations(`/${air(2032, 'SC', 597)}`), 'a reporter-first AIR citation after a slash').toEqual([])
  })

  it('accepts any Unicode space between the parts and refuses a line break', () => {
    const parts = [2031, 'SCC', 123]
    for (const gap of [' ', '   ', '\t', '\u00A0', '\u2009', '\u3000']) {
      const citation = parts.join(gap)
      expect(findCitations(`See ${citation} here.`).map((m) => m.text), citation).toEqual([citation])
    }
    for (const gap of ['\n', '\r\n', '\r']) expect(findCitations(parts.join(gap)), gap).toEqual([])
  })

  it('refuses truncated citations of every format and leaves the words alone', () => {
    for (const text of [
      '2031 SCC', '(2031) 5 SCC', 'AIR 2032 SC', '2033 ACJ', '2030 (108) RD', '2032 (1) ARC',
      '2033 LiveLaw (SC)', '2038 (3) ADJ', '2036:AHC', '2036:AHC-DB', '2036:AHC-LKO',
      join(2031, 'SCC'), online(2031, 'SC', 456).slice(0, -4), liveLaw(2033, 'SC', 123).slice(0, -4),
    ]) expect(stripAll(text), text).toEqual({ text, removed: 0, blocking: 0 })
  })

  it('never swallows a prose number after a dash or colon into a neutral citation', () => {
    // A bench code carries a letter (DB, LKO, DB2). A bare number after a dash or a colon is prose.
    for (const [tail, expectedTail] of [
      [' - 5 weeks later', ' - 5 weeks later'], [': 5 pages on', ': 5 pages on'],
      [' : 5 pages on', ' : 5 pages on'], [' - 12', ' - 12'], [': 12', ': 12'],
    ] as const) {
      const citation = neutral(2036, 'AHC', 224293)
      const text = `Relied on ${citation}${tail}.`
      expect(findCitations(text).map((m) => m.text), text).toEqual([citation])
      expect(stripUnlisted(text, [], []).text, text).toBe(`Relied on ${REMOVED}${expectedTail}.`)
    }
  })

  it('still reads a neutral citation whose trailing bench code carries a letter', () => {
    for (const bench of ['DB', 'LKO', 'DB2', 'A1']) {
      const citation = neutral(2036, 'AHC', 224293) + '-' + bench
      expect(findCitations(`See ${citation} here.`).map((m) => m.text), citation).toEqual([citation])
      expect(citationReport(citation), citation).toBe('neutral')
    }
  })

  it('does not treat a bare-year ADJ, RD or ARC as a citation or a report', () => {
    for (const [text, report] of [
      ['2019 ADJ Court No. 3', null], [join(2038, 'ADJ', 210), null],
      ['2030 RD 345', null], ['2032 ARC 678', null],
      ['The Additional District Judge (ADJ) decided the suit.', null],
      [adj(2038, 3, 210), 'ADJ'], [rd(2030, 108, 345), 'RD'], [arc(2032, 1, 678), 'ARC'],
    ] as [string, string | null][]) {
      expect(citationReport(text), text).toBe(report)
      if (report === null) expect(findCitations(text), text).toEqual([])
    }
  })
})

// ---- normalization and keys -----------------------------------------------------------------------------------

describe('normalizeCitation and citationKey: neutral and report formats under hostile input', () => {
  it('is idempotent on every valid citation and never changes surrounding emoji or Hindi', () => {
    for (const { citation } of formats()) {
      const wrapped = `🔥 ${citation} निर्णय`
      expect(normalizeCitation(wrapped), wrapped).toBe(wrapped.replace(citation, normalizeCitation(citation)))
      expect(normalizeCitation(normalizeCitation(wrapped))).toBe(normalizeCitation(wrapped))
    }
  })

  it('canonicalizes a neutral bench part before or after the number with letters in any case', () => {
    expect(normalizeCitation(neutral(2036, 'AHC', 224293, 'DB'))).toBe(neutral(2036, 'AHC', 224293, 'DB'))
    expect(normalizeCitation([2036, ':', 'AHC', ':', 224293, ':', 'DB'].join(''))).toBe(neutral(2036, 'AHC', 224293, 'DB'))
    expect(normalizeCitation([2036, ' : ', 'ahc', ' \u2013 ', 'lko', ' : ', 1234].join('')))
      .toBe(neutral(2036, 'AHC-LKO', 1234))
    expect(normalizeCitation([2036, ':', 'Ahc', ':', 224293, ':', 'Db'].join('')))
      .toBe(neutral(2036, 'AHC', 224293, 'DB'))
  })

  it('never moves a trailing prose number into the bench part of a neutral citation', () => {
    // A numeric part after the case number is not a bench code. Canonicalizing 2036:AHC:224293:5 as
    // 2036:AHC-224293:5 moves the case number into the bench and the tail into the number.
    for (const text of [
      neutral(2036, 'AHC', 224293) + ':5',
      neutral(2036, 'AHC', 224293) + ' : 5',
      neutral(2036, 'AHC', 224293) + '-5',
      neutral(2036, 'AHC', 224293) + ' \u2013 5',
    ]) {
      const normalized = normalizeCitation(text)
      expect(normalized, text).not.toBe(neutral(2036, 'AHC-224293') + ':5')
      expect(normalized, text).not.toContain('AHC-224293')
      expect(normalizeCitation(normalized), text).toBe(normalized)
    }
  })

  it('gives one key for the same report in different case, dots and spacing', () => {
    const canonical = citationKey(scc(2031, 5, 123))
    expect(citationKey(join('(2031)', 5, 'scc', 123))).toBe(canonical)
    expect(citationKey(join('(2031)', 5, 'S.C.C.', 123))).toBe(canonical)
    expect(citationKey(join(2033, 'livelaw', '(sc)', 123))).toBe(citationKey(liveLaw(2033, 'SC', 123)))
    expect(citationKey(join('2032', '(1)', 'arc', 678))).toBe(citationKey(arc(2032, 1, 678)))
    expect(citationKey(join('2036', ':', 'ahc', ':', 224293, ':', 'db')))
      .toBe(citationKey(neutral(2036, 'AHC', 224293, 'DB')))
  })
})
