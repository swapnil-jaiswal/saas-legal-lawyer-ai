// The cheque notice's dates: a dated blank for the cheque or the return memo is never filled; the blank stays and
// the advocate is asked, with the date entered for that very field when there is one. A question is dropped only
// when it asks nothing but whether one past date lies in the future.
import { describe, expect, it } from 'vitest'
import { enforceGrounding } from './grounding'
import { definitionFor } from './buildDocument'
import { withDateFacts } from './dateFacts'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1 } from './matter'

const NOW = '2026-12-29T10:00:00.000Z'
const ctx = (facts: ReadonlyMap<string, string>, now = NOW) => ({ sectionId: 'notice_body', requiresFacts: true, facts,
  knownTokens: new Set<string>(), existingIds: new Set<string>(), now, newId: (() => { let n = 0; return () => `id-${n++}` })() })

describe('a future-date question', () => {
  it('is dropped only when the whole question asks whether one past date is in the future', () => {
    const out = enforceGrounding({ paragraphs: [], questions: [
      { text: 'Is 1 November 2026 a future date?', factKey: null },
      { text: 'Is 1 January 2027 a future date?', factKey: null },
      { text: 'Is the cheque amount correct?', factKey: null },
      { text: 'Should the notice warn the drawer of future dishonour of the cheque dated 1 August 2026?', factKey: null },
      { text: 'Is 1 November 2026 in the future, and was the notice served within 30 days of the return memo?', factKey: null },
    ] }, ctx(new Map()))
    expect(out.questions.map((q) => q.text)).toEqual([
      'Is 1 January 2027 a future date?',
      'Is the cheque amount correct?',
      'Should the notice warn the drawer of future dishonour of the cheque dated 1 August 2026?',
      'Is 1 November 2026 in the future, and was the notice served within 30 days of the return memo?',
    ])
  })

  it('drops a future-date question whose date is written in Hindi digits and month', () => {
    const out = enforceGrounding({ paragraphs: [], questions: [
      { text: 'Is १ नवंबर २०२६ a future date?', factKey: null },
    ] }, ctx(new Map()))
    expect(out.questions).toEqual([])
  })
})

describe('a dated blank for the return memo or the cheque', () => {
  const chequeRow: [string, string] = ['date:cheque_date', 'Date on the cheque: 1 October 2026.']
  const memoRow: [string, string] = ['date:return_memo_date', "Date of the bank's return memo: 5 November 2026."]
  const asked = (out: ReturnType<typeof enforceGrounding>): string[] =>
    out.questions.filter((q) => q.origin === 'grounding').map((q) => q.text)

  it('leaves a cheque blank and asks with the date entered for the cheque, not the return memo date', () => {
    const text = "The bank's return memo records that the cheque dated ____ was dishonoured."
    const out = enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['date:cheque_date', 'date:return_memo_date'] }],
      questions: [] }, ctx(new Map([chequeRow, memoRow])))
    expect(out.paragraphs[0]?.text).toBe(text)
    expect(asked(out)).toEqual([
      'You entered 1 October 2026 as the date on the cheque. If this blank means that cheque, write it in.',
    ])
  })

  it('leaves a cheque blank and asks with no date when the cheque field is empty, even if the memo field has one', () => {
    const text = 'The cheque dated ____ was presented for collection.'
    const out = enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['date:return_memo_date'] }], questions: [] },
      ctx(new Map([memoRow, ['date:presentation_date', 'Date the cheque was presented: 5 August 2026.']])))
    expect(out.paragraphs[0]?.text).toBe(text)
    expect(asked(out)).toEqual([
      'A drafted paragraph said "dated ____" for the cheque, but no date is entered for it. Please fill it in yourself.',
    ])
  })

  it('leaves a return memo blank and asks with the date entered for the return memo', () => {
    const text = 'The cheque was returned unpaid and the return memo dated ____ was sent by the bank.'
    const out = enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['date:return_memo_date'] }],
      questions: [] }, ctx(new Map([chequeRow, memoRow])))
    expect(out.paragraphs[0]?.text).toBe(text)
    expect(asked(out)).toEqual([
      'You entered 5 November 2026 as the date on the return memo. If this blank means that return memo, write it in.',
    ])
  })

  it('leaves the blank and asks, naming the thing, when no date is entered for that thing', () => {
    const text = 'The cheque returned unpaid and the return memo dated ____ was sent by the bank.'
    const out = enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] },
      ctx(new Map([['f1', 'The cheque was issued against an invented debt.']])))
    expect(out.paragraphs[0]?.text).toBe(text)
    expect(asked(out)).toEqual([
      'A drafted paragraph said "dated ____" for the return memo, but no date is entered for it. Please fill it in yourself.',
    ])
  })

  it('never fills a blank, and shows the typed date even beside an earlier, security or second cheque or a Hindi blank', () => {
    for (const text of [
      'The accused had earlier issued a cheque dated ____ for security, which was honoured; the cheque dated 1 October 2026 was dishonoured.',
      'The cheque dated ____ was issued as security for a loan.',
      'The cheque dated ____ was dishonoured. The cheque dated 1 October 2026 was honoured.',
      "The bank's return memo dated 5 November 2026 records that the cheque dated ____ was dishonoured.",
      'पूर्व में जारी चेक दिनांक ____ का भुगतान नहीं हुआ।',
    ]) {
      const out = enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['date:cheque_date', 'date:return_memo_date'] }],
        questions: [] }, ctx(new Map([chequeRow, memoRow])))
      expect(out.paragraphs[0]?.text).toBe(text)
      expect(asked(out)).toEqual([
        'You entered 1 October 2026 as the date on the cheque. If this blank means that cheque, write it in.',
      ])
    }
  })

  it('shows the typed date in Hindi digits in the question about a dated blank', () => {
    const definition = definitionFor('notice_ni_138')
    if (definition === null) throw new Error('the shipped notice is missing')
    const matter = { ...emptyMatter(), docTypeId: 'notice_ni_138', draftLanguage: 'hi', draftNumerals: 'devanagari',
      dateValues: { cheque_date: '2028-02-29' } } as MatterBodyV1
    const facts = new Map(withDateFacts(matter, definition).facts
      .filter((fact) => fact.status === 'confirmed').map((fact) => [fact.id, fact.text] as [string, string]))
    const out = enforceGrounding({ paragraphs: [
      { id: 'p1', text: 'The cheque dated ____ was dishonoured.', factIds: ['date:cheque_date'] },
    ], questions: [] }, ctx(facts))
    expect(asked(out)).toEqual([
      'You entered २९ फरवरी २०२८ as the date on the cheque. If this blank means that cheque, write it in.',
    ])
  })
})
