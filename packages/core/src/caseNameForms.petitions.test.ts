import { describe, expect, it } from 'vitest'
import { findPieces, foldName, wordsOfForms } from './caseNameForms'

type PersonIn = { id: string; name: string; aliases?: string[]; visible?: boolean }
type ChoicesIn = Record<string, Record<string, 'hide' | 'ask'>>
type PieceOut = {
  textIndex: number
  start: number
  end: number
  text: string
  ending: string
  endingStart: number | null
  endingEnd: number | null
  personId: string
  kind: 'form' | 'word'
}
type RowOut = { personId: string; word: string; sentences: string[]; joined: string[] }

// The only place this file reaches the module. A repaired module changes only this block.
const forms = {
  run(people: readonly PersonIn[], choices: ChoicesIn, text: string | readonly string[]): { hide: PieceOut[]; rows: RowOut[] } {
    const texts = typeof text === 'string' ? [text] : [...text]
    const result = findPieces(texts, people, choices)
    return {
      hide: result.hide.map((piece) => ({
        textIndex: piece.textIndex,
        start: piece.start,
        end: piece.end,
        text: piece.text,
        ending: piece.ending,
        endingStart: piece.endingStart,
        endingEnd: piece.endingEnd,
        personId: piece.personId,
        kind: piece.kind,
      })),
      rows: result.rows.map((row) => ({
        personId: row.personId,
        word: row.word,
        sentences: [...row.sentences],
        joined: [...row.joined],
      })),
    }
  },
  fold(text: string): string {
    return foldName(text)
  },
  wordsOf(person: PersonIn): { words: string[]; notLookedForAlone: string[] } {
    const out = wordsOfForms(person)
    return { words: [...out.words], notLookedForAlone: [...out.notLookedForAlone] }
  },
}

const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const LATIN_WORDS = [
  'Zorvath', 'Quillmere', 'Braskin', 'Velthor', 'Cindral', 'Dovrik', 'Eldmere', 'Farrowin',
  'Glimber', 'Harkov', 'Ilsbeth', 'Jorvak', 'Kelthar', 'Lumnis', 'Morvain', 'Nesbrik',
  'Orvath', 'Pelgrim', 'Quendal', 'Ravenscow', 'Soltrik', 'Talmere', 'Ulvarin', 'Vondrek',
  'Wrenfield', 'Xalvorn', 'Yarrowby', 'Zelmark', 'Ashenby', 'Bramblewick', 'Crosthane', 'Dunmorrow',
  'Emberly', 'Fenwicker', 'Gorsewood', 'Halloway', 'Ironvale', 'Junipero', 'Kestrelow', 'Larkhaven',
]

const HINDI_WORDS = [
  'झोरवन', 'क्विलमेर', 'ब्रास्किन', 'वेलथोर', 'सिंद्राल', 'दोव्रिक', 'एल्डमेर', 'फार्रोविन',
  'ग्लिम्बेर', 'हारकोव', 'इल्सबेथ', 'जोर्वक', 'केलथार', 'लुम्निस', 'मोरवैन', 'नेस्ब्रिक',
  'ओर्वथ', 'पेल्ग्रिम', 'क्वेन्दल', 'रावेन्स्को', 'सोल्त्रिक', 'ताल्मेर', 'उल्वारिन', 'वोन्द्रेक',
  'रेनफिल्ड', 'क्षाल्वोर्न', 'यार्रोबी', 'जेल्मार्क', 'आशेन्बी', 'ब्राम्बलविक', 'क्रोस्थाने', 'दुन्मोर्रो',
  'एम्बरली', 'फेनविकर', 'गोर्सवुड', 'हालोवे', 'आइरनवेल', 'जुनिपेरो', 'केस्ट्रेलो', 'लार्कहेवन',
]

type Template = (name: string) => string

const ENGLISH_TEMPLATES: Template[] = [
  (n) => `The clerk read the note of ${n} today. `,
  (n) => `An order was passed against ${n} in the matter. `,
  (n) => `The court heard ${n} and reserved the order. `,
  (n) => `A copy was sent to ${n} by the registry. `,
  (n) => `The counsel for ${n} filed the reply. `,
  (n) => `The record shows that ${n} signed the paper. `,
  (n) => `The application of ${n} came up for hearing. `,
  (n) => `The clerk read ${n}'s note and marked it. `,
]

const HINDI_TEMPLATES: Template[] = [
  (n) => `अदालत ने ${n} को तलब किया। `,
  (n) => `दफ्तर में ${n} का हस्ताक्षर देखा गया। `,
  (n) => `याचिका में ${n} द्वारा दिया गया कथन दर्ज है। `,
  (n) => `न्यायालय ने ${n} के विरुद्ध आदेश दिया। `,
  (n) => `${n}ने अपना उत्तर दाखिल किया। `,
  (n) => `${n}जीने कहा कि रिकॉर्ड पूरा है। `,
  (n) => `रजिस्ट्री से ${n} को सूचना भेजी गई। `,
]

const STANDALONE_EN: Template[] = [
  (n) => `The clerk spoke to ${n} briefly. `,
  (n) => `A note about ${n} was placed on the file. `,
]

const STANDALONE_HI: Template[] = [
  (n) => `लेखक ने ${n} को देखा। `,
  (n) => `${n} के नाम का उल्लेख पत्र में है। `,
]

interface Mention { personId: string; start: number; end: number }

const buildPetition = (
  seed: number,
  people: readonly PersonIn[],
  spellings: readonly (readonly string[])[],
  templates: readonly Template[],
  standalone: readonly Template[],
  targetLength: number,
): { text: string; mentions: Mention[]; choices: ChoicesIn } => {
  const rng = mulberry32(seed)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)] as T
  let text = ''
  const mentions: Mention[] = []
  const choices: ChoicesIn = {}
  const askPeople = people.slice(0, 4)
  for (const one of askPeople) {
    const first = (one.name.split(/\s+/)[0] ?? one.name)
    choices[one.id] = { [first]: 'ask' }
  }
  while (text.length < targetLength) {
    if (rng() < 0.08 && askPeople.length > 0) {
      const one = pick(askPeople)
      const first = (one.name.split(/\s+/)[0] ?? one.name)
      text += pick(standalone)(first)
      continue
    }
    const index = Math.floor(rng() * people.length)
    const one = people[index] as PersonIn
    const formsList = spellings[index] as readonly string[]
    const name = pick(formsList)
    const sentence = pick(templates)(name)
    const at = sentence.indexOf(name)
    const start = text.length + at
    mentions.push({ personId: one.id, start, end: start + name.length })
    text += sentence
  }
  return { text, mentions, choices }
}

const checkPetition = (built: { text: string; mentions: Mention[]; choices: ChoicesIn }, people: readonly PersonIn[]): void => {
  expect(built.text.length).toBeGreaterThanOrEqual(29_000)
  expect(built.text.length).toBeLessThan(33_000)
  const out = forms.run(people, built.choices, built.text)
  const found = new Set<string>()
  const formsOut = out.hide.filter((piece) => piece.kind === 'form')
  for (const piece of formsOut) found.add(`${piece.personId}|${piece.start}|${piece.end}`)
  const missed: string[] = []
  for (const mention of built.mentions) {
    const key = `${mention.personId}|${mention.start}|${mention.end}`
    if (!found.has(key)) missed.push(`${mention.personId}@${mention.start}:${built.text.slice(mention.start, mention.end)}`)
  }
  expect(missed.slice(0, 5)).toEqual([])
  expect(missed).toHaveLength(0)
  expect(out.rows.length).toBeLessThanOrEqual(12)
  for (const piece of out.hide) {
    expect(built.text.slice(piece.start, piece.end)).toBe(piece.text)
  }
}

const latinPeople = (): PersonIn[] => Array.from({ length: 20 }, (_, i) =>
  ({ id: `p${i}`, name: `${LATIN_WORDS[2 * i]} ${LATIN_WORDS[2 * i + 1]}` }))

const hindiPeople = (): PersonIn[] => Array.from({ length: 20 }, (_, i) =>
  ({ id: `p${i}`, name: `${HINDI_WORDS[2 * i]} ${HINDI_WORDS[2 * i + 1]}` }))

describe('case name forms: ten-page petitions', () => {
  it('finds every confirmed whole form in an English petition and keeps rows at most twelve', () => {
    const people = latinPeople()
    const spellings = people.map((one) => [one.name])
    const built = buildPetition(0x51a7, people, spellings, ENGLISH_TEMPLATES, STANDALONE_EN, 30_000)
    checkPetition(built, people)
  })

  it('finds every confirmed whole form in a Hindi petition and keeps rows at most twelve', () => {
    const people = hindiPeople()
    const spellings = people.map((one) => [one.name])
    const built = buildPetition(0x51a8, people, spellings, HINDI_TEMPLATES, STANDALONE_HI, 30_000)
    checkPetition(built, people)
  })

  it('finds every confirmed whole form in a mixed petition and keeps rows at most twelve', () => {
    const people = Array.from({ length: 20 }, (_, i) => {
      const name = `${LATIN_WORDS[2 * i]} ${LATIN_WORDS[2 * i + 1]}`
      const alias = `${HINDI_WORDS[2 * i]} ${HINDI_WORDS[2 * i + 1]}`
      return { id: `p${i}`, name, aliases: [alias] }
    })
    const spellings = people.map((one) => [one.name, ...(one.aliases ?? [])])
    const templates: Template[] = [...ENGLISH_TEMPLATES, ...HINDI_TEMPLATES]
    const standalone: Template[] = [...STANDALONE_EN, ...STANDALONE_HI]
    const built = buildPetition(0x51a9, people, spellings, templates, standalone, 30_000)
    checkPetition(built, people)
    // keep the folded spellings reachable through the helper without changing the check
    expect(forms.fold(people[0]!.name)).toBe(people[0]!.name.toLowerCase())
    expect(forms.wordsOf(people[0]!).words.length).toBeGreaterThanOrEqual(2)
  })
})
