// Everything the earlier reading of case names hides stays hidden: on seeded random registers that mix Latin and
// Devanagari names, common surnames, ordinary-word names (राम, राज, दिया, Kumari), visible and hidden people, and
// texts in both scripts, every word the earlier reading hides at its place in a text is still hidden there by this
// reading. The only differences allowed are an ordinary-word name word inside a listed fixed expression (राम नवमी,
// राज का मामला), which this reading now leaves readable, and words this reading hides more of.
import { describe, expect, it } from 'vitest'
import { AT, matterOf, personOf, stampOf } from './caseFixtures'
import { withCaseNames } from './caseWords'
import { withCaseNames as beforeWithCaseNames } from '../test-support/caseWords.before'
import { buildMaskMapFromParties, mask } from './masking'
import { HINDI_FIXED_EXPRESSIONS, isOrdinaryNameWord } from './hindiOrdinaryWords'
import type { CasePerson, Change } from './caseTypes'
import type { Party } from './matter'

const visiblePerson = (id: string, name: string, aliases: string[] = []): CasePerson => {
  const change: Change<boolean> = { id: `hide-${id}`, value: false, after: [], at: AT, device: 'dev-a' }
  return { ...personOf(id, name, aliases), hide: [change] }
}
const partyOf = (id: string, order: number, name: string, aliases: string[] = []): Party =>
  ({ id, role: 'petitioner', order, name, aliases, description: '' })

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

const LATIN_FIRST = ['Asha', 'Mira', 'Keshav', 'Rohan', 'Suresh', 'Anil', 'Meera', 'Dev', 'Kamal', 'Vikram', 'Priya',
  'Anita', 'Rahul', 'Nitin', 'Farhan', 'Rakesh', 'Madhu', 'Rohit', 'Sneha', 'Chetan', 'Kiran', 'Rohan']
const LATIN_LAST = ['Rao', 'Tandakar', 'Zorvan', 'Kulkarni', 'Bhaskar', 'Polkar', 'Singh', 'Qureshi', 'Iyer', 'Nair',
  'Choudhary', 'Sharma', 'Kumari', 'Agarwal', 'Srivastava', 'Desai', 'Shetty', 'Bhatia', 'Chopra', 'Reddy']
const HINDI_FULL = ['मिरेल टंडाकर', 'राज कुमार', 'राम प्रसाद', 'अनिल राव', 'मीरा राव', 'केशव ज़ोरवन', 'आशा कुलकर्णी',
  'कमल भास्कर', 'अनिता झा', 'दिया कपूर', 'विक्रम सिंह', 'प्रिया अय्यर', 'अनीता कुमारी', 'मोहन राज', 'सुरेश वर्मा']
const POSTPOSITIONS = ['ने', 'को', 'का', 'की', 'के', 'से', 'में', 'पर', 'तक', 'द्वारा', 'वाला', 'वाली', 'जी']
const FIXED = ['राम नवमी की छुट्टी है।', 'राज का मामला है।', 'Ram Navami is a holiday.', 'राज दरबार में बात हुई।']

interface Register {
  visible: { name: string; aliases: string[] }[]
  hidden: { name: string; aliases: string[] }[]
  texts: string[]
}
const buildRegister = (rand: () => number): Register => {
  const total = count(rand, 1, 4)
  const visibleCount = total > 1 && rand() < 0.35 ? 1 : 0
  const hiddenCount = total - visibleCount
  const visible: { name: string; aliases: string[] }[] = []
  const hidden: { name: string; aliases: string[] }[] = []
  for (let index = 0; index < visibleCount; index += 1) {
    const name = rand() < 0.5 ? `${pick(rand, LATIN_FIRST)} ${pick(rand, LATIN_LAST)}` : pick(rand, HINDI_FULL)
    visible.push({ name, aliases: rand() < 0.2 ? [name.split(' ').at(-1) as string] : [] })
  }
  for (let index = 0; index < hiddenCount; index += 1) {
    const sameAsVisible = visible.length > 0 && rand() < 0.1
    const name = sameAsVisible ? (visible[0] as { name: string }).name
      : rand() < 0.45 ? `${pick(rand, LATIN_FIRST)} ${pick(rand, LATIN_LAST)}` : pick(rand, HINDI_FULL)
    hidden.push({ name, aliases: rand() < 0.2 ? [name.split(' ').at(-1) as string] : [] })
  }
  const names = [...visible, ...hidden].map((one) => one.name)
  const english = (name: string): string => {
    const words = name.split(' ')
    const first = words[0] as string
    const last = words.at(-1) as string
    const shape = Math.floor(rand() * 6)
    if (shape === 0) return `${name} signed the deed.`
    if (shape === 1) return `${name} and ${pick(rand, names)} were heard.`
    if (shape === 2) return `The clerk met ${last}.`
    if (shape === 3) return `The statement of ${name} was read and filed.`
    if (shape === 4) return `${first} signed the deed.`
    return `The clerk said ${name} signed and ${pick(rand, names)} heard it.`
  }
  const hindi = (name: string): string => {
    const words = name.split(' ')
    const first = words[0] as string
    const last = words.at(-1) as string
    const shape = Math.floor(rand() * 6)
    if (shape === 0) return `${name} ने कहा।`
    if (shape === 1) return `${last} ${pick(rand, POSTPOSITIONS)} कहा गया।`
    if (shape === 2) return `श्री ${first} आए।`
    if (shape === 3) return `${first} ने बात कही।`
    if (shape === 4) return `${last}${pick(rand, ['ने', 'को', 'का', 'से', 'जी'])} कहा गया।`
    return `The clerk ने ${last} को बुलाया और ${first} आए।`
  }
  const texts: string[] = []
  texts.push(rand() < 0.5 ? english(pick(rand, names)) : hindi(pick(rand, names)))
  if (rand() < 0.4) texts.push(rand() < 0.5 ? english(pick(rand, names)) : hindi(pick(rand, names)))
  if (rand() < 0.15) texts.push(pick(rand, FIXED))
  return { visible, hidden, texts }
}
const peopleOf = (register: Register): CasePerson[] => [
  ...register.visible.map((one, index) => visiblePerson(`v${index}`, one.name, one.aliases)),
  ...register.hidden.map((one, index) => personOf(`h${index}`, one.name, one.aliases)),
]
const partiesOf = (register: Register): Party[] =>
  register.visible.map((one, index) => partyOf(`pa${index}`, index + 1, one.name, one.aliases))

const TOKEN = /(\[\[PARTY_\d+\]\])/u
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

const fixedWords = HINDI_FIXED_EXPRESSIONS.map((phrase) => phrase.split(/\s+/u))
const isSoftWord = (word: string): boolean =>
  isOrdinaryNameWord(word) || ['kumari', 'ram', 'raj'].includes(word.toLowerCase())
// A difference is allowed only for an ordinary-word name word standing in a listed fixed expression.
const allowedDifference = (text: string, word: string, from: number, to: number): boolean => {
  if (!isSoftWord(word)) return false
  const tokens = [...text.matchAll(/[\p{L}\p{M}]+/gu)].map((match) => ({
    word: match[0], from: match.index ?? 0, to: (match.index ?? 0) + match[0].length,
  }))
  for (const phrase of fixedWords) {
    for (let start = 0; start + phrase.length <= tokens.length; start += 1) {
      let same = true
      for (let k = 0; k < phrase.length; k += 1) {
        if ((tokens[start + k]?.word ?? '').normalize('NFC') !== (phrase[k] as string).normalize('NFC')) { same = false; break }
      }
      if (!same) continue
      const head = tokens[start] as { from: number }
      const tail = tokens[start + phrase.length - 1] as { to: number }
      if (from >= head.from && to <= tail.to) return true
    }
  }
  return false
}

describe('the words the earlier reading hides stay hidden', () => {
  it('hides at its place every word the earlier reading hides, on at least 5,000 generated registers', () => {
    const started = performance.now()
    const rand = prng(0x5eed1234)
    const rounds = Number(process.env.CR_SEED_N ?? 5000)
    let checked = 0
    let allowed = 0
    for (let round = 0; round < rounds; round += 1) {
      const register = buildRegister(rand)
      const people = peopleOf(register)
      const parties = partiesOf(register)
      const texts = register.texts
      const oldGuarded = beforeWithCaseNames(matterOf({ parties, caseRegister: { version: 1, state: 'in', links: [] } }),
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
          const from = match.index ?? 0
          const to = from + word.length
          if (!oldRanges.some(([start, end]) => from >= start && to <= end)) continue
          checked += 1
          const kept = newRanges.some(([start, end]) => from >= start && to <= end)
          if (kept) continue
          if (allowedDifference(text, word, from, to)) { allowed += 1; continue }
          expect(kept, JSON.stringify({ round, text, word, oldMasked, newMasked })).toBe(true)
        }
      }
    }
    const totalMs = performance.now() - started
    process.stdout.write(`\n${rounds} generated registers against the earlier reading: ${checked} hidden words kept, ${allowed} fixed-expression differences allowed, ${totalMs.toFixed(0)} ms\n`)
    expect(checked).toBeGreaterThan(1000)
  }, 420_000)
})
