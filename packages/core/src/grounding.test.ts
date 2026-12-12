// Expects ./grounding to export parseSectionOutput, parseExtractOutput, parseSupportOutput, enforceGrounding, groundExtraction (types in ./signatures)
import { describe, expect, it } from 'vitest'
import type * as S from './signatures'
import type { SectionOutput } from './matter'

interface GroundingModule {
  parseSectionOutput: S.ParseSectionOutputFn; parseExtractOutput: S.ParseExtractOutputFn; parseSupportOutput: S.ParseSupportOutputFn
  enforceGrounding: S.EnforceGroundingFn; groundExtraction: S.GroundExtractionFn
}
const modulePath = './grounding'
const load = async () => (await import(/* @vite-ignore */ modulePath)) as GroundingModule

const NOW = '2030-02-01T10:00:00Z'
const ids = () => { let n = 0; return () => `id-${++n}` }
const ctx = (over: Partial<Parameters<S.EnforceGroundingFn>[1]> = {}): Parameters<S.EnforceGroundingFn>[1] => ({
  sectionId: 'facts', requiresFacts: true,
  facts: new Map([['f1', '[[PARTY_1]] received the order dated 15.01.2030 at Lucknow.'], ['f2', '[[PARTY_2]] issued a notice.']]),
  knownTokens: new Set(['[[PARTY_1]]', '[[PARTY_2]]']), existingIds: new Set(['p1']), now: NOW, newId: ids(), ...over,
})
const out = (paragraphs: SectionOutput['paragraphs'], questions: SectionOutput['questions'] = []): SectionOutput => ({ paragraphs, questions })

describe('parsers', () => {
  it('parseSectionOutput accepts a valid output', async () => {
    const g = await load()
    const raw = { paragraphs: [{ id: 'new-1', text: 'x', factIds: ['f1'] }], questions: [{ text: 'q?', factKey: null }] }
    expect(g.parseSectionOutput(raw)).toEqual(raw)
  })

  it('parseSectionOutput rejects wrong shapes', async () => {
    const g = await load()
    for (const raw of [null, 'text', 42, {}, { paragraphs: [] }, { paragraphs: [{ id: 'a', text: 1, factIds: [] }], questions: [] },
      { paragraphs: [{ id: 'a', text: 'x', factIds: 'f1' }], questions: [] }, { paragraphs: [], questions: [{ text: 3, factKey: null }] }]) {
      expect(g.parseSectionOutput(raw)).toBeNull()
    }
  })

  it('parseExtractOutput accepts valid and rejects wrong shapes', async () => {
    const g = await load()
    const raw = { facts: [{ text: 't', quote: 'q' }], chronology: [{ dateText: '15.01.2030', event: 'e', quote: 'q' }], questions: [{ text: 'q?' }] }
    expect(g.parseExtractOutput(raw)).toEqual(raw)
    expect(g.parseExtractOutput({ ...raw, facts: [{ text: 't' }] })).toBeNull()
    expect(g.parseExtractOutput({ facts: [], chronology: [] })).toBeNull()
    expect(g.parseExtractOutput(undefined)).toBeNull()
  })

  it('parseSupportOutput accepts only known verdicts', async () => {
    const g = await load()
    expect(g.parseSupportOutput({ verdict: 'supports', reason: 'r' })).toEqual({ verdict: 'supports', reason: 'r' })
    expect(g.parseSupportOutput({ verdict: 'maybe', reason: 'r' })).toBeNull()
    expect(g.parseSupportOutput({ verdict: 'unclear' })).toBeNull()
  })
})

describe('enforceGrounding', () => {
  it('keeps a grounded paragraph and its existing id', async () => {
    const g = await load()
    const r = g.enforceGrounding(out([{ id: 'p1', text: '[[PARTY_1]] received the order on 15.01.2030.', factIds: ['f1'] }]), ctx())
    expect(r.paragraphs).toHaveLength(1)
    expect(r.paragraphs[0]).toMatchObject({ id: 'p1', factIds: ['f1'] })
    expect(r.dropped).toEqual([])
    expect(r.questions).toEqual([])
  })

  it("gives 'new-*' and unknown ids a fresh id from newId", async () => {
    const g = await load()
    const r = g.enforceGrounding(out([{ id: 'new-1', text: 'A notice was issued.', factIds: ['f2'] },
      { id: 'made-up', text: 'A notice was issued.', factIds: ['f2'] }]), ctx())
    const got = r.paragraphs.map((p) => p.id)
    expect(got).toHaveLength(2)
    for (const id of got) expect(id).toMatch(/^id-\d+$/)
    expect(new Set(got).size).toBe(2)
  })

  it('drops a fact-bearing paragraph with no factIds into exactly one grounding question', async () => {
    const g = await load()
    const r = g.enforceGrounding(out([{ id: 'p1', text: 'The petitioner was dismissed.', factIds: [] }]), ctx())
    expect(r.paragraphs).toEqual([])
    expect(r.dropped).toEqual([{ paragraphId: 'p1', reason: 'no_fact' }])
    expect(r.questions).toHaveLength(1)
    expect(r.questions[0]).toMatchObject({ origin: 'grounding', sectionId: 'facts', status: 'open', answer: null, createdAt: NOW, answeredAt: null })
  })

  it('keeps a paragraph without factIds when the section needs no facts', async () => {
    const g = await load()
    const r = g.enforceGrounding(out([{ id: 'p1', text: 'It is prayed that the order be quashed.', factIds: [] }]),
      ctx({ sectionId: 'prayer', requiresFacts: false }))
    expect(r.paragraphs).toHaveLength(1)
  })

  it('drops a paragraph citing an unknown fact', async () => {
    const g = await load()
    const r = g.enforceGrounding(out([{ id: 'p1', text: 'A notice was issued.', factIds: ['f9'] }]), ctx())
    expect(r.paragraphs).toEqual([])
    expect(r.dropped).toEqual([{ paragraphId: 'p1', reason: 'unknown_fact' }])
  })

  it('drops a paragraph with a date its facts do not contain', async () => {
    const g = await load()
    const r = g.enforceGrounding(out([{ id: 'p1', text: '[[PARTY_1]] received the order on 16.01.2030.', factIds: ['f1'] }]), ctx())
    expect(r.paragraphs).toEqual([])
    expect(r.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
  })

  it('drops a paragraph with an unknown token', async () => {
    const g = await load()
    const r = g.enforceGrounding(out([{ id: 'p1', text: '[[PARTY_7]] issued a notice.', factIds: ['f2'] }]), ctx())
    expect(r.paragraphs).toEqual([])
    expect(r.dropped).toEqual([{ paragraphId: 'p1', reason: 'unknown_token' }])
  })

  it('drops a paragraph with a damaged token', async () => {
    const g = await load()
    for (const text of ['[[PARTY_2] issued a notice.', 'PARTY_2 issued a notice.']) {
      const r = g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f2'] }]), ctx())
      expect(r.paragraphs).toEqual([])
      expect(r.dropped.map((d) => d.reason)).toEqual(['unknown_token'])
    }
  })

  it('turns each dropped paragraph into one question and keeps the good ones', async () => {
    const g = await load()
    const r = g.enforceGrounding(out([
      { id: 'p1', text: '[[PARTY_9]] acted on 30.12.2030.', factIds: ['f9'] },
      { id: 'new-1', text: 'A notice was issued.', factIds: ['f2'] },
      { id: 'new-2', text: 'Invented history.', factIds: [] },
    ]), ctx())
    expect(r.paragraphs.map((p) => p.text)).toEqual(['A notice was issued.'])
    expect(r.dropped).toHaveLength(2)
    expect(r.questions.filter((q) => q.origin === 'grounding')).toHaveLength(2)
    expect(JSON.stringify(r.paragraphs)).not.toContain('Invented')
  })

  it('carries model questions over', async () => {
    const g = await load()
    const r = g.enforceGrounding(out([], [{ text: 'When was the notice served?', factKey: 'notice_date' }]), ctx())
    expect(r.questions).toHaveLength(1)
    expect(r.questions[0]).toMatchObject({ origin: 'model', text: 'When was the notice served?', factKey: 'notice_date', status: 'open' })
  })
})

describe('groundExtraction', () => {
  const input = '[[PARTY_1]] was  appointed\non 03.04.2029. The order dated 15.01.2030 removed [[PARTY_1]] from service.'

  it('keeps a fact whose quote is verbatim in the input, as proposed', async () => {
    const g = await load()
    const r = g.groundExtraction({ facts: [{ text: 'Removal from service', quote: 'removed [[PARTY_1]] from service' }], chronology: [], questions: [] },
      input, NOW, ids())
    expect(r.facts).toHaveLength(1)
    expect(r.facts[0]).toMatchObject({ id: expect.stringMatching(/^id-\d+$/) as string, text: 'Removal from service', status: 'proposed', quote: 'removed [[PARTY_1]] from service', createdAt: NOW })
    expect(r.questions).toEqual([])
  })

  it('compares quotes with whitespace normalised', async () => {
    const g = await load()
    const r = g.groundExtraction({ facts: [{ text: 'Appointed', quote: '[[PARTY_1]] was appointed on 03.04.2029' }], chronology: [], questions: [] },
      input, NOW, ids())
    expect(r.facts).toHaveLength(1)
  })

  it('turns an invented quote into an extraction question, not a fact', async () => {
    const g = await load()
    const r = g.groundExtraction({ facts: [{ text: 'Paid arrears', quote: 'arrears were paid' }], chronology: [], questions: [] }, input, NOW, ids())
    expect(r.facts).toEqual([])
    expect(r.questions).toHaveLength(1)
    expect(r.questions[0]).toMatchObject({ origin: 'extraction', status: 'open' })
  })

  it('keeps a grounded chronology entry and drops an invented one', async () => {
    const g = await load()
    const r = g.groundExtraction({ facts: [], questions: [], chronology: [
      { dateText: '15.01.2030', event: 'Removal order', quote: 'The order dated 15.01.2030' },
      { dateText: '01.01.2031', event: 'Appeal filed', quote: 'appeal was filed on 01.01.2031' },
    ] }, input, NOW, ids())
    expect(r.chronology).toHaveLength(1)
    expect(r.chronology[0]).toMatchObject({ dateText: '15.01.2030', event: 'Removal order', status: 'proposed' })
    expect(r.questions).toHaveLength(1)
  })

  it('carries model questions over and sets every new item to proposed', async () => {
    const g = await load()
    const r = g.groundExtraction({ facts: [{ text: 'Appointed', quote: 'was appointed' }], chronology: [], questions: [{ text: 'Who signed the order?' }] },
      input, NOW, ids())
    expect(r.questions.map((q) => q.text)).toContain('Who signed the order?')
    expect(r.facts.every((f) => f.status === 'proposed')).toBe(true)
  })
})
