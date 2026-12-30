// Expects exports identityFromMeta, overallStatus, citeOccurrences, propositionFor, sha256Hex, contextText, confirmationState, downloadGate from './checks'.
import { describe, expect, it } from 'vitest'
import type * as S from './signatures'
import type { CitationCheck, CitationConfirmation, CiteOccurrence, ConfirmationFingerprint, ConfirmationState } from './citations'
import type { Paragraph } from './matter'

const modulePath = './checks'
const { identityFromMeta, overallStatus, citeOccurrences, propositionFor, sha256Hex, contextText, confirmationState, downloadGate } =
  (await import(/* @vite-ignore */ modulePath)) as {
    identityFromMeta: S.IdentityFromMetaFn; overallStatus: S.OverallStatusFn; citeOccurrences: S.CiteOccurrencesFn
    propositionFor: S.PropositionForFn; sha256Hex: S.Sha256HexFn; contextText: S.ContextTextFn
    confirmationState: S.ConfirmationStateFn; downloadGate: S.DownloadGateFn
  }

const NOW = '2030-01-15T12:00:00Z'
const claimed = { title: 'Zorvan Quillfeather v. State', citation: '2031 ZZ 101', court: 'Example High Court', date: '2029-05-02' }
const meta = { docId: '12345', title: claimed.title, court: claimed.court, date: claimed.date, citations: ['2031 ZZ 101', '2031 YY 7'] }
const occ = (over: Partial<CiteOccurrence> = {}): CiteOccurrence =>
  ({ key: 'p1:a1#s1:0', paragraphId: 'p1', authorityId: 'a1', passageId: 's1', start: 0, end: 15, ...over })
const check = (over: Partial<CitationCheck> = {}): CitationCheck => ({
  identity: 'found', quotation: 'not_applicable', support: 'supported', laterTreatment: 'not_checked',
  occurrence: occ(), proposition: 'A writ lies.', differingFields: [], firstDifferenceAt: null, supportReason: null,
  supportOutcome: 'supports', passageStatus: 'available', ...over })
const fp: ConfirmationFingerprint = { key: 'p1:a1#s1:0', passageId: 's1', paragraphId: 'p1', authorityId: 'a1', ikDocId: '12345',
  paragraphHash: 'a'.repeat(64), propositionHash: 'b'.repeat(64), passageHash: 'c'.repeat(64) }
const conf: CitationConfirmation = { ...fp, confirmedAt: '2001-01-01T00:00:00Z' }

describe('identityFromMeta', () => {
  it('is found when every claimed detail matches', () => {
    expect(identityFromMeta(claimed, { kind: 'found', meta }, NOW)).toEqual({ identity: 'found', differingFields: [] })
  })
  it('is details_differ and names the differing fields', () => {
    const r = identityFromMeta(claimed, { kind: 'found', meta: { ...meta, court: 'Other Court', date: '2029-05-03' } }, NOW)
    expect(r.identity).toBe('details_differ')
    expect([...r.differingFields].sort()).toEqual(['court', 'date'])
  })
  it('flags a differing judgment title even when the citation matches', () => {
    const r = identityFromMeta({ ...claimed, title: 'Wrong Name v. State' }, { kind: 'found', meta }, NOW)
    expect(r).toEqual({ identity: 'details_differ', differingFields: ['title'] })
  })
  it('flags a citation not among the document citations', () => {
    const r = identityFromMeta({ ...claimed, citation: '2031 ZZ 999' }, { kind: 'found', meta }, NOW)
    expect(r).toEqual({ identity: 'details_differ', differingFields: ['citation'] })
  })
  it('never treats an empty citation as a difference: it is a detail not known yet', () => {
    for (const empty of ['', '   ', '\t']) {
      expect(identityFromMeta({ ...claimed, citation: empty }, { kind: 'found', meta }, NOW))
        .toEqual({ identity: 'found', differingFields: [] })
    }
    // A judgment whose lookup carries no citation still matches a request that has none.
    expect(identityFromMeta({ ...claimed, citation: '' },
      { kind: 'found', meta: { ...meta, citations: [] } }, NOW))
      .toEqual({ identity: 'found', differingFields: [] })
  })
  it('still reports a typed citation that really differs beside an empty one', () => {
    const r = identityFromMeta({ ...claimed, citation: '2031 ZZ 999' },
      { kind: 'found', meta: { ...meta, citations: ['', '2031 ZZ 101'] } }, NOW)
    expect(r).toEqual({ identity: 'details_differ', differingFields: ['citation'] })
  })
  it('is not_found only when the service says so', () => {
    expect(identityFromMeta(claimed, { kind: 'not_found' }, NOW)).toEqual({ identity: 'not_found', differingFields: [] })
  })
  it('turns a service error into lookup_failed, never not_found', () => {
    expect(identityFromMeta(claimed, { kind: 'failed' }, NOW)).toEqual({ identity: 'lookup_failed', differingFields: [] })
  })
  it('gives the typed and found values of every differing detail', async () => {
    const { differingDetailValues } = await import(/* @vite-ignore */ './checks') as typeof import('./checks')
    const out = differingDetailValues(claimed,
      { ...meta, court: 'Other Court', citations: ['2031 ZZ 101', '2031 YY 7'] }, ['citation', 'court'])
    expect(out).toEqual([
      { field: 'citation', typed: '2031 ZZ 101', found: '2031 ZZ 101; 2031 YY 7' },
      { field: 'court', typed: 'Example High Court', found: 'Other Court' },
    ])
  })
})

describe('overallStatus', () => {
  it('is found when all checks pass, and later treatment stays not_checked', () => {
    const c = check()
    expect(overallStatus(c)).toBe('found')
    expect(c.laterTreatment).toBe('not_checked')
  })
  it('puts lookup_failed from identity, passage or support above everything', () => {
    const worst = { support: 'unsupported', supportOutcome: 'does_not_support', quotation: 'differs' } as const
    expect(overallStatus(check({ ...worst, identity: 'lookup_failed' }))).toBe('lookup_failed')
    expect(overallStatus(check({ ...worst, identity: 'not_found', passageStatus: 'lookup_failed' }))).toBe('lookup_failed')
    expect(overallStatus(check({ identity: 'not_found', supportOutcome: 'lookup_failed', support: 'not_checked' }))).toBe('lookup_failed')
  })
  it('never calls a citation found before its look-up has run', () => {
    expect(overallStatus(check({ identity: 'not_checked', support: 'not_checked', quotation: 'not_checked' }))).toBe('not_checked')
    const gate = downloadGate([check({ identity: 'not_checked' })], new Map([[occ().key, 'current']]), 0, [occ()])
    expect(gate).toMatchObject({ allowed: false, blocking: [{ key: occ().key, reason: 'missing' }] })
  })
  it('puts not_found above unsupported and differing details', () => {
    expect(overallStatus(check({ identity: 'not_found', support: 'unsupported', quotation: 'differs' }))).toBe('not_found')
  })
  it('puts unsupported above differing details', () => {
    expect(overallStatus(check({ identity: 'details_differ', support: 'unsupported' }))).toBe('found_passage_unsupported')
  })
  it('never reads a partly supporting passage as plain found, and puts it above differing details', () => {
    expect(overallStatus(check({ support: 'unclear', supportOutcome: 'unclear' }))).toBe('found_passage_unclear')
    expect(overallStatus(check({ support: 'not_checked', supportOutcome: 'unclear' }))).toBe('found_passage_unclear')
    expect(overallStatus(check({ identity: 'details_differ', support: 'unclear', supportOutcome: 'unclear' })))
      .toBe('found_passage_unclear')
  })
  it('reports differing identity or a differing quotation as found_details_differ', () => {
    expect(overallStatus(check({ identity: 'details_differ', differingFields: ['date'] }))).toBe('found_details_differ')
    expect(overallStatus(check({ quotation: 'differs', firstDifferenceAt: 4 }))).toBe('found_details_differ')
  })
  it('never reports found when the passage could not be read this session', () => {
    expect(overallStatus(check({ passageStatus: 'lookup_failed', quotation: 'not_checked', support: 'not_checked' })))
      .toBe('lookup_failed')
  })
  it('never reports found when the confirmed passage has changed', () => {
    expect(overallStatus(check({ passageStatus: 'changed' }))).toBe('found_details_differ')
  })
})

describe('citeOccurrences', () => {
  const m = '{{cite:a1#s1}}'
  const paras: Paragraph[] = [
    { id: 'p1', text: `First ${m}. Again ${m}.`, factIds: [], basis: null },
    { id: 'p2', text: `Only {{cite:a2#s9}} here, see {{para:p1}}.`, factIds: [], basis: null },
    { id: 'p3', text: 'No citation.', factIds: [], basis: null },
  ]
  it('keys occurrences zero-based per paragraph', () => {
    expect(citeOccurrences(paras).map((o) => o.key)).toEqual(['p1:a1#s1:0', 'p1:a1#s1:1', 'p2:a2#s9:0'])
  })
  it('gives ids and offsets of each marker in the paragraph text', () => {
    const out = citeOccurrences(paras)
    for (const o of out) {
      const text = paras.find((p) => p.id === o.paragraphId)!.text
      expect(text.slice(o.start, o.end)).toBe(`{{cite:${o.authorityId}#${o.passageId}}}`)
    }
    expect(out[2]).toMatchObject({ paragraphId: 'p2', authorityId: 'a2', passageId: 's9' })
  })
})

describe('propositionFor', () => {
  it('returns the sentence holding the marker with markers removed and references kept by id', () => {
    const text = 'The delay is explained. A writ lies under {{para:f2}} where no remedy exists {{cite:a1#s1}}. Costs follow.'
    const p = propositionFor(text, text.indexOf('{{cite:'))
    expect(p).toContain('A writ lies under {{para:f2}} where no remedy exists')
    expect(p).not.toContain('{{cite:')
    expect(p).not.toContain('delay')
    expect(p).not.toContain('Costs')
  })

  it('takes the sentence before a marker that stands after the full stop', () => {
    const text = ['The court called the order "final".', ' {{cite:a1#s1}}', ' Costs are awarded.'].join('')
    expect(propositionFor(text, text.indexOf('{{cite:'))).toBe('The court called the order "final".')
  })

  it.each([
    ['As held in Rovan v. Selk, notice is needed', 'The order is void.'],
    ['Dr. Zorvan Quillfeather served under Order No. 12 of the Board', 'It was never challenged.'],
    ['Zorvan & Ors. were heard by K. R. Selk and Rs. 4.50 was paid', 'Costs follow.'],
    ['The rule applies, i.e. notice must be given', 'It was not.'],
  ])('keeps a short form inside the sentence: %s', (sentence, next) => {
    const after = `Earlier words. ${sentence}. {{cite:a1#s1}} ${next}`
    expect(propositionFor(after, after.indexOf('{{cite:'))).toBe(`${sentence}.`)
    const before = `Earlier words. ${sentence} {{cite:a1#s1}}. ${next}`
    expect(propositionFor(before, before.indexOf('{{cite:')).replace(/\s+/g, ' ').replace(' .', '.')).toBe(`${sentence}.`)
  })

  it('takes the sentence after a marker that stands at the start of a paragraph', () => {
    const text = ['{{cite:a1#s1}} ', 'Costs are awarded.'].join('')
    expect(propositionFor(text, 0)).toBe('Costs are awarded.')
  })
})

describe('hashing', () => {
  it('sha256Hex gives lowercase hex SHA-256', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
  it('contextText applies NFC, trims and collapses whitespace, keeping reference ids', () => {
    expect(contextText('  Ze\u0301ro\n\n  see {{para:f1}}\t now ')).toBe('Z\u00e9ro see {{para:f1}} now')
  })
  it('the same paragraph hashes the same; pointing a reference elsewhere changes the hash', async () => {
    const h = async (t: string) => sha256Hex(contextText(t))
    expect(await h('As in {{para:f1}},  the order.')).toBe(await h(' As in {{para:f1}}, the order.\n'))
    expect(await h('As in {{para:f1}}, the order.')).not.toBe(await h('As in {{para:f2}}, the order.'))
  })
})

describe('confirmationState', () => {
  it('is missing without a confirmation', () => {
    expect(confirmationState(undefined, fp)).toBe('missing')
  })
  it('is current when everything matches, however old the confirmation', () => {
    expect(confirmationState(conf, fp)).toBe('current')
  })
  it('lapses when any hash changes', () => {
    for (const k of ['paragraphHash', 'propositionHash', 'passageHash'] as const)
      expect(confirmationState(conf, { ...fp, [k]: 'd'.repeat(64) })).toBe('lapsed')
  })
  it('lapses when ikDocId or another id changes', () => {
    expect(confirmationState(conf, { ...fp, ikDocId: '54321' })).toBe('lapsed')
    expect(confirmationState(conf, { ...fp, paragraphId: 'p9', key: 'p9:a1#s1:0' })).toBe('lapsed')
    expect(confirmationState(conf, { ...fp, passageId: 's2', key: 'p1:a1#s2:0' })).toBe('lapsed')
  })
})

describe('downloadGate', () => {
  const o1 = occ(), o2 = occ({ key: 'p2:a1#s1:0', paragraphId: 'p2' })
  const states = (s1: ConfirmationState, s2: ConfirmationState) => new Map([[o1.key, s1], [o2.key, s2]])
  it('allows download when every occurrence is current and found', () => {
    expect(downloadGate([check({ occurrence: o1 }), check({ occurrence: o2 })], states('current', 'current'), 0, [o1, o2]))
      .toEqual({ allowed: true, blocking: [], unlisted: 0 })
  })
  it('blocks an occurrence that has no check and no confirmation yet', () => {
    const g = downloadGate([check({ occurrence: o1 })], new Map([[o1.key, 'current']]), 0, [o1, o2])
    expect(g.allowed).toBe(false)
    expect(g.blocking).toContainEqual({ key: o2.key, reason: 'missing' })
  })
  it('never lets an empty checks list bypass the gate', () => {
    const g = downloadGate([], new Map(), 0, [o1])
    expect(g.allowed).toBe(false)
    expect(g.blocking.map((b) => b.key)).toEqual([o1.key])
  })
  it('blocks a lapsed confirmation', () => {
    const g = downloadGate([check({ occurrence: o1 }), check({ occurrence: o2 })], states('current', 'lapsed'), 0, [o1, o2])
    expect(g).toEqual({ allowed: false, blocking: [{ key: o2.key, reason: 'lapsed' }], unlisted: 0 })
  })
  it('blocks not_found and lookup_failed citations even when confirmed', () => {
    const g = downloadGate([check({ occurrence: o1, identity: 'not_found' }), check({ occurrence: o2, identity: 'lookup_failed' })],
      states('current', 'current'), 0, [o1, o2])
    expect(g.allowed).toBe(false)
    expect(g.blocking).toContainEqual({ key: o1.key, reason: 'not_found' })
    expect(g.blocking).toContainEqual({ key: o2.key, reason: 'lookup_failed' })
  })
  it('treats support as advisory', () => {
    const g = downloadGate([check({ occurrence: o1, support: 'unsupported', supportOutcome: 'does_not_support' })],
      new Map([[o1.key, 'current']]), 0, [o1])
    expect(g.allowed).toBe(true)
  })
  it('blocks while unlisted citations remain', () => {
    expect(downloadGate([check({ occurrence: o1 })], new Map([[o1.key, 'current']]), 2, [o1]))
      .toMatchObject({ allowed: false, unlisted: 2 })
  })
  it('blocks a confirmed occurrence whose passage has changed, whatever the stored state says', () => {
    const g = downloadGate([check({ occurrence: o1, passageStatus: 'changed' })], states('current', 'current'), 0, [o1])
    expect(g).toEqual({ allowed: false, blocking: [{ key: o1.key, reason: 'lapsed' }], unlisted: 0 })
  })
  it('blocks a confirmed occurrence whose passage could not be read this session', () => {
    const g = downloadGate([check({ occurrence: o1, passageStatus: 'lookup_failed', quotation: 'not_checked', support: 'not_checked' })],
      states('current', 'current'), 0, [o1])
    expect(g.blocking).toEqual([{ key: o1.key, reason: 'lookup_failed' }])
  })
  it('counts a listed citation left in plain text, passed in as the unlisted count', () => {
    // stripUnlisted reports such a citation in `unmarked` and its total in `blocking`; that total is this argument.
    expect(downloadGate([check({ occurrence: o1 })], states('current', 'current'), 1, [o1]))
      .toMatchObject({ allowed: false, unlisted: 1 })
  })
})

// ---- Second round: a passage that cannot be found is not_found, never found. ----

describe('a row still waiting for the judgment check keeps a defect of its passage', () => {
  it('reports a gone passage as not_found before the identity has been checked', () => {
    expect(overallStatus(check({ identity: 'not_checked', passageStatus: 'not_found', quotation: 'not_checked', support: 'not_checked' })))
      .toBe('not_found')
  })
  it('reports a changed passage and a differing quotation before the identity has been checked', () => {
    expect(overallStatus(check({ identity: 'not_checked', passageStatus: 'changed', quotation: 'not_checked', support: 'not_checked' })))
      .toBe('found_details_differ')
    expect(overallStatus(check({ identity: 'not_checked', passageStatus: 'available', quotation: 'differs', firstDifferenceAt: 2, support: 'not_checked' })))
      .toBe('found_details_differ')
  })
  it('still waits for the judgment check when the passage itself is sound', () => {
    expect(overallStatus(check({ identity: 'not_checked', passageStatus: 'available', quotation: 'not_checked', support: 'not_checked' })))
      .toBe('not_checked')
    expect(overallStatus(check({ identity: 'not_checked', passageStatus: 'available', quotation: 'exact', support: 'not_checked' })))
      .toBe('not_checked')
  })
})

describe('a passage that cannot be found', () => {
  it('is not_found overall, above unsupported and differing details', () => {
    expect(overallStatus(check({ passageStatus: 'not_found', support: 'unsupported', supportOutcome: 'does_not_support' })))
      .toBe('not_found')
    expect(overallStatus(check({ passageStatus: 'not_found', quotation: 'not_checked', support: 'not_checked' })))
      .toBe('not_found')
  })

  it('still lets lookup_failed win over it', () => {
    expect(overallStatus(check({ passageStatus: 'not_found', identity: 'lookup_failed' }))).toBe('lookup_failed')
  })

  it('blocks the download explicitly with reason not_found, whatever the confirmation says', () => {
    const o = occ()
    const g = downloadGate([check({ occurrence: o, passageStatus: 'not_found' })], new Map([[o.key, 'current']]), 0, [o])
    expect(g).toEqual({ allowed: false, blocking: [{ key: o.key, reason: 'not_found' }], unlisted: 0 })
  })
})

describe('a definite finding blocks before any confirmation is read', () => {
  const o = occ()
  it('blocks a differing quotation even with a current confirmation', () => {
    const g = downloadGate([check({ occurrence: o, quotation: 'differs' })], new Map([[o.key, 'current']]), 0, [o])
    expect(g.allowed).toBe(false)
    expect(g.blocking.map((b) => b.key)).toEqual([o.key])
  })
  it('blocks differing details even with a current confirmation', () => {
    const g = downloadGate([check({ occurrence: o, identity: 'details_differ', differingFields: ['date'] })],
      new Map([[o.key, 'current']]), 0, [o])
    expect(g.allowed).toBe(false)
    expect(g.blocking.map((b) => b.key)).toEqual([o.key])
  })
  it('keeps a doubt that could not be checked open when it is confirmed', () => {
    const g = downloadGate([check({ occurrence: o, quotation: 'not_checked' })], new Map([[o.key, 'current']]), 0, [o])
    expect(g.allowed).toBe(true)
  })
})

describe('propositionFor bug 28 third-round review cases', () => {
  const M = '{{cite:abc#p1}}'
  const prop = (sentence: string): string => {
    const text = `Earlier words. ${sentence} ${M}. Next.`
    return propositionFor(text, text.indexOf(M))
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
    expect(prop(sentence)).toBe(expected)
  })

  it('keeps the quoted danda sentence whole', () => {
    const text = `अदालत ने "नोटिस ज़रूरी है।" नहीं माना ${M}।`
    expect(propositionFor(text, text.indexOf(M))).toBe('अदालत ने "नोटिस ज़रूरी है।" नहीं माना।')
  })

  it('keeps the sentence whole after a straight single-closing quote before a capital', () => {
    // Decision (bug 28 round 4 HIGH 3): a capital after a closing quote does not cut by itself; main P kept this
    // whole. The round 3 expectation of a cut here is superseded.
    const text = `He said 'notice was not given.' The claim stands ${M}. Costs follow.`
    expect(propositionFor(text, text.indexOf(M))).toBe(`He said 'notice was not given.' The claim stands.`)
  })

  it('ends a Hindi sentence at a full stop after a verb and keeps two-letter initials', () => {
    const a = `नोटिस ज़रूरी नहीं है. अदालत ने माना ${M}।`
    expect(propositionFor(a, a.indexOf(M))).toBe('अदालत ने माना।')
    const b = `यह नहीं कहा गया कि एस. के. क्विल ने नोटिस दिया ${M}।`
    expect(propositionFor(b, b.indexOf(M))).toBe('यह नहीं कहा गया कि एस. के. क्विल ने नोटिस दिया।')
  })

  it('ignores an inch mark and an unclosed quote', () => {
    const a = `The pipe was 5" wide. Notice was not given. The claim stands ${M}. Costs follow.`
    expect(propositionFor(a, a.indexOf(M))).toBe('The claim stands.')
  })
})

describe('definite findings and em-dash quotations', () => {
  it('treats a changed passage as a definite finding', async () => {
    const { definiteFinding } = await import(/* @vite-ignore */ './checks') as typeof import('./checks')
    expect(definiteFinding(check({ passageStatus: 'changed' }))).toBe(true)
  })
  it('counts the words on both sides of an em dash in a quotation', async () => {
    const { indexDraftQuotations } = await import(/* @vite-ignore */ './checks') as typeof import('./checks')
    const index = indexDraftQuotations('He said \u201Cnotice\u2014given\u201D today.')
    expect(index.spans).toHaveLength(1)
    expect(index.spans[0]?.words).toBe(2)
  })
})
