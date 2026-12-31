// A join held back by the hidden-name guard is not an answer cut off at a limit: the note carries its own line in
// both languages and never the cut-off warning. Invented words and text only.
import { describe, expect, it } from 'vitest'
import { readingResultWords } from '../i18n-areas/reading_result'
import { readingNoteText } from './readingResult'
import type { ReadingResult } from './contract'

const word = (key: string, lang: 'en' | 'hi'): string => readingResultWords[key]?.[lang] ?? ''
const base = (over: Record<string, unknown> = {}): ReadingResult => ({ task: 'review', question: null, unread: [],
  lookedAt: null, notFound: [], points: [{ heading: 'denied', text: 'The notice is denied.',
    ref: { kind: 'page', n: 2 }, quote: 'denies that any notice was received' }], ...over } as ReadingResult)

describe('readingNoteText: a join held back by the hidden-name guard', () => {
  it('writes its own line in both languages, never the cut-off warning', () => {
    const held = base({ incomplete: true, joinHeld: true })
    const en = readingNoteText('reply.pdf', held)
    const hi = readingNoteText('reply.pdf', held, 'hi')
    expect(word('reading_result.join_held', 'en')).not.toBe('')
    expect(en).toContain(word('reading_result.join_held', 'en'))
    expect(en).not.toContain(word('reading_result.incomplete', 'en'))
    expect(hi).toContain(word('reading_result.join_held', 'hi'))
    expect(hi).not.toContain(word('reading_result.incomplete', 'hi'))
  })
})
