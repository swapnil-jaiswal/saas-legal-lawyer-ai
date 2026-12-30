import { describe, expect, it } from 'vitest'
import { findPieces } from './caseNameForms'

const person = (id: string, name: string, aliases: string[] = [], visible = false) =>
  ({ id, name, aliases, visible })

const rowOf = (out: ReturnType<typeof findPieces>, personId: string, word: string) =>
  out.rows.find((row) => row.personId === personId && row.word === word)

describe('long texts and speed', () => {
  it('finds 20,000 hits in 200,000 characters without a full stop under 1 s', () => {
    const text = 'Rao spoke '.repeat(20_000)
    expect(text.length).toBe(200_000)
    const started = performance.now()
    const out = findPieces([text], [person('p1', 'Mirel Rao')], { p1: { rao: 'ask' } })
    const ms = performance.now() - started
    console.log(`caseNameForms long text: ${ms.toFixed(1)} ms for ${text.length} characters`)
    expect(rowOf(out, 'p1', 'rao')!.sentences.length).toBeGreaterThan(0)
    expect(ms).toBeLessThan(1000)
  })
})

describe('shared words and sentences in long texts', () => {
  it('hides 200 people sharing Rao in 200,000 characters under 500 ms', () => {
    const people = Array.from({ length: 200 }, (_, i) =>
      person(`q${i}`, `Zorvan${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))} Quill`, ['Rao']))
    const choices: Record<string, Record<string, 'hide' | 'ask'>> = {}
    for (const one of people) choices[one.id] = { rao: 'hide' }
    const text = 'Rao spoke today and signed the note. '.repeat(6000).slice(0, 200_000)
    const started = performance.now()
    const out = findPieces([text], people, choices)
    const ms = performance.now() - started
    expect(out.hide.length).toBeGreaterThan(0)
    expect(out.rows).toEqual([])
    expect(ms).toBeLessThan(500)
  })

  it('gives 10,000 sentences for one word on ask under 500 ms', () => {
    const text = 'Rao spoke today. '.repeat(10_000)
    const started = performance.now()
    const out = findPieces([text], [person('p1', 'Mirel Rao')], { p1: { rao: 'ask' } })
    const ms = performance.now() - started
    expect(rowOf(out, 'p1', 'rao')?.sentences).toHaveLength(10_000)
    expect(ms).toBeLessThan(500)
  })
})
