// The label an answer fact opens with: the answers-table row's label, or for a question with no row a short fixed label.
// A Hindi fact never carries English words in its label, for every question of both papers. Invented data only.
import { describe, expect, it } from 'vitest'
import { withDateFacts } from './dateFacts'
import { definitionFor } from './buildDocument'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1 } from './matter'

const PAPERS = ['criminal_application', 'substitution_application'] as const
const factsOf = (id: typeof PAPERS[number], language: 'en' | 'hi'): Map<string, string> => {
  const definition = definitionFor(id)!
  const docAnswers: Record<string, string | boolean> = {}
  for (const q of definition.questions) docAnswers[q.key] = q.kind === 'yes_no' ? true : (language === 'hi' ? 'एक गढ़ा हुआ उत्तर' : 'An invented answer')
  const m = { ...emptyMatter(), paperLayout: 2, draftLanguage: language, docTypeId: id, docAnswers } as unknown as MatterBodyV1
  return new Map(withDateFacts(m, definition).facts.filter((f) => f.id.startsWith('answer:')).map((f) => [f.id.slice(7), f.text]))
}

describe('answer fact labels', () => {
  it('a question with no table row opens with its short label', () => {
    const en = factsOf('criminal_application', 'en')
    expect(en.get('grounds_for_bail')).toBe('Grounds for bail, as the advocate states: An invented answer.')
    expect(en.get('filed_under')?.startsWith('Filed under, as the advocate states: ')).toBe(true)
    expect(en.get('before_arrest')).toBe('Application for bail before arrest, as the advocate states: Yes.')
    const hi = factsOf('criminal_application', 'hi')
    expect(hi.get('grounds_for_bail')).toBe('ज़मानत के आधार, अधिवक्ता के अनुसार: एक गढ़ा हुआ उत्तर।')
    expect(hi.get('before_arrest')?.startsWith('गिरफ़्तारी से पहले ज़मानत का आवेदन, अधिवक्ता के अनुसार: ')).toBe(true)
    expect(factsOf('substitution_application', 'en').get('filed_under')?.startsWith('Filed under, as the advocate states: ')).toBe(true)
  })

  for (const id of PAPERS) {
    it(`${id}: every Hindi fact label is Hindi only, for every question`, () => {
      const hi = factsOf(id, 'hi')
      const shown = definitionFor(id)!.questions.filter((q) => hi.has(q.key))
      expect(shown.length).toBeGreaterThan(0)
      for (const [key, text] of hi) {
        const label = text.slice(0, text.indexOf(', अधिवक्ता के अनुसार: '))
        expect(label, key).not.toBe('')
        expect(/[A-Za-z]/.test(label), `${key}: ${label}`).toBe(false)
      }
    })
  }
})
