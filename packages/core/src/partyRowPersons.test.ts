// The one-person-or-several question asked under the petitioner row's name: who asks, what is preselected, what is
// stored and when the stored choice stops counting. The stored key is no question of any paper and stays in the
// draft's docAnswers, unchanged by save and reopen. Invented names only.
import { describe, expect, it } from 'vitest'
import { docAnswerLines } from './docAnswers'
import { ALL_DEFINITIONS } from './doctypes'
import type { MatterBodyV1, Party } from './matter'
import {
  PARTY_ROW_PERSONS_KEY, partyRowChoiceOf, partyRowPersonsQuestion, withPartyRowChoice,
} from './partyRowPersons'

const NOW = '2099-01-01T00:00:00Z'
const party = (id: string, order: number, name: string, role: Party['role'] = 'petitioner'): Party =>
  ({ id, role, order, name, aliases: [], description: '' })

const matter = (names: string[], over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, paperLayout: 2, docTypeId: 'petition', draftLanguage: 'en',
  parties: [
    ...names.map((name, at) => party(`p${at + 1}`, at + 1, name)),
    party('r1', 1, 'Mirel Tandakar', 'respondent'),
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})

const questionOf = (m: MatterBodyV1, prints = true, hindiLines = true) =>
  partyRowPersonsQuestion(m, { printsEarlierStatement: prints, hindiLines })

// The table's question column: yes for a new petition whose one petitioner row asks; no otherwise.
const TABLE: readonly { names: string[]; asked: boolean }[] = [
  { names: ['Elvar Pembick'], asked: false },
  { names: ['Elvar Pembick and Renna Tolby'], asked: true },
  { names: ['Elvar Pembick & Ors.'], asked: true },
  { names: ['Quill and Sons'], asked: true },
  { names: ['Ministry of Health and Welfare'], asked: true },
  { names: ['काल्पनिक पक्षकार व अन्य'], asked: true },
  { names: ['Elvar Pembick', 'Renna Tolby'], asked: false },
]

describe('the one-person-or-several question under the party name', () => {
  for (const row of TABLE) {
    it(`${row.names.join(' + ')}: question ${row.asked ? 'stands' : 'does not stand'}`, () => {
      const asked = questionOf(matter(row.names)) !== null
      expect(asked).toBe(row.asked)
    })
  }

  it('is not asked for a paper whose layout prints no earlier-petition sentence', () => {
    expect(questionOf(matter(['Elvar Pembick and Renna Tolby']), false)).toBeNull()
  })

  it('is not asked for an old draft', () => {
    const old = { ...matter(['Elvar Pembick and Renna Tolby']), paperLayout: undefined }
    expect(questionOf(old as MatterBodyV1)).toBeNull()
  })

  it('is not asked for a respondent row, nor beside an unnamed petitioner row', () => {
    const respondentOnly = matter(['Mirel Tandakar'], { parties: [party('r1', 1, 'Elvar Pembick and Renna Tolby', 'respondent')] })
    expect(questionOf(respondentOnly)).toBeNull()
    // An unnamed petitioner row is no named row, so the questioned row is still the one named petitioner row.
    const withBlank = matter(['Elvar Pembick and Renna Tolby'])
    withBlank.parties.push(party('p2', 2, '   '))
    expect(questionOf(withBlank)?.name).toBe('Elvar Pembick and Renna Tolby')
  })

  it("preselects today's count in an English draft", () => {
    expect(questionOf(matter(['Elvar Pembick and Renna Tolby']))?.today).toBe('several')
    expect(questionOf(matter(['Elvar Pembick & Ors.']))?.today).toBe('several')
    expect(questionOf(matter(['Quill and Sons']))?.today).toBe('one')
    expect(questionOf(matter(['Ministry of Health and Welfare']))?.today).toBe('one')
  })

  it("preselects today's result in a Hindi draft: one row prints the singular word", () => {
    const hi = (name: string) => questionOf(matter([name], { draftLanguage: 'hi' }))
    expect(hi('Elvar Pembick and Renna Tolby')?.today).toBe('one')
    expect(hi('काल्पनिक पक्षकार व अन्य')?.today).toBe('one')
    // With the Hindi fixed lines switch off the draft prints the English line, so the English count is the today result.
    expect(questionOf(matter(['Elvar Pembick and Renna Tolby'], { draftLanguage: 'hi' }), true, false)?.today).toBe('several')
  })

  it('chosen, then the name edited: the question still stands, todays count is preselected again and the choice is inert', () => {
    const chosen = withPartyRowChoice(matter(['Elvar Pembick and Renna Tolby']), 'Elvar Pembick and Renna Tolby', 'one')
    expect(questionOf(chosen)?.chosen).toBe('one')
    const edited = {
      ...chosen,
      parties: chosen.parties.map((p) => (p.id === 'p1' ? { ...p, name: 'Elvar Pembick and Renna Tolby Rao' } : p)),
    }
    const asked = questionOf(edited)
    expect(asked).not.toBeNull()
    expect(asked?.today).toBe('several')
    expect(asked?.chosen).toBeNull()
    expect(partyRowChoiceOf(edited, 'Elvar Pembick and Renna Tolby Rao')).toBeNull()
    // The name no longer holding a joining word or a count of two: no question at all.
    const plain = {
      ...chosen,
      parties: chosen.parties.map((p) => (p.id === 'p1' ? { ...p, name: 'Elvar Pembick' } : p)),
    }
    expect(questionOf(plain)).toBeNull()
  })

  it('stores a choice under one key in docAnswers that is no question of any paper, and reopen keeps it', () => {
    const name = 'Elvar Pembick and Renna Tolby'
    const chosen = withPartyRowChoice(matter([name]), name, 'several')
    expect(chosen.docAnswers).toEqual({ [PARTY_ROW_PERSONS_KEY]: `several|${name}` })
    const reopened = JSON.parse(JSON.stringify(chosen)) as MatterBodyV1
    expect(reopened.docAnswers).toEqual(chosen.docAnswers)
    expect(partyRowChoiceOf(reopened, name)).toBe('several')
    expect(questionOf(reopened)?.chosen).toBe('several')
    for (const definition of ALL_DEFINITIONS) {
      expect(definition.questions ?? []).not.toContainEqual(expect.objectContaining({ key: PARTY_ROW_PERSONS_KEY }))
    }
    expect(docAnswerLines(ALL_DEFINITIONS.find((one) => one.id === 'petition')!, reopened.docAnswers)
      .some((line) => line.question.includes(PARTY_ROW_PERSONS_KEY) || line.answer.includes(PARTY_ROW_PERSONS_KEY))).toBe(false)
  })

  it('removes the key when no choice is kept, and stores nothing for an old draft or a name that asks nothing', () => {
    const name = 'Elvar Pembick and Renna Tolby'
    const chosen = withPartyRowChoice(matter([name]), name, 'one')
    const cleared = withPartyRowChoice(chosen, name, null)
    expect(cleared.docAnswers).toBeUndefined()
    expect(chosen.docAnswers).toEqual({ [PARTY_ROW_PERSONS_KEY]: `one|${name}` })
    const old = withPartyRowChoice({ ...matter([name]), paperLayout: undefined } as MatterBodyV1, name, 'one')
    expect(old.docAnswers).toBeUndefined()
    const plain = withPartyRowChoice(matter(['Elvar Pembick']), 'Elvar Pembick', 'several')
    expect(plain.docAnswers).toBeUndefined()
  })
})
