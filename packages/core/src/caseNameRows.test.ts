import { describe, expect, it } from 'vitest'
import { decideNames } from './caseNameDecisions'
import { personOf } from './caseFixtures'
import type { CaseNameChoices } from './nameChoices'
import type { Party } from './matter'

const AT = '2031-03-01T10:00:00.000Z'
const choicesFor = (pairs: [string, string, 'hide' | 'ask'][]): CaseNameChoices => {
  const people: CaseNameChoices['people'] = {}
  for (const [personId, word, choice] of pairs) {
    const held = people[personId] ?? { words: {}, confirmedAliases: [] }
    held.words[word] = { choice, at: AT }
    people[personId] = held
  }
  return { caseId: 'c1', people }
}
const hiddenWord = (name: string): Party =>
  ({ id: `w-${name}`, role: 'other_person', order: 1, name, aliases: [], description: '', hidden: true })

describe('rows inside longer tokens', () => {
  const people = [personOf('p1', 'Tandakar')]

  it('gives a row for a word of three letters or more in any token, whatever stands in front', () => {
    const cases: [string, string][] = [
      ['XTandakar came.', 'XTandakar'],
      ['xtandakar came.', 'xtandakar'],
      ['2Tandakar came.', '2Tandakar'],
      [`mtandakar${String.fromCharCode(64)}example.com wrote.`, 'mtandakar'],
      ['MirelTandakar.pdf is filed.', 'MirelTandakar'],
    ]
    for (const [text, joined] of cases) {
      const out = decideNames({ texts: [text], people, parties: [], choices: choicesFor([['p1', 'tandakar', 'ask']]), leaves: {} })
      expect(out.open, text).toHaveLength(1)
      expect(out.open[0]!.word).toBe('tandakar')
      expect(out.open[0]!.joined, text).toContain(joined)
    }
  })

  it('keeps the ordinary-word rule: जानकी still gives a row for जान on Hide', () => {
    const hindi = [personOf('p1', 'Mohan जान')]
    const out = decideNames({ texts: ['जानकी ने कहा।'], people: hindi, parties: [],
      choices: choicesFor([['p1', 'जान', 'hide']]), leaves: {} })
    expect(out.open).toHaveLength(1)
    expect(out.open[0]!.word).toBe('जान')
    expect(out.open[0]!.joined).toContain('जानकी')
  })

  it('drops a joined row once the exact joined word is a hidden entry of this paper', () => {
    const cases: [string, string][] = [
      ['Tandakari came.', 'Tandakari'],
      ['2Tandakar came.', '2Tandakar'],
      [`mtandakar${String.fromCharCode(64)}example.com wrote.`, 'mtandakar'],
      ['MirelTandakar.pdf is filed.', 'MirelTandakar'],
      ['XTandakar came.', 'XTandakar'],
    ]
    for (const [text, joined] of cases) {
      const before = decideNames({ texts: [text], people, parties: [],
        choices: choicesFor([['p1', 'tandakar', 'hide']]), leaves: {} })
      expect(before.open, text).toHaveLength(1)
      const after = decideNames({ texts: [text], people, parties: [hiddenWord(joined)],
        choices: choicesFor([['p1', 'tandakar', 'hide']]), leaves: {} })
      expect(after.open, text).toEqual([])
      expect(after.hide, text).toEqual([])
    }
  })

  it('keeps a row when only one of its joined words is hidden already', () => {
    const peopleTwo = [personOf('p1', 'Tandakar')]
    const out = decideNames({ texts: ['Tandakari came. Tandakarika left.'], people: peopleTwo,
      parties: [hiddenWord('Tandakari')], choices: choicesFor([['p1', 'tandakar', 'ask']]), leaves: {} })
    expect(out.open).toHaveLength(1)
    expect(out.open[0]!.joined).toEqual(['Tandakarika'])
  })

  it('keeps the row of a longer word when its hidden word is already hidden on the paper', () => {
    const rao = [personOf('p1', 'Mohan राव')]
    for (const [text, joined] of [['राव आया। रावसाहब ने कहा।', 'रावसाहब'], ['रावों ने कहा। राव आया।', 'रावों']] as [string, string][]) {
      const out = decideNames({ texts: [text], people: rao, parties: [hiddenWord('राव')],
        choices: choicesFor([['p1', 'राव', 'hide']]), leaves: {} })
      expect(out.open, text).toHaveLength(1)
      expect(out.open[0]!.joined, text).toContain(joined)
    }
    const tandakar = [personOf('p1', 'Tandakar')]
    const out = decideNames({ texts: [`Tandakar came. See MTandakar.pdf and mtandakar${String.fromCharCode(64)}example.com.`], people: tandakar,
      parties: [hiddenWord('tandakar')], choices: choicesFor([['p1', 'tandakar', 'hide']]), leaves: {} })
    expect(out.open).toHaveLength(1)
    expect(out.open[0]!.joined).toEqual(expect.arrayContaining(['MTandakar', 'mtandakar']))
  })

  it('fills the joined list for Ramji as for जानकी', () => {
    const ram = decideNames({ texts: ['Ramji came.'], people: [personOf('p1', 'Mohan Ram')], parties: [],
      choices: choicesFor([['p1', 'ram', 'hide']]), leaves: {} })
    expect(ram.open).toHaveLength(1)
    expect(ram.open[0]!.joined).toContain('Ramji')
    const jan = decideNames({ texts: ['जानकी आई।'], people: [personOf('p1', 'Mohan जान')], parties: [],
      choices: choicesFor([['p1', 'जान', 'hide']]), leaves: {} })
    expect(jan.open[0]!.joined).toContain('जानकी')
  })
})
