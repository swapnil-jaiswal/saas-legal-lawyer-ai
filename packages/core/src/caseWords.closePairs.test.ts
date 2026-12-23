// Audit of hidden people whose names are close spellings of a visible party's name (vowel length, nukta,
// anusvara, doubled consonants). On seeded random registers, for every single name part of every hidden person, at
// each place it stands in the texts (in Latin or Devanagari, in any close spelling), mask() hides it or findUnmasked
// reports it: a name part is never left readable while the guard is silent.
import { describe, expect, it } from 'vitest'
import { matterOf, personOf, stampOf } from './caseFixtures'
import { devanagariWordsOfName, withCaseNames } from './caseWords'
import { buildMaskMapFromParties, findUnmasked, mask } from './masking'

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

const visible = (name: string) => [{ id: 'pa', role: 'petitioner' as const, order: 1, name, aliases: [], description: '' }]
const registerMatter = (name: string) =>
  matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties: visible(name) })

// Close pairs: the same name written two ways (vowel length, nukta, anusvara, a doubled consonant).
interface ClosePair { latin?: readonly [string, string]; dev: readonly [string, string] }
const PAIRS: readonly ClosePair[] = [
  { latin: ['Mira', 'Meera'], dev: ['मिरा', 'मीरा'] },
  { latin: ['Sunil', 'Suneel'], dev: ['सुनिल', 'सुनील'] },
  { latin: ['Dipak', 'Deepak'], dev: ['दिपक', 'दीपक'] },
  { latin: ['Puja', 'Pooja'], dev: ['पुजा', 'पूजा'] },
  { latin: ['Sunita', 'Sunnita'], dev: ['सुनीता', 'सुन्नीता'] },
  { latin: ['Kamal', 'Kammal'], dev: ['कमल', 'कम्मल'] },
  { dev: ['ज़ोरवन', 'जोरवन'] },
  { dev: ['कंभोर', 'कम्भोर'] },
]
const LATIN_SURNAMES = ['Rao', 'Kumar', 'Polkar', 'Tandakar', 'Zorvan']
const DEV_SURNAMES = ['राव', 'कुमार', 'पोलकर', 'टंडाकर', 'ज़ोरवन']
const TOKEN = /[\p{L}\p{M}\p{N}]+/gu

// The close Devanagari forms of a word: short for long vowels, one letter for a doubled consonant.
const closeDevForms = (word: string): string[] => {
  const short = word.replace(/\u0940/gu, '\u093F').replace(/\u0942/gu, '\u0941')
  const single = short.replace(/([\u0900-\u097F])\u094D\1/gu, '$1')
  return [...new Set([short, single])]
}
const formsOf = (part: string): Set<string> => {
  const forms = new Set<string>([part])
  for (const reading of devanagariWordsOfName(part)) {
    forms.add(reading)
    for (const form of closeDevForms(reading)) forms.add(form)
  }
  for (const form of closeDevForms(part)) forms.add(form)
  return forms
}

describe('close spellings between a visible party and a hidden person', () => {
  it('hides or reports every hidden name part at each place it stands, on 20 seeded registers', () => {
    const rand = prng(0xc105e)
    const rounds = Number(process.env.CR_CLOSE_N ?? 20)
    let checked = 0
    for (let round = 0; round < rounds; round += 1) {
      const pair = pick(rand, PAIRS)
      const useLatin = pair.latin !== undefined && rand() < 0.5
      const surnameAt = Math.floor(rand() * LATIN_SURNAMES.length)
      const surnameLatin = LATIN_SURNAMES[surnameAt] as string
      const surnameDev = DEV_SURNAMES[surnameAt] as string
      const swapped = rand() < 0.5
      const visAt = swapped ? 1 : 0
      const hidAt = 1 - visAt
      const visFirstLatin = pair.latin?.[visAt] ?? pair.dev[visAt]
      const hidFirstLatin = pair.latin?.[hidAt] ?? pair.dev[hidAt]
      const visFirstDev = pair.dev[visAt]
      const hidFirstDev = pair.dev[hidAt]
      const visName = useLatin ? `${visFirstLatin} ${surnameLatin}` : `${visFirstDev} ${surnameDev}`
      const hidName = useLatin ? `${hidFirstLatin} ${surnameLatin}` : `${hidFirstDev} ${surnameDev}`
      const texts = [
        `${visName} signed the deed.`,
        `${hidName} signed the deed.`,
        `${visFirstDev} ${surnameDev} ने हस्ताक्षर किए।`,
        `${hidFirstDev} ${surnameDev} ने हस्ताक्षर किए।`,
        `${hidFirstDev} ने कहा।`,
        `${visFirstDev} ने कहा।`,
      ]
      if (pair.latin !== undefined) {
        texts.push(`${visFirstLatin} ${surnameLatin} signed the deed.`, `${hidFirstLatin} ${surnameLatin} signed the deed.`,
          `${hidFirstLatin} signed.`, `${visFirstLatin} signed.`)
      }
      const guarded = withCaseNames(registerMatter(visName), texts, [personOf('h1', hidName)], stampOf().newId)
      const map = buildMaskMapFromParties(guarded.matter.parties)
      const scanned = texts.map((text) => {
        const masked = mask(text, map)
        const silent = findUnmasked(masked, map).length === 0
        const maskedTokens = new Set([...masked.matchAll(TOKEN)].map((match) => match[0].toLowerCase()))
        return { text, masked, silent, maskedTokens, tokens: [...text.matchAll(TOKEN)].map((match) => match[0]) }
      })
      for (const part of hidName.split(/\s+/u).filter((one) => one !== '')) {
        const forms = formsOf(part)
        for (const one of scanned) {
          if (!one.silent) continue
          for (const token of one.tokens) {
            if (!forms.has(token) && !forms.has(token.toLowerCase())) continue
            checked += 1
            expect(one.maskedTokens.has(token.toLowerCase()),
              JSON.stringify({ round, visible: visName, hidden: hidName, part, token, text: one.text, masked: one.masked })).toBe(false)
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100)
  }, 60_000)
})
