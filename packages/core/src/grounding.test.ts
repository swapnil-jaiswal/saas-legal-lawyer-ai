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

describe('enforceGrounding dates', () => {
  it('compares dates as dates, so a date inside a longer one is not supported', async () => {
    const g = await load()
    const letters = g.enforceGrounding(out([{ id: 'p1', text: 'The order was passed on 5 March.', factIds: ['f3'] }]),
      ctx({ facts: new Map([['f3', 'The order is dated 15 March 2030.']]) }))
    expect(letters.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
    const numbers = g.enforceGrounding(out([{ id: 'p1', text: 'The order is dated 5.02.2023.', factIds: ['f4'] }]),
      ctx({ facts: new Map([['f4', 'The order is dated 15.02.2023.']]) }))
    expect(numbers.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
  })

  it('accepts the same date written in another known form', async () => {
    const g = await load()
    const facts = new Map([['f5', 'The order is dated 15.02.2023.']])
    for (const text of ['The order is dated 15 February 2023.', 'The order is dated 15th Feb 2023.',
      'The order is dated the 15th day of February, 2023.', 'The order is dated 15 February.']) {
      const r = g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f5'] }]), ctx({ facts }))
      expect({ text, dropped: r.dropped }).toEqual({ text, dropped: [] })
    }
  })

  it('reads a two-digit year', async () => {
    const g = await load()
    const facts = new Map([['f6', 'The notice is dated 15.02.2023.']])
    const kept = g.enforceGrounding(out([{ id: 'p1', text: 'The notice is dated 15.02.23.', factIds: ['f6'] }]),
      ctx({ facts }))
    expect(kept.dropped).toEqual([])
    const dropped = g.enforceGrounding(out([{ id: 'p1', text: 'The notice is dated 15.02.24.', factIds: ['f6'] }]),
      ctx({ facts }))
    expect(dropped.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
  })

  it('reads a two-digit year from 50 to 69 as the last century', async () => {
    const g = await load()
    const facts = new Map([['f6', 'The deed is dated 15.02.1955.']])
    const kept = g.enforceGrounding(out([{ id: 'p1', text: 'The deed is dated 15.02.55.', factIds: ['f6'] }]),
      ctx({ facts }))
    expect(kept.dropped).toEqual([])
    const dropped = g.enforceGrounding(out([{ id: 'p1', text: 'The deed is dated 15.02.55.', factIds: ['f6'] }]),
      ctx({ facts: new Map([['f6', 'The deed is dated 15.02.2055.']]) }))
    expect(dropped.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
  })

  it('accepts a year-less date only when day and month agree', async () => {
    const g = await load()
    const facts = new Map([['f7', 'The order is dated 15.02.2023.']])
    expect(g.enforceGrounding(out([{ id: 'p1', text: 'It was passed on 15 February.', factIds: ['f7'] }]), ctx({ facts })).dropped).toEqual([])
    expect(g.enforceGrounding(out([{ id: 'p2', text: 'It was passed on 16 February.', factIds: ['f7'] }]), ctx({ facts })).dropped)
      .toEqual([{ paragraphId: 'p2', reason: 'unsupported_date' }])
  })

  it('reads a month and a year without a day', async () => {
    const g = await load()
    const facts = new Map([['f8', 'The order is dated 15 March 2030.']])
    expect(g.enforceGrounding(out([{ id: 'p1', text: 'The order was passed in March 2030.', factIds: ['f8'] }]), ctx({ facts })).dropped).toEqual([])
    expect(g.enforceGrounding(out([{ id: 'p2', text: 'The order was passed in April 2030.', factIds: ['f8'] }]), ctx({ facts })).dropped)
      .toEqual([{ paragraphId: 'p2', reason: 'unsupported_date' }])
  })

  it('treats an impossible date as unsupported', async () => {
    const g = await load()
    const facts = new Map([['f9', 'The order is dated 28.02.2023.']])
    for (const text of ['The order is dated 31.02.2023.', 'The order is dated 30 February 2023.',
      'The order is dated 15.13.2023.']) {
      const r = g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f9'] }]), ctx({ facts }))
      expect({ text, dropped: r.dropped }).toEqual({ text, dropped: [{ paragraphId: 'p1', reason: 'unsupported_date' }] })
    }
  })

  it('needs a cited fact that holds the date when the section requires no facts', async () => {
    const g = await load()
    const sworn = ctx({ sectionId: 'verification', requiresFacts: false })
    const r = g.enforceGrounding(out([
      { id: 'p1', text: 'The petition was verified on 1 March 2030.', factIds: [] },
      { id: 'p2', text: 'The petition is true and correct to my knowledge.', factIds: [] },
    ]), sworn)
    expect(r.paragraphs.map((p) => p.text)).toEqual(['The petition is true and correct to my knowledge.'])
    expect(r.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
    const q = r.questions.filter((entry) => entry.origin === 'grounding')
    expect(q).toHaveLength(1)
    expect(q[0]).toMatchObject({ sectionId: 'verification', status: 'open', factKey: null })
  })

  it('lets standard wording and a blank date pass when there is no date to check', async () => {
    const g = await load()
    const sworn = ctx({ sectionId: 'verification', requiresFacts: false })
    const r = g.enforceGrounding(out([
      { id: 'p1', text: 'I say that this ___ day of ____ the deponent verified the petition.', factIds: [] },
      { id: 'p2', text: 'Deponent', factIds: [] },
    ]), sworn)
    expect(r.paragraphs.map((p) => p.text)).toEqual(['I say that this ___ day of ____ the deponent verified the petition.', 'Deponent'])
    expect(r.questions).toEqual([])
  })

  it('checks a dated paragraph in a no-facts section against the facts it cites', async () => {
    const g = await load()
    const sworn = ctx({ sectionId: 'verification', requiresFacts: false })
    expect(g.enforceGrounding(out([{ id: 'p1', text: 'Verified on 15.01.2030.', factIds: ['f1'] }]), sworn).dropped).toEqual([])
    expect(g.enforceGrounding(out([{ id: 'p2', text: 'Verified on 16.01.2030.', factIds: ['f1'] }]), sworn).dropped)
      .toEqual([{ paragraphId: 'p2', reason: 'unsupported_date' }])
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

  it('links an extracted date to the fact quoted from the same sentence only', async () => {
    const g = await load()
    const r = g.groundExtraction({
      facts: [
        { text: 'Removal from service', quote: 'removed [[PARTY_1]] from service' },
        { text: 'Appointed', quote: 'was appointed' },
      ],
      chronology: [{ dateText: '15.01.2030', event: 'Removal order', quote: 'The order dated 15.01.2030' }],
      questions: [],
    }, input, NOW, ids())
    expect(r.facts).toHaveLength(2)
    expect(r.chronology).toHaveLength(1)
    expect(r.chronology[0]!.factIds).toEqual([r.facts[0]!.id])
  })
})

describe('enforceGrounding dates the reader did not see', () => {
  // A drafted paragraph, one fact behind it. The wrong year must be refused and the right one kept.
  const draft = async (fact: string, text: string) => {
    const g = await load()
    return g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f1'] }]), ctx({ facts: new Map([['f1', fact]]) }))
  }

  const FORMS: { form: string; fact: string; wrong: string; right: string }[] = [
    { form: 'a dotted month abbreviation', fact: 'The order is dated 4 March 2098.',
      wrong: 'It was passed on 4 Mar. 2099.', right: 'It was passed on 4 Mar. 2098.' },
    { form: 'a dotted September', fact: 'The order is dated 4 September 2098.',
      wrong: 'It was passed on 4 Sept. 2099.', right: 'It was passed on 4 Sept. 2098.' },
    { form: "'of' after an ordinal", fact: 'The order is dated 15 March 2030.',
      wrong: 'It was passed on 15th of March, 2031.', right: 'It was passed on 15th of March, 2030.' },
    { form: 'a month and a year with a comma', fact: 'The order is dated 15 March 2030.',
      wrong: 'It was passed in March, 2031.', right: 'It was passed in March, 2030.' },
    { form: 'day-month-year with dashes', fact: 'The order is dated 15 March 2030.',
      wrong: 'It was passed on 15-March-2031.', right: 'It was passed on 15-March-2030.' },
    { form: 'a dotted short year', fact: 'The order is dated 15 March 2030.',
      wrong: 'It was passed on 15.Mar.31.', right: 'It was passed on 15.Mar.30.' },
    { form: 'an ISO date with a time', fact: 'The order is dated 1 July 2030.',
      wrong: 'It was passed on 2031-07-01T10:00:00Z.', right: 'It was passed on 2030-07-01T10:00:00Z.' },
  ]

  for (const { form, fact, wrong, right } of FORMS) {
    it(`reads ${form} in a paragraph`, async () => {
      expect((await draft(fact, wrong)).dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
      expect((await draft(fact, right)).dropped).toEqual([])
    })
  }

  const FACT_FORMS: { form: string; fact: string; wrong: string; right: string }[] = [
    { form: 'a dotted month abbreviation', fact: 'The order is dated 4 Mar. 2098.',
      wrong: 'It was passed on 4 March 2099.', right: 'It was passed on 4 March 2098.' },
    { form: "'of' after an ordinal", fact: 'The order is dated 15th of March, 2030.',
      wrong: 'It was passed on 15 March 2031.', right: 'It was passed on 15 March 2030.' },
    { form: 'a month and a year with a comma', fact: 'The order is dated March, 2030.',
      wrong: 'It was passed in March 2031.', right: 'It was passed in March 2030.' },
    { form: 'a day, a month and a year with a comma and no space', fact: 'The order is dated 15 March,2030.',
      wrong: 'It was passed on 15 March 2031.', right: 'It was passed on 15 March,2030.' },
    { form: 'a month, a day and a year with a comma and no space', fact: 'The order is dated March 15,2030.',
      wrong: 'It was passed on 16 March 2030.', right: 'It was passed on March 15,2030.' },
    { form: 'day-month-year with dashes', fact: 'The order is dated 15-March-2030.',
      wrong: 'It was passed on 15 March 2031.', right: 'It was passed on 15 March 2030.' },
    { form: 'a dotted short year', fact: 'The order is dated 15.Mar.30.',
      wrong: 'It was passed on 15 March 2031.', right: 'It was passed on 15 March 2030.' },
    { form: 'an ISO date with a time', fact: 'The order is dated 2030-07-01T10:00:00Z.',
      wrong: 'It was passed on 1 July 2031.', right: 'It was passed on 1 July 2030.' },
  ]

  for (const { form, fact, wrong, right } of FACT_FORMS) {
    it(`reads ${form} in a fact`, async () => {
      expect((await draft(fact, wrong)).dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
      expect((await draft(fact, right)).dropped).toEqual([])
    })
  }

  it('treats a date-shaped text it cannot read as unsupported, never as invisible', async () => {
    const r = await draft('The order is dated 15 March 2030.', 'It was passed in March of 2031.')
    expect(r.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
    const kept = await draft('The order is dated 15 March 2030.', 'It was passed in March of 2030.')
    expect(kept.dropped).toEqual([])
  })
})

describe('enforceGrounding ordinary wording is not a date', () => {
  const facts = new Map([['f1', 'The order is dated 15 May 2030.']])
  const draft = async (text: string) => {
    const g = await load()
    return g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f1'] }]), ctx({ facts }))
  }

  it('leaves prose with may, march or a dotted reference alone', async () => {
    for (const text of [
      'The respondent No. 2 may kindly be directed to file a reply.',
      'Rule 5 may apply to this case.',
      'A term of 2 may years was agreed.',
      'The staff march 15 kilometres to the site.',
      'Under clause 3.2.11 the fee is fixed.',
      'As held in section 5.2.1 of the manual, notice is needed.',
    ]) {
      expect({ text, dropped: (await draft(text)).dropped }).toEqual({ text, dropped: [] })
    }
  })

  it('still reads may and march where the text states a month', async () => {
    for (const text of ['It was directed on 15 May 2031.', 'May 15, 2031 was the date.', 'Ordered on 15th May 2031.',
      'The order was passed in May 2031.', 'The charge was framed on 15 March 2031.']) {
      expect({ text, dropped: (await draft(text)).dropped }).toEqual({ text,
        dropped: [{ paragraphId: 'p1', reason: 'unsupported_date' }] })
    }
  })
})

describe('enforceGrounding numeric dates', () => {
  it('reads a numeric date month-first when day-first is impossible', async () => {
    const g = await load()
    const facts = new Map([['f1', 'The order is dated 15 January 2023.']])
    const read = (text: string) => g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f1'] }]), ctx({ facts }))
    expect(read('It was passed on 01/15/2023.').dropped).toEqual([])
    expect(read('It was passed on 01/16/2023.').dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
  })
})

// ---- Third round: a comma with no space is read whole, and a four-digit year is always a date. ----

describe('enforceGrounding a date written with a comma and no space', () => {
  const draft = async (fact: string, text: string) => {
    const g = await load()
    return g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f1'] }]), ctx({ facts: new Map([['f1', fact]]) }))
  }
  const fact = 'The order is dated 15 March 2098.'

  const FORMS: { form: string; wrong: string; right: string }[] = [
    { form: 'day month comma no space', wrong: 'It was passed on 15 March,2099.', right: 'It was passed on 15 March,2098.' },
    { form: 'month day comma no space', wrong: 'It was passed on March 15,2099.', right: 'It was passed on March 15,2098.' },
    { form: 'ordinal day comma no space', wrong: 'It was passed on the 15th of March,2099.', right: 'It was passed on the 15th of March,2098.' },
    { form: 'month year comma no space', wrong: 'It was passed in March,2099.', right: 'It was passed in March,2098.' },
  ]

  for (const { form, wrong, right } of FORMS) {
    it(`reads ${form} and its year`, async () => {
      expect((await draft(fact, wrong)).dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
      expect((await draft(fact, right)).dropped).toEqual([])
    })
  }

  it('reads a short year after a comma and no space', async () => {
    const shortYear = 'The order is dated 15 March 1998.'
    expect((await draft(shortYear, 'It was passed on 15 March,99.')).dropped)
      .toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
    expect((await draft(shortYear, 'It was passed on 15 March,98.')).dropped).toEqual([])
  })

  it('refuses a date-shaped text it cannot read whole, whatever the year', async () => {
    for (const text of ['It was passed on 15 March,,2099.', 'It was passed on 15 March,,2098.']) {
      expect({ text, dropped: (await draft(fact, text)).dropped })
        .toEqual({ text, dropped: [{ paragraphId: 'p1', reason: 'unsupported_date' }] })
    }
  })

  it('still reads the same forms with a space after the comma', async () => {
    for (const { dropped } of [await draft(fact, 'It was passed on 15 March, 2099.'),
      await draft(fact, 'It was passed on March 15, 2099.')]) {
      expect(dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
    }
    expect((await draft(fact, 'It was passed on 15 March, 2098.')).dropped).toEqual([])
  })
})

describe('enforceGrounding a numeric triple after a word', () => {
  const fact = 'The order is dated 15 March 2030.'
  const draft = async (text: string) => {
    const g = await load()
    return g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f1'] }]), ctx({ facts: new Map([['f1', fact]]) }))
  }

  it('is a date with its four-digit year after any word', async () => {
    const FORMS: { form: string; wrong: string; right: string }[] = [
      { form: 'order', wrong: 'The impugned order 15.03.2031 is arbitrary.', right: 'The impugned order 15.03.2030 is arbitrary.' },
      { form: 'item', wrong: 'Item 15/03/2031 is on the record.', right: 'Item 15/03/2030 is on the record.' },
      { form: 'no', wrong: 'It is marked as No. 15.03.2031.', right: 'It is marked as No. 15.03.2030.' },
      { form: 'rule', wrong: 'Rule 15-03-2031 was applied.', right: 'Rule 15-03-2030 was applied.' },
      { form: 'paragraph', wrong: 'Paragraph 15.03.2031 speaks of it.', right: 'Paragraph 15.03.2030 speaks of it.' },
    ]
    for (const { form, wrong, right } of FORMS) {
      expect({ form, wrong: (await draft(wrong)).dropped }).toEqual({ form, wrong: [{ paragraphId: 'p1', reason: 'unsupported_date' }] })
      expect({ form, right: (await draft(right)).dropped }).toEqual({ form, right: [] })
    }
  })

  it('leaves a triple with no four-digit year as a reference number', async () => {
    for (const text of ['Under clause 3.2.11 the fee is fixed.', 'As held in section 5.2.1 of the manual, notice is needed.',
      'Rule 15.3.11 was applied.', 'Item 2.4.11 is on the list.']) {
      expect({ text, dropped: (await draft(text)).dropped }).toEqual({ text, dropped: [] })
    }
  })
})

describe('enforceGrounding sworn sections', () => {
  // A paragraph as the model wrote it, with a basis the model claimed for itself.
  const claimed = (text: string, factIds: string[], basis: string) =>
    ({ id: 'new-1', text, factIds, basis }) as unknown as SectionOutput['paragraphs'][number]

  it('keeps no basis on a sworn paragraph that has no confirmed fact behind it', async () => {
    const g = await load()
    for (const sectionId of ['verification', 'affidavit', 'stay_affidavit'] as const) {
      const r = g.enforceGrounding(out([claimed('I personally witnessed service of the notice.', [], 'personal_knowledge')]),
        ctx({ sectionId, requiresFacts: false }))
      expect({ sectionId, kept: r.paragraphs.map((p) => p.basis) }).toEqual({ sectionId, kept: [null] })
    }
  })

  it('never copies a basis the model claimed, even where the paragraph cites a confirmed fact', async () => {
    const g = await load()
    const r = g.enforceGrounding(out([claimed('The order was received.', ['f1'], 'records')]),
      ctx({ sectionId: 'affidavit', requiresFacts: true }))
    expect(r.paragraphs.map((p) => p.basis)).toEqual([null])
  })
})

// ---- Hindi: a date the answer writes in Hindi must be checked as strictly as one written in English. ----

describe('enforceGrounding Hindi dates', () => {
  const UNSUPPORTED = [{ paragraphId: 'p1', reason: 'unsupported_date' }]
  const draftFor = async (fact: string, text: string) => {
    const g = await load()
    return g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f1'] }]), ctx({ facts: new Map([['f1', fact]]) }))
  }

  // Every shape Hindi uses, each one kept when the fact carries the same date and refused when the year, the day or
  // the month differs.
  const SHAPES: { form: string; fact: string; right: string; wrong: string }[] = [
    { form: 'a Hindi month, day first', fact: 'The order is dated 13 October 2026.',
      right: 'आदेश दिनांक 13 अक्टूबर 2026 को पारित किया गया।',
      wrong: 'आदेश दिनांक 14 अक्टूबर 2026 को पारित किया गया।' },
    { form: 'Devanagari digits with a comma', fact: 'The order is dated 13 October 2026.',
      right: 'आदेश दिनांक १३ अक्टूबर, २०२६ को पारित किया गया।',
      wrong: 'आदेश दिनांक १३ अक्टूबर, २०२७ को पारित किया गया।' },
    { form: 'a Hindi month with सन्', fact: 'The order is dated 13 October 2026.',
      right: 'आदेश 13 अक्टूबर सन् 2026 को पारित किया गया।',
      wrong: 'आदेश 13 अक्टूबर सन् 2027 को पारित किया गया।' },
    { form: 'a numeric date after दिनांक', fact: 'The order is dated 13 October 2026.',
      right: 'आदेश दिनांक 13.10.2026 को पारित किया गया।',
      wrong: 'आदेश दिनांक 13.10.2027 को पारित किया गया।' },
    { form: 'Devanagari digits in a numeric date', fact: 'The order is dated 13 October 2026.',
      right: 'आदेश दिनांक १३.१०.२०२६ को पारित किया गया।',
      wrong: 'आदेश दिनांक १५.१०.२०२६ को पारित किया गया।' },
    { form: 'a Hindi month and a year without a day', fact: 'The order is dated 13 October 2026.',
      right: 'आदेश अक्टूबर 2026 में पारित किया गया।',
      wrong: 'आदेश नवंबर 2026 में पारित किया गया।' },
    { form: 'a Hindi day and month without a year', fact: 'The order is dated 13 October 2026.',
      right: 'आदेश १३ अक्टूबर को पारित किया गया।',
      wrong: 'आदेश १५ अक्टूबर को पारित किया गया।' },
  ]

  for (const { form, fact, right, wrong } of SHAPES) {
    it(`reads ${form}`, async () => {
      expect({ form, right: (await draftFor(fact, right)).dropped }).toEqual({ form, right: [] })
      expect({ form, wrong: (await draftFor(fact, wrong)).dropped }).toEqual({ form, wrong: UNSUPPORTED })
    })
  }

  it('accepts either usual spelling of a Hindi month', async () => {
    const PAIRS: readonly (readonly [string, string])[] = [
      ['सितंबर', 'सितम्बर'], ['नवंबर', 'नवम्बर'], ['दिसंबर', 'दिसम्बर'], ['अक्टूबर', 'अक्तूबर'],
    ]
    for (const [one, other] of PAIRS) {
      const fact = `The order is dated 4 ${one === 'सितंबर' ? 'September' : one === 'नवंबर' ? 'November'
        : one === 'दिसंबर' ? 'December' : 'October'} 2098.`
      expect({ month: one, kept: (await draftFor(fact, `आदेश 4 ${other} 2098 को पारित हुआ।`)).dropped })
        .toEqual({ month: one, kept: [] })
      expect({ month: one, refused: (await draftFor(fact, `आदेश 4 ${other} 2099 को पारित हुआ।`)).dropped })
        .toEqual({ month: one, refused: UNSUPPORTED })
    }
  })

  it('reads a nukta letter written as one code point and as two', async () => {
    const fact = 'आदेश 4 फरवरी 2098 को पारित हुआ।'
    for (const letter of ['\u095E', '\u092B\u093C']) {
      expect({ form: letter, kept: (await draftFor(fact, `आदेश 4 ${letter}रवरी 2098 को पारित हुआ।`)).dropped })
        .toEqual({ form: letter, kept: [] })
      expect({ form: letter, refused: (await draftFor(fact, `आदेश 4 ${letter}रवरी 2099 को पारित हुआ।`)).dropped })
        .toEqual({ form: letter, refused: UNSUPPORTED })
    }
  })

  it('agrees across languages and digits, in both directions', async () => {
    expect((await draftFor('आदेश १३ अक्टूबर २०२६ को पारित हुआ।', 'The order is dated 13 October 2026.')).dropped).toEqual([])
    expect((await draftFor('The order is dated 13 October 2026.', 'आदेश १३ अक्टूबर २०२६ को पारित हुआ।')).dropped).toEqual([])
    expect((await draftFor('आदेश १३ अक्टूबर २०२६ को पारित हुआ।', 'The order is dated 14 October 2026.')).dropped)
      .toEqual(UNSUPPORTED)
    expect((await draftFor('The order is dated 13 October 2026.', 'आदेश १४ अक्टूबर २०२६ को पारित हुआ।')).dropped)
      .toEqual(UNSUPPORTED)
  })

  it('refuses a Hindi date no calendar holds', async () => {
    const fact = 'आदेश 28 फरवरी 2026 को पारित हुआ।'
    for (const text of ['आदेश 31 फरवरी 2026 को पारित हुआ।', 'आदेश ३२ अक्टूबर २०२६ को पारित हुआ।',
      'आदेश १५.१३.२०२६ को पारित हुआ।']) {
      expect({ text, dropped: (await draftFor(fact, text)).dropped }).toEqual({ text, dropped: UNSUPPORTED })
    }
  })

  it('reads a Hindi date at the very start and straight after a matra', async () => {
    expect((await draftFor('The order is dated 13 October 2026.', '१३ अक्टूबर २०२६ को आदेश पारित हुआ।')).dropped)
      .toEqual([])
    expect((await draftFor('The order is dated 13 October 2026.', '(१३ अक्टूबर २०२६) आदेश।')).dropped).toEqual([])
    expect((await draftFor('The order is dated 13 October 2026.', 'आदेश:१३ अक्टूबर २०२६।')).dropped).toEqual([])
  })

  it('leaves Hindi prose that is no date alone', async () => {
    // F152A: the sum in the second line is now read as an amount, so the fact carries it; the test still asks what it
    // always asked — that none of these lines is read as a date.
    const fact = 'आदेश 13 अक्टूबर 2026 को पारित हुआ और राशि ५०,००० रुपये दी गई।'
    for (const text of ['धारा 138(1)(b) के अंतर्गत शिकायत दर्ज की गई।', 'राशि ५०,००० रुपये का भुगतान किया गया।',
      'अनुसूची ४ की प्रति संलग्न है।', 'प्रतिवादी सं. 2 को नोटिस जारी किया गया।',
      'याची ने 12 दिन का समय माँगा।']) {
      expect({ text, dropped: (await draftFor(fact, text)).dropped }).toEqual({ text, dropped: [] })
    }
  })
})

// ---- A two-digit year after a Hindi date is read exactly as the English one ---------------------------------------

describe('enforceGrounding a two-digit year after a Hindi date', () => {
  const UNSUPPORTED = [{ paragraphId: 'p1', reason: 'unsupported_date' }]
  const draftFor = async (fact: string, text: string) => {
    const g = await load()
    return g.enforceGrounding(out([{ id: 'p1', text, factIds: ['f1'] }]), ctx({ facts: new Map([['f1', fact]]) }))
  }

  it('reads १३ अक्टूबर ३१ as the year 2031, as the English twin is read', async () => {
    const fact = 'The order is dated 13 October 2026.'
    const HINDI = ['आदेश १३ अक्टूबर ३१ को पारित हुआ।', 'आदेश १३ अक्टूबर ईस्वी सन् ३१ को पारित हुआ।',
      'आदेश १३ अक्टूबर सन् ३१ को पारित हुआ।', 'आदेश १३ अक्टूबर ३१।']
    for (const text of HINDI) {
      expect({ text, dropped: (await draftFor(fact, text)).dropped }).toEqual({ text, dropped: UNSUPPORTED })
    }
    // The English twin of every one of them: a year the fact does not carry.
    for (const text of ['It was passed on 13 October 31.', 'It was passed on 13 Oct. 31.']) {
      expect({ text, dropped: (await draftFor(fact, text)).dropped }).toEqual({ text, dropped: UNSUPPORTED })
    }
    // A fact that does carry that year keeps the same paragraph, in either script.
    const later = 'The order is dated 13 October 2031.'
    for (const text of ['आदेश १३ अक्टूबर ३१ को पारित हुआ।', 'आदेश १३ अक्टूबर ईस्वी सन् ३१ को पारित हुआ।',
      'आदेश १३ अक्टूबर सन् ३१ को पारित हुआ।', 'It was passed on 13 October 31.']) {
      expect({ text, kept: (await draftFor(later, text)).dropped }).toEqual({ text, kept: [] })
    }
  })

  it('reads a two-digit year before 70 as the last century, as the English one is read', async () => {
    const fact = 'The order is dated 13 October 1998.'
    for (const text of ['आदेश १३ अक्टूबर ९८ को पारित हुआ।', 'It was passed on 13 October 98.']) {
      expect({ text, kept: (await draftFor(fact, text)).dropped }).toEqual({ text, kept: [] })
    }
    for (const text of ['आदेश १३ अक्टूबर ९८ को पारित हुआ।', 'It was passed on 13 October 98.']) {
      expect({ text, refused: (await draftFor('The order is dated 13 October 2098.', text)).dropped })
        .toEqual({ text, refused: UNSUPPORTED })
    }
  })

  it.each(['१३ अक्टूबर ३१ लोग आए।', '१३ अक्टूबर, ४५ लोग आए।', '13 अक्टूबर, 14 अक्टूबर और 15 अक्टूबर को सुनवाई हुई।',
    '13 अक्टूबर 14 अक्टूबर को सुनवाई हुई।', 'आदेश 13 अक्टूबर 10 बजे पारित हुआ।', 'सुनवाई १३ अक्टूबर १०:३० बजे हुई।',
    'सुनवाई १३ अक्टूबर १०.३० बजे हुई।', '13 अक्टूबर 15 दिन बाद नोटिस भेजा।', '१३ अक्टूबर, २० गवाह उपस्थित हुए।',
    '13 अक्टूबर, 14 को सुनवाई हुई।', '13 अक्टूबर\t20 | सभी के बयान दर्ज हुए।', '१३ अक्टूबर २० में से १५ गवाह उपस्थित हुए।', '13 अक्टूबर 12 तक का समय दिया।', '13 अक्टूबर 10 से 12 बजे तक सुनवाई हुई।'])('reads no year in "%s"', async (text) => {
    const fact = 'The hearings were on 13 October 2026, 14 October 2026 and 15 October 2026.'
    expect((await draftFor(fact, text)).dropped).toEqual([])
  })

  it.each([`13 अक्टूबर${' '.repeat(41)}2027 को`, '१३ अक्टूबर २७: इसी दिन', '13 अक्टूबर 27 को'])('reads the year of "%s"', async (date) => {
    expect((await draftFor('The order is dated 13 October 2026.', `आदेश की तारीख ${date} पारित हुआ।`)).dropped).toEqual(UNSUPPORTED)
  })

  it.each(['ईस्वी सन् 2027', 'ईसवी 2027', 'ई० 2027', 'सन. 2027', 'सन्\u200d 2027', 'सन् २७'])('reads the year after "%s"', async (year) => {
    expect((await draftFor('The order is dated 13 October 2026.', `आदेश 13 अक्टूबर ${year} को पारित हुआ।`)).dropped).toEqual(UNSUPPORTED)
  })
})
