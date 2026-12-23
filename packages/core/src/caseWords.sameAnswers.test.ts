// The fast reading of case names and the earlier reading give the same answers: withCaseNames and putRegisterWords
// build the same hidden words and the same map, and mask() gives the same output, on seeded random registers that mix
// Latin and Hindi names, shared surnames, visible and hidden parties.
import { describe, expect, it } from 'vitest'
import { AT, factOf, matterOf, personOf, stampOf, versionOf } from './caseFixtures'
import { putRegisterWords, withCaseNames } from './caseWords'
import { buildMaskMapFromParties, mask } from './masking'
import { putRegisterWords as slowPutRegisterWords, withCaseNames as slowWithCaseNames } from '../test-support/caseWords.slow'
import type { CasePerson, Change } from './caseTypes'
import type { Party } from './matter'

const registerMatter = () => matterOf({ caseRegister: { version: 1, state: 'in', links: [] } })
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
  // Two sentences, one in each script, and every fourth register a third in either script.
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
    // The postposition is written apart here: the two readings are compared on texts without a word joined to a name
    // word (the current reading also carries a joined word that stands in the texts, the earlier reading does not).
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

describe('the same answers as the earlier reading of case names', () => {
  it('builds the same hidden words and the same map, and masks the same, on 60 seeded registers', () => {
    const started = performance.now()
    const rand = prng(0x5eed1234)
    for (let round = 0; round < 60; round += 1) {
      const register = buildRegister(rand)
      const people = peopleOf(register)
      const parties = partiesOf(register)
      const texts = register.texts

      const matterOne = matterOf({ parties, caseRegister: { version: 1, state: 'in', links: [] } })
      const matterTwo = matterOf({ parties, caseRegister: { version: 1, state: 'in', links: [] } })
      const guardedOne = withCaseNames(matterOne, texts, people, stampOf().newId)
      const guardedTwo = slowWithCaseNames(matterTwo, texts, people, stampOf().newId)
      expect(guardedTwo.added).toEqual(guardedOne.added)
      expect(guardedTwo.matter).toEqual(guardedOne.matter)

      const mapOne = buildMaskMapFromParties(guardedOne.matter.parties)
      const mapTwo = buildMaskMapFromParties(guardedTwo.matter.parties)
      expect(mapTwo).toEqual(mapOne)
      for (const text of texts) expect(mask(text, mapTwo)).toBe(mask(text, mapOne))

      const items = [
        { entryId: 'e1', version: versionOf('v1', { content: factOf(texts[0] as string) }), as: 'fact' as const, replaces: null },
        { entryId: 'e2', version: versionOf('v2', { content: factOf(texts[1] as string) }), as: 'fact' as const, replaces: null },
      ]
      const putOne = putRegisterWords(registerMatter(), items, people, stampOf())
      const putTwo = slowPutRegisterWords(registerMatter(), items, people, stampOf())
      expect(putTwo.hiddenAdded).toEqual(putOne.hiddenAdded)
      expect(putTwo.matter).toEqual(putOne.matter)

      const putMapOne = buildMaskMapFromParties(putOne.matter.parties)
      const putMapTwo = buildMaskMapFromParties(putTwo.matter.parties)
      expect(putMapTwo).toEqual(putMapOne)
      for (const text of texts) expect(mask(text, putMapTwo)).toBe(mask(text, putMapOne))
    }
    const totalMs = performance.now() - started // reported only: this test checks answers, the speed test checks time
    process.stdout.write(`\n60 seeded registers, fast and slow reading: ${totalMs.toFixed(0)} ms\n`)
  }, 60_000)
})
