// Expects ./masking to export buildMaskMap, buildMaskMapFromParties, mask, unmask, maskDeep, unmaskDeep, findUnmasked, findUnknownTokens, previewMask, suggestNames
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import type { MaskMap } from './masking'
import {
  buildMaskMap, buildMaskMapFromParties, findUnknownTokens, findUnmasked, mask, maskDeep, previewMask, suggestNames,
  unmask, unmaskDeep,
} from './masking'

type P = Pick<Party, 'id' | 'name' | 'aliases' | 'order'>
const ZORVAN: P = { id: 'pa', name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'], order: 1 }
const MIREL: P = { id: 'pb', name: 'Mirel Tandakar', aliases: [], order: 2 }
let cached: MaskMap | undefined
const map = (): MaskMap => (cached ??= buildMaskMapFromParties([MIREL, ZORVAN]))
const T1 = '[[PARTY_1]]'
const T2 = '[[PARTY_2]]'

describe('buildMaskMapFromParties', () => {
  it('numbers tokens by party order, not list order', () => {
    expect(mask('Zorvan Quillfeather', map())).toBe(T1)
    expect(mask('Mirel Tandakar', map())).toBe(T2)
  })

  it('gives an alias the token of its party and no token of its own', () => {
    const tokens = new Set(map().entries.map((e) => e.token))
    expect([...tokens].sort()).toEqual([T1, T2])
    expect(map().entries.find((e) => e.original === 'Z. Quillfeather')?.token).toBe(T1)
  })

  it('skips blank names and aliases', () => {
    const m = buildMaskMapFromParties([{ id: 'x', name: '  ', aliases: ['', ' '], order: 1 }, { ...MIREL, order: 2 }])
    expect(m.entries.every((e) => e.original.trim() !== '')).toBe(true)
    expect(mask('Mirel Tandakar', m)).toMatch(/^\[\[PARTY_\d+\]\]$/)
  })
})

describe('mask and unmask', () => {
  it('matches whole words only', () => {
    const m = buildMaskMap(['Mirel'])
    expect(mask('Mirelton and Mirel', m)).toBe(`Mirelton and ${m.entries[0]!.token}`)
  })

  it('is case-insensitive', () => {
    expect(mask('ZORVAN quillFEATHER signed', map())).toBe(`${T1} signed`)
  })

  it('tolerates any whitespace between words', () => {
    expect(mask('Zorvan \n\t  Quillfeather', map())).toBe(T1)
  })

  it('matches the longest name first', () => {
    const m = buildMaskMap(['Mirel', 'Mirel Tandakar'])
    const out = mask('Mirel Tandakar', m)
    expect(out).toMatch(/^\[\[PARTY_\d+\]\]$/)
    expect(out).not.toContain('Tandakar')
  })

  it("keeps the possessive 's outside the token", () => {
    expect(mask("Zorvan Quillfeather's house", map())).toBe(`${T1}'s house`)
  })

  it('unmask restores the first entry for a token', () => {
    expect(mask('Z. Quillfeather', map())).toBe(T1)
    expect(unmask(`${T1} and ${T2}`, map())).toBe('Zorvan Quillfeather and Mirel Tandakar')
  })

  it('does not mask identifying numbers', () => {
    const num = ['98', '7654', '3210'].join('')
    expect(mask(`Zorvan Quillfeather ${num}`, map())).toBe(`${T1} ${num}`)
  })
})

describe('maskDeep and unmaskDeep', () => {
  it('masks every string value and leaves keys and non-strings alone', () => {
    const v = { 'Mirel Tandakar': 'Mirel Tandakar', n: 3, ok: true, z: null, list: ['x Zorvan Quillfeather', { deep: 'Mirel Tandakar' }] }
    expect(maskDeep(v, map())).toEqual({ 'Mirel Tandakar': T2, n: 3, ok: true, z: null, list: [`x ${T1}`, { deep: T2 }] })
  })

  it('unmaskDeep reverses maskDeep', () => {
    const v = { a: ['Zorvan Quillfeather v. Mirel Tandakar'], b: { c: 'none' } }
    expect(unmaskDeep(maskDeep(v, map()), map())).toEqual(v)
  })
})

describe('guards', () => {
  it('findUnmasked reports a surviving name and nothing once masked', () => {
    expect(findUnmasked('notice to mirel  tandakar', map()).length).toBeGreaterThan(0)
    expect(findUnmasked(mask('notice to mirel  tandakar', map()), map())).toEqual([])
  })

  it('findUnknownTokens reports unknown and damaged tokens, never a known one', () => {
    expect(findUnknownTokens(`${T1} and ${T2}`, map())).toEqual([])
    expect(findUnknownTokens('see [[PARTY_9]]', map()).length).toBe(1)
    expect(findUnknownTokens('see [[PARTY_1] here', map()).length).toBe(1)
    expect(findUnknownTokens('see PARTY_1 here', map()).length).toBe(1)
  })
})

describe('previewMask', () => {
  it('spans index into the masked text', () => {
    const p = previewMask("Mirel Tandakar's appeal against Zorvan Quillfeather", map())
    expect(p.masked).toBe(`${T2}'s appeal against ${T1}`)
    expect(p.spans.map((s) => p.masked.slice(s.start, s.end))).toEqual([T2, T1])
    expect(p.spans.map((s) => s.token)).toEqual([T2, T1])
    expect(p.unmaskedHits).toEqual([])
  })

  it('warns about a phone number without redacting it or repeating it', () => {
    const phone = ['98', '765', '43210'].join('')
    const p = previewMask(`call ${phone}`, map())
    expect(p.warnings).toContain('phone')
    expect(p.masked).toContain(phone)
    expect(JSON.stringify(p.warnings)).not.toMatch(/\d/)
  })

  it('warns about an aadhaar-like number', () => {
    const id = ['2345', '6789', '0123'].join(' ')
    const p = previewMask(`id ${id}`, map())
    expect(p.warnings).toContain('aadhaar_like')
    expect(p.masked).toContain(id)
  })
})

describe('suggestNames', () => {
  it('suggests only text found in the input', () => {
    const text = 'The petitioner Shri Zorvan Quillfeather met Mirel Tandakar at the office.'
    const out = suggestNames(text)
    expect(out.some((s) => s.includes('Quillfeather'))).toBe(true)
    for (const s of out) expect(text.toLowerCase()).toContain(s.toLowerCase())
  })
})

// Seeded random check: no register name survives maskDeep in any case or spacing, in any field.
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('maskDeep random', () => {
  const parties: P[] = [
    ZORVAN, MIREL,
    { id: 'pc', name: 'Orrin Vaskel Dunmore', aliases: ['O. V. Dunmore', 'Orrin'], order: 3 },
    { id: 'pd', name: 'Lysa Brenwick', aliases: ['Lysa'], order: 4 },
  ]
  const names = parties.flatMap((p) => [p.name, ...p.aliases])
  const filler = ['the', 'order', 'dated', 'notice', 'land', 'at', 'Lucknow', 'and']
  const survives = (s: string) => names.some((n) => {
    const words = n.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    return new RegExp(`(^|[^A-Za-z0-9])${words.join('\\s+')}(?![A-Za-z0-9])`, 'i').test(s)
  })
  const strings = (v: unknown): string[] =>
    typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []

  it('leaves no name in any case or spacing, and round-trips canonical text', () => {
    const m = buildMaskMapFromParties(parties)
    const r = rng(23)
    const pick = <X,>(a: X[]) => a[Math.floor(r() * a.length)]!
    const vary = (n: string) => n.split(' ').map((w) => [...w].map((c) => (r() < 0.5 ? c.toUpperCase() : c.toLowerCase())).join(''))
      .join(pick([' ', '  ', '\n', '\t', ' \n ']))
    for (let round = 0; round < 200; round++) {
      const sentence = (variant: boolean) => Array.from({ length: 6 }, () => {
        if (r() < 0.4) {
          const n = pick(names)
          return (variant ? vary(n) : n) + (r() < 0.3 ? "'s" : '')
        }
        return pick(filler)
      }).join(' ')
      const build = (variant: boolean) => ({ a: sentence(variant), b: [sentence(variant), { c: sentence(variant) }], d: 7 })
      const varied = maskDeep(build(true), m)
      for (const s of strings(varied)) {
        expect(survives(s), s).toBe(false)
        expect(findUnmasked(s, m)).toEqual([])
      }
      const canonical = build(false)
      const firstOnly = JSON.parse(JSON.stringify(canonical).replace(/O\. V\. Dunmore|Orrin(?! Vaskel)/g, 'Orrin Vaskel Dunmore')
        .replace(/Z\. Quillfeather/g, 'Zorvan Quillfeather').replace(/Lysa(?! Brenwick)/g, 'Lysa Brenwick')) as typeof canonical
      expect(unmaskDeep(maskDeep(firstOnly, m), m)).toEqual(firstOnly)
    }
  })
})
