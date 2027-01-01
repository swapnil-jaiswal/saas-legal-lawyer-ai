// The lite final Word rules and their keys were replaced by the word-by-word diff and are no longer in the tree.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { finalWordWords } from './i18n-areas/final_word'

const sourceDir = fileURLToPath(new URL('.', import.meta.url))

describe('the replaced lite final Word rules are gone', () => {
  it('has no lite rules module or contract file', () => {
    expect(existsSync(`${sourceDir}finalWord.ts`)).toBe(false)
    expect(existsSync(`${sourceDir}finalWordTypes.ts`)).toBe(false)
  })

  it('keeps no lite result keys in the final word catalogue', () => {
    for (const key of ['unlike', 'none', 'citation_added', 'citation_gone', 'date_added', 'date_gone',
      'amount_added', 'amount_gone', 'number_added', 'number_gone', 'more_often', 'less_often', 'blank',
      'reference_check', 'reference_question', 'in_draft', 'in_file', 'references_unchecked']) {
      expect(finalWordWords[`final_word.${key}`], key).toBeUndefined()
    }
  })
})
