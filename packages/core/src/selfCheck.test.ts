// S2-2: the "I checked this citation myself" rules. Names are made up.
import { describe, expect, it } from 'vitest'
import type { CitationCheck, ConfirmationState, DownloadGate } from './citations'
import { contextText, sha256Hex } from './checks'
import { legacyNormalizeCitation, normalizeCitation } from './citations'
import {
  MAX_SELF_CHECK_REFERENCE, citationOutcome, gateWithSelfChecks, ikSideOf, plainCitationOccurrences, recordSelfCheck,
  sanitizeSelfChecks, selfCheckFingerprint, selfCheckProposition, selfCheckState, validateSelfCheckEntry,
} from './selfCheck'
import type { IkSide, SelfCheckRecord } from './selfCheck'
// Keys are built from parts, as exportGate.test.ts does, so the privacy scan never reads one as a secret.
const k = (...parts: string[]): string => parts.join(':')

const TODAY = '2031-03-14'
// Citations are assembled from parts, so no citation-shaped text is committed to this public repository.
const CITE = ['(2031)', '4', 'SCC', '912'].join(' ')
const CITE2 = ['(2031)', '2', 'SCR', '77'].join(' ')
const PARA = `The tenant was never served. See Quillmere v. Board of Varnal, ${CITE}. The notice is void.`

const entry = { where: 'book', reference: ' page 14, para 9 ', checkedOn: '2031-03-10', affirmed: true }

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

describe('validateSelfCheckEntry', () => {
  it('accepts a full entry and trims the reference', () => {
    expect(validateSelfCheckEntry(entry, TODAY)).toEqual({ ok: true,
      entry: { where: 'book', reference: 'page 14, para 9', checkedOn: '2031-03-10', affirmed: true } })
  })
  it('accepts each source and today itself', () => {
    for (const where of ['book', 'website', 'certified_copy']) {
      expect(validateSelfCheckEntry({ ...entry, where, checkedOn: TODAY }, TODAY).ok).toBe(true)
    }
  })
  it.each([
    [{ ...entry, where: 'memory' }, 'where'],
    [{ ...entry, where: undefined }, 'where'],
    [{ ...entry, reference: '   ' }, 'reference'],
    [{ ...entry, reference: 'x'.repeat(MAX_SELF_CHECK_REFERENCE + 1) }, 'reference'],
    [{ ...entry, reference: 'page 1\npage 2' }, 'reference'],
    [{ ...entry, reference: 42 }, 'reference'],
    [{ ...entry, checkedOn: '2031-02-30' }, 'date'],
    [{ ...entry, checkedOn: '14/03/2031' }, 'date'],
    [{ ...entry, checkedOn: '2031-03-15' }, 'future_date'],
    [{ ...entry, affirmed: false }, 'not_affirmed'],
    [{ ...entry, affirmed: 'true' }, 'not_affirmed'],
  ])('refuses %j with %s', (raw, problem) => {
    expect(validateSelfCheckEntry(raw, TODAY)).toEqual({ ok: false, problem })
  })
  it('keeps exactly 80 characters', () => {
    expect(validateSelfCheckEntry({ ...entry, reference: 'y'.repeat(80) }, TODAY).ok).toBe(true)
  })
  it.each([null, undefined, 'book', [], 7])('refuses a non object %j', (raw) => {
    expect(validateSelfCheckEntry(raw, TODAY).ok).toBe(false)
  })
})

describe('sanitizeSelfChecks', () => {
  it('reads nothing from an old draft', () => {
    expect(sanitizeSelfChecks(undefined)).toEqual([])
    expect(sanitizeSelfChecks(null)).toEqual([])
    expect(sanitizeSelfChecks('x')).toEqual([])
  })
  it('keeps good records and drops damaged ones without throwing', () => {
    const good = record()
    const out = sanitizeSelfChecks([good, { ...good, key: k('p2', 'plain', '0'), where: 'radio' }, { ...good, key: 3 }, null,
      { ...good, key: k('p3', 'plain', '0'), paragraphHash: 'short' }, { ...good, key: k('p4', 'plain', '0'), affirmed: false }])
    expect(out).toEqual([good])
  })
  it('keeps one record per key, the latest', () => {
    const early = record({ reference: 'early', recordedAt: '2031-03-14T09:00:00.000Z' })
    const late = record({ reference: 'late', recordedAt: '2031-03-14T11:00:00.000Z' })
    expect(sanitizeSelfChecks([late, early])).toEqual([late])
    expect(sanitizeSelfChecks([early, late])).toEqual([late])
  })
  it('drops fields it does not know', () => {
    const out = sanitizeSelfChecks([{ ...record(), judgmentText: 'Long passage of a judgment' }])
    expect(out).toEqual([record()])
    expect(JSON.stringify(out)).not.toContain('judgment')
  })
})

describe('plainCitationOccurrences', () => {
  it('finds plain citations with stable keys per paragraph', () => {
    const out = plainCitationOccurrences([{ id: 'p1', text: PARA }, { id: 'p2', text: `Also ${CITE} and ${CITE2}.` }], [])
    expect(out.map((o) => [o.key, o.text])).toEqual([
      ['p1:plain:0', CITE], ['p2:plain:0', CITE], ['p2:plain:1', CITE2],
    ])
    expect(PARA.slice(out[0]?.start, out[0]?.end)).toBe(CITE)
  })
  it('skips citation markers and earlier proceeding references', () => {
    const out = plainCitationOccurrences([{ id: 'p1', text: `See {{cite:a1#s1}} and ${CITE}.` }], [CITE])
    expect(out).toEqual([])
  })
  it('finds nothing in empty or hostile input', () => {
    expect(plainCitationOccurrences([], [])).toEqual([])
    expect(plainCitationOccurrences([{ id: 'p1', text: '' }], [])).toEqual([])
    expect(plainCitationOccurrences([{ id: 'p1', text: '{{cite:' + CITE }], [])).toEqual([])
  })
})

describe('selfCheckProposition and fingerprint', () => {
  it('takes the sentence and removes the citation', () => {
    const start = PARA.indexOf(CITE)
    expect(selfCheckProposition(PARA, start, start + CITE.length)).toBe('See Quillmere v. Board of Varnal.')
  })
  it('keeps legal short forms inside the sentence, so "not" is not dropped', () => {
    const cases: [string, string][] = [
      ['Ld. Counsel', 'It is not the case of Ld. Counsel that notice is required'],
      ["Hon'ble Court", "It is not the order of the Hon'ble Court that notice is required"],
      ['Ld. Sr. Adv.', 'It is not the view of the Ld. Sr. Adv. that notice is required'],
      ['Pvt. Ltd.', 'It is not the case that M/s Quill Pvt. Ltd. gave notice'],
      ['Shri Quill', 'It is not the case of Shri Quill that notice is required'],
      ["'Dr. Quill'", "It is not held in 'Dr. Quill' that notice is required"],
      ['‘Dr. Quill’', 'It is not held in ‘Dr. Quill’ that notice is required'],
      ['"Dr. Quill"', 'It is not held in "Dr. Quill" that notice is required'],
      ["'S. 138'", "It is not a case under 'S. 138' that notice is required"],
      ["O'B. Quill", "It is not the case of O'B. Quill that notice is required"],
      ["'Mr. Quill'", "It is not the case of 'Mr. Quill' that notice is required"],
      ["'Smt. Quill'", "It is not the case of 'Smt. Quill' that notice is required"],
      ["'No. 5'", "It is not a notice under 'No. 5' that is required"],
      ["'Art. 14'", "It is not an order under 'Art. 14' that is required"],
      ["'Govt.'", "It is not the view of 'Govt.' that notice is required"],
      ["'A. K. Quill'", "It is not the case of 'A. K. Quill' that notice is required"],
    ]
    for (const [label, sentence] of cases) {
      const text = `${sentence} ${CITE}.`
      const start = text.indexOf(CITE)
      expect({ label, proposition: selfCheckProposition(text, start, start + CITE.length) })
        .toEqual({ label, proposition: sentence + '.' })
    }
  })
  it('keeps m/s, u/s and r/w whole, so "not" is not dropped', () => {
    for (const label of ['M/s. Quill', 'u/s. 138', 'r/w s. 12']) {
      const sentence = `It is not the case of ${label} that notice is required`
      const text = `${sentence} {{cite:a#b}}.`
      const start = text.indexOf('{{cite:a#b}}')
      expect(selfCheckProposition(text, start, start + '{{cite:a#b}}'.length)).toBe(sentence + '.')
    }
  })
  it("ends a sentence at a possessive, and keeps whole-word s. for a section", () => {
    // Decision (bug 28): a bare lower-case 's' after an apostrophe is a possessive, not the short form "s.".
    const marker = '{{cite:a#b}}'
    const second = `The land is not the plaintiff's. The claim stands ${marker}.`
    const atSecond = second.indexOf(marker)
    expect(selfCheckProposition(second, atSecond, atSecond + marker.length)).toBe('The claim stands.')
    const first = `The land is not the plaintiff's ${marker}. The claim stands.`
    const atFirst = first.indexOf(marker)
    expect(selfCheckProposition(first, atFirst, atFirst + marker.length)).toBe("The land is not the plaintiff's.")
    const section = `It is not a case under s. 138 that notice is required ${marker}.`
    const atSection = section.indexOf(marker)
    expect(selfCheckProposition(section, atSection, atSection + marker.length))
      .toBe('It is not a case under s. 138 that notice is required.')
  })
  it('still ends a sentence at an ordinary word, even a short one', () => {
    const text = `There was no reply at all. The claim stands ${CITE}.`
    const start = text.indexOf(CITE)
    expect(selfCheckProposition(text, start, start + CITE.length)).toBe('The claim stands.')
  })
  it('hashes the unnumbered paragraph, the proposition and the normalised citation', async () => {
    const start = PARA.indexOf(CITE)
    const fp = await selfCheckFingerprint({ key: k('p1', 'plain', '0'), paragraphId: 'p1', citation: CITE, start, end: start + CITE.length }, PARA)
    expect(fp).toEqual({ key: k('p1', 'plain', '0'), paragraphId: 'p1',
      citationHash: await sha256Hex(normalizeCitation(CITE)),
      paragraphHash: await sha256Hex(contextText(PARA)),
      propositionHash: await sha256Hex(selfCheckProposition(PARA, start, start + CITE.length)) })
  })
  it('a change of spacing alone does not change the hashes, a change of words does', async () => {
    const start = PARA.indexOf(CITE)
    const o = { key: k('p1', 'plain', '0'), paragraphId: 'p1', citation: CITE, start, end: start + CITE.length }
    const a = await selfCheckFingerprint(o, PARA)
    const b = await selfCheckFingerprint({ ...o, start: start + 1, end: start + 1 + CITE.length }, PARA.replace('The tenant', 'The  tenant'))
    expect(b.paragraphHash).toBe(a.paragraphHash)
    const c = await selfCheckFingerprint(o, PARA.replace('void', 'valid'))
    expect(c.paragraphHash).not.toBe(a.paragraphHash)
  })
})

describe('selfCheckState', () => {
  const fp = { key: k('p1', 'plain', '0'), paragraphId: 'p1', citationHash: 'c'.repeat(64), paragraphHash: 'a'.repeat(64),
    propositionHash: 'b'.repeat(64) }
  it('missing, current and lapsed on every field', () => {
    expect(selfCheckState(undefined, fp)).toBe('missing')
    expect(selfCheckState(record(), fp)).toBe('current')
    for (const field of ['key', 'paragraphId', 'citationHash', 'paragraphHash'] as const) {
      expect(selfCheckState(record(), { ...fp, [field]: 'other' })).toBe('lapsed')
    }
    // Only the rule that cuts sentences can change this one alone.
    expect(selfCheckState(record(), { ...fp, propositionHash: 'other' })).toBe('current')
  })
  it('age alone never lapses it', () => {
    expect(selfCheckState(record({ recordedAt: '2001-01-01T00:00:00.000Z', checkedOn: '2001-01-01' }), fp)).toBe('current')
  })
})

describe('ikSideOf', () => {
  it.each<[CitationCheck | undefined, ConfirmationState | undefined, IkSide]>([
    [undefined, undefined, 'none'],
    [check({ identity: 'not_checked' }), 'missing', 'none'],
    [check({ identity: 'lookup_failed' }), 'missing', 'lookup_failed'],
    [check({ passageStatus: 'lookup_failed' }), 'missing', 'lookup_failed'],
    [check(), 'missing', 'found_unconfirmed'],
    [check(), 'current', 'confirmed_current'],
    [check(), 'lapsed', 'confirmed_lapsed'],
    [check({ identity: 'not_found' }), 'current', 'not_found'],
    [check({ identity: 'details_differ' }), 'missing', 'details_differ'],
    [check({ quotation: 'differs' }), 'missing', 'quote_differs'],
    [check({ passageStatus: 'not_found' }), 'missing', 'passage_not_found'],
    [check({ passageStatus: 'changed' }), 'current', 'passage_changed'],
  ])('%#', (c, s, side) => {
    expect(ikSideOf(c, s)).toBe(side)
  })
})

describe('citationOutcome: every row of the rule table', () => {
  const rows: [IkSide, ConfirmationState, string, string | null, boolean][] = [
    ['none', 'missing', 'unchecked', 'missing', true],
    ['none', 'lapsed', 'lapsed', 'lapsed', true],
    ['none', 'current', 'self_checked', null, true],
    ['lookup_failed', 'missing', 'lookup_failed', 'lookup_failed', true],
    ['lookup_failed', 'lapsed', 'lapsed', 'lapsed', true],
    ['lookup_failed', 'current', 'self_checked', null, true],
    ['found_unconfirmed', 'missing', 'unchecked', 'missing', true],
    ['found_unconfirmed', 'lapsed', 'lapsed', 'lapsed', true],
    ['found_unconfirmed', 'current', 'self_checked', null, true],
    ['confirmed_current', 'missing', 'confirmed', null, false],
    ['confirmed_current', 'current', 'confirmed', null, false],
    ['confirmed_current', 'lapsed', 'confirmed', null, false],
    ['confirmed_lapsed', 'missing', 'lapsed', 'lapsed', true],
    ['confirmed_lapsed', 'lapsed', 'lapsed', 'lapsed', true],
    ['confirmed_lapsed', 'current', 'self_checked', null, true],
    ['not_found', 'current', 'problem', 'not_found', false],
    ['not_found', 'missing', 'problem', 'not_found', false],
    ['details_differ', 'current', 'problem', 'not_found', false],
    ['quote_differs', 'current', 'problem', 'not_found', false],
    ['passage_not_found', 'current', 'problem', 'not_found', false],
    ['passage_changed', 'current', 'problem', 'lapsed', false],
  ]
  it.each(rows)('%s x %s -> %s', (ik, self, status, blocks, mayRecord) => {
    expect(citationOutcome(ik, self, true)).toEqual({ status, blocks, mayRecord })
  })
  it('with the path off a current self-check counts for nothing and nothing may be recorded', () => {
    expect(citationOutcome('none', 'current', false)).toEqual({ status: 'unchecked', blocks: 'missing', mayRecord: false })
    expect(citationOutcome('lookup_failed', 'current', false)).toEqual({ status: 'lookup_failed', blocks: 'lookup_failed', mayRecord: false })
    expect(citationOutcome('confirmed_current', 'missing', false)).toEqual({ status: 'confirmed', blocks: null, mayRecord: false })
  })
})

describe('gateWithSelfChecks', () => {
  const base = (blocking: DownloadGate['blocking'], unlisted: number): DownloadGate =>
    ({ allowed: blocking.length === 0 && unlisted === 0, blocking, unlisted })
  const plain = [{ key: k('p1', 'plain', '0'), paragraphId: 'p1', text: CITE, start: 0, end: CITE.length }]

  it('a current self-check on a plain citation opens the gate and is listed as self checked', () => {
    const out = gateWithSelfChecks({ base: base([], 1), sides: new Map(), plain, selfStates: new Map([['p1:plain:0', 'current']]), enabled: true })
    expect(out).toEqual({ allowed: true, blocking: [], unlisted: 0, selfChecked: ['p1:plain:0'] })
  })
  it('a lapsed or missing self-check leaves the plain citation blocking', () => {
    for (const s of ['lapsed', 'missing'] as const) {
      const out = gateWithSelfChecks({ base: base([], 1), sides: new Map(), plain, selfStates: new Map([['p1:plain:0', s]]), enabled: true })
      expect(out).toEqual({ allowed: false, blocking: [], unlisted: 1, selfChecked: [] })
    }
  })
  it('the path off changes nothing at all', () => {
    const b = base([{ key: k('k'), reason: 'lookup_failed' }], 1)
    const out = gateWithSelfChecks({ base: b, sides: new Map([['k', 'lookup_failed']]), plain,
      selfStates: new Map([['p1:plain:0', 'current'], ['k', 'current']]), enabled: false })
    expect(out).toEqual({ ...b, selfChecked: [] })
  })
  it('a marker whose lookup failed opens with a current self-check', () => {
    const out = gateWithSelfChecks({ base: base([{ key: k('k'), reason: 'lookup_failed' }], 0), sides: new Map([['k', 'lookup_failed']]),
      plain: [], selfStates: new Map([['k', 'current']]), enabled: true })
    expect(out).toEqual({ allowed: true, blocking: [], unlisted: 0, selfChecked: ['k'] })
  })
  it.each<IkSide>(['not_found', 'details_differ', 'quote_differs', 'passage_not_found', 'passage_changed'])(
    'a definite problem (%s) is never opened by a self-check', (side) => {
      const b = base([{ key: k('k'), reason: 'not_found' }], 0)
      const out = gateWithSelfChecks({ base: b, sides: new Map([['k', side]]), plain: [], selfStates: new Map([['k', 'current']]), enabled: true })
      expect(out.allowed).toBe(false)
      expect(out.blocking).toEqual([{ key: k('k'), reason: 'not_found' }])
      expect(out.selfChecked).toEqual([])
    })
  it('a plain citation of an authority Indian Kanoon did not find stays blocked', () => {
    const out = gateWithSelfChecks({ base: base([], 1), sides: new Map([['p1:plain:0', 'not_found']]), plain,
      selfStates: new Map([['p1:plain:0', 'current']]), enabled: true })
    expect(out.allowed).toBe(false)
    expect(out.unlisted).toBe(1)
  })
  it('citations outside paragraphs still block: unlisted never drops below what self-checks cover', () => {
    const out = gateWithSelfChecks({ base: base([], 3), sides: new Map(), plain, selfStates: new Map([['p1:plain:0', 'current']]), enabled: true })
    expect(out).toEqual({ allowed: false, blocking: [], unlisted: 2, selfChecked: ['p1:plain:0'] })
  })
  it('never goes below zero when the caller passes more plain occurrences than were counted', () => {
    const two = [...plain, { ...plain[0]!, key: k('p2', 'plain', '0'), paragraphId: 'p2' }]
    const out = gateWithSelfChecks({ base: base([], 1), sides: new Map(), plain: two,
      selfStates: new Map([['p1:plain:0', 'current'], ['p2:plain:0', 'current']]), enabled: true })
    expect(out.unlisted).toBe(0)
  })
  it('an empty base with no occurrences stays exactly as it was', () => {
    const out = gateWithSelfChecks({ base: base([], 0), sides: new Map(), plain: [], selfStates: new Map(), enabled: true })
    expect(out).toEqual({ allowed: true, blocking: [], unlisted: 0, selfChecked: [] })
  })
  it('a self-check on a key the gate does not know opens nothing', () => {
    const out = gateWithSelfChecks({ base: base([{ key: k('k'), reason: 'missing' }], 0), sides: new Map(), plain: [],
      selfStates: new Map([['other', 'current']]), enabled: true })
    expect(out.allowed).toBe(false)
  })
})

describe('recordSelfCheck', () => {
  it('joins the entry, the fingerprint and the time, nothing else', () => {
    const fp = { key: k('p1', 'plain', '0'), paragraphId: 'p1', citationHash: 'c'.repeat(64), paragraphHash: 'a'.repeat(64),
      propositionHash: 'b'.repeat(64) }
    const e = { where: 'website' as const, reference: 'para 9', checkedOn: '2031-03-10', affirmed: true as const }
    expect(recordSelfCheck(e, fp, '2031-03-14T10:00:00.000Z')).toEqual({ ...fp, ...e, recordedAt: '2031-03-14T10:00:00.000Z' })
  })
})

// Decision (review Opus #5): normalizeCitation now rewrites a lower-case LiveLaw and a spaced or lower-case neutral
// citation, so a self-check saved under the older spelling rule must still read as current.
describe('self-checks saved before the citation spelling rule changed', () => {
  const NEUTRAL = ['2031', ' : ', 'ahc-lko', ' : ', '1234'].join('')
  const LIVE = ['2032', 'livelaw', '(SC)', '88'].join(' ')
  const hindi = (cite: string): string => `याचिकाकर्ता 😀 का तर्क है — ${cite}. आदेश अवैध है।`
  const fingerprintOf = async (cite: string, para: string) => {
    const start = para.indexOf(cite)
    return selfCheckFingerprint({ key: k('p1', 'plain', '0'), paragraphId: 'p1', citation: cite, start, end: start + cite.length }, para)
  }
  const savedUnderOldRule = async (cite: string, para: string): Promise<SelfCheckRecord> => {
    const now = await fingerprintOf(cite, para)
    return record({ key: now.key, paragraphHash: now.paragraphHash, propositionHash: now.propositionHash,
      citationHash: await sha256Hex(legacyNormalizeCitation(cite)) })
  }
  it('keeps the older rule exactly: no LiveLaw or neutral rewriting', () => {
    expect(legacyNormalizeCitation(NEUTRAL)).toBe(NEUTRAL)
    expect(legacyNormalizeCitation(LIVE)).toBe(LIVE)
    expect(normalizeCitation(LIVE)).not.toBe(LIVE)
    expect(legacyNormalizeCitation(CITE)).toBe(normalizeCitation(CITE))
    expect(legacyNormalizeCitation(null as unknown as string)).toBe('')
  })
  it('reads an old record as current for each rewritten form, in English, Hindi and emoji text', async () => {
    for (const cite of [NEUTRAL, LIVE]) {
      for (const para of [`See ${cite}. Void.`, hindi(cite)]) {
        const fp = await fingerprintOf(cite, para)
        expect(fp.citationHash).not.toBe(await sha256Hex(legacyNormalizeCitation(cite)))
        expect(selfCheckState(await savedUnderOldRule(cite, para), fp)).toBe('current')
      }
    }
  })
  it('still lapses when the citation, the paragraph or the key really changed', async () => {
    const para = hindi(NEUTRAL)
    const old = await savedUnderOldRule(NEUTRAL, para)
    const other = ['2031', ' : ', 'ahc-lko', ' : ', '1235'].join('')
    expect(selfCheckState(old, await fingerprintOf(other, hindi(other)))).toBe('lapsed')
    expect(selfCheckState(old, await fingerprintOf(NEUTRAL, para.replace('अवैध', 'वैध')))).toBe('lapsed')
    expect(selfCheckState({ ...old, key: k('p9', 'plain', '0') }, await fingerprintOf(NEUTRAL, para))).toBe('lapsed')
    expect(selfCheckState({ ...old, citationHash: 'f'.repeat(64) }, await fingerprintOf(NEUTRAL, para))).toBe('lapsed')
    // A damaged record with no hash at all never matches the absent older hash of a citation that did not change.
    const plainNow = await fingerprintOf(CITE, PARA)
    expect(plainNow.legacyCitationHash).toBeUndefined()
    expect(selfCheckState({ ...record(), citationHash: undefined as unknown as string, key: plainNow.key,
      paragraphHash: plainNow.paragraphHash, propositionHash: plainNow.propositionHash }, plainNow)).toBe('lapsed')
  })
  it('records new self-checks under the new rule only', async () => {
    const para = `See ${NEUTRAL}. Void.`
    const fp = await fingerprintOf(NEUTRAL, para)
    const saved = recordSelfCheck({ where: 'book', reference: 'p 1', checkedOn: '2031-03-10', affirmed: true }, fp, '2031-03-14T10:00:00.000Z')
    expect(saved.citationHash).toBe(await sha256Hex(normalizeCitation(NEUTRAL)))
    expect('legacyCitationHash' in saved).toBe(false)
  })
})

describe('selfCheckProposition bug 28 third-round review cases', () => {
  const M = '{{cite:abc#p1}}'
  const self = (text: string): string => {
    const at = text.indexOf(M)
    return selfCheckProposition(text, at, at + M.length)
  }
  it.each([
    ['It is not held under s. 138 that notice is required', 'It is not held under s. 138 that notice is required.'],
    ['It is not the case under O. 7 r. 11 that notice is required',
      'It is not the case under O. 7 r. 11 that notice is required.'],
    ['It was not held at p. 12 that notice was served', 'It was not held at p. 12 that notice was served.'],
    ['It is not the case that respondent no. A-1 gave notice',
      'It is not the case that respondent no. A-1 gave notice.'],
    ['It was not held by the Del. High Court that notice is required',
      'It was not held by the Del. High Court that notice is required.'],
    ['It was not held by the All. High Court that notice is required',
      'It was not held by the All. High Court that notice is required.'],
    ['It was not held by the Raj. H.C. that notice is required',
      'It was not held by the Raj. H.C. that notice is required.'],
    ['It was not held in (1990) 2 Mad. L.J. 45 that notice was required',
      'It was not held in (1990) 2 Mad. L.J. 45 that notice was required.'],
    ['It was not held in (1990) 2 Bom. L.R. 9 that notice was required',
      'It was not held in (1990) 2 Bom. L.R. 9 that notice was required.'],
    ['It was not held by the dist. judge that notice is required',
      'It was not held by the dist. judge that notice is required.'],
    ['IT IS NOT HELD BY THE DIST. JUDGE THAT NOTICE IS REQUIRED',
      'IT IS NOT HELD BY THE DIST. JUDGE THAT NOTICE IS REQUIRED.'],
    ['It was not held in 1990 ALL. 45 that notice is required',
      'It was not held in 1990 ALL. 45 that notice is required.'],
    ['It was held in Sup. Ct. that notice was not served',
      'It was held in Sup. Ct. that notice was not served.'],
    ['It was not held (see the order.) that notice is required',
      'It was not held (see the order.) that notice is required.'],
    [`He did not hold that 'notice is required. Costs follow'`, `He did not hold that 'notice is required. Costs follow'.`],
    ['The goods were not sold etc. 5 bags were short', 'The goods were not sold etc. 5 bags were short.'],
  ])('keeps %s whole', (sentence, expected) => {
    expect(self(`Earlier words. ${sentence} ${M}. Next.`)).toBe(expected)
  })

  it('keeps the quoted danda sentence whole', () => {
    expect(self(`अदालत ने "नोटिस ज़रूरी है।" नहीं माना ${M}।`))
      .toBe('अदालत ने "नोटिस ज़रूरी है।" नहीं माना।')
  })

  it('keeps the sentence whole after a straight single-closing quote before a capital', () => {
    // Decision (bug 28 round 4 HIGH 3): a capital after a closing quote does not cut by itself; main P kept this
    // whole. The round 3 expectation of a cut here is superseded.
    expect(self(`He said 'notice was not given.' The claim stands ${M}. Costs follow.`))
      .toBe(`He said 'notice was not given.' The claim stands.`)
  })

  it('ends a Hindi sentence at a full stop after a verb and keeps two-letter initials', () => {
    expect(self(`नोटिस ज़रूरी नहीं है. अदालत ने माना ${M}।`)).toBe('अदालत ने माना।')
    expect(self(`यह नहीं कहा गया कि एस. के. क्विल ने नोटिस दिया ${M}।`))
      .toBe('यह नहीं कहा गया कि एस. के. क्विल ने नोटिस दिया।')
  })

  it('ignores an inch mark and an unclosed quote', () => {
    expect(self(`The pipe was 5" wide. Notice was not given. The claim stands ${M}. Costs follow.`))
      .toBe('The claim stands.')
  })
})
