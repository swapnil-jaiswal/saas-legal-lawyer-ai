// The earlier reading of case names (87d0387d) and this reading hide the same words: on seeded random registers
// that mix Latin and Hindi names, shared surnames, visible and hidden parties and texts in both scripts, every word
// the earlier reading hides at its place in a text is still hidden there by this reading, apart from an ordinary
// Hindi word (isOrdinaryHindiWord), which the current reading leaves readable by design.
import { describe, expect, it } from 'vitest'
import { AT, matterOf, personOf, stampOf } from './caseFixtures'
import { withCaseNames } from './caseWords'
import { buildMaskMapFromParties, mask } from './masking'
import { withCaseNames as fiveWithCaseNames } from '../test-support/caseWords.five'
import { isOrdinaryHindiWord } from './hindiOrdinaryWords'
import type { CasePerson, Change } from './caseTypes'
import type { Party } from './matter'

const visiblePerson = (id: string, name: string, aliases: string[] = []): CasePerson => {
  const change: Change<boolean> = { id: `hide-${id}`, value: false, after: [], at: AT, device: 'dev-a' }
  return { ...personOf(id, name, aliases), hide: [change] }
}
const partyOf = (id: string, order: number, name: string, aliases: string[] = []): Party =>
  ({ id, role: 'petitioner', order, name, aliases, description: '' })

// A small deterministic generator with its own PRNG so the seeded run is the same on every machine.
const prng = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T>(rand: () => number, list: readonly T[]): T => list[Math.floor(rand() * list.length)] as T
const count = (rand: () => number, low: number, high: number): number => low + Math.floor(rand() * (high - low + 1))

const LATIN_FIRST = ['Asha', 'Mira', 'Keshav', 'Rohan', 'Suresh', 'Anil', 'Meera', 'Dev', 'Kamal', 'Orlin']
const LATIN_LAST = ['Rao', 'Tandakar', 'Zorvan', 'Kulkarni', 'Bhaskar', 'Polkar']
const HINDI_FULL = ['मिरेल टंडाकर', 'राज कुमार', 'राम प्रसाद', 'अनिल राव', 'मीरा राव', 'केशव ज़ोरवन', 'आशा कुलकर्णी', 'कमल भास्कर']
const HINDI_LAST = ['टंडाकर', 'कुमार', 'प्रसाद', 'राव', 'ज़ोरवन', 'कुलकर्णी', 'भास्कर']
const HINDI_FIRST = ['मिरेल', 'राज', 'राम', 'अनिल', 'मीरा', 'केशव', 'आशा', 'कमल']
const POSTPOSITIONS = ['ने', 'को', 'का', 'की', 'के', 'से', 'में', 'पर', 'तक', 'द्वारा', 'वाला', 'वाली', 'जी']

interface Register {
  visible: { name: string; aliases: string[] }[]
  hidden: { name: string; aliases: string[] }[]
  texts: string[]
}

const buildRegister = (rand: () => number): Register => {
  const total = count(rand, 1, 8)
  const visibleCount = Math.min(total - 1, count(rand, 0, 2))
  const hiddenCount = total - visibleCount
  const visible: { name: string; aliases: string[] }[] = []
  const hidden: { name: string; aliases: string[] }[] = []
  for (let index = 0; index < visibleCount; index += 1) {
    const name = rand() < 0.5 ? `${pick(rand, LATIN_FIRST)} ${pick(rand, LATIN_LAST)}` : pick(rand, HINDI_FULL)
    const aliases = rand() < 0.25 ? [name.split(' ').at(-1) as string] : []
    visible.push({ name, aliases })
  }
  for (let index = 0; index < hiddenCount; index += 1) {
    const latin = rand() < 0.4
    const sameAsVisible = visible.length > 0 && rand() < 0.15
    const name = sameAsVisible ? (visible[0] as { name: string }).name
      : latin ? `${pick(rand, LATIN_FIRST)} ${pick(rand, LATIN_LAST)}` : pick(rand, HINDI_FULL)
    const aliases: string[] = []
    if (rand() < 0.25) aliases.push(name.split(' ').at(-1) as string)
    if (rand() < 0.08) aliases.push(latin ? `${pick(rand, HINDI_FIRST)} ${pick(rand, HINDI_LAST)}` : `Zorvan ${pick(rand, LATIN_FIRST)}`)
    hidden.push({ name, aliases })
  }
  const names = [...visible, ...hidden].map((one) => one.name)
  // Two sentences, one in each script, and every fourth register a third in either script; every postposition is
  // written apart, so no word is joined to a name word.
  const texts: string[] = []
  const english = (name: string): string => {
    const last = name.split(' ').at(-1) as string
    const shape = Math.floor(rand() * 4)
    if (shape === 0) return `${name} signed the deed.`
    if (shape === 1) return `${name} and ${pick(rand, names)} were heard.`
    if (shape === 2) return `The clerk met ${last}.`
    return `The statement of ${name} was read and the ${last} file was marked.`
  }
  const hindi = (name: string): string => {
    const words = name.split(' ')
    const first = words[0] as string
    const last = words.at(-1) as string
    const shape = Math.floor(rand() * 3)
    if (shape === 0) return `${name} ने कहा।`
    if (shape === 1) return `${last} ${pick(rand, POSTPOSITIONS)} कहा गया।`
    return `श्री ${first} आए।`
  }
  texts.push(english(pick(rand, names)))
  texts.push(hindi(pick(rand, names)))
  if (rand() < 0.25) {
    const name = pick(rand, names)
    texts.push(rand() < 0.5 ? english(name) : hindi(name))
  }
  return { visible, hidden, texts }
}

const peopleOf = (register: Register): CasePerson[] => [
  ...register.visible.map((one, index) => visiblePerson(`v${index}`, one.name, one.aliases)),
  ...register.hidden.map((one, index) => personOf(`h${index}`, one.name, one.aliases)),
]

const partiesOf = (register: Register): Party[] =>
  register.visible.map((one, index) => partyOf(`pa${index}`, index + 1, one.name, one.aliases))

const TOKEN = /(\[\[PARTY_\d+\]\])/u
// The character ranges of the original text that mask() replaced by a token, read back from where the untouched
// text stands between the tokens.
const hiddenRanges = (original: string, masked: string): [number, number][] => {
  const ranges: [number, number][] = []
  let cursor = 0
  let open: number | null = null
  for (const part of masked.split(/(\[\[PARTY_\d+\]\])/u)) {
    if (part === '') continue
    if (TOKEN.test(part) && /^\[\[PARTY_\d+\]\]$/u.test(part)) {
      if (open === null) open = cursor
      continue
    }
    const at = original.indexOf(part, cursor)
    if (at < 0) throw new Error(`cannot read the masked text back: ${JSON.stringify({ original, masked })}`)
    if (open !== null) {
      if (at > open) ranges.push([open, at])
      open = null
    }
    cursor = at + part.length
  }
  if (open !== null && cursor < original.length) ranges.push([open, original.length])
  return ranges
}

describe('the words the earlier reading hides stay hidden', () => {
  it('hides at its place every word the earlier reading hides, on seeded registers (CR_SEED_N sets the count)', () => {
    const started = performance.now()
    const rand = prng(0x87d0387d)
    const rounds = Number(process.env.CR_SEED_N ?? 100)
    for (let round = 0; round < rounds; round += 1) {
      const register = buildRegister(rand)
      const people = peopleOf(register)
      const parties = partiesOf(register)
      const texts = register.texts
      const oldGuarded = fiveWithCaseNames(matterOf({ parties, caseRegister: { version: 1, state: 'in', links: [] } }),
        texts, people, stampOf().newId)
      const newGuarded = withCaseNames(matterOf({ parties, caseRegister: { version: 1, state: 'in', links: [] } }),
        texts, people, stampOf().newId)
      const oldMap = buildMaskMapFromParties(oldGuarded.matter.parties)
      const newMap = buildMaskMapFromParties(newGuarded.matter.parties)
      for (const text of texts) {
        const oldMasked = mask(text, oldMap)
        const newMasked = mask(text, newMap)
        const oldRanges = hiddenRanges(text, oldMasked)
        if (oldRanges.length === 0) continue
        const newRanges = hiddenRanges(text, newMasked)
        for (const match of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
          const word = match[0]
          const from = match.index
          const to = from + word.length
          if (!oldRanges.some(([start, end]) => from >= start && to <= end)) continue
          if (isOrdinaryHindiWord(word)) continue
          const kept = newRanges.some(([start, end]) => from >= start && to <= end)
          expect(kept, JSON.stringify({ round, text, word, oldMasked, newMasked })).toBe(true)
        }
      }
    }
    const totalMs = performance.now() - started
    process.stdout.write(`\n${rounds} seeded registers against the earlier reading: ${totalMs.toFixed(0)} ms\n`)
  }, 120_000)
})
