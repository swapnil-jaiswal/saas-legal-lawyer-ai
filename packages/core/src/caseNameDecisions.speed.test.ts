import { describe, expect, it } from 'vitest'
import { decideNames } from './caseNameDecisions'
import { personOf } from './caseFixtures'
import type { CaseNameChoices } from './nameChoices'

const AT = '2031-03-01T10:00:00.000Z'

describe('speed', () => {
  it('decides 200 people in 200,000 characters under 300 ms', () => {
    const people = Array.from({ length: 200 }, (_, i) =>
      personOf(`p${i}`, `Person${String(i).padStart(3, '0')} Rao${i}`))
    const pieces: string[] = []
    for (let i = 0; i < 200; i += 1) {
      pieces.push(`The clerk read the note from Person${String(i).padStart(3, '0')} Rao${i} today and signed it. `)
    }
    const line = pieces.join('')
    const text = line.repeat(Math.ceil(200_000 / line.length)).slice(0, 200_000)
    const choices: CaseNameChoices = { caseId: 'c1', people: {} }
    for (const person of people) {
      choices.people[person.id] = { words: { [`rao${person.id.slice(1)}`]: { choice: 'hide', at: AT } }, confirmedAliases: [] }
    }
    const started = performance.now()
    const out = decideNames({ texts: [text], people, parties: [], choices, leaves: {} })
    const ms = performance.now() - started
    console.log(`decideNames speed: ${ms.toFixed(1)} ms for 200 people and ${text.length} characters`)
    expect(out.hide.length).toBeGreaterThan(0)
    expect(ms).toBeLessThan(300)
  })
})
