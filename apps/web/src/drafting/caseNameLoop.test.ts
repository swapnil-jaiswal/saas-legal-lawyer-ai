import { describe, expect, it } from 'vitest'
import type { CasePerson } from '@arzi/core/caseTypes'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { matterOf, personOf, stampOf } from '@arzi/core/caseFixtures'
import { buildMaskMapFromParties, findUnmasked, maskDeep } from '@arzi/core/masking'
import { emptyNameChoices, withWordChoice, type CaseNameChoices } from '@arzi/core/nameChoices'
import type { PaperLeaves } from '@arzi/core/caseNameDecisions'
import { guardRequest } from './caseNameGuard'

const visible = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }
const linked = () => matterOf({ docTypeId: 'petition', parties: [{ ...visible }],
  caseRegister: { version: 1, state: 'in', links: [] } } as unknown as Partial<MatterBodyV1>)

const PEOPLE: { person: CasePerson; en: string[]; hi: string[]; words: string[] }[] = [
  { person: personOf('p1', 'Mirel Tandakar', ['मिरेल टंडाकर']), en: ['Mirel Tandakar', 'Mirel', 'Tandakar'],
    hi: ['मिरेल टंडाकर', 'मिरेल', 'टंडाकर'], words: ['mirel', 'tandakar', 'मिरेल', 'टंडाकर'] },
  { person: personOf('p2', 'Kiran Bhandari', ['किरण भंडारी']), en: ['Kiran Bhandari', 'Kiran', 'Bhandari'],
    hi: ['किरण भंडारी', 'किरण', 'भंडारी'], words: ['kiran', 'bhandari', 'किरण', 'भंडारी'] },
  { person: personOf('p3', 'Siddhi Rao', ['सिद्धि राव']), en: ['Siddhi Rao', 'Siddhi', 'Rao'],
    hi: ['सिद्धि राव', 'सिद्धि', 'राव'], words: ['siddhi', 'rao', 'सिद्धि', 'राव'] },
]
const people = PEOPLE.map((entry) => entry.person)
const sensitive = [...new Set(PEOPLE.flatMap((entry) => entry.words))]

const rand32 = (seed: number): (() => number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const textAt = (rand: () => number): string => {
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)] as T
  const entry = pick(PEOPLE)
  const lang = rand() < 0.5 ? 'en' : 'hi'
  const term = pick(lang === 'en' ? entry.en : entry.hi)
  const word = pick(lang === 'en' ? entry.en : entry.hi).split(' ').at(-1) as string
  const pattern = Math.floor(rand() * 8)
  if (lang === 'en') {
    if (pattern === 0) return `${term} met the clerk.`
    if (pattern === 1) return `${term}2 signed the deed.`
    if (pattern === 2) return `X${term} paid today.`
    if (pattern === 3) return `${word.toLowerCase()}@example.com wrote.`
    if (pattern === 4) return `${term}.pdf is filed.`
    if (pattern === 5) return `${word}ji came.`
    if (pattern === 6) return `The clerk met ${term} and signed.`
    return `The ${term}s came.`
  }
  if (pattern === 0) return `${term} ने कहा।`
  if (pattern === 1) return `${term}ने कहा।`
  if (pattern === 2) return `${term}की आई।`
  if (pattern === 3) return `${term} द्वारा दिया।`
  if (pattern === 4) return `श्री ${term} आए।`
  if (pattern === 5) return `${term}जी आए।`
  if (pattern === 6) return `अदालत ने ${term} को बुलाया।`
  return `${term}2 ने कहा।`
}

const TEXTS: string[] = (() => {
  const rand = rand32(0x5eed1234)
  return Array.from({ length: 500 }, () => textAt(rand))
})()
const CHUNKS = 10
const CHUNK_SIZE = TEXTS.length / CHUNKS

const checkText = (text: string): void => {
  const at = '2031-03-01T10:00:00.000Z'
  let choices: CaseNameChoices = emptyNameChoices('c1')
  const leaves: PaperLeaves = {}
  let hideWords: string[] = []
  let matter = linked()
  let out: ReturnType<typeof guardRequest<{ text: string }>> | null = null
  for (let round = 0; round < 2; round += 1) {
    out = guardRequest({ matter, people, build: () => ({ text }), newId: stampOf('g').newId,
      names: { choices, leaves, hideWords } })
    matter = out.matter
    if (out.open.length === 0) break
    const nextHide = [...hideWords]
    for (const row of out.open) {
      for (const joined of row.joined) if (joined !== '' && !nextHide.includes(joined)) nextHide.push(joined)
      for (const person of people) {
        if (!row.people.includes(person.name)) continue
        choices = withWordChoice(choices, person.id, row.word, 'hide', at)
      }
    }
    hideWords = nextHide
  }
  expect(out, text).not.toBeNull()
  expect(out!.open, text).toEqual([])
  const map = buildMaskMapFromParties(out!.matter.parties)
  const masked = JSON.stringify(maskDeep(out!.request, map))
  expect(findUnmasked(masked, map), text).toEqual([])
  const folded = masked.toLocaleLowerCase()
  for (const word of sensitive) {
    const needle = word.toLocaleLowerCase()
    expect(folded.includes(needle), `${text} leaked ${word} in ${masked}`).toBe(false)
  }
}

describe('500 seeded invented texts, every row answered Hide', () => {
  for (let chunk = 0; chunk < CHUNKS; chunk += 1) {
    it(`chunk ${chunk + 1} of ${CHUNKS}: sends after at most two rounds with no word of a person of the case readable`, () => {
      const from = chunk * CHUNK_SIZE
      for (const text of TEXTS.slice(from, from + CHUNK_SIZE)) checkText(text)
    })
  }
})
