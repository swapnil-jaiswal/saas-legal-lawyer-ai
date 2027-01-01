// Condition A: no name is sent in a new draft that the version before the repair hid, over 200 generated party
// lists in both scripts, and the text a new draft gets back hides nothing less. Invented names only.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import { buildMaskMapFromParties, mask } from './masking'

const FIRST = ['Zorvan', 'Mirel', 'Orel', 'Taron', 'Quill', 'Fen', 'Bram', 'Yara', 'Desh', 'Nilo']
const LAST = ['Tandakar', 'Selk', 'Quillfeather', 'Varrow', 'Mendal', 'Korel', 'Brant', 'Ostra', 'Pellow', 'Wymark']
const HI_FIRST = ['ज़ोरवन', 'मीरेल', 'ओरेल', 'तारोन', 'फ़ेन']
const HI_LAST = ['तंडकर', 'सेल्क', 'क्विलफ़ेदर', 'वैरो', 'मेंडल']

// A small deterministic generator so a failure can be repeated.
const makeRand = (seed: number) => {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}
const pick = <T,>(rand: () => number, list: readonly T[]): T => list[Math.floor(rand() * list.length)] as T

const generate = (seed: number): { parties: Party[]; texts: string[] } => {
  const rand = makeRand(seed)
  const hindi = seed % 3 === 0
  const first = hindi ? HI_FIRST : FIRST
  const last = hindi ? HI_LAST : LAST
  const surnames = [pick(rand, last), pick(rand, last), pick(rand, last)]
  const count = 2 + Math.floor(rand() * 5)
  const parties: Party[] = []
  for (let i = 0; i < count; i += 1) {
    const surname = pick(rand, surnames)
    const given = pick(rand, first)
    const kind = rand()
    let name = `${given} ${surname}`
    if (kind < 0.2) name = `${given} ${pick(rand, last)} ${rand() < 0.5 ? 'w/o' : 's/o'} ${pick(rand, first)} ${surname}`
    const aliases: string[] = []
    if (rand() < 0.55) aliases.push(surname)
    if (rand() < 0.25) aliases.push(`${given}`)
    if (rand() < 0.2) aliases.push(`${pick(rand, first)} ${surname}`)
    parties.push({ id: `p${i}`, role: i === 0 ? 'petitioner' : 'respondent', order: i + 1, name, aliases,
      description: '' })
  }
  if (rand() < 0.5) {
    parties.push({ id: 'hx', role: 'other_person', order: parties.length + 1, name: pick(rand, surnames),
      aliases: [], description: '', hidden: true })
  }
  const words = [...parties.flatMap((p) => [p.name, ...p.aliases]).flatMap((n) => (n ?? '').split(/\s+/)).filter((w) => w.length > 2)]
  const texts: string[] = []
  for (let i = 0; i < 2; i += 1) {
    const a = pick(rand, words)
    const b = pick(rand, words)
    const form = rand()
    if (hindi && form < 0.3) texts.push(`${a} ने ${b} को नोटिस भेजा।`)
    else if (hindi && form < 0.5) texts.push(`${a}को ${b}का नोटिस मिला।`)
    else if (form < 0.15) texts.push(`${a}'s notice reached the ${b}s.`)
    else if (form < 0.3) texts.push(`${a.toUpperCase()} says ${b} signed.`)
    else texts.push(`${a} and ${b} signed the notice.`)
  }
  return { parties, texts }
}

describe('condition A: a new draft hides everything today hides', () => {
  for (const [from, to] of [[1, 100], [101, 200]] as const) {
  it(`over 200 generated party lists in both scripts (${from}-${to})`, () => {
    let hiddenChecked = 0
    for (let seed = from; seed <= to; seed += 1) {
      const { parties, texts } = generate(seed)
      const oldMap = buildMaskMapFromParties(parties)
      const newMap = buildMaskMapFromParties(parties, { sharedWordOwnToken: true })
      const words = [...new Set(parties.flatMap((p) => [p.name, ...p.aliases])
        .flatMap((name) => (name ?? '').split(/[\s,]+/))
        .filter((word) => word.length > 2 && !/^(w\/o|s\/o)$/i.test(word)))]
      for (const text of texts) {
        const oldSent = mask(text, oldMap).toLowerCase()
        const newSent = mask(text, newMap).toLowerCase()
        for (const word of words) {
          const w = word.toLowerCase()
          if (oldSent.includes(w)) continue
          hiddenChecked += 1
          // Everything today hides is still hidden under the new mark.
          expect(newSent, `seed ${seed}: "${word}" in "${newSent}"`).not.toContain(w)
        }
        // Every token the new draft sends is one the new map knows; nothing is left half hidden.
        for (const token of newSent.match(/\[\[[^\]]+\]\]/g) ?? []) {
          expect(newMap.entries.some((entry) => entry.token.toLowerCase() === token), `seed ${seed}: ${token}`)
            .toBe(true)
        }
      }
    }
    expect(hiddenChecked).toBeGreaterThan(500)
  })
  }
})
