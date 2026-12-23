// The words of the new_paper area: each key in English and Hindi with exactly these values.
import { describe, expect, it } from 'vitest'
import { newPaperWords } from './new_paper'

const KEYS: readonly (readonly [string, readonly string[]])[] = [
  ['new_paper.open', []],
  ['new_paper.open_for', ['title']],
  ['new_paper.from_earlier', []],
  ['new_paper.heading', []],
  ['new_paper.intro', []],
  ['new_paper.carry_heading', []],
  ['new_paper.carry.parties', ['count']],
  ['new_paper.carry.court', []],
  ['new_paper.carry.case_number', []],
  ['new_paper.carry.advocate', []],
  ['new_paper.carry.facts', ['count']],
  ['new_paper.carry.chronology', ['count']],
  ['new_paper.carry.impugned_order', []],
  ['new_paper.carry.bare_facts', []],
  ['new_paper.carry.hidden_words', ['count']],
  ['new_paper.hidden_always', []],
  ['new_paper.nothing_to_carry', []],
  ['new_paper.roles_heading', []],
  ['new_paper.roles_intro', []],
  ['new_paper.role_not_chosen', []],
  ['new_paper.roles_confirm', []],
  ['new_paper.roles_required', []],
  ['new_paper.allowance_note', []],
  ['new_paper.error.not_saved', []],
  ['new_paper.error.not_found', []],
  ['new_paper.error.not_readable', []],
  // Review M2: the parties of the source changed while the form was open.
  ['new_paper.error.parties_changed', []],
  ['new_paper.error.not_created', []],
  ['new_paper.role_of', ['name']],
]
const valuesIn = (text: string): string[] => [...text.matchAll(/\{([a-z_]+)\}/g)].map((one) => one[1] ?? '').sort()

describe('newPaperWords', () => {
  it('holds every key in both languages', () => {
    for (const [key, values] of KEYS) {
      const entry = newPaperWords[key]
      expect(entry, `not built yet: ${key}`).toBeDefined()
      if (entry === undefined) continue
      expect(entry.en.trim(), key).not.toBe('')
      expect(entry.en, key).not.toMatch(/[\u0900-\u097F]/)
      expect(entry.hi, key).toMatch(/[\u0900-\u097F]/)
      expect(valuesIn(entry.en), key).toEqual([...values].sort())
      expect(valuesIn(entry.hi), key).toEqual([...values].sort())
    }
    expect(Object.keys(newPaperWords).sort()).toEqual(KEYS.map(([key]) => key).sort())
  })
})
