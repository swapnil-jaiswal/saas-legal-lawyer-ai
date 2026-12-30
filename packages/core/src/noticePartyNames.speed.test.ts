import { describe, expect, it } from 'vitest'
import { nameIsMissingFrom } from './noticePartyNames'

const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}
const pickOne = <T,>(rand: () => number, list: readonly T[]): T => list[Math.floor(rand() * list.length)]!

const LATIN_ONSETS = ['bh', 'ch', 'dh', 'gh', 'jh', 'kh', 'nv', 'pr', 'rv', 'sh', 'tr', 'vr', 'zh',
  'k', 'm', 'n', 'r', 's', 't', 'v', 'y', 'd', 'l', 'p', 'g', 'j']
const LATIN_VOWELS = ['a', 'e', 'i', 'o', 'u', 'aa', 'ee', 'oo', 'ai', 'au']
const LATIN_ENDS = ['n', 'r', 'l', 'm', 's', 't', 'd', 'k', 'v', 'y', 'sh', '']
const HINDI_ONSETS = ['क', 'ख', 'ग', 'च', 'छ', 'ज', 'झ', 'ट', 'त', 'थ', 'द', 'ध', 'न', 'प', 'फ', 'ब', 'भ', 'म', 'य', 'र', 'ल', 'व', 'श', 'ष', 'स', 'ह']
const HINDI_MATRAS = ['', 'ा', 'ि', 'ी', 'ु', 'ू', 'े', 'ै', 'ो', 'ौ']
const HINDI_ENDS = ['', 'न', 'र', 'म', 'त', 'द', 'क', 'व', 'य', 'ल', 'स']

const madeLatinWord = (rand: () => number): string => {
  const raw = `${pickOne(rand, LATIN_ONSETS)}${pickOne(rand, LATIN_VOWELS)}${pickOne(rand, LATIN_ENDS)}`
  return raw[0]!.toUpperCase() + raw.slice(1)
}
const madeHindiWord = (rand: () => number): string =>
  `${pickOne(rand, HINDI_ONSETS)}${pickOne(rand, HINDI_MATRAS)}${pickOne(rand, HINDI_ENDS)}`
const madeName = (rand: () => number, hindi: boolean): string => {
  const word = hindi ? madeHindiWord : madeLatinWord
  const count = 1 + Math.floor(rand() * 3)
  return Array.from({ length: count }, () => word(rand)).join(' ')
}

describe('speed', () => {
  it('checks a nine-thousand word notice for fourteen parties in under a hundred milliseconds', () => {
    const rand = seededRandom(9000)
    const unique = Array.from({ length: 2250 }, () => madeLatinWord(rand).toLowerCase())
    const words = Array.from({ length: 9000 }, (_, at) => unique[at % unique.length]!)
    const text = words.join(' ')
    const names: string[] = []
    while (names.length < 14) names.push(madeName(rand, false))
    const started = performance.now()
    for (const name of names) nameIsMissingFrom([name], text)
    expect(performance.now() - started).toBeLessThan(100)
  })
})
