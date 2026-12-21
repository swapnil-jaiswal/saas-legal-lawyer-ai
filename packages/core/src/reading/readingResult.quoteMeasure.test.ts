// RF-3: the quote length rule is measured once, on the unmasked original, at every stage (wire parse, live check,
// save and reopen): a quote that passed live passes again on reopen and a short name-only quote is judged on the
// original. Reproduces the two cases from the review. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, mask } from '../masking'
import { normaliseForMatch } from './quoteCheck'
import { checkPoints, parseReadingOutput, readingNoteText, sanitizeReadings } from './readingResult'
import { MAX_QUOTE_CHARS, MIN_QUOTE_CHARS } from './contract'
import type { ReadDocument, ReadingPoint } from './contract'

const NAME = 'Zorvan Quillfeather'
const map = buildMaskMap([NAME])
const TOKEN = mask(NAME, map)
const PAPER_QUOTE = 'denies that any notice was received'

const doc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} ${PAPER_QUOTE} in March.` },
] }

const wirePoint = (extra: Record<string, unknown>) => ({ points: [{ heading: 'contradiction',
  text: 'The notice is disputed.', page: 1, quote: PAPER_QUOTE, ...extra }] })
const check = (points: ReadingPoint[], refDoc: ReadDocument) =>
  checkPoints({ task: 'review', question: null, points, doc, map, lookedAt: null, refDoc })
const stored = (p: ReadingPoint): unknown => [{ id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'statement.pdf',
  createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 },
  results: [{ task: 'review', question: null, points: [p], notFound: [], unread: [], lookedAt: null }] }]

describe('case 1: a short name-only reference quote is judged on the original', () => {
  const refDoc: ReadDocument = { name: 'plaint.docx', source: 'docx', pages: [
    { ref: { kind: 'para', n: 1 }, status: 'read', text: NAME },
  ] }

  it('has the sizes of the reproduced case: a 19-character name as an 11-character placeholder', () => {
    expect(NAME).toHaveLength(19)
    expect(TOKEN).toHaveLength(11)
    expect(TOKEN.length).toBeLessThan(MIN_QUOTE_CHARS)
  })

  it('keeps the reference through the wire parse, though the placeholder is under MIN_QUOTE_CHARS', () => {
    const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote: TOKEN }))
    expect(parsed?.[0]?.refAt).toEqual({ kind: 'para', n: 1 })
    expect(parsed?.[0]?.refQuote).toBe(TOKEN)
  })

  it('unmasks to the 19-character original and passes the live check on the second paper', () => {
    const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote: TOKEN })) ?? []
    const result = check(parsed, refDoc)
    expect(result.notFound).toEqual([])
    expect(result.points).toHaveLength(1)
    expect(result.points[0]?.refAt).toEqual({ kind: 'para', n: 1 })
    expect(result.points[0]?.refQuote).toBe(NAME)
  })

  // Decision (Sol #14): the wire keeps only a raw cap; a short or over-long plain quote is judged on the normalised
  // original in checkPoints and goes to notFound there.
  it('sends a plain short quote with no token, and a plain one over the limit, to notFound at the check', () => {
    for (const refQuote of ['served', 'x'.repeat(MAX_QUOTE_CHARS + 1)]) {
      const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote })) ?? []
      expect(parsed[0]?.refQuote).toBe(refQuote)
      const result = check(parsed, refDoc)
      expect(result.points).toEqual([])
      expect(result.notFound).toHaveLength(1)
    }
  })
})

describe('case 2: a masked quote that grows on unmask passes live and survives save and reopen', () => {
  // 408 raw characters that normalise to 399: a 19-character name and a run of ten spaces.
  const RAW = `${NAME} ${'a'.repeat(368)}${' '.repeat(10)}${'z'.repeat(10)}`
  const MASKED = mask(RAW, map)
  const refDoc: ReadDocument = { name: 'plaint.docx', source: 'docx', pages: [
    { ref: { kind: 'para', n: 1 }, status: 'read', text: RAW },
  ] }

  it('has the sizes of the reproduced case: 400 masked, 408 raw, 399 normalised', () => {
    expect(MASKED).toHaveLength(MAX_QUOTE_CHARS)
    expect(RAW).toHaveLength(408)
    expect(normaliseForMatch(RAW)).toHaveLength(399)
  })

  it('keeps the reference through the wire parse and passes the live check', () => {
    const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote: MASKED })) ?? []
    expect(parsed[0]?.refQuote).toBe(MASKED)
    const result = check(parsed, refDoc)
    expect(result.notFound).toEqual([])
    expect(result.points).toHaveLength(1)
    expect(result.points[0]?.refAt).toEqual({ kind: 'para', n: 1 })
    expect(result.points[0]?.refQuote).toBe(RAW)
  })

  it('keeps the second-paper place and quote whole through a save and reopen', () => {
    const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote: MASKED })) ?? []
    const live = check(parsed, refDoc).points[0] as ReadingPoint
    const reopened = sanitizeReadings(JSON.parse(JSON.stringify(stored(live))))[0]?.results[0]?.points[0]
    expect(reopened).toEqual(live)
    expect(reopened?.refAt).toEqual({ kind: 'para', n: 1 })
    expect(reopened?.refQuote).toBe(RAW)
  })
})

describe('the main quote and a plain reference quote follow the same rule on the wire (EA M1, L3)', () => {
  it('keeps a near-limit main quote whose masked form is longer than the limit', () => {
    const short = 'Ilo Vask'
    const shortMap = buildMaskMap([short])
    const original = `${'a'.repeat(390)} ${short}`
    const masked = `${'a'.repeat(390)} ${mask(short, shortMap)}`
    expect(original.length).toBeLessThanOrEqual(MAX_QUOTE_CHARS)
    expect(masked.length).toBeGreaterThan(MAX_QUOTE_CHARS)
    const paper: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: `${original} and more.` }] }
    const parsed = parseReadingOutput('review', wirePoint({ quote: masked })) ?? []
    const result = checkPoints({ task: 'review', question: null, points: parsed, doc: paper, map: shortMap, lookedAt: null })
    expect(result.notFound).toEqual([])
    expect(result.points[0]?.quote).toBe(original)
  })

  it('still shortens a main quote over the limit, masked or not, instead of losing its point', () => {
    const long = `${NAME} ${'b'.repeat(MAX_QUOTE_CHARS + 50)}`
    const paper: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: long }] }
    for (const quote of [mask(long, map), 'b'.repeat(MAX_QUOTE_CHARS + 50)]) {
      const parsed = parseReadingOutput('review', wirePoint({ quote })) ?? []
      const result = checkPoints({ task: 'review', question: null, points: parsed, doc: paper, map, lookedAt: null })
      expect(result.points).toHaveLength(1)
      expect(result.points[0]?.quote).toHaveLength(MAX_QUOTE_CHARS)
    }
  })

  it('measures a plain reference quote without its extra spaces', () => {
    const spaced = `${'b'.repeat(380)}${' '.repeat(12)}${'c'.repeat(10)}`
    expect(spaced.length).toBeGreaterThan(MAX_QUOTE_CHARS)
    expect(parseReadingOutput('review', wirePoint({ refPage: 1, refQuote: spaced }))?.[0]?.refQuote).toBe(spaced)
  })

  const served = 'A notice was served by hand on the first of March.'
  const plaint: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
    { ref: { kind: 'page', n: 1 }, status: 'read', text: `${served} ${NAME} received the notice.` }] }

  it('never drops invented words off the end of a reference quote to make it pass', () => {
    const invented = `${' '.repeat(2000 - served.length)}${served} It was signed by the registrar.`
    const result = check(parseReadingOutput('review', wirePoint({ refPage: 1, refQuote: invented })) ?? [], plaint)
    expect(result.points).toEqual([])
    expect(result.notFound).toHaveLength(1)
  })

  it('keeps every word of a checked reference quote on save and reopen', () => {
    const wide = `${TOKEN} received${' '.repeat(1968)}the notice.`
    const result = check(parseReadingOutput('review', wirePoint({ refPage: 1, refQuote: wide })) ?? [], plaint)
    const live = result.points[0] as ReadingPoint
    expect(live.refQuote).toBe(`${NAME} received the notice.`)
    expect(sanitizeReadings(stored(live))[0]?.results[0]?.points[0]?.refQuote).toBe(live.refQuote)
  })

  const onPage = (text: string): ReadDocument => ({ name: 'statement.pdf', source: 'pdf', pages: [
    { ref: { kind: 'page', n: 1 }, status: 'read', text }] })
  const run = (extra: Record<string, unknown>, paper: ReadDocument, second = plaint) => checkPoints({ task: 'review',
    question: null, points: parseReadingOutput('review', wirePoint(extra)) ?? [], doc: paper, map, lookedAt: null,
    refDoc: second })

  it('checks all of a long main quote, so an invented ending fails it, padded or not, masked or not', () => {
    const passage = `${NAME} ${served} `.repeat(7).trim()
    const paper = onPage(passage)
    for (const start of [passage, mask(passage, map)]) for (const pad of ['', ' '.repeat(50), ' '.repeat(2100)]) {
      const invented = run({ quote: `${pad}${start} It was signed by the registrar.` }, paper)
      expect(invented.points).toEqual([])
      expect(invented.notFound).toHaveLength(1)
      const genuine = run({ quote: `${pad}${start}` }, paper).points[0]
      expect(genuine?.quote.length).toBeLessThanOrEqual(MAX_QUOTE_CHARS)
      expect(passage.startsWith(genuine?.quote ?? 'none')).toBe(true)
    }
  })

  it('reads a word broken at a line end the same way in a padded reference quote', () => {
    const quote = `The respon-\ndent submitted${' '.repeat(2001)}the notice on the first of March.`
    const joined = onPage('The respondent submitted the notice on the first of March.')
    const broken = onPage('The respon- dent submitted the notice on the first of March.')
    const main = onPage(`${NAME} ${PAPER_QUOTE} in March.`)
    expect(run({ refPage: 1, refQuote: quote }, main, joined).points).toHaveLength(1)
    expect(run({ refPage: 1, refQuote: quote }, main, broken).points).toEqual([])
  })

  it('keeps a failed point through a save and reopen when its quote starts with many spaces', () => {
    const quote = `${' '.repeat(401)}${served}${'x'.repeat(401)}`
    const failed = run({ quote }, onPage('Another page.')).notFound[0] as ReadingPoint
    expect(failed.quote.startsWith(served)).toBe(true)
    expect(sanitizeReadings(stored(failed))[0]?.results[0]?.points[0]).toEqual(failed)
  })

  it('shortens a long quote at a whole word that is on the page', () => {
    const lead = 'b'.repeat(392)
    const accented = `${'a'.repeat(398)} e\u0301crit was appended as a note to the register.`
    for (const [quote, page, kept] of [
      [`${lead} respon-\ndent was served the notice.`, `${lead} respondent was served the notice.`, lead],
      [`${'\u00ad'.repeat(400)}${lead} respondent was served.`, `${lead} respondent was served.`, lead],
      [accented, accented, 'a'.repeat(398)],
      [`${'a'.repeat(200)} the co-\naccused ${'c'.repeat(300)}`, `${'a'.repeat(200)} the co-\naccused ${'c'.repeat(300)}`,
        `${'a'.repeat(200)} the co-\naccused`],
    ] as const) {
      const point = run({ quote }, onPage(page)).points[0] as ReadingPoint
      expect(point.quote).toBe(kept)
      expect(sanitizeReadings(stored(point))[0]?.results[0]?.points[0]).toEqual(point)
    }
  })

  it('keeps a failed point of soft hyphens alone through a save and reopen', () => {
    const failed = run({ quote: '\u00ad'.repeat(401) }, onPage('Another page.')).notFound[0] as ReadingPoint
    expect(sanitizeReadings(stored(failed))[0]?.results[0]?.points).toHaveLength(1)
  })

  it('prints a hyphen at a line end without a space in the note, for a short quote and for a padded one', () => {
    const paper = onPage('He declined the cross-\nexamination on the first of March.')
    for (const gap of [' ', ' '.repeat(2001)]) {
      const refQuote = `He declined the cross-\nexamination${gap}on the first of March.`
      const result = run({ refPage: 1, refQuote }, onPage(PAPER_QUOTE), paper)
      expect(result.points).toHaveLength(1)
      expect(readingNoteText('reply.pdf', result)).toContain('He declined the cross-examination on the first of March.')
    }
  })

  it.each([['form 12-\nremaining papers were filed', 'form 12- remaining papers were filed'],
    ['given to the respondent -\nwho was then away', 'given to the respondent - who was then away']])(
    'keeps the space after a dash that breaks no word: %j', (quote, printed) => {
      const result = run({ quote }, onPage(`It was ${quote}.`))
      expect(result.points).toHaveLength(1)
      expect(readingNoteText('reply.pdf', result)).toContain(printed)
    })

  it.each([['served'], ['x'.repeat(MAX_QUOTE_CHARS + 1)], [Array(25).fill(TOKEN).join(' ')]])(
    'shows a failed second-paper quote outside the length rule the same way live and after a reopen: %j', (refQuote) => {
      const failed = run({ refPage: 1, refQuote }, onPage(PAPER_QUOTE)).notFound[0] as ReadingPoint
      expect(sanitizeReadings(stored(failed))[0]?.results[0]?.points[0]).toEqual(failed)
    })
})
