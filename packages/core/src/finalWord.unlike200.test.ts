// Likeness is counted on all words even when a word stands on many lines. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

describe('likeness across 200 lines that share common words', () => {
  it('does not call the edited file another file when old is written new', () => {
    const make = (word: string): string => Array.from({ length: 200 }, (_, at) => {
      const n = at + 1
      return `${n}. The respondent shall file the affidavit before the court and the petitioner shall reply to it ${word} ${n}.`
    }).join('\n')
    expect(checkFinalWord(make('old'), make('new')).unlike).toBe(false)
  })
})
