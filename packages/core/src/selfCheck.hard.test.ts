// S2-2 hard cases, beyond the planner's test: abbreviations, Hindi stops, Devanagari digits, markers, hostile stored
// data. Names, cases and citations are made up, and citations are assembled from parts so none is committed whole.
import { describe, expect, it } from 'vitest'
import type { CitationCheck, DownloadGate } from './citations'
import {
  citationOutcome, gateWithSelfChecks, ikSideOf, plainCitationOccurrences, recordSelfCheck, sanitizeSelfChecks,
  selfCheckFingerprint, selfCheckProposition, selfCheckState, validateSelfCheckEntry,
} from './selfCheck'
import type { SelfCheckRecord } from './selfCheck'

// Assembled from parts, as exportGate.test.ts does, so the privacy scan never reads one as a citation.
const words = (...parts: string[]): string => parts.join(' ')
const CITE = words('(2031)', '4', 'ZQX', '912')
const CITE2 = words('(2032)', '9', 'ZQX', '13')
const k = (...parts: string[]): string => parts.join(':')

const entry = { where: 'book' as const, reference: 'page 14', checkedOn: '2031-03-10', affirmed: true as const }
const record = (over: Partial<SelfCheckRecord> = {}): SelfCheckRecord => ({
  key: k('p1', 'plain', '0'), paragraphId: 'p1', citationHash: 'c'.repeat(64), paragraphHash: 'a'.repeat(64),
  propositionHash: 'b'.repeat(64), where: 'book', reference: 'page 14', checkedOn: '2031-03-10', affirmed: true,
  recordedAt: '2031-03-14T10:00:00.000Z', ...over,
})
const check = (over: Partial<CitationCheck> = {}): CitationCheck => ({
  identity: 'found', quotation: 'not_applicable', support: 'not_checked', laterTreatment: 'not_checked',
  occurrence: { key: k('p1', 'a1#s1', '0'), paragraphId: 'p1', authorityId: 'a1', passageId: 's1', start: 0, end: 10 },
  proposition: 'x', differingFields: [], firstDifferenceAt: null, supportReason: null, supportOutcome: 'not_run',
  passageStatus: 'available', ...over,
})
const HASH = /^[0-9a-f]{64}$/

describe('a sentence is not cut at a short form', () => {
  it.each([
    'v.', 'No.', 'Ltd.', 'S.C.C.', 'A.I.R.', 'para', 'pg',
  ])('keeps the words either side of %s', (form) => {
    const text = `The Board of Quillmere ${form} in Appeal ${form} 41 of 2031 relied on ${CITE}, so service stood. Next.`
    const start = text.indexOf(CITE)
    const out = selfCheckProposition(text, start, start + CITE.length)
    expect(out).toBe(`The Board of Quillmere ${form} in Appeal ${form} 41 of 2031 relied on, so service stood.`)
    expect(out).not.toContain('Next')
  })
  it('cuts at the full stop after the citation and not inside it', () => {
    const text = `The report at ${words('A.I.R.', '2031', 'S.C.', '12')} was discussed. The Court relied on ${CITE}. Next.`
    const start = text.indexOf(CITE)
    expect(selfCheckProposition(text, start, start + CITE.length)).toBe('The Court relied on.')
  })
})

describe('the comma the citation leaves behind', () => {
  it('takes a dangling comma with the citation', () => {
    const text = `The Board of Varnal, ${CITE}, at 914, held so. Next.`
    const start = text.indexOf(CITE)
    expect(selfCheckProposition(text, start, start + CITE.length)).toBe('The Board of Varnal, at 914, held so.')
  })
  it('leaves no doubled comma when the citation stood between two', () => {
    const text = `See Varnal, ${CITE}, which holds so.`
    const start = text.indexOf(CITE)
    expect(selfCheckProposition(text, start, start + CITE.length)).toBe('See Varnal, which holds so.')
  })
  it('never leaves a bare comma before the stop', () => {
    const text = `See Quillmere v. Board of Varnal, ${CITE}.`
    const start = text.indexOf(CITE)
    const out = selfCheckProposition(text, start, start + CITE.length)
    expect(out).toBe('See Quillmere v. Board of Varnal.')
    expect(out).not.toMatch(/,\s*\./)
  })
})

describe('a Hindi sentence ends at a danda', () => {
  const CITE_HI = '(२०३१) ४ एस.सी.सी. ९१२'
  const HI = `तामील नहीं हुई। अदालत ने ${CITE_HI} पर भरोसा किया। अगला वाक्य।`
  it('takes only the sentence holding the citation', () => {
    const start = HI.indexOf(CITE_HI)
    const out = selfCheckProposition(HI, start, start + CITE_HI.length)
    expect(out).toBe('अदालत ने पर भरोसा किया।')
    expect(out).not.toContain('तामील')
    expect(out).not.toContain('अगला')
  })
  it('reads a citation written in Devanagari digits', () => {
    const out = plainCitationOccurrences([{ id: 'p1', text: HI }], [])
    expect(out).toEqual([{ key: k('p1', 'plain', '0'), paragraphId: 'p1', text: CITE_HI,
      start: HI.indexOf(CITE_HI), end: HI.indexOf(CITE_HI) + CITE_HI.length }])
  })
})

describe('a citation in a marker is never a plain occurrence', () => {
  it.each([
    `See {{cite:a1#s1}} and ${CITE}.`,
    `See {{cite:${CITE}}} and nothing else.`,
    `See {{ cite : a1 # s1 }} and ${CITE}.`,
    `See {{cite:a1#s1 ${CITE}`,
  ])('skips the marker and keeps what stands after it: %s', (text) => {
    const out = plainCitationOccurrences([{ id: 'p1', text }], [])
    for (const occurrence of out) expect(occurrence.text).toBe(CITE)
    expect(out.length).toBeLessThanOrEqual(1)
  })
  it('finds nothing inside a damaged marker that never closes', () => {
    expect(plainCitationOccurrences([{ id: 'p1', text: `See {{cite:${CITE} and no close` }], [])).toEqual([])
    expect(plainCitationOccurrences([{ id: 'p1', text: `{{cite:` + CITE.replace(' ', ' ') }], [])).toEqual([])
  })
  it('takes a marker out of the proposition', () => {
    const text = `See ${CITE}{{cite:a1#s1}} and the notice is void. Next.`
    const start = text.indexOf(CITE)
    expect(selfCheckProposition(text, start, start + CITE.length)).toBe('See and the notice is void.')
  })
})

describe('plain occurrences, keys and exemptions', () => {
  it('numbers within a paragraph and never across paragraphs', () => {
    const out = plainCitationOccurrences([
      { id: 'p1', text: `${CITE}. ${CITE2}.` },
      { id: 'p2', text: `Again ${CITE2}.` },
    ], [])
    expect(out.map((o) => o.key)).toEqual([k('p1', 'plain', '0'), k('p1', 'plain', '1'), k('p2', 'plain', '0')])
    expect(out.map((o) => o.text)).toEqual([CITE, CITE2, CITE2])
  })
  it('exempts an earlier proceeding reference written in another spelling', () => {
    const allowed = words('A.I.R.', '2031', 'S.C.', '12')
    const text = `See ${words('AIR', '2031', 'SC', '12')}.`
    expect(plainCitationOccurrences([{ id: 'p1', text }], [allowed])).toEqual([])
    // The same words without the exemption the reference does not cover still stand plain.
    expect(plainCitationOccurrences([{ id: 'p1', text }], []).length).toBe(1)
    // An exemption for another citation does not clear this one.
    expect(plainCitationOccurrences([{ id: 'p1', text }], [CITE]).length).toBe(1)
  })
  it('skips an empty paragraph and a paragraph with an empty id', () => {
    expect(plainCitationOccurrences([{ id: '', text: `${CITE}.` }, { id: 'p2', text: `` }], [])).toEqual([])
  })
})

describe('a proposition removes only its own citation', () => {
  it('keeps a second citation in the same sentence', () => {
    const text = `Both ${CITE} and ${CITE2} were cited. Next.`
    const start = text.indexOf(CITE)
    expect(selfCheckProposition(text, start, start + CITE.length)).toBe(`Both and ${CITE2} were cited.`)
  })
  it('is empty for hostile offsets', () => {
    expect(selfCheckProposition('', 0, 0)).toBe('')
    expect(selfCheckProposition('See the notice.', 999, 1200)).toBe('See the notice.')
    expect(selfCheckProposition('See the notice.', -5, -1)).toBe('See the notice.')
    expect(selfCheckProposition('See the notice.', 4, 4)).toBe('See the notice.')
  })
  it('keeps a proposition whose whole text was the citation empty', () => {
    expect(selfCheckProposition(CITE + '.', 0, CITE.length)).toBe('')
  })
})

describe('validateSelfCheckEntry, the last inch', () => {
  const TODAY = '2031-03-14'
  it('measures 80 characters after trimming, never before', () => {
    expect(validateSelfCheckEntry({ ...entry, reference: `  ${'y'.repeat(80)}  ` }, TODAY).ok).toBe(true)
    expect(validateSelfCheckEntry({ ...entry, reference: ` ${'y'.repeat(81)} ` }, TODAY))
      .toEqual({ ok: false, problem: 'reference' })
  })
  it.each(['\r', '\n', '\u2028'])('refuses a line break in the reference: %j', (breakChar) => {
    expect(validateSelfCheckEntry({ ...entry, reference: `page 1${breakChar}page 2` }, TODAY))
      .toEqual({ ok: false, problem: 'reference' })
  })
  it.each(['2031-02-29', '2031-13-01', '2031-00-10', '2031-04-31', '2031-1-01', '2031-03-10T00:00:00Z'])(
    'refuses %s as a date', (checkedOn) => {
      expect(validateSelfCheckEntry({ ...entry, checkedOn }, TODAY)).toEqual({ ok: false, problem: 'date' })
    })
  it('accepts a leap day', () => {
    expect(validateSelfCheckEntry({ ...entry, checkedOn: '2032-02-29' }, '2032-03-01').ok).toBe(true)
  })
  it('does not invent a future date when today itself is not a date', () => {
    expect(validateSelfCheckEntry({ ...entry, checkedOn: '2031-03-15' }, 'not-a-date').ok).toBe(true)
  })
  it('refuses an array and a function', () => {
    expect(validateSelfCheckEntry([], TODAY).ok).toBe(false)
    expect(validateSelfCheckEntry(() => true, TODAY).ok).toBe(false)
  })
})

describe('sanitizeSelfChecks on hostile data', () => {
  it('drops a recordedAt that is not an ISO date time', () => {
    for (const recordedAt of ['2031-03-14', 'yesterday', '2031-02-30T10:00:00.000Z', '2031-03-14T25:00:00.000Z',
      '2031-03-14T10:00:00', 7, null]) {
      expect(sanitizeSelfChecks([record({ recordedAt: recordedAt as unknown as string })])).toEqual([])
    }
  })
  it('keeps only 64 lower-case hex hashes', () => {
    for (const bad of ['C'.repeat(64), 'c'.repeat(63), 'c'.repeat(65), 'g'.repeat(64), '', 7]) {
      expect(sanitizeSelfChecks([record({ citationHash: bad as unknown as string })])).toEqual([])
      expect(sanitizeSelfChecks([record({ paragraphHash: bad as unknown as string })])).toEqual([])
      expect(sanitizeSelfChecks([record({ propositionHash: bad as unknown as string })])).toEqual([])
    }
  })
  it('drops a record whose key or paragraph id is not a plain name', () => {
    for (const bad of ['', 'a\nb', 'x'.repeat(5000), 7, null]) {
      expect(sanitizeSelfChecks([record({ key: bad as unknown as string })])).toEqual([])
      expect(sanitizeSelfChecks([record({ paragraphId: bad as unknown as string })])).toEqual([])
    }
  })
  it('drops a damaged record beside a good one and never throws', () => {
    const good = record()
    const out = sanitizeSelfChecks([{ ...good, recordedAt: 'nope' }, good, 42, [], {}])
    expect(out).toEqual([good])
  })
  it('reads 100000 records and a ten megabyte string without hanging', () => {
    const many: unknown[] = []
    for (let i = 0; i < 100000; i += 1) many.push(record({ key: k('p1', 'plain', String(i)) }))
    many.push(record({ key: k('p2', 'plain', '0'), reference: 'z'.repeat(10 * 1024 * 1024) }))
    const started = performance.now()
    const out = sanitizeSelfChecks(many)
    expect(performance.now() - started).toBeLessThan(10000)
    expect(out.length).toBe(100000)
  })
  it('takes the last record when two carry the same time', () => {
    const first = record({ reference: 'first' })
    const second = record({ reference: 'second' })
    expect(sanitizeSelfChecks([first, second])).toEqual([second])
  })
  it('returns records in the order they were first seen', () => {
    const a = record({ key: k('p1', 'plain', '0') })
    const b = record({ key: k('p2', 'plain', '0') })
    const laterA = record({ key: k('p1', 'plain', '0'), reference: 'page 15',
      recordedAt: '2031-03-14T12:00:00.000Z' })
    expect(sanitizeSelfChecks([a, b, laterA])).toEqual([laterA, b])
  })
})

describe('fingerprints and state', () => {
  const PARA = `The tenant was never served. See Quillmere v. Board of Varnal, ${CITE}. The notice is void.`
  it('hashes to 64 lower-case hex characters', async () => {
    const start = PARA.indexOf(CITE)
    const fp = await selfCheckFingerprint({ key: k('p1', 'plain', '0'), paragraphId: 'p1', citation: CITE,
      start, end: start + CITE.length }, PARA)
    expect(fp.citationHash).toMatch(HASH)
    expect(fp.paragraphHash).toMatch(HASH)
    expect(fp.propositionHash).toMatch(HASH)
  })
  it('a moved key lapses', () => {
    const fp = { key: k('p1', 'plain', '0'), paragraphId: 'p1', citationHash: 'c'.repeat(64),
      paragraphHash: 'a'.repeat(64), propositionHash: 'b'.repeat(64) }
    expect(selfCheckState(record(), { ...fp, key: k('p1', 'plain', '1') })).toBe('lapsed')
  })
  it('a record with no fields at all lapses rather than passing', () => {
    const fp = { key: k('p1', 'plain', '0'), paragraphId: 'p1', citationHash: 'c'.repeat(64),
      paragraphHash: 'a'.repeat(64), propositionHash: 'b'.repeat(64) }
    expect(selfCheckState({} as SelfCheckRecord, fp)).toBe('lapsed')
  })
})

describe('ikSideOf treats a service error as no finding', () => {
  it.each<[CitationCheck, ReturnType<typeof ikSideOf>]>([
    [check({ identity: 'lookup_failed' }), 'lookup_failed'],
    [check({ passageStatus: 'lookup_failed' }), 'lookup_failed'],
    [check({ supportOutcome: 'lookup_failed' }), 'lookup_failed'],
  ])('%#', (c, side) => {
    expect(ikSideOf(c, 'current')).toBe(side)
  })
  it('a definite problem outranks a current confirmation', () => {
    expect(ikSideOf(check({ identity: 'not_found' }), 'current')).toBe('not_found')
    expect(ikSideOf(check({ passageStatus: 'changed' }), 'current')).toBe('passage_changed')
  })
})

describe('the rule table with the path off', () => {
  it('never lets anything be recorded', () => {
    for (const ik of ['none', 'lookup_failed', 'found_unconfirmed', 'confirmed_lapsed'] as const) {
      for (const self of ['missing', 'lapsed', 'current'] as const) {
        expect(citationOutcome(ik, self, false).mayRecord).toBe(false)
      }
    }
  })
  it('returns a value of its own on every call', () => {
    const first = citationOutcome('not_found', 'missing', true)
    first.status = 'confirmed'
    expect(citationOutcome('not_found', 'missing', true).status).toBe('problem')
  })
  it('ignores even a current self-check on a definite problem', () => {
    expect(citationOutcome('not_found', 'current', false)).toEqual({ status: 'problem', blocks: 'not_found',
      mayRecord: false })
  })
})

describe('the gate after self-checks', () => {
  const base = (blocking: DownloadGate['blocking'], unlisted: number): DownloadGate =>
    ({ allowed: blocking.length === 0 && unlisted === 0, blocking, unlisted })
  const plain = [{ key: k('p1', 'plain', '0'), paragraphId: 'p1', text: CITE, start: 0, end: CITE.length }]

  it('lifts a lookup_failed marker with a current self-check and lists it once', () => {
    const key = k('p1', 'a1#s1', '0')
    const out = gateWithSelfChecks({ base: base([{ key, reason: 'lookup_failed' }], 0),
      sides: new Map([[key, 'lookup_failed']]), plain: [], selfStates: new Map([[key, 'current']]), enabled: true })
    expect(out).toEqual({ allowed: true, blocking: [], unlisted: 0, selfChecked: [key] })
  })
  it('keeps the reason the existing gate gave when a self-check has lapsed', () => {
    const key = k('p1', 'a1#s1', '0')
    const out = gateWithSelfChecks({ base: base([{ key, reason: 'missing' }], 0), sides: new Map(),
      plain: [], selfStates: new Map([[key, 'lapsed']]), enabled: true })
    expect(out.allowed).toBe(false)
    expect(out.blocking).toEqual([{ key, reason: 'missing' }])
  })
  it('does not count one plain occurrence twice', () => {
    const out = gateWithSelfChecks({ base: base([], 2), sides: new Map(), plain: [plain[0]!, plain[0]!],
      selfStates: new Map([[plain[0]!.key, 'current']]), enabled: true })
    expect(out).toEqual({ allowed: false, blocking: [], unlisted: 1, selfChecked: [plain[0]!.key] })
  })
  it('opens nothing when a plain citation is a definite problem', () => {
    for (const side of ['not_found', 'details_differ', 'quote_differs', 'passage_not_found', 'passage_changed'] as const) {
      const out = gateWithSelfChecks({ base: base([], 1), sides: new Map([[plain[0]!.key, side]]), plain,
        selfStates: new Map([[plain[0]!.key, 'current']]), enabled: true })
      expect(out.allowed).toBe(false)
      expect(out.unlisted).toBe(1)
      expect(out.selfChecked).toEqual([])
    }
  })
  it('keeps a plain citation blocked when the path is off', () => {
    const out = gateWithSelfChecks({ base: base([], 1), sides: new Map(), plain,
      selfStates: new Map([[plain[0]!.key, 'current']]), enabled: false })
    expect(out).toEqual({ allowed: false, blocking: [], unlisted: 1, selfChecked: [] })
  })
})

describe('recordSelfCheck writes the contract shape and nothing else', () => {
  it('joins the fingerprint, the entry and the time', () => {
    const fp = { key: k('p1', 'plain', '0'), paragraphId: 'p1', citationHash: 'c'.repeat(64),
      paragraphHash: 'a'.repeat(64), propositionHash: 'b'.repeat(64) }
    const out = recordSelfCheck({ ...entry, reference: 'page 14', judgmentText: 'a passage' } as never, fp,
      '2031-03-14T10:00:00.000Z')
    expect(out).toEqual({ ...fp, ...entry, reference: 'page 14', recordedAt: '2031-03-14T10:00:00.000Z' })
    expect(Object.keys(out).sort()).toEqual(['affirmed', 'checkedOn', 'citationHash', 'key', 'paragraphHash',
      'paragraphId', 'propositionHash', 'recordedAt', 'reference', 'where'])
  })
})
