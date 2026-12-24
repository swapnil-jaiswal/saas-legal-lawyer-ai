import { describe, expect, it } from 'vitest'
import { lastRemoved, undoRemove } from './caseDiary'
import type { DiaryEntry } from './caseDiary'

const NOW = '2030-01-10T10:00:00.000Z'
const LATER = '2030-01-11T10:00:00.000Z'
const SAME_REMOVAL = '2030-01-10T10:00:00.000Z'

const stored = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Adjourned.', nextDate: '2026-05-20', courtOrJudge: '', toDo: '',
  createdAt: NOW, updatedAt: NOW, removedAt: null, ...over,
})

describe('bringing a removed entry back', () => {
  it('stamps the moment it comes back, so the undo is the later change', () => {
    const after = undoRemove([stored({ removedAt: NOW, updatedAt: NOW })], 'e1', LATER)[0]!
    expect(after.removedAt).toBeNull()
    expect(after.updatedAt).toBe(LATER)
  })
})

describe('two removals sharing one millisecond', () => {
  it('offers the one changed later for undo', () => {
    const list = [
      stored({ id: 'e1', removedAt: SAME_REMOVAL, updatedAt: NOW }),
      stored({ id: 'e2', removedAt: SAME_REMOVAL, updatedAt: LATER }),
    ]
    expect(lastRemoved(list)?.id).toBe('e2')
    expect(lastRemoved([...list].reverse())?.id).toBe('e2')
  })
})
