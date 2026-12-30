import { describe, expect, it } from 'vitest'
import { findPieces } from './caseNameForms'

const person = (id: string, name: string, aliases: string[] = [], visible = false) =>
  ({ id, name, aliases, visible })

const lettersOf = (n: number): string => {
  let x = n
  let out = ''
  do {
    out = String.fromCharCode(97 + (x % 26)) + out
    x = Math.floor(x / 26)
  } while (x > 0)
  return out
}

describe('speed', () => {
  it('finds 200 people in 200,000 characters under 300 ms', () => {
    const people = Array.from({ length: 200 }, (_, i) =>
      person(`p${i}`, `Zorvan${lettersOf(i)} Quill${lettersOf(i + 500)}`))
    const line = 'The clerk read the note from Zorvanabc Quillabc today and signed it. '
    const text = line.repeat(Math.ceil(200_000 / line.length)).slice(0, 200_000)
    const choices: Record<string, Record<string, 'hide' | 'ask'>> = {}
    for (const one of people) choices[one.id] = { [`zorvan${one.id.slice(1)}`]: 'ask' }
    const started = performance.now()
    const out = findPieces([text], people, choices)
    const ms = performance.now() - started
    console.log(`caseNameForms speed: ${ms.toFixed(1)} ms for 200 people and ${text.length} characters`)
    expect(ms).toBeLessThan(300)
    expect(out.rows.length).toBeGreaterThan(0)
  })
})
