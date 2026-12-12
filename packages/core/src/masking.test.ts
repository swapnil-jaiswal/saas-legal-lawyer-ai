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

// U+095B (ज़) and U+0959 (ख़) are composition exclusions: NFC writes each as LETTER + NUKTA (U+091C U+093C, U+0916 U+093C).
const ZA_PRECOMPOSED = '\u095b'
const ZA_DECOMPOSED = '\u091c\u093c'
const KHA_PRECOMPOSED = '\u0959'
const KHA_DECOMPOSED = '\u0916\u093c'
const ZORVAN_DEV = `${ZA_PRECOMPOSED}\u094b\u0930\u0935\u0928`   // ज़ोरवन, invented
const KHAMIL_DEV = `${KHA_PRECOMPOSED}\u092e\u0940\u0932`        // ख़मील, invented

describe('normalised matching (blocker 1)', () => {
  it('knows that U+095B and U+0959 decompose under NFC', () => {
    expect(ZA_PRECOMPOSED.length).toBe(1)
    expect(ZA_PRECOMPOSED.normalize('NFC')).toBe(ZA_DECOMPOSED)
    expect(KHA_PRECOMPOSED.normalize('NFC')).toBe(KHA_DECOMPOSED)
  })

  it('masks a register name that is NFC while the typed text is not', () => {
    const m = buildMaskMap([ZORVAN_DEV])
    const typed = `${ZA_DECOMPOSED}\u094b\u0930\u0935\u0928`
    expect(mask(typed, m)).toBe('[[PARTY_1]]')
    // The entry is stored in NFC, which is the decomposed spelling for a composition exclusion.
    expect(findUnmasked(typed, m)).toEqual([ZORVAN_DEV.normalize('NFC')])
    expect(findUnmasked(typed, m)).toHaveLength(1)
    expect(unmask(mask(typed, m), m)).toBe(ZORVAN_DEV.normalize('NFC'))
  })

  it('masks a decomposed register name in NFC text, U+0959 too', () => {
    const typed = `${KHA_DECOMPOSED}\u092e\u0940\u0932`
    const m = buildMaskMap([typed])
    expect(mask(KHAMIL_DEV, m)).toBe('[[PARTY_1]]')
    expect(findUnmasked(KHAMIL_DEV, m)).toEqual([typed])
    expect(unmask(mask(KHAMIL_DEV, m), m)).toBe(typed)
  })

  it('keeps preview spans on the text the caller shows', () => {
    const m = buildMaskMap([ZORVAN_DEV])
    const text = `\u0935\u0939 ${ZA_DECOMPOSED}\u094b\u0930\u0935\u0928 \u0915\u0947 \u0938\u093e\u0925` // वह ज़ोरवन के साथ
    const p = previewMask(text, m)
    expect(p.masked).toBe('\u0935\u0939 [[PARTY_1]] \u0915\u0947 \u0938\u093e\u0925')
    expect(p.spans.map((s) => p.masked.slice(s.start, s.end))).toEqual(['[[PARTY_1]]'])
    expect(p.unmaskedHits).toEqual([])
  })
})

describe('combining marks belong to a word (point 2)', () => {
  const QAL = '\u0915\u093c\u0932' // क़ल, invented

  it('still finds the alias standing on its own', () => {
    expect(mask(QAL, buildMaskMap([QAL]))).toBe('[[PARTY_1]]')
  })

  it('does not find it inside a longer word that goes on with a vowel sign', () => {
    const m = buildMaskMap([QAL])
    const longer = `${QAL}\u093e\u0928\u093e` // क़लाना
    expect(mask(`${longer} \u0914\u0930 ${QAL}`, m)).toBe(`${longer} \u0914\u0930 [[PARTY_1]]`)
    expect(findUnmasked(longer, m)).toEqual([])
  })

  it('does not find it after the vowel sign of another word', () => {
    const m = buildMaskMap([QAL])
    const prefixed = `\u0936\u094d\u0930\u0940${QAL}` // श्रीक़ल
    expect(mask(prefixed, m)).toBe(prefixed)
    expect(findUnmasked(prefixed, m)).toEqual([])
  })
})

describe('name words joined by an address separator (blocker 3)', () => {
  const m = () => buildMaskMap(['Mirel Tandakar'])

  it('masks the local part of an address, a file name and a path', () => {
    // No mailbox is written in this file: an address's words are tested up to the '@' that follows them.
    expect(mask('mailto:mirel.tandakar', m())).toBe('mailto:[[PARTY_1]]')
    expect(mask('mirel.tandakar@', m())).toBe('[[PARTY_1]]@')
    expect(mask('mirel-tandakar-notice.pdf', m())).toBe('[[PARTY_1]]-notice.pdf')
    expect(mask('case/mirel_tandakar/memo', m())).toBe('case/[[PARTY_1]]/memo')
    expect(mask('https://example.com/mirel/tandakar', m())).toBe('https://example.com/[[PARTY_1]]')
  })

  it('takes one or more separators between the words', () => {
    expect(mask('mirel . .- tandakar', m())).toBe('[[PARTY_1]]')
  })

  it('the guard is stronger: any non-letter run, and zero-width characters', () => {
    for (const glue of ['()', '\u2026', ' \u2013 ', '\u200b', '\u200c', '\u200d', '\u2060', '\ufeff', '\u00ad']) {
      expect(findUnmasked(`mirel${glue}tandakar`, m()), glue).toEqual(['Mirel Tandakar'])
    }
  })

  it('ignores joiners inside a word, and keeps them in the advocate text', () => {
    const dev = buildMaskMap([ZORVAN_DEV])
    expect(mask(`${ZA_PRECOMPOSED}\u094b\u200d\u0930\u0935\u0928`, dev)).toBe('[[PARTY_1]]')
    const other = '\u0916\u093c\u094d\u200d\u0935\u0928' // ख़्वन with a ZWJ, invented
    expect(mask(`${ZA_PRECOMPOSED}\u094b\u0930\u0935\u0928 ${other}`, dev)).toBe(`[[PARTY_1]] ${other}`)
  })
})

describe('a possessive in capitals (point 4)', () => {
  const m = () => buildMaskMap(['Mirel Tandakar'])

  it('masks it and keeps the tail as typed', () => {
    expect(mask("MIREL TANDAKAR'S land", m())).toBe("[[PARTY_1]]'S land")
    expect(mask('MIREL TANDAKAR\u2019S land', m())).toBe('[[PARTY_1]]\u2019S land')
  })

  it('leaves nothing for the last guard', () => {
    const p = previewMask("MIREL TANDAKAR'S land", m())
    expect(p.masked).toBe("[[PARTY_1]]'S land")
    expect(p.unmaskedHits).toEqual([])
  })
})

describe('masking probes', () => {
  it('masks a longer name before the shorter name inside it', () => {
    const m = buildMaskMapFromParties([
      { id: 'p1', name: 'Mirel Tandakar', aliases: [], order: 1 },
      { id: 'p2', name: 'Tandakar', aliases: [], order: 2 },
    ])
    expect(mask('Mirel Tandakar v. Tandakar', m)).toBe('[[PARTY_1]] v. [[PARTY_2]]')
  })

  it('masks a one-word alias and the full name of one party the same way', () => {
    const m = buildMaskMapFromParties([{ id: 'p1', name: 'Orrin Vaskel Dunmore', aliases: ['Orrin'], order: 1 }])
    expect(mask('Orrin Vaskel Dunmore and Orrin', m)).toBe('[[PARTY_1]] and [[PARTY_1]]')
  })

  it('matches in any case', () => {
    expect(mask('mIrEl TaNdAkAr', map())).toBe(T2)
  })

  it('puts two names side by side behind two tokens', () => {
    expect(mask('Mirel Tandakar Zorvan Quillfeather', map())).toBe(`${T2} ${T1}`)
  })

  it('round trip: mask then unmask gives the typed text back', () => {
    const text = "Mirel Tandakar's appeal against Zorvan Quillfeather"
    expect(unmask(mask(text, map()), map())).toBe(text)
  })

  it('does not match inside an ordinary Latin word', () => {
    expect(mask('Mirelton Quillfeathers Tandakars', map())).toBe('Mirelton Quillfeathers Tandakars')
    expect(findUnmasked('Mirelton Quillfeathers Tandakars', map())).toEqual([])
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

  // The same defect as point 2, in the neighbouring helper: a mark belongs to the word it follows, so a decomposed
  // word is one word and not two.
  it('keeps a decomposed Latin word whole', () => {
    const text = 'Rae\u0308lle Quimbey signed the memo' // Raëlle, invented
    expect(suggestNames(text)).toContain(text.slice(0, text.indexOf(' signed')))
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
