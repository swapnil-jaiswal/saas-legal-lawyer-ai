// What the second look at the three draft tools found. Names, dates and pages are invented.
import { describe, expect, it } from 'vitest'
import { clientQuestions, EXTRACT_NOTICES } from './clientQuestions'
import { groundExtraction } from './grounding'
import { choosableDates } from './hearingSheet'
import { emptyMatter } from './matterOps'
import type { ChronologyEntry, Question } from './matter'

const NOW = '2030-12-12T10:00:00.000Z'
const asked = (text: string, origin: Question['origin'] = 'extraction'): Question =>
  ({ id: 'q1', origin, sectionId: null, text, factKey: null, status: 'open', answer: null, createdAt: NOW, answeredAt: null })
const ticked = (questions: readonly Question[]): boolean[] => clientQuestions(questions).map((one) => one.suggested)

describe('client questions: what is ticked at first', () => {
  it("leaves the app's own notes about the reading to the advocate", () => {
    const read = groundExtraction({ facts: [{ text: 'The shop was sealed', quote: 'absent words' }],
      chronology: [{ date: null, dateText: '', event: 'A notice came', quote: 'other absent words' }], questions: [] } as never, 'Another text.', NOW, () => 'q1')
    expect(read.questions.length).toBeGreaterThan(0)
    for (const one of read.questions) expect(ticked([one])).toEqual([false])
    for (const text of Object.values(EXTRACT_NOTICES)) expect(ticked([asked(text)])).toEqual([false])
  })
  it('leaves a question with a stand-in for a hidden name unticked and a plain one ticked', () => {
    expect(ticked([asked('When did [[PARTY_9]] get the notice?', 'model')])).toEqual([false])
    expect(ticked([asked('When did the notice reach the shop?')])).toEqual([true])
  })
})

it('hearing sheet: a date written in Hindi digits takes its place among the dated rows', () => {
  const row = (id: string, dateText: string): ChronologyEntry => ({ id, date: null, dateText, event: `Event ${id}`, factIds: [], annexureId: null,
    quote: null, status: 'confirmed' })
  const rows = choosableDates({ ...emptyMatter(), chronology: [row('late', '14.03.2030'), row('hindi', '१२.०३.२०३०')] })
  expect(rows.map((one) => one.id)).toEqual(['hindi', 'late'])
})
