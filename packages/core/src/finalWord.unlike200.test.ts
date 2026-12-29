// Likeness is counted on all words even when a word stands on many lines. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

describe('likeness across 200 lines that share common words', () => {
  it('does not call the edited file another file when old is written new', () => {
    const make = (word: string): string => Array.from({ length: 200 }, (_, at) => {
      const n = at + 1
      return `${n}. The respondent shall file the affidavit before the court and the petitioner shall reply to it ${word} ${n}.`
    }).join('\n')
    expect(checkFinalWordFull(make('old'), make('new')).unlike).toBe(false)
  })
})

describe('likeness across more than a thousand lines that share common words', () => {
  const make = (count: number, word: string): string => Array.from({ length: count }, (_, at) => {
    const n = at + 1
    return `${n}. The respondent shall file the affidavit before the court and the petitioner shall reply to it ${word} ${n}.`
  }).join('\n')
  it.each([1001, 1200])('does not call %i changed lines another file', (count) => {
    expect(checkFinalWordFull(make(count, 'old'), make(count, 'new')).unlike).toBe(false)
  })
  it('still calls fifty different lines another file', () => {
    const draft = Array.from({ length: 50 }, (_, at) => `${at + 1}. Alpha beta gamma delta epsilon ${at + 1}.`).join('\n')
    const edited = Array.from({ length: 50 }, (_, at) => `${at + 1}. Zeta eta theta iota kappa ${at + 1}.`).join('\n')
    expect(checkFinalWordFull(draft, edited).unlike).toBe(true)
  })
})