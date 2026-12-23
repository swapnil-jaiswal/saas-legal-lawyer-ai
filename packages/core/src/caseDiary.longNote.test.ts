// A note stored before the limit existed is longer than the limit. A small correction must not cut its end off.
import { expect, it } from 'vitest'
import { DIARY_NOTE_MAX, changeEntry } from './caseDiary'
import type { DiaryEntry } from './caseDiary'

const at = '2030-01-10T10:00:00.000Z'
const words = 'Invented words, one after another. '.repeat(12).trim()
const entry: DiaryEntry = { id: 'e1', hearingDate: null, orderNote: words, nextDate: null, courtOrJudge: '', toDo: '',
  createdAt: at, updatedAt: at, removedAt: null }

it('keeps the end of a long stored note when one mark is taken out', () => {
  expect(words.length).toBeGreaterThan(DIARY_NOTE_MAX)
  const shorter = words.replace(',', '')
  expect(changeEntry([entry], 'e1', { orderNote: shorter }, at)[0]?.orderNote).toBe(shorter)
  const longer = changeEntry([entry], 'e1', { orderNote: `${words} more` }, at)[0]?.orderNote
  expect(longer?.length).toBeLessThanOrEqual(words.length)
  expect(changeEntry([{ ...entry, orderNote: 'short' }], 'e1', { orderNote: words }, at)[0]?.orderNote.length)
    .toBeLessThanOrEqual(DIARY_NOTE_MAX)
})
