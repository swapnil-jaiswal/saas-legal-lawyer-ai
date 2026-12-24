// A note with no point never speaks for pages that were not read or not looked at. Invented text only.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'
import { readingNoteText } from './readingResult'
import type { ReadingResult } from './contract'

const empty = (over: Partial<ReadingResult>): ReadingResult =>
  ({ task: 'followup', question: 'Was notice given?', points: [], notFound: [], unread: [], lookedAt: null, ...over })

describe('a note with no point', () => {
  it.each(['en', 'hi'] as const)('speaks only for the pages looked at or read (%s)', (lang) => {
    for (const over of [
      { lookedAt: [{ kind: 'page' as const, n: 1 }, { kind: 'page' as const, n: 2 }] },
      { task: 'summary' as const, question: null, unread: [{ kind: 'page' as const, n: 3 }] },
    ]) {
      const note = readingNoteText('long.pdf', empty(over), lang)
      expect(note).not.toContain(translate(lang, 'reading_result.nothing_found'))
      expect(note).toContain(translate(lang, 'reading_result.no_points'))
    }
  })
})
