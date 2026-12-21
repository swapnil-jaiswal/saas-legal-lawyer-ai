// Expects ./citations to export findCitations, normalizeCitation, resolveAuthorities, blockUnlisted, stripUnlisted, validateCiteMarkers, parseIndianKanoonUrl
import { describe, expect, it } from 'vitest'
import type { Authority, AuthorityEntry } from './citations'
import {
  blockUnlisted, findCitations, hasReporterToken, normalizeCitation, parseIndianKanoonUrl, REPORTER_TOKENS,
  resolveAuthorities, stripUnlisted, validateCiteMarkers,
} from './citations'

// Made-up citations only (future years), never real case data. Each one is put together from its parts at run time,
// so this file holds no citation text.
const cite = (year: number, volume: number, reporter: string, page: number, gap = ' '): string =>
  `(${year})${gap}${volume}${gap}${reporter}${gap}${page}`
const air = (year: number, court: string, page: number): string => ['AIR', year, court, page].join(' ')
const A1 = cite(2031, 4, 'SCC', 777)
const A2 = air(2032, 'SC', 912)
const U1 = cite(2033, 7, 'SCC', 101)
const U2 = air(2034, 'SC', 55)
// The year is bracketed in round or square brackets, bare, or followed by no space after the bracket.
const yearThen = (brackets: '' | 'round' | 'square', year: number, tail: string, gap = ' '): string =>
  brackets === 'round' ? `(${year})${gap}${tail}` : brackets === 'square' ? `[${year}]${gap}${tail}` : `${year}${gap}${tail}`
const manu = (court: string, number: number, year: number): string => ['MANU', court, String(number).padStart(4, '0'), year].join('/')
const neutral = (year: number, court: string, number: number): string => [year, court, number].join(':')
// Every ordinary Indian form the scanner must know. Future years and odd pages keep each one invented.
const forms = (): [string, string][] => [
  ['a square-bracketed year with a volume', yearThen('square', 2031, '10 SCR 569')],
  ['a square-bracketed year without a volume', yearThen('square', 2031, 'SCR 88')],
  ['no space after the round bracket', yearThen('round', 2031, '4 SCC 567', '')],
  ['a square-bracketed year and a dotted reporter', yearThen('square', 2031, '10 S.C.R. 569')],
  ['a bracketed part before the page', yearThen('round', 2031, '2 SCC (Cri) 176')],
  ['an ampersand part before the page', yearThen('round', 2031, '2 SCC (L&S) 17')],
  ['a Supp form with a numbered part', ['2031', 'Supp', '(3)', 'SCC', '1'].join(' ')],
  ['an ILR citation taken whole', ['ILR', '(2031)', '1', 'All', '45'].join(' ')],
  ['a MANU id', manu('UP', 123, 2031)],
  ['an SCC OnLine citation', ['2031', 'SCC', 'OnLine', 'SC', '45'].join(' ')],
  ['an INSC neutral citation', ['2031', 'INSC', '1057'].join(' ')],
  ['a high court neutral citation', neutral(2031, 'AHC-LKO', 1234)],
]
const auth = (id: string, citation: string): Authority =>
  ({ id, ikDocId: '1000' + id.length, title: 'Zorvan Quillfeather v. State', citation, court: 'Supreme Court', date: null, fetchedAt: '2030-01-01T00:00:00Z' })
const list: Authority[] = [auth('a1', A1), auth('a2', A2)]
const REMOVED = '[citation removed]'

describe('findCitations', () => {
  it('finds a reporter citation with offsets into the text', () => {
    const text = `As held in ${A1}, the order fails.`
    const m = findCitations(text)
    expect(m).toHaveLength(1)
    expect(text.slice(m[0]!.start, m[0]!.end)).toBe(m[0]!.text)
    expect(m[0]!.text).toContain('SCC 777')
  })

  it('finds an AIR citation', () => {
    const m = findCitations(`See ${A2}.`)
    expect(m.map((x) => x.text).join(' ')).toContain('2032 SC 912')
  })

  it('returns nothing for plain text', () => {
    expect(findCitations('The petitioner was removed from service on 15.01.2030.')).toEqual([])
  })

  it('ignores cite markers', () => {
    expect(findCitations('As held {{cite:a1#s1}} the order fails.')).toEqual([])
  })
})

describe('normalizeCitation', () => {
  it('ignores spacing differences and is idempotent', () => {
    for (const gap of ['   ', '\n', '  ']) expect(normalizeCitation(cite(2031, 4, 'SCC', 777, gap))).toBe(normalizeCitation(A1))
    expect(normalizeCitation(normalizeCitation(A1))).toBe(normalizeCitation(A1))
  })
})

describe('resolveAuthorities', () => {
  it('links a listed citation to its authority and leaves an unlisted one null', () => {
    const r = resolveAuthorities(findCitations(`${A1} and ${U1}`), list)
    expect(r.map((x) => x.authorityId)).toEqual(['a1', null])
  })

  it('matches despite spacing differences', () => {
    const r = resolveAuthorities(findCitations(cite(2031, 4, 'SCC', 777, '  ')), list)
    expect(r.map((x) => x.authorityId)).toEqual(['a1'])
  })
})

// Decision (review Sol #15): each citation a field names stands for that authority, so parallel citations resolve.
describe('resolveAuthorities with parallel citations in one field', () => {
  const parallel = [auth('p1', `${A1}; ${A2}`), auth('p2', U1)]
  it('resolves each parallel citation to the one authority, and a lone listed citation first', () => {
    const r = resolveAuthorities(findCitations(`${A2} then ${A1} then ${U1}`), parallel)
    expect(r.map((x) => x.authorityId)).toEqual(['p1', 'p1', 'p2'])
  })
  it('resolves when the field carries other words, Hindi and emoji', () => {
    const typed = [auth('p1', `नमूना v. राज्य 😀 ${A1} = ${A2} (Test Court)`)]
    expect(resolveAuthorities(findCitations(`${A2} और ${A1}`), typed).map((x) => x.authorityId)).toEqual(['p1', 'p1'])
    expect(resolveAuthorities(findCitations(U1), typed).map((x) => x.authorityId)).toEqual([null])
  })
  it('gives an authority that lists the citation alone the precedence over a longer field', () => {
    const both = [auth('long', `${A1}; ${A2}`), auth('short', A2)]
    expect(resolveAuthorities(findCitations(A2), both).map((x) => x.authorityId)).toEqual(['short'])
  })
})

describe('blockUnlisted', () => {
  it('blocks only citations not on the list', () => {
    const { blocked } = blockUnlisted(`${A1}; ${U1}; ${A2}; ${U2}`, list)
    expect(blocked).toHaveLength(2)
    expect(blocked.map((b) => b.text).join(' ')).not.toContain('777')
  })

  it('blocks everything when the list is empty', () => {
    expect(blockUnlisted(`${A1} ${U1}`, []).blocked).toHaveLength(2)
  })
})

describe('stripUnlisted', () => {
  it('replaces each unlisted span once and keeps listed ones', () => {
    const text = `Relied on ${A1} and ${U1}.`
    const r = stripUnlisted(text, list, [])
    expect(r.text).toBe(`Relied on ${A1} and ${REMOVED}.`)
    expect(r.removed).toHaveLength(1)
    expect(text.slice(r.removed[0]!.start, r.removed[0]!.end)).toBe(r.removed[0]!.text)
  })

  it('never overlaps removals and leaves no citation fragment', () => {
    const r = stripUnlisted(`${U1} ${U2} ${U1}`, list, [])
    expect(r.text.split(REMOVED).length - 1).toBe(r.removed.length)
    expect(r.removed).toHaveLength(3)
    expect(r.text).not.toMatch(/SCC|AIR|\d/)
    const spans = [...r.removed].sort((a, b) => a.start - b.start)
    for (let i = 1; i < spans.length; i++) expect(spans[i]!.start).toBeGreaterThanOrEqual(spans[i - 1]!.end)
  })

  it('exempts an explicit allow entry only', () => {
    const r = stripUnlisted(`Earlier ${U1}; also ${U2}.`, list, [U1])
    expect(r.text).toContain(U1)
    expect(r.text).not.toContain('2034')
    expect(r.removed.map((m) => m.text).join(' ')).toContain('2034')
  })

  it('does not exempt a citation merely similar to an allow entry', () => {
    const r = stripUnlisted(`Earlier ${U1}.`, list, [cite(2033, 7, 'SCC', 102)])
    expect(r.text).toBe(`Earlier ${REMOVED}.`)
  })
})

describe('findCitations: ordinary Indian forms', () => {
  it.each(forms())('finds %s whole', (_name, text) => {
    const m = findCitations(`As held in ${text}, the order fails.`)
    expect(m).toHaveLength(1)
    expect(m[0]!.text).toBe(text)
  })
})

describe('findCitations: ordinary prose is not a citation', () => {
  const prose = (): string[] => [
    ['The order is dated', '15.01.2031', 'and was served on 2 February 2031.'].join(' '),
    'Section 45 of the Act, paragraph 12, and Rule 7 apply.',
    ['The claim is Rs. 1,50,000, paid in', '2031', '.'].join(' '),
    ['O.S. No. 123 of 2031 and Crl. M.C. 4567 of', '2032', 'were listed.'].join(' '),
    ['The figure', '[2031]', 'stands alone.'].join(' '),
    '(3) and (Cri) are bracketed parts, not citations.',
    ['FIR No. 123', '2031 PS ABC 45 was registered.'].join('/'),
    ['The notice of 12.03.', '2031 PS ABC 45 was served.'].join(''),
  ]
  it.each(prose())('finds nothing in "%s"', (text) => expect(findCitations(text)).toEqual([]))
})

describe('findCitations: a whole citation set in brackets, and the online series', () => {
  it.each([
    ['in square brackets', '[', ['2031', '(5)', 'AWC', '4321'].join(' '), ']'],
    ['in round brackets', '(', ['2031', '(5)', 'AWC', '4321'].join(' '), ')'],
    ['bracketed year in brackets', '[', ['(2031)', '5', 'AWC', '4321'].join(' '), ']'],
    ['online series', '', ['AIRONLINE', '2031', 'SC', '45'].join(' '), ''],
  ])('finds one %s', (_name, open, citation, close) => {
    const text = `As held ${open}${citation}${close}, the order fails.`
    expect(findCitations(text).map((m) => m.text)).toEqual([citation])
    expect(stripUnlisted(text, [], []).text).toBe(`As held ${open}${REMOVED}${close}, the order fails.`)
  })
})

describe('stripUnlisted: ordinary Indian forms are removed whole', () => {
  it.each(forms())('removes %s and counts it', (_name, text) => {
    const source = `Relied on ${text} here.`
    const r = stripUnlisted(source, [], [])
    expect(r.text).toBe(`Relied on ${REMOVED} here.`)
    expect(blockUnlisted(source, []).blocked).toHaveLength(1)
  })

  it('never leaves half of an ILR citation', () => {
    const whole = ['ILR', '(2031)', '1', 'All', '45'].join(' ')
    expect(stripUnlisted(`Relying on ${whole} the court held.`, [], []).text)
      .toBe(`Relying on ${REMOVED} the court held.`)
  })
})

describe('stripUnlisted: a listed citation standing in plain text', () => {
  it('keeps the text but reports it as unmarked so the gate counts it', () => {
    const r = stripUnlisted(`Relied on ${A1} here.`, list, [])
    expect(r.text).toBe(`Relied on ${A1} here.`)
    expect(r.removed).toHaveLength(0)
    expect(r.unmarked.map((m) => m.text)).toEqual([A1])
    expect(r.blocking).toBe(1)
  })

  it('counts removed and unmarked citations together for the gate', () => {
    const r = stripUnlisted(`${A1} and ${U1}`, list, [])
    expect(r.removed).toHaveLength(1)
    expect(r.unmarked).toHaveLength(1)
    expect(r.blocking).toBe(2)
  })

  it('counts an allow entry (an earlier proceeding) as neither removed nor unmarked', () => {
    const r = stripUnlisted(`Earlier ${U1}.`, list, [U1])
    expect(r.text).toContain(U1)
    expect(r.removed).toHaveLength(0)
    expect(r.unmarked).toHaveLength(0)
    expect(r.blocking).toBe(0)
  })
})

describe('validateCiteMarkers', () => {
  const entries: AuthorityEntry[] = [{ authority: list[0]!, source: 'search', addedAt: '2030-01-01T00:00:00Z', identity: 'found',
    passages: [{ id: 's1', start: 0, end: 10, sha256: 'a'.repeat(64) }] }]

  it('keeps a valid marker', () => {
    const r = validateCiteMarkers('held {{cite:a1#s1}} here', entries)
    expect(r).toEqual({ text: 'held {{cite:a1#s1}} here', removed: [] })
  })

  it('removes and reports unknown authority and passage ids', () => {
    const r = validateCiteMarkers('x {{cite:a9#s1}} y {{cite:a1#s9}} z {{cite:a1#s1}}', entries)
    expect(r.removed).toHaveLength(2)
    expect(r.text).toContain('{{cite:a1#s1}}')
    expect(r.text).not.toContain('a9')
    expect(r.text).not.toContain('s9')
  })

  it('removes and reports malformed markers', () => {
    const r = validateCiteMarkers('x {{cite:a1}} y {{cite:a1#s1} z {{cite:a1#s1}}', entries)
    expect(r.removed).toHaveLength(2)
    expect(r.text.match(/\{\{cite:/g)).toHaveLength(1)
  })
})

describe('parseIndianKanoonUrl', () => {
  it('reads the document id', () => {
    expect(parseIndianKanoonUrl('https://indiankanoon.org/doc/123456/')).toEqual({ docId: '123456' })
    expect(parseIndianKanoonUrl('https://www.indiankanoon.org/doc/42/')).toEqual({ docId: '42' })
  })

  it('returns null for another host, a lookalike host or a non-numeric id', () => {
    expect(parseIndianKanoonUrl('https://example.com/doc/123/')).toBeNull()
    expect(parseIndianKanoonUrl('https://indiankanoon.org.example.com/doc/123/')).toBeNull()
    expect(parseIndianKanoonUrl('https://indiankanoon.org/doc/abc/')).toBeNull()
    expect(parseIndianKanoonUrl('not a url')).toBeNull()
  })
})

// ---- Second round: an automatic removal needs a known reporter or court token, or the full classic shape. ----

const stripAll = (text: string): { text: string; removed: number; blocking: number } => {
  const r = stripUnlisted(text, [], [])
  return { text: r.text, removed: r.removed.length, blocking: r.blocking }
}

describe('REPORTER_TOKENS', () => {
  it('lists every reporter and court token the rule names', () => {
    for (const token of ['SCC', 'SCC OnLine', 'SCR', 'AIR', 'AIRONLINE', 'ILR', 'JT', 'SCALE', 'INSC', 'Supp',
      'Cri LJ', 'CrLJ', 'AWC', 'ADJ', 'ALJ', 'ALL LR', 'UPLBEC', 'LCD', 'RD', 'ITR', 'GSTR', 'STC', 'ELT',
      'LLJ', 'LLR', 'FLR', 'SLR', 'SCT', 'RCR', 'MLJ', 'KLT', 'BomCR', 'DLT', 'CLT', 'GLR', 'PLR', 'Lab IC', 'CompCas'])
      expect(REPORTER_TOKENS).toContain(token)
  })

  it('treats a lone Supp as prose and Supp beside a listed reporter as a form', () => {
    expect(hasReporterToken('2031 Supp 45')).toBe(false)
    expect(hasReporterToken('2031 Supp (3) SCC 1')).toBe(true)
    expect(hasReporterToken('1994 Supp (3) SCR 1')).toBe(true)
  })

  it('is not fooled by the filing words the rule excludes', () => {
    for (const word of ['FIR', 'PW', 'DW', 'CW', 'SLP', 'GST', 'CBI', 'PIL', 'IPC', 'BNS', 'CrPC', 'CS', 'OS', 'WP', 'UP', 'PS', 'No.'])
      expect(hasReporterToken(`2031 ${word} 45`)).toBe(false)
  })

  it('never reads a lower-case prose word as a reporter', () => {
    for (const word of ['rd', 'jt', 'stc', 'all', 'sc']) expect(hasReporterToken(`2031 ${word} 45`)).toBe(false)
  })
})

describe('findCitations: every listed reporter after a square-bracketed year', () => {
  it.each(REPORTER_TOKENS.filter((token) => token !== 'Supp'))('finds %s', (token) => {
    const text = `[2031] 10 ${token} 569`
    expect(findCitations(`As held in ${text}, the order fails.`).map((m) => m.text)).toEqual([text])
  })
})

describe('findCitations: dotted and spaced spellings of a reporter', () => {
  it.each(['S.C.R.', 'S. C. R.', 'S.C.C.', 'S.C.C. OnLine', 'Cri. L.J.', 'Bom. C.R.', 'All L.R.', 'Lab. I.C.'])(
    'finds %s', (spelling) => {
      const text = `[2031] 10 ${spelling} 569`
      expect(findCitations(`As held in ${text}.`).map((m) => m.text)).toEqual([text])
    })
})

describe('findCitations: a bare year with its volume in brackets', () => {
  it.each(['ESC', 'ACC', 'ARC', 'ACR', 'A.C.C.'])('takes the %s form whole', (reporter) => {
    const citation = ['2031', '(3)', reporter, '123'].join(' ')
    expect(findCitations(`As held in ${citation}, the order fails.`).map((m) => m.text)).toEqual([citation])
  })

  it.each(['FIR', 'PW', 'SLP', 'GST', 'C.S.', 'SDM'])('leaves %s as ordinary text', (word) => {
    expect(findCitations(['In', '2031', '(3)', word, '123', 'was noted.'].join(' '))).toEqual([])
  })

  it('leaves the same abbreviation alone without a volume in brackets', () => {
    expect(findCitations(['His', '2031', 'ACR', '3', 'was adverse.'].join(' '))).toEqual([])
  })
})

describe('findCitations: the classic shape needs a round-bracketed year', () => {
  it('takes a round-bracketed year, a volume, a run of capitals and a page', () => {
    expect(findCitations('As held in (2031) 4 WIBBLE 567.').map((m) => m.text)).toEqual(['(2031) 4 WIBBLE 567'])
  })

  it('leaves a bare year or a square-bracketed year alone without a known reporter', () => {
    for (const text of ['As held in 2031 4 WIBBLE 567.', 'As held in [2031] 4 WIBBLE 567.'])
      expect(findCitations(text)).toEqual([])
  })

  it('reads every reporter word, not only the last', () => {
    // A filing word anywhere in the run keeps it prose, and a prose word in capitals is not enough to make a run.
    for (const text of ['As held in (2031) 4 FORM WIBBLE 567.', 'As held in (2031) 4 WIBBLE FORM 567.'])
      expect(findCitations(text), text).toEqual([])
  })

  it('leaves a round-bracketed year with no volume alone', () => {
    expect(findCitations('As held in (2031) WIBBLE 567.')).toEqual([])
  })

  it('still finds a bare year that carries a known reporter', () => {
    expect(findCitations('In 2031 SCC 45 was followed.').map((m) => m.text)).toEqual(['2031 SCC 45'])
  })

  it('never crosses a line break', () => {
    expect(findCitations('As held in [2031] 10 SCR\n569.')).toEqual([])
    expect(findCitations('As held in [2031]\n10 SCR 569.')).toEqual([])
  })
})

describe('findCitations: ordinary filing text from the second-round reviews', () => {
  const sentences = (): string[] => [
    // r2-op7 #2
    'That on 12 March 2023 FIR No. 45 of 2023 was registered',
    'On 5 March 2019 PW 1 deposed that',
    'In 2020 DW 3 Ramesh said',
    'In 2022 GST 18 per cent was levied',
    'In the year 2019 SLP (C) No. 1234 was filed',
    // r2-ds7 #1
    'On 3 January 2019 FIR No. 45 was lodged at the police station.',
    'The 2019 GST 5 return was filed on time.',
    'In 2019 CBI 2 officers visited the site.',
    'The 2019 PIL 3 was dismissed as withdrawn.',
    'In the year 2019 UP 5 lakh was sanctioned.',
    'The respondent filed 2019 CS 12 in the civil court.',
    // r2-sol7 #3, the paragraph break included
    'Assessment year [2098]\nForm GST 42 was filed',
    'The file reference 2098:GST:42 stays as it is.',
    // the controls r2-ds7 #1 says stay intact
    'On 3.1.2019 FIR No. 45 was lodged at the police station.',
    'On 3 January 2019, FIR No. 45 was lodged at the police station.',
    'FIR No. 45 of 2019 was lodged at the police station.',
    'The order of 2019 SCC was upheld.',
    'In 2019 the Court 5 times listed the matter.',
  ]

  it.each(sentences())('keeps every word of "%s"', (text) => {
    expect(stripAll(text)).toEqual({ text, removed: 0, blocking: 0 })
  })
})

describe('stripUnlisted: a neutral citation needs a known court code', () => {
  it('keeps a file number that only looks like a neutral citation', () => {
    expect(stripAll('The reference 2098:GST:42 was entered.')).toEqual({ text: 'The reference 2098:GST:42 was entered.', removed: 0, blocking: 0 })
  })

  it('removes an INSC or a High Court neutral citation with a bench', () => {
    for (const text of [[2031, 'INSC', 1057].join(':'), [2031, 'AHC-LKO', 1234].join(':'), [2031, 'BHC', 88].join(':')])
      expect(stripUnlisted(`Relied on ${text} here.`, [], []).text).toBe(`Relied on ${REMOVED} here.`)
  })
})

describe('findCitations: matching edge cases', () => {
  it('removes two citations on one line without overlapping', () => {
    const r = stripUnlisted(`Relied on ${cite(2031, 4, 'SCC', 777)} and ${yearThen('square', 2031, '10 SCR 569')} here.`, [], [])
    expect(r.text).toBe(`Relied on ${REMOVED} and ${REMOVED} here.`)
    expect(r.removed).toHaveLength(2)
  })

  it('reads a tab or a no-break space inside one citation', () => {
    expect(stripUnlisted(['[2031]', '10', 'SCR', '569'].join('\t'), [], []).text).toBe(REMOVED)
    expect(stripUnlisted(['[2031]', '10', 'SCR', '569'].join('\u00A0'), [], []).text).toBe(REMOVED)
  })

  it('refuses a citation broken by a line break or a carriage return', () => {
    for (const gap of ['\n', '\r\n', '\r'])
      expect(findCitations(['[2031]', '10', 'SCR', '569'].join(gap))).toEqual([])
  })

  it('does not start a citation inside a word or after a slash', () => {
    for (const text of [`x${A1}`, `FIR/${A1}`, `123/${A1}`]) expect(findCitations(text)).toEqual([])
  })
})


// ---- Third round: a removal needs a reporter that is certainly one, and the page is a whole number. ----

describe('findCitations: the page is a whole number', () => {
  it('never takes the start of a lettered part or an ordinal as a page', () => {
    for (const text of ['As held in 2031 SCC 45th.', 'As held in 2031 SCC 45A.',
      `As held in ${['[2031]', '10', 'SCR', '569b.'].join(' ')}`])
      expect(findCitations(text), text).toEqual([])
  })

  it('still takes the page beside a bracketed part or a stop', () => {
    expect(findCitations('As held in 2031 SCC 45.').map((m) => m.text)).toEqual(['2031 SCC 45'])
    const withPart = ['(2031)', '2', 'SCC', '(Cri)', '176'].join(' ')
    expect(findCitations(`As held in ${withPart}.`).map((m) => m.text)).toEqual([withPart])
  })
})

describe('stripUnlisted: ordinary text from the third-round reviews is kept whole', () => {
  const sentences = (): string[] => [
    // r3-op7 #2
    'The judgment dated 12 March 2019 ADJ Court No. 3 Lucknow passed is impugned.',
    'By order dated 12 March 2019 ADJ 3 Lucknow dismissed the appeal.',
    'For AY 2019 ITR 4 was filed on time.',
    'For March 2019 GSTR 3B was filed late.',
    'In 2019 RD 5 instalments were paid.',
    'In 2019 CTC 12 lakh was sanctioned.',
    // the same class, named in the brief
    'In 2019 ESC 45 complaints were received by the board.',
    'The 2019 SCW 45 scheme was notified.',
    'The 2019 ITR 5 return was filed late.',
    'The appellant filed 2019 CTC 45 pages of the trial record.',
    'In 2019 CTC 3 certified copies were applied for.',
    'He was served 2019 RD 45 notices.',
    'The 2024 ITR 5 return was filed late.',
    // r3-ds7 #1, the bracket-volume shape
    'In 2019 (3) NDPS 45 kg of contraband was seized.',
    'In 2020 (1) MACT 12 was registered.',
    'In 2018 (2) NIA 45 the charge was framed.',
    'In 2019 (4) POCSO 12 the statement was recorded.',
    'In 2019 (1) RTI 45 the information was sought.',
    // r3-ds7b #5, the classic shape
    'For assessment year (2024) 12 Form 10 applications were received.',
    'The scheme (2024) 3 Form 45 was notified.',
  ]

  it.each(sentences())('keeps every word of "%s"', (text) => {
    expect(stripAll(text)).toEqual({ text, removed: 0, blocking: 0 })
  })
})

describe('stripUnlisted: forty more sentences of ordinary filing text', () => {
  const sentences = (): string[] => [
    // petitions and civil suits
    'The petition is filed under Article 226 for the arrears of the year 2019.',
    'The cause of action arose on 12 March 2019 at Lucknow.',
    'The petitioner served a notice under Section 80 CPC on 4 April 2019 and filed the suit.',
    'Annexure 3 to the petition is the order dated 7 May 2019 passed by the SDM.',
    'The respondents filed their counter affidavit in 2019 with five annexures.',
    'The amendment application of 2019 was allowed by the trial court.',
    'Costs of Rs. 5,000 were awarded in the year 2019.',
    'The suit was decreed on 3 June 2019 with costs.',
    'The stay application was rejected on 9 July 2019 by the District Judge.',
    'The plaintiff examined PW 1 and PW 2 in the court on 8 August 2019.',
    'Exhibit 12 is the sale deed of 2019 executed at Lucknow.',
    'The memo of appeal lists three grounds against the decree of 2019.',
    // revenue and tax
    'The assessment for the year 2019 was completed under Section 143(3).',
    'Tax of Rs. 1,20,000 was demanded for AY 2019 on 20 January 2020.',
    'The return for AY 2019 was filed with the GSTR 1 form in July.',
    'Form 10 of the Income Tax Rules for AY 2019 was filed on time.',
    'The penalty for 2019 was levied under Section 271(1)(c).',
    'The TDS statement for 2019 GSTR 3B was filed late.',
    'An appeal for 2019 under the GST Act is pending before the tribunal.',
    'Interest for the period 2019 to 2020 is claimed at 12 per cent.',
    'The notice under Section 148 was issued in 2019 for AY 2012.',
    'The refund of 2019 was adjusted against the demand of 2020.',
    // criminal
    'The FIR was registered on 5 February 2019 at Kotwali police station.',
    'The accused was arrested in 2019 and produced before the Magistrate.',
    'In 2019 PW 4 turned hostile during the trial.',
    'The charge sheet was filed in 2019 citing 12 witnesses.',
    'The bail application was rejected by the Sessions Judge for the year 2019.',
    'Crl. Misc. Application No. 4567 of 2019 was dismissed.',
    'The dying declaration was recorded on 6 March 2019 by the Naib Tehsildar.',
    'Two cases of 2019 were clubbed by the High Court.',
    'Under Section 302 IPC the accused was convicted in 2019.',
    'The sentence was suspended in 2019 for three months.',
    // service matters
    'The employee joined service in 2019 and was confirmed in 2021.',
    'The termination order of 2019 was challenged by way of a writ petition.',
    'The enquiry report of 2019 found three charges proved.',
    'The pension for the year 2019 was revised by the department.',
    'The promotion of 2019 was denied to 5 employees.',
    'The seniority list of 2019 was circulated on 2 April 2020.',
    'The pay scale was revised in 2019 for all Class III posts.',
    'The transfer order of 2019 was stayed by the tribunal in 2020.',
  ]

  it('holds exactly forty sentences', () => expect(sentences()).toHaveLength(40))

  it.each(sentences())('keeps every word of "%s"', (text) => {
    expect(stripAll(text)).toEqual({ text, removed: 0, blocking: 0 })
  })
})

// Thirty shapes an advocate writes, with made-up years, volumes and pages, each put together from its parts.
describe('findCitations: thirty citation shapes are still found whole', () => {
  const shapes = (): string[] => {
    const out: string[] = []
    // A certain reporter counts with a round-bracketed, a square-bracketed or a bare year.
    const years = ['(2031)', '[2031]', '2031']
    for (const year of years) for (const token of ['SCC', 'SCR', 'Cri LJ', 'CrLJ', 'AWC']) out.push(`${year} 4 ${token} 777`)
    // The reporter-first forms, the online series and the neutral citations.
    out.push(['AIR', 2032, 'SC', 912].join(' '), ['AIRONLINE', 2032, 'SC', 45].join(' '),
      ['ILR', '(2032)', '1', 'All', '45'].join(' '), ['2033', 'INSC', '1057'].join(' '),
      ['2033', 'AHC-LKO', '1234'].join(':'), ['MANU', 'UP', '0123', '2031'].join('/'))
    // The remaining certain reporters, and the ambiguous ones in a citation-shaped run.
    out.push(['[2034]', '2', 'ALL LR', '56'].join(' '), ['(2034)', '7', 'UPLBEC', '12'].join(' '),
      ['[2035]', '1', 'LBESR', '90'].join(' '), ['2036', '(3)', 'ADJ', '45'].join(' '),
      ['(2036)', '410', 'ITR', '1'].join(' '), ['[2037]', '5', 'CTC', '88'].join(' '),
      ['2037', '(2)', 'ESC', '71'].join(' '), ['(2038)', '12', 'STC', '34'].join(' '),
      ['2038', '(4)', 'ACC', '12'].join(' '))
    return out
  }

  it('holds thirty shapes', () => expect(shapes()).toHaveLength(30))

  it.each(shapes())('finds %s whole and removes it whole', (text) => {
    expect(findCitations(`As held in ${text}, the order fails.`).map((m) => m.text)).toEqual([text])
    expect(stripUnlisted(`As held in ${text}, the order fails.`, [], []).text).toBe(`As held in ${REMOVED}, the order fails.`)
  })
})

describe('stripUnlisted: a tax year is not a citation', () => {
  it.each([
    'For the assessment year (2024) ITR 2 was filed on time.',
    'For A.Y. (2024) ITR 4 was filed late.', 'In the financial year (2023) GSTR 3 was filed.',
  ])('keeps every word of: %s', (text) => {
    expect(stripUnlisted(text, [], [])).toMatchObject({ text, blocking: 0 })
  })

  it('still removes the report', () => {
    expect(stripUnlisted('See (2024) ' + '2 ITR 55 on this.', [], []).blocking).toBe(1)
    expect(stripUnlisted('The assessment year is settled by (2024) ' + '2 ITR 55.', [], []).blocking).toBe(1)
  })
})

// The reporter ITR without a volume is the form number of a return, not a report: "ITR 2" is a form, and a report
// always carries its volume ("(2025) 3 ITR 2"). So the rule is the reporter and the volume, never the words before
// it. Twenty invented sentences each way, each citation put together from parts.
const form = (year: string, number: number): string => ['(' + year + ')', 'ITR', String(number)].join(' ')
const report = (year: string, volume: number): string => ['(' + year + ')', String(volume), 'ITR', '2'].join(' ')

describe('stripUnlisted: a tax return is a form, not a report', () => {
  const returns = (): string[] => [
    `For the year ${form('2025', 2)} was filed on time.`,
    `The return in ${form('2025', 2)} was filed late.`,
    `For the assessment year ${form('2025', 3)} was filed by the assessee.`,
    `For A.Y. ${form('2025', 4)} the return was filed in July.`,
    `For FY ${form('2025', 2)} the form was filed after the notice.`,
    `For F.Y. ${form('2024', 5)} the audit report was attached.`,
    `In the previous year ${form('2024', 1)} was filed with the department.`,
    `For the tax year ${form('2023', 4)} the refund was claimed.`,
    `For the accounting year ${form('2022', 1)} the loss was carried forward.`,
    `For the financial year ${form('2021', 6)} the return was revised once.`,
    `The form ${form('2026', 5)} was filed after the extension.`,
    `The assessee filed ${form('2026', 7)} with the department in March.`,
    `Under ${form('2027', 2)} the form is chosen for the filing.`,
    `He filed ${form('2024', 6)} for the company on time.`,
    `A revised ${form('2025', 4)} was filed in March.`,
    `The department accepted the ${form('2020', 3)} filed by the firm.`,
    `She filed ${form('2025', 3)} and ${form('2026', 4)} for the two years.`,
    `Between ${form('2024', 1)} and ${form('2025', 2)} both returns were filed.`,
    `For the year ${form('2025', 2)} was filed, and ${form('2025', 3)} was revised.`,
    `The clerk typed ${form('2028', 1)} into the wrong box.`,
  ]

  it('holds twenty sentences about a return', () => expect(returns()).toHaveLength(20))

  it.each(returns())('keeps every word of "%s"', (text) => {
    expect(stripAll(text)).toEqual({ text, removed: 0, blocking: 0 })
  })
})

describe('findCitations: the report is still found, a volume or not, whatever the words before it', () => {
  const reports = (): string[] => [
    `In the same year, ${report('2025', 3)} was reported.`,
    `For the year ${report('2025', 3)} was filed in the record.`,
    `For the tax year ${report('2024', 2)} was followed by the court.`,
    `For A.Y. ${report('2024', 2)} the passage is at page two.`,
    `For FY ${report('2025', 4)} the passage is quoted in the record.`,
    `For the previous year ${report('2023', 1)} the passage stands.`,
    `In the assessment year, ${report('2022', 4)} was cited to us.`,
    `The financial year is no bar: ${report('2025', 3)} governs.`,
    `The accounting year closed with ${report('2021', 5)} in the record.`,
    `Whatever the previous year, ${report('2022', 1)} applies.`,
    `After the tax year ended, ${report('2020', 2)} was reported.`,
    `The words "for the year" do not save it: ${report('2025', 2)} was removed.`,
    `For the year (2026) 3 ITR 4 was followed in the record.`,
    `In the same year, ${['(2025)', '3', 'SCC', '2'].join(' ')} was decided.`,
    `In the same year, ${['[2025]', '3', 'SCC', '2'].join(' ')} was followed.`,
    `For the assessment year, ${['(2026)', '2', 'SCC', '9'].join(' ')} was applied.`,
    `For the previous year, ${'[2025] ' + '3 ITR 2'} was cited.`,
    `In the financial year, ${'[2026] ' + '4 ITR 5'} was reported.`,
    `The year of the report does not matter: ${report('2019', 7)} stands.`,
    `Later in the same year, ${report('2031', 3)} was reported whole.`,
  ]

  it('holds twenty sentences about a report', () => expect(reports()).toHaveLength(20))

  it.each(reports())('finds and removes the report in "%s"', (text) => {
    const found = findCitations(text)
    expect(found.length, text).toBe(1)
    expect(stripUnlisted(text, [], []).blocking).toBe(1)
  })
})

describe('a citation is found where advocates really write it', () => {
  const cite = (...parts: string[]): string => parts.join(' ')
  it.each([
    ['after a case number and its year', `Civil Appeal No. 5 of 2031 ${cite('(2031)', '4', 'SCC', '777')} holds so.`],
    ['after a bare year with a neutral form', `Writ Petition No. 12 of 2030 ${cite('2030', 'INSC', '45')} holds so.`],
    ['after a bare year and a square bracket', `decided in 2031 ${cite('[2031]', '4', 'SCR', '77')}`],
    ['in full-width digits', cite('(\uFF12\uFF10\uFF13\uFF11)', '\uFF14', 'SCC', '\uFF17\uFF17')],
    ['in Devanagari digits', cite('(\u0968\u0966\u0969\u0967)', '\u096A', 'SCC', '\u096D\u096D')],
    ['a tax report that lost its volume', `In an earlier decision, ${cite('(2025)', 'ITR', '287')}, the Court held so.`],
  ])('%s', (_what, text) => {
    expect(stripUnlisted(text, [], []).blocking).toBe(1)
  })
  it('the year of a case number is not taken into the citation that follows it', () => {
    const text = `Writ Petition No. 12 of 2030 ${cite('2030', 'INSC', '45')} holds so.`
    expect(findCitations(text).map((found) => found.text)).toEqual([cite('2030', 'INSC', '45')])
  })
  it('a tax return form stays a form', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7]) {
      expect(stripUnlisted(`For the year (2025) ITR ${n} was filed.`, [], []).blocking).toBe(0)
    }
  })
})

// ---- Fourth round: a long page or online number, a spaced neutral citation, a tax year that never hides a
// reporter, and one table of every reporter in every usual form. Nothing here writes a citation whole: each one is
// joined from its parts at run time, as the privacy check requires.

// A year, a volume, a reporter and a page, joined: this file holds no citation as a piece of text.
const pieces = (...parts: (string | number)[]): string => parts.map(String).join(' ')
const wideDigits = (text: string): string => text.replace(/\d/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 0xFEE0))
const devanagariDigits = (text: string): string =>
  text.replace(/\d/g, (digit) => String.fromCharCode(0x0966 + Number(digit)))


describe('findCitations: a page or an online number of five or six digits', () => {
  // An online reporter's number runs past four digits, with a court in the reference and without one.
  it.each([
    ['an online reporter with no court', ['SCC', 'OnLine']],
    ['an online reporter with a court', ['SCC', 'OnLine', 'Bom']],
    ['an online reporter with another court', ['SCC', 'OnLine', 'Del']],
  ])('finds %s, whole and removed', (_name, reporter) => {
    for (const page of ['12345', '123456', '98765']) {
      const citation = pieces(2035, ...reporter, page)
      const text = `Relied on ${citation} here.`
      expect(findCitations(text).map((m) => m.text), citation).toEqual([citation])
      expect(stripUnlisted(text, [], []).text, citation).toBe(`Relied on ${REMOVED} here.`)
      expect(blockUnlisted(text, []).blocked, citation).toHaveLength(1)
    }
  })

  it('finds a five-digit page after a volume, and a five-digit volume', () => {
    for (const citation of [pieces(2035, 4, 'SCC', 54321), pieces(2035, 12345, 'SCC', 7), pieces('[2035]', 2, 'SCR', 60501)]) {
      expect(findCitations(`As held in ${citation}.`).map((m) => m.text), citation).toEqual([citation])
      expect(stripUnlisted(`As held in ${citation}.`, [], []).text, citation).toBe(`As held in ${REMOVED}.`)
    }
  })

  it('finds a six-digit page in an ILR report taken whole', () => {
    const citation = pieces('ILR', '(2035)', 1, 'All', 123456)
    expect(findCitations(`As held in ${citation}.`).map((m) => m.text)).toEqual([citation])
  })

  it('finds a long number after a Devanagari or a full-width year', () => {
    const wide = wideDigits(pieces(`[${2035}]`, 4, 'SCC', 54321))
    const deva = devanagariDigits(pieces(`(${2035})`, 4, 'SCC', 54321))
    for (const citation of [wide, deva]) expect(findCitations(`As held in ${citation}.`).map((m) => m.text)).toEqual([citation])
  })
})

describe('findCitations: a neutral citation however its colons and its hyphen are spaced', () => {
  // White space of any kind around the colons: none, spaces, a tab, a no-break space, a thin space, an ideographic
  // space. A line break is excluded on purpose: a citation broken over two lines is prose.
  const gaps = ['', ' ', '   ', '\t', '\u00A0', '\u2009', '\u3000']
  const neutralOf = (gap: string, court: string, number: number): string =>
    [2036, gap + ':' + gap, court, gap + ':' + gap, number].join('')

  it.each(['DHC', 'AHC', 'BHC', 'INSC', 'AHC-LKO'])('finds a %s citation however its colons are spaced', (court) => {
    for (const gap of gaps) {
      const citation = neutralOf(gap, court, 1234)
      const text = `Relied on ${citation} here.`
      const found = findCitations(text)
      expect(found.map((m) => m.text), citation).toEqual([citation])
      expect(text.slice(found[0]!.start, found[0]!.end)).toBe(citation)
      expect(stripUnlisted(text, [], []).text, citation).toBe(`Relied on ${REMOVED} here.`)
    }
  })

  it.each([
    ['a hyphen', '-'],
    ['an en dash', '\u2013'],
    ['a colon', ':'],
    ['a spaced hyphen', ' - '],
    ['a spaced colon', ' : '],
    ['a spaced en dash', ' \u2013 '],
    ['a no-break space round a hyphen', '\u00A0-\u00A0'],
  ])('finds a bench part joined by %s, with and without space round the colons', (_name, joint) => {
    for (const gap of ['', ' ', '\u00A0']) {
      const citation = [2036, gap + ':' + gap, 'AHC', gap + joint + gap, 'LKO', gap + ':' + gap, 1234].join('')
      const text = `Relied on ${citation} here.`
      expect(findCitations(text).map((m) => m.text), citation).toEqual([citation])
      expect(stripUnlisted(text, [], []).text, citation).toBe(`Relied on ${REMOVED} here.`)
    }
  })

  it('reads two neutral citations on one line, and refuses one broken by a line break', () => {
    const first = neutralOf(' ', 'DHC', 1234)
    const second = neutralOf('', 'INSC', 1057)
    const text = `Relied on ${first} and ${second} here.`
    expect(findCitations(text).map((m) => m.text)).toEqual([first, second])
    expect(stripUnlisted(text, [], []).text).toBe(`Relied on ${REMOVED} and ${REMOVED} here.`)
    // A citation broken over two lines is prose: no source reads across the break, the neutral form included.
    for (const gap of ['\n', '\r\n']) expect(findCitations([2036, gap + ':', 'DHC', ':', 1234].join('')), gap).toEqual([])
  })

  it('keeps a file number and ordinary ratios, spaced or not', () => {
    for (const text of [
      ['The reference', ['2098', 'GST', '42'].join(':'), 'was entered.'].join(' '),
      ['The reference', ['2098', ':', 'GST', ':', '42'].join(' '), 'was entered.'].join(' '),
      ['The ratio', ['2036', ':', '45', ':', '12'].join(' '), 'was applied.'].join(' '),
      ['The ratio of', ['1', ':', '2', ':', '3'].join(' '), 'was applied.'].join(' '),
    ])
      expect(stripAll(text), text).toEqual({ text, removed: 0, blocking: 0 })
  })
})

describe('stripUnlisted: a tax year never hides a reporter', () => {
  const leads = ['For the assessment year', 'For assessment year', 'For the financial year', 'For A.Y.', 'For the tax year',
    'For the previous year', 'In the accounting year']
  const reports = [45, 77, 87, 777, 1234, 12345]

  it.each(leads)('%s, a report is still a citation', (lead) => {
    for (const number of reports) {
      for (const year of ['(2031)', '[2033]']) {
        const citation = pieces(year, 'ITR', number)
        const text = `${lead} ${citation}, the earlier ruling was applied.`
        expect(findCitations(text).map((m) => m.text), text).toEqual([citation])
        expect(stripUnlisted(text, [], []).blocking, text).toBe(1)
      }
    }
  })

  it('finds the same report with no tax words before it', () => {
    for (const number of reports) {
      const citation = pieces('(2031)', 'ITR', number)
      expect(stripUnlisted(`See ${citation} here.`, [], []).blocking).toBe(1)
    }
  })

  it('keeps every return form a form, with a tax year before it and without', () => {
    for (const number of [1, 2, 3, 4, 5, 6, 7]) {
      for (const lead of ['', ...leads]) {
        const text = `${lead} (2031) ITR ${number} was filed.`
        expect(stripAll(text), text).toEqual({ text, removed: 0, blocking: 0 })
      }
    }
  })

  it('reads a report as a report when it carries its volume, whatever the words before it', () => {
    for (const lead of leads) {
      const citation = pieces('(2031)', 3, 'ITR', 2)
      expect(stripUnlisted(`${lead} ${citation} was applied.`, [], []).blocking, lead).toBe(1)
    }
  })
})

// One row for every reporter the scanner knows, in every usual form: a year in round brackets, in square brackets or
// in none, with its volume, a supplement, the dots put in the letters, a line break at either end of the citation, a
// no-break space, a tab, full-width digits and Devanagari digits. Every citation is joined from its parts.
const REPORTER_FORM_YEAR = 2037
const REPORTER_FORM_VOLUME = 11
const REPORTER_FORM_PAGE = 569

// The dots are put in a word of up to five letters: a fully dotted word longer than that is longer than the reporter
// word the scanner reads, and no advocate writes one.
const dottedWord = (token: string): string =>
  token.split(' ').map((word) => (word.length <= 5 ? word.split('').join('.') + '.' : word)).join(' ')

interface ReporterRow { token: string; form: string; text: string; expected: string }

const reporterRows = (): ReporterRow[] => {
  const year = REPORTER_FORM_YEAR
  const volume = REPORTER_FORM_VOLUME
  const page = REPORTER_FORM_PAGE
  const rows: ReporterRow[] = []
  for (const token of REPORTER_TOKENS) {
    // A lone Supp is prose; it is read only beside another token, as the supplement row writes it.
    if (token === 'Supp') continue
    const row = (form: string, citation: string, text = `As held in ${citation}, the order fails.`, expected = citation): void => {
      rows.push({ token, form, text, expected })
    }
    const square = pieces(`[${year}]`, volume, token, page)
    row('a round-bracketed year and a volume', pieces(`(${year})`, volume, token, page))
    row('a square-bracketed year and a volume', square)
    row('a bare year and a volume in round brackets', pieces(year, `(${volume})`, token, page))
    row('a supplement with a square-bracketed year', pieces(`[${year}]`, 'Supp', '(3)', token, page))
    row('the dots put in the letters', pieces(`[${year}]`, volume, dottedWord(token), page))
    row('a no-break space between the parts', [`[${year}]`, volume, token, page].join('\u00A0'))
    row('a tab between the parts', [`[${year}]`, volume, token, page].join('\t'))
    row('full-width digits', wideDigits(square))
    row('Devanagari digits', devanagariDigits(pieces(`(${year})`, volume, token, page)))
    row('a citation that ends a line', `${square}\nand the sentence goes on.`, `${square}\nand the sentence goes on.`, square)
    row('a citation that begins the next line', `As held in\n${square}`, `As held in\n${square}`, square)
  }
  return rows
}

describe('findCitations: every reporter in every usual form', () => {
  const forms = 11
  it('holds a row for every reporter the scanner knows, in every form', () => {
    const rows = reporterRows()
    const reporters = REPORTER_TOKENS.filter((token) => token !== 'Supp')
    expect(rows).toHaveLength(reporters.length * forms)
    for (const token of reporters) expect(rows.filter((row) => row.token === token), token).toHaveLength(forms)
    expect(new Set(rows.map((row) => row.form)).size).toBe(forms)
    for (const row of reporterRows()) expect(row.text, `${row.token} ${row.form}`).toContain(row.expected)
  })

  it.each(reporterRows())('finds $token in $form', (row) => {
    const found = findCitations(row.text)
    expect(found.map((m) => m.text)).toEqual([row.expected])
    expect(row.text.slice(found[0]!.start, found[0]!.end)).toBe(row.expected)
    expect(stripUnlisted(row.text, [], []).text).toBe(row.text.replace(row.expected, REMOVED))
    expect(blockUnlisted(row.text, []).blocked).toHaveLength(1)
  })
})

// The other direction: ordinary filing text that the scanner does not need to report today, and must not start to
// report now that a page may be longer, a colon may be spaced and a tax year has lost its hold on a report.
describe('findCitations: ordinary text with long numbers, colons and form numbers is still left alone', () => {
  const sentences = (): string[] => [
    // amounts and numbers of five and six digits
    'The property bearing number 123456 was sold for Rs. 12,34,567 in 2031.',
    'An amount of Rs. 1,23,456 was sanctioned for the year 2031.',
    'The appellant deposited Rs. 2,34,567 on 4 April 2031.',
    'The refund of Rs. 45,678 was adjusted against the demand of 2031.',
    'In 2031 the officer recorded 123456 entries in the register.',
    'The record is at page 123456 of volume 4 of the paper book.',
    'The pin code 226010 lies in the Lucknow district.',
    'The account number 1234567 was quoted in the notice.',
    'The charge sheet lists 12 witnesses and 45 exhibits.',
    // ratios, references and clauses written with colons
    'The ratio of 1 : 2 : 3 was applied by the court.',
    'The estimate of 2031 : 45 : 12 was accepted by the committee.',
    'Clause 2031 : 1234 of the agreement was invoked by the defendant.',
    'The 2031 : AHC : register was signed by the officer.',
    'The meeting of 2031: AHC members took place at Lucknow.',
    // a tax year and a return form
    'For the assessment year (2031) ITR 3 the return was filed.',
    'For AY 2031 ITR 5 was filed by the assessee.',
    'The ITR 4 for AY 2031 was filed late by the assessee.',
    'For assessment year 2031-32 the return was filed under Form 4.',
    // sections, rules, case numbers and vehicles
    'Section 45(3) of the Act, Rule 12 and Form 10 apply to this case.',
    'The case was numbered O.S. No. 12345 of 2031 in the civil court.',
    'The matter was listed before the AHC on 4 April 2031.',
    'The survey number 123/45 of 2031 lies in village Bakshi Ka Talab.',
    'The vehicle bearing number UP 32 AB 1234 was seized in 2031.',
    'The MACT 45 claim was dismissed by the tribunal in 2031.',
    'He cited SCC OnLine in his argument in 2031.',
  ]

  it('holds twenty-five sentences', () => expect(sentences()).toHaveLength(25))

  it.each(sentences())('reports nothing in "%s"', (text) => {
    expect(findCitations(text)).toEqual([])
    expect(blockUnlisted(text, [])).toEqual({ blocked: [] })
    expect(stripAll(text)).toEqual({ text, removed: 0, blocking: 0 })
  })
})

// ---- Hindi: a citation typed in Devanagari is read as strictly as one typed in Latin. ----

// Devanagari digits for every ASCII digit in the text, so the same citation can be typed in either script.
const dev = (text: string): string =>
  text.replace(/[0-9]/g, (digit) => '०१२३४५६७८९'.charAt(Number(digit)))
const hindiAir = (year: number, page: number): string => ['ए.आई.आर.', year, 'एस.सी.', page].join(' ')
const hindiScc = (year: number, volume: number, page: number): string => `(${year}) ${volume} एस.सी.सी. ${page}`

describe('findCitations: a citation typed in Hindi', () => {
  const found = (text: string) => {
    const matches = findCitations(text)
    return matches.map((match) => ({ text: match.text, whole: text.slice(match.start, match.end) }))
  }

  it('finds a Hindi AIR citation whole', () => {
    const citation = hindiAir(2035, 456)
    expect(found(`इस निर्णय में ${citation} पर भरोसा किया गया है।`)).toEqual([{ text: citation, whole: citation }])
  })

  it('finds a Hindi SCC citation with a round-bracketed year', () => {
    const citation = hindiScc(2031, 4, 912)
    expect(found(`विद्वान अधिवक्ता ने ${citation} का हवाला दिया।`)).toEqual([{ text: citation, whole: citation }])
  })

  it('reads the same citation in Devanagari digits', () => {
    // The comparison the resolver makes: the digits as Arabic digits, then one spelling.
    const sameCitation = (one: string, other: string): boolean =>
      normalizeCitation(one.replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966)))
      === normalizeCitation(other.replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966)))
    for (const citation of [hindiAir(2035, 456), hindiScc(2031, 4, 912)]) {
      const latin = found(`देखिए ${citation} आगे।`)
      const devanagari = found(`देखिए ${dev(citation)} आगे।`)
      expect(latin).toHaveLength(1)
      expect(devanagari).toHaveLength(1)
      // The same place in the text, so the span is the same width in either script.
      expect(devanagari[0]!.whole).toBe(dev(citation))
      expect(sameCitation(devanagari[0]!.text, latin[0]!.text)).toBe(true)
    }
  })

  it('reads a Latin reporter whose digits are Devanagari', () => {
    for (const citation of [cite(2031, 4, 'SCC', 912), air(2032, 'SC', 55)]) {
      expect(found(`देखिए ${dev(citation)} आगे।`)).toEqual([{ text: dev(citation), whole: dev(citation) }])
    }
  })

  it('is one citation whichever language it is written in', () => {
    expect(resolveAuthorities(findCitations(hindiScc(2031, 4, 777)), list))
      .toEqual([{ match: expect.objectContaining({ text: hindiScc(2031, 4, 777) }), authorityId: 'a1' }])
    expect(resolveAuthorities(findCitations(hindiAir(2032, 912)), list))
      .toEqual([{ match: expect.objectContaining({ text: hindiAir(2032, 912) }), authorityId: 'a2' }])
    expect(resolveAuthorities(findCitations(dev(hindiAir(2032, 912))), list))
      .toEqual([{ match: expect.objectContaining({ text: dev(hindiAir(2032, 912)) }), authorityId: 'a2' }])
  })

  it('removes an unlisted Hindi citation and keeps every Hindi word around it', () => {
    const citation = hindiScc(2031, 4, 912)
    const before = 'याची ने अपने तर्क में'
    const after = 'का हवाला दिया और न्यायालय से अनुरोध किया'
    const r = stripUnlisted(`${before} ${citation} ${after}।`, list, [])
    expect(r.removed.map((match) => match.text)).toEqual([citation])
    expect(r.text).toBe(`${before} ${REMOVED} ${after}।`)
    expect(r.blocking).toBe(1)
    expect(r.unmarked).toEqual([])
  })

  it('keeps a listed Hindi citation standing, as it keeps its Latin form', () => {
    const r = stripUnlisted(`देखिए ${hindiScc(2031, 4, 777)} आगे।`, list, [])
    expect(r.removed).toEqual([])
    expect(r.text).toBe(`देखिए ${hindiScc(2031, 4, 777)} आगे।`)
    expect(r.unmarked.map((match) => match.text)).toEqual([hindiScc(2031, 4, 777)])
    expect(r.blocking).toBe(1)
  })

  // Thirty-two invented Hindi sentences with numbers, dates, amounts, section numbers and annexure numbers. Not one
  // of them loses a word: an ordinary Hindi sentence is never a citation.
  const ordinary = (): string[] => [
    'याची ने दिनांक १३ अक्टूबर २०२६ का आदेश प्राप्त किया।',
    'आवेदन 15.03.2031 को दायर किया गया।',
    'क्षतिपूर्ति के रूप में ५०,००० रुपये की माँग की गई।',
    'धारा 138 के अंतर्गत शिकायत दर्ज हुई।',
    'अनुसूची 4 की छाया प्रति संलग्न है।',
    'आदेश में 12 मार्च 2021 का उल्लेख है।',
    'प्रतिवादी सं. 2 को नोटिस इक्कीस दिन में तामील हो।',
    'याचिका पर 500 रुपये का न्याय शुल्क लगा।',
    'खंड (क) और खंड (ख) में दिए तथ्यों को दोहराया गया है।',
    'शपथ पत्र 1 जनवरी 2030 को सत्यापित किया गया।',
    'विद्वान अधिवक्ता ने ए.आई.आर. की प्रति न्यायालय में रखी।',
    'मामले की सुनवाई १५ जून २०२७ को निर्धारित है।',
    'प्रतिवादी ने 3 अप्रैल 2029 को कार्यभार ग्रहण किया।',
    'याची को 25,000 रुपये मासिक वेतन मिलता था।',
    'नियम 7(3) का उल्लंघन किया गया।',
    'अनुसूची 12 संलग्न नहीं है।',
    'आदेश दिनांक 05.02.2023 को पारित हुआ।',
    'धारा 482 के अंतर्गत याचिका स्वीकार की गई।',
    'कुल राशि 1,25,000 रुपये की वसूली हो।',
    'सुनवाई की तिथि 2 मई 2028 निर्धारित की गई।',
    'याची ने १२ पृष्ठ का शपथ पत्र दाखिल किया।',
    'अनुसूची 3, 4 और 5 के साथ याचिका दायर हुई।',
    'प्रतिवादी सं. 1 और 3 ने उत्तर दिया।',
    'आदेश में 30 दिन की समय सीमा दी गई।',
    'वर्ष 2026 में यह अधिसूचना जारी हुई।',
    'याची का दावा 8 अगस्त 2025 से है।',
    'धारा 139(1) और 139(4) का हवाला दिया गया।',
    'शुल्क 900 रुपये प्रति सुनवाई के हिसाब से लिया गया।',
    'आदेश की प्रति अनुसूची 9 के साथ लगाई गई।',
    'यह याचिका 31 दिसंबर 2030 को दायर की गई।',
    'एस.सी.सी. और एस.सी.आर. दोनों का उल्लेख किया गया।',
    'याची ने तीन आधारों पर आदेश को चुनौती दी।',
  ]

  it('holds thirty-two sentences', () => expect(ordinary()).toHaveLength(32))

  it.each(ordinary())('reports nothing and loses no word in "%s"', (text) => {
    expect(findCitations(text)).toEqual([])
    expect(blockUnlisted(text, [])).toEqual({ blocked: [] })
    expect(stripAll(text)).toEqual({ text, removed: 0, blocking: 0 })
  })

  it('still reads the Hindi words of a sentence that does hold a citation', () => {
    const text = `याची ने ${hindiAir(2035, 456)} का हवाला दिया।`
    const r = stripUnlisted(text, [], [])
    expect(r.text).toBe(`याची ने ${REMOVED} का हवाला दिया।`)
  })
})

// ---- Version 1.5.1, piece F1: the spaced spelling of a Hindi reporter, the short form that is also an ordinary
// abbreviation, and a citation whose parts stand in either script. ----

// Every Hindi reporter the file knows: its joined name, its letters spaced, and a full stop and a space between its
// letters. A name carries no year and no page, so it is a word, never a citation.
const spacedHindiNames = (): [string, string, string][] => [
  ['सीआरआईएलजे', 'सी आर आई एल जे', 'सी. आर. आई. एल. जे.'],
  ['एससीसी', 'एस सी सी', 'एस. सी. सी.'],
  ['एससीआर', 'एस सी आर', 'एस. सी. आर.'],
  ['एआईआर', 'ए आई आर', 'ए. आई. आर.'],
  ['आईएलआर', 'आई एल आर', 'आई. एल. आर.'],
  ['एससी', 'एस सी', 'एस. सी.'],
]

describe('findCitations: a Hindi reporter with its letters spaced', () => {
  const year = 2031
  const volume = 4
  const page = 912

  it('names every Hindi reporter the file knows', () => {
    expect(spacedHindiNames().map(([name]) => name)).toEqual(
      ['सीआरआईएलजे', 'एससीसी', 'एससीआर', 'एआईआर', 'आईएलआर', 'एससी'])
  })

  // A certain reporter stands beside a year in English too, so its Hindi name is read in every year-first form the
  // file already reads: a round-bracketed year, a square-bracketed year, and a bare year with a bracketed volume.
  const certainNames = (): [string, string, string][] => spacedHindiNames().filter(([name]) => name !== 'एससी')

  it.each(certainNames())('reads %s with its letters spaced, in every year-first form', (_name, spaced, dotted) => {
    for (const citation of [`(${year}) ${volume} ${spaced} ${page}`, `[${year}] ${volume} ${spaced} ${page}`,
      `${year} (${volume}) ${spaced} ${page}`, `(${year}) ${volume} ${dotted} ${page}`,
      `[${year}] ${volume} ${dotted} ${page}`, `${year} (${volume}) ${spaced.replace(/ /g, '  ')} ${page}`]) {
      const text = `इस निर्णय में ${citation} पर भरोसा किया गया है।`
      expect(findCitations(text).map((match) => match.text), citation).toEqual([citation])
      expect(stripUnlisted(text, [], []).text, citation).toBe(`इस निर्णय में ${REMOVED} पर भरोसा किया गया है।`)
    }
  })

  it.each([['एआईआर', 'ए आई आर', 'ए. आई. आर.'], ['आईएलआर', 'आई एल आर', 'आई. एल. आर.']])(
    'reads the spaced %s as the opener of a citation', (_name, spaced, dotted) => {
      for (const opener of [spaced, dotted]) for (const citation of [`${opener} ${year} ${volume} एस सी सी ${page}`,
        `${opener} (${year}) ${volume} एस सी सी ${page}`]) {
        const text = `देखिए ${citation} आगे।`
        expect(findCitations(text).map((match) => match.text), citation).toEqual([citation])
        expect(stripUnlisted(text, [], []).text, citation).toBe(`देखिए ${REMOVED} आगे।`)
      }
    })

  it('reads the joined and the dotted spellings exactly as before', () => {
    for (const citation of [`(${year}) ${volume} एससीसी ${page}`, `(${year}) ${volume} एस.सी.सी. ${page}`,
      `[${year}] ${volume} एस.सी.आर. ${page}`]) {
      expect(findCitations(`देखिए ${citation} आगे।`).map((match) => match.text), citation).toEqual([citation])
    }
  })

  it('reads a spaced name only where a year and a page stand around it', () => {
    for (const text of ['विद्वान अधिवक्ता ने एस सी सी का उल्लेख किया।', 'धारा ४५ और एस सी सी लागू है।',
      'एस. सी. सी. और एस. सी. आर. की प्रतियाँ रखी गईं।'])
      expect(stripAll(text), text).toEqual({ text, removed: 0, blocking: 0 })
  })
})

// The short form that is also an ordinary abbreviation is read exactly where its English twin is read, and nowhere
// else. Both sides are asserted in one row, so the two rules cannot drift apart.
describe('findCitations: the Hindi short form is read as the English short form is', () => {
  const pairs = (): [string, string, string, number][] => [
    ['a bare year', '2031 SC 456', dev('२०३१ एससी ४५६'), 0],
    ['a bare year, dotted', '2031 SC 456', dev('२०३१ एस.सी. ४५६'), 0],
    ['a bare year, spaced', '2031 SC 456', dev('२०३१ एस सी ४५६'), 0],
    ['a square-bracketed year and a volume', '[2031] 4 SC 456', dev('[२०३१] ४ एससी ४५६'), 0],
    ['a round-bracketed year and a volume', '(2031) 4 SC 456', dev('(२०३१) ४ एससी ४५६'), 0],
    ['a bare year and a bracketed volume', '2031 (4) SC 456', dev('२०३१ (४) एससी ४५६'), 0],
    ['an AIR citation', air(2031, 'SC', 456), dev(`एआईआर ${2031} एससी ${456}`), 1],
  ]

  it.each(pairs())('agrees with the English twin: %s', (_form, english, hindi, read) => {
    expect(findCitations(english), english).toHaveLength(read)
    expect(findCitations(hindi), hindi).toHaveLength(read)
    for (const text of [english, hindi]) expect(stripUnlisted(text, [], []).blocking, text).toBe(read)
  })

  it('keeps the sentence of the brief in each writing of the short form', () => {
    for (const sentence of ['वर्ष २०२६ एससी १० छात्रों को छात्रवृत्ति मिली।',
      'वर्ष २०२६ एस.सी. १० छात्रों को छात्रवृत्ति मिली।', 'वर्ष २०२६ एस सी १० छात्रों को छात्रवृत्ति मिली।',
      'In 2026 SC 10 students were given the scholarship.'])
      expect(stripAll(sentence), sentence).toEqual({ text: sentence, removed: 0, blocking: 0 })
  })

  it('still reads a real citation that carries the short form beside a certain report', () => {
    for (const citation of [air(2031, 'SC', 456), dev(`एआईआर ${2031} एससी ${456}`),
      `[2031] ${4} SCC ${456}`, dev('[२०३१] ४ एससीआर ४५६')])
      expect(stripUnlisted(`देखिए ${citation} आगे।`, [], []).text, citation).toBe(`देखिए ${REMOVED} आगे।`)
  })
})

// A citation whose parts stand in either script is one span, from its first part to its last, however many times the
// script changes inside it.
describe('findCitations: a citation mixed of Devanagari and Latin', () => {
  const mixed = (): string[] => [
    `AIR ${dev('1987')} एस.सी. ${dev('123')}`,
    `AIR 2035 एस.सी. 456`,
    `एआईआर 2035 SC 456`,
    `AIR 2031 एस सी 456`,
    `AIR 2031 एस.सी.सी. 456`,
    `एआईआर ${dev('1987')} एससी ${dev('123')}`,
  ]

  it.each(mixed())('reads %s as one span and removes it whole', (citation) => {
    const text = `इस निर्णय में ${citation} पर भरोसा किया गया है।`
    const found = findCitations(text)
    expect(found.map((match) => match.text), citation).toEqual([citation])
    expect(text.slice(found[0]!.start, found[0]!.end), citation).toBe(citation)
    expect(stripUnlisted(text, [], []).text, citation).toBe(`इस निर्णय में ${REMOVED} पर भरोसा किया गया है।`)
    expect(blockUnlisted(text, []).blocked, citation).toHaveLength(1)
  })
})

// The table the brief asks for: twenty-four citations, in the writings an advocate really types, each read whole and
// removed whole, and twenty-two ordinary sentences, in Hindi and English, that lose no word.
const readWhole = (): [string, string][] => {
  const year = 2031
  const volume = 4
  const page = 912
  const rows: [string, string][] = []
  for (const [name, spaced, dotted] of spacedHindiNames().slice(0, 3)) {
    rows.push([`the spaced name of ${name} with a round-bracketed year`, `(${year}) ${volume} ${spaced} ${page}`])
    rows.push([`the spaced name of ${name} with a square-bracketed year`, `[${year}] ${volume} ${spaced} ${page}`])
    rows.push([`the dotted name of ${name} with a bare year and a bracketed volume`, `${year} (${volume}) ${dotted} ${page}`])
  }
  rows.push(
    ['a spaced AIR opener', `ए आई आर ${year} ${volume} एस सी सी ${page}`],
    ['a spaced AIR opener in dotted letters', `ए. आई. आर. ${year} एस सी ${page}`],
    ['a spaced ILR opener', `आई एल आर (${year}) ${volume} एस सी सी ${page}`],
    ['a Devanagari year opening a Latin AIR citation', `AIR ${dev(String(year))} SC ${dev(String(page))}`],
    ['a Devanagari year opening a Hindi AIR citation', `एआईआर ${dev(String(year))} एससी ${dev(String(page))}`],
    ['a Latin AIR citation with a Devanagari year and a Hindi reporter', `AIR ${dev('1987')} एस.सी. ${dev('123')}`],
    ['a Latin AIR citation with a Hindi reporter', 'AIR 2035 एस.सी. 456'],
    ['a Hindi AIR citation with a Latin reporter', 'एआईआर 2035 SC 456'],
    ['a Latin AIR citation with a spaced Hindi reporter', 'AIR 2031 एस सी 456'],
    ['a Latin AIR citation with a dotted Hindi reporter', 'AIR 2031 एस.सी.सी. 456'],
    ['a Latin AIR citation with a Latin reporter', air(2031, 'SC', 456)],
    ['a Devanagari year with a Latin AIR citation', `AIR ${dev('1999')} SC ${dev('77')}`],
    ['a square-bracketed Devanagari year with a spaced reporter', `[${dev('2034')}] 5 एस सी सी 88`],
    ['a square-bracketed year with the letters dotted and spaced', `[${2032}] ${6} एस. सी. सी. ${55}`],
    ['an all-Devanagari citation with a spaced reporter', dev(`२०३१ (४) एस सी आर ९१२`)],
  )
  return rows
}

const ordinarySentences = (): string[] => [
  'वर्ष २०२६ एससी १० छात्रों को छात्रवृत्ति मिली।',
  'वर्ष २०२६ एस.सी. १० छात्रों को छात्रवृत्ति मिली।',
  'वर्ष २०२६ एस सी १० छात्रों को छात्रवृत्ति मिली।',
  'इस वर्ष २०२६ में एसटी वर्ग के १२ छात्रों ने प्रवेश लिया।',
  'आरक्षण में ओबीसी को २७ प्रतिशत स्थान दिया गया है।',
  'याची १५ अगस्त २०२६ को एससी प्रमाण पत्र लेकर आया।',
  'सूची में ४५ एससी और १२ एसटी पद रिक्त हैं।',
  'ओबीसी सूची में २०२६ की कुल ८००० रिक्तियाँ सम्मिलित हैं।',
  'विद्वान अधिवक्ता ने एस सी सी का उल्लेख किया।',
  'धारा ४५ और एस सी सी लागू है।',
  'एस.सी.आर. और एस सी आर की प्रतियाँ न्यायालय में रखी गईं।',
  'प्रतिवादी ने २०२५ में एसटी प्रमाण पत्र प्रस्तुत किया।',
  'In 2026 SC 10 students were given the scholarship.',
  'In 2026, 10 SC students were given the scholarship.',
  'The 2026 list has 45 ST and 12 SC vacancies.',
  'In 2025 OBC candidates were given 27 per cent reservation.',
  'The appellant belongs to the Scheduled Caste category and joined in 2024.',
  'Section 45 of the Act was applied to SC and ST candidates in 2026.',
  'The welfare scheme of 2026 covers OBC families with an income below Rs. 1,50,000.',
  'In 2026 ST 12 students attended the camp.',
  'The report of 2027 counts 450 SC households in the village.',
  'Under the rules of 2025 an OBC certificate is needed for the post.',
]

describe('findCitations: twenty-four citations of either script are read whole', () => {
  it('holds at least twenty-four rows', () => expect(readWhole().length).toBeGreaterThanOrEqual(24))

  it.each(readWhole())('reads %s whole', (_name, citation) => {
    const text = `इस निर्णय में ${citation} पर भरोसा किया गया है।`
    const found = findCitations(text)
    expect(found.map((match) => match.text), citation).toEqual([citation])
    expect(text.slice(found[0]!.start, found[0]!.end), citation).toBe(citation)
    expect(stripUnlisted(text, [], []).text, citation).toBe(`इस निर्णय में ${REMOVED} पर भरोसा किया गया है।`)
  })
})

describe('stripUnlisted: twenty-two ordinary sentences of either script keep every word', () => {
  it('holds at least twenty-two sentences', () => expect(ordinarySentences().length).toBeGreaterThanOrEqual(22))

  it.each(ordinarySentences())('keeps every word of "%s"', (text) => {
    expect(stripAll(text)).toEqual({ text, removed: 0, blocking: 0 })
    expect(blockUnlisted(text, [])).toEqual({ blocked: [] })
  })
})

describe('findings of the second look at the Hindi citations', () => {
  it.each([['A.I.R.', 2031, 'एस.सी.', 123].join(' '), ['A. I. R.', 2031, 'SC', 123].join(' '), ['A.I.R.', 2031, 'S.C.', 123].join(' '),
    ['I.L.R.', '(2031)', 4, 'ABC', 12].join(' ')])('reads %s whole', (citation) => {
    expect(findCitations(`See ${citation} again.`).map((match) => match.text)).toEqual([citation])
  })
  it('matches a dotted citation to the same one listed or allowed without dots', () => {
    const dotted = ['A.I.R.', 2031, 'SCC', 45].join(' ')
    const plain = ['AIR', 2031, 'SCC', 45].join(' ')
    const list = [{ id: 'a1', ikDocId: '1', title: 'Made up', citation: plain, court: 'Made-up Court', date: '2031-01-01', fetchedAt: '' }] as never
    expect(stripUnlisted(`See ${dotted} again.`, list, []).removed).toEqual([])
    expect(stripUnlisted(`See ${dotted} again.`, [], [plain])).toMatchObject({ text: `See ${dotted} again.`, blocking: 0 })
    expect(stripUnlisted(`See ${plain} again.`, [], [dotted])).toMatchObject({ blocking: 0 })
  })
  it('matches a court with and without its dot, and keeps two abbreviations apart', () => {
    const [dotted, plain] = [['A.I.R.', 2031, 'All.', 45].join(' '), ['AIR', 2031, 'All', 45].join(' ')]
    expect(stripUnlisted(`See ${dotted} again.`, [], [plain])).toMatchObject({ text: `See ${dotted} again.`, blocking: 0 })
    const [two, one] = [['AIR', 2031, 'M.P.', 'D.B.', 45].join(' '), ['AIR', 2031, 'MPDB', 45].join(' ')]
    expect(stripUnlisted(`See ${two} again.`, [], [one]).blocking).toBe(1)
  })
  it.each(['वर्ष 2026 ए. आई. आर. 10 बजे कार्यक्रम प्रसारित करेगा।', 'दिनांक 1 जून 2026 ए आई आर 10 बजे से समाचार प्रसारित करेगा।', '2026 ए आई आर 10 से 12 बजे तक कार्यक्रम प्रसारित करेगा।',
    '2026 ए आई आर 10 घंटों तक कार्यक्रम देगा।', 'See A I R 2025 Schedule 4 now.', 'See I L R 2025 Form 3 now.'])('keeps every word of "%s"', (text) => {
    expect(stripUnlisted(text, [], []).text).toBe(text)
  })
})
