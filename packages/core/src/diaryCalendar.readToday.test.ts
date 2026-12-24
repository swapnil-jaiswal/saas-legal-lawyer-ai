// What the diary words, the calendar file and the conflict copy helpers do today on their smaller branches.
import { describe, expect, it } from 'vitest'
import { CASE_DIARY_WORDS, diaryWord } from './caseDiaryMessages'
import { buildCalendar, calendarFileName, foldIcsLine } from './calendarFile'
import type { CalendarCase, CalendarDateItem } from './calendarFile'
import { CONFLICT_COPY_SUFFIX, isConflictCopyOf } from './conflictCopies'
import type { DraftRecord } from './types'

const STAMP = '2026-12-13T09:00:00.000Z'
const one = (date: string, kind: CalendarDateItem['kind'] = 'hearing'): CalendarDateItem => ({
  caseId: 'd1', date, kind,
})
const CASES: CalendarCase[] = [
  { id: 'd1', reference: 'W.P. 1234 of 2026', court: 'Invented High Court', parties: ['Asha Verma', 'Ram Singh'] },
]

describe('diaryWord with parameters', () => {
  it('leaves a line without placeholders as it stands when parameters are given', () => {
    expect(diaryWord('en', 'diary.summary', { name: 'Asha', count: 2 }))
      .toBe(CASE_DIARY_WORDS['diary.summary'].en)
  })

  it('reads the same words in both languages', () => {
    expect(diaryWord('hi', 'diary.add')).toBe(CASE_DIARY_WORDS['diary.add'].hi)
    expect(diaryWord('en', 'diary.add')).toBe('Add an entry')
  })
})

describe('buildCalendar on smaller shapes', () => {
  it('uses the party names as the summary when the case has no reference', () => {
    const noRef: CalendarCase = { id: 'd1', reference: '  ', court: null, parties: [' Asha Verma ', '', 'Ram Singh'] }
    const text = buildCalendar([noRef], [one('2026-12-24')], 'parties', STAMP)
    expect(text).toContain('SUMMARY:Asha Verma\\, Ram Singh')
  })

  it('says Hearing when neither a reference nor names are shown', () => {
    const bare: CalendarCase = { id: 'd1', reference: '', court: '', parties: ['Asha Verma'] }
    const text = buildCalendar([bare], [one('2026-12-24')], 'case_reference', STAMP)
    expect(text).toContain('SUMMARY:Hearing')
    expect(text).toContain('DESCRIPTION:Hearing\r\n')
  })

  it('trims the court and leaves it out when it is only spaces', () => {
    const spaced: CalendarCase = { id: 'd1', reference: 'W.P. 1 of 2026', court: '  Invented Court  ', parties: [] }
    const trimmed = buildCalendar([spaced], [one('2026-12-24')], 'case_reference', STAMP)
    expect(trimmed).toContain('DESCRIPTION:Hearing\\, Invented Court')
    const blank: CalendarCase = { ...spaced, court: '   ' }
    expect(buildCalendar([blank], [one('2026-12-24')], 'case_reference', STAMP)).toContain('DESCRIPTION:Hearing\r\n')
  })

  it('writes one event for the same case and date given twice', () => {
    const text = buildCalendar(CASES, [one('2026-12-24'), one('2026-12-24')], 'case_reference', STAMP)
    expect(text.split('BEGIN:VEVENT')).toHaveLength(2)
  })

  it('keeps a four-octet character whole when folding a line', () => {
    const line = `SUMMARY:${'a'.repeat(70)}\u{1F600}${'b'.repeat(10)}`
    const folded = foldIcsLine(line)
    for (const part of folded.split('\r\n')) {
      expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75)
    }
    expect(folded.replace(/\r\n /g, '')).toBe(line)
    expect(folded).toContain('\u{1F600}')
  })

  it('names a file without a day for a single flag and a date it cannot read', () => {
    expect(calendarFileName('24-12-2026', true)).toBe('arzi-hearing-date.ics')
  })
})

describe('isConflictCopyOf with a source id on the record', () => {
  const record = (id: string, title: string, over: Record<string, unknown> = {}): DraftRecord => ({
    schemaVersion: 1,
    meta: { id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
      paperSize: 'A4', createdAt: STAMP, updatedAt: STAMP, versions: { [id]: 1 }, revision: 1, deleted: false, ...over },
    body: {},
  })
  const draft = { id: 'd1', title: 'Invented writ petition' }

  it('takes an empty stored source id as none and matches by title', () => {
    const copy = record('c1', `Invented writ petition${CONFLICT_COPY_SUFFIX}`, { conflictOf: '' })
    expect(isConflictCopyOf(draft, copy)).toBe(true)
  })

  it('matches a copy by a stored source id even when the title is different', () => {
    const renamed = record('c1', 'Another title', { conflictOf: 'd1' })
    expect(isConflictCopyOf(draft, renamed, [renamed])).toBe(true)
    expect(isConflictCopyOf(draft, record('c2', 'Another title', { conflictOf: 'd9' }), [renamed])).toBe(false)
  })
})
