// F1: the register of the new paper. Invented names only.
import { describe, expect, it } from 'vitest'
import { HIDDEN_WORD_DESCRIPTION } from './hiddenWords'
import type { Party } from './matter'
import { carryParties } from './newPaperParties'
import type { ConfirmedRoles } from './newPaperTypes'

const PETITIONER: Party = { id: 'a', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Orlin Bhai'],
  description: 'Shopkeeper', age: '41', parentage: 'Son of Orlin', address: 'Lane 4' }
const UNCHOSEN: Party = { id: 'b', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '', roleChosen: false }
const HIDDEN: Party = { id: 'h', role: 'other_person', order: 3, name: 'Zentapur School', aliases: [], description: 'Fixed.', hidden: true }
const REGISTER = [HIDDEN, PETITIONER, UNCHOSEN]
const run = (ticked: boolean, roles: ConfirmedRoles = {}, carriedTexts: string[] = []): Party[] =>
  carryParties({ parties: REGISTER, ticked, roles, carriedTexts })

describe('carryParties', () => {
  it('brings every field of every party, and the hidden words after them', () => {
    const out = run(true)
    expect(out).toEqual([PETITIONER, UNCHOSEN, HIDDEN])
    expect(Object.keys(out[1] ?? {}).sort()).toEqual(['aliases', 'description', 'id', 'name', 'order', 'role', 'roleChosen'])
  })

  it('takes a confirmed role, and keeps a role left open as not chosen', () => {
    const [first, second] = run(true, { a: null, b: 'proforma_respondent' })
    expect(first).toEqual({ ...PETITIONER, roleChosen: false })
    expect(second).toMatchObject({ role: 'proforma_respondent' })
    expect(second).not.toHaveProperty('roleChosen')
  })

  it('never gives a hidden word a role and never reads an inherited key as a role', () => {
    expect(run(true, { h: 'petitioner' }).at(-1)).toEqual(HIDDEN)
    const odd = { ...PETITIONER, id: 'constructor' }
    expect(carryParties({ parties: [odd], ticked: true, roles: {}, carriedTexts: [] })).toEqual([odd])
  })

  it('brings only the hidden words when the parties are not ticked and no text names one', () => {
    expect(run(false, { a: 'petitioner' }, ['The shop was sealed.'])).toEqual([HIDDEN])
    expect(run(false)).toEqual([HIDDEN])
  })

  it('hides a party that a carried text names, by its name or an alias in any letter case', () => {
    for (const text of ['ZORVAN QUILLFEATHER came.', 'Then orlin bhai left.']) {
      const out = run(false, {}, ['Nothing here.', text])
      expect(out, text).toHaveLength(2)
      expect(out.find((one) => one.id === 'a'), text).toEqual({ id: 'a', role: 'other_person', order: 1, name: 'Zorvan Quillfeather',
        aliases: ['Orlin Bhai'], description: HIDDEN_WORD_DESCRIPTION, hidden: true })
    }
  })

  it('brings a party along with its surname as an alias when only the surname stands in a carried text', () => {
    const out = run(false, {}, ['Quillfeather came to the shop.'])
    expect(out.find((one) => one.id === 'a')).toEqual({ id: 'a', role: 'other_person', order: 1,
      name: 'Zorvan Quillfeather', aliases: ['Orlin Bhai', 'Quillfeather'], description: HIDDEN_WORD_DESCRIPTION,
      hidden: true })
  })
})
