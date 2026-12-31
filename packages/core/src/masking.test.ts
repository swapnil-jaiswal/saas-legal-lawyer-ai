// Expects ./masking to export buildMaskMap, buildMaskMapFromParties, mask, unmask, maskDeep, unmaskDeep, findUnmasked, findUnknownTokens, previewMask, suggestNames, visibleNameParts
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import type { MaskMap } from './masking'
import {
  buildMaskMap, buildMaskMapFromParties, findPrintedTokens, findUnknownTokens, findUnmasked, mask, maskDeep, maskWithContext, previewMask,
  suggestNames, unmask, unmaskDeep, visibleNameParts,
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

  // The reader the download gate uses: it asks the register nothing, because nothing in the export puts a name back.
  it('findPrintedTokens reports every token that would print, the register regardless', () => {
    expect(findPrintedTokens(`${T1} and ${T2}`)).toEqual([T1, T2])
    expect(findPrintedTokens('see PARTY_7 here')).toEqual(['PARTY_7'])
    expect(findPrintedTokens('see [[party_7]] here')).toEqual(['[[party_7]]'])
    expect(findPrintedTokens('see [[ PARTY_ 7 ]] here')).toEqual(['[[ PARTY_ 7 ]]'])
    expect(findPrintedTokens('see [[PARTY_७]] here')).toEqual(['[[PARTY_७]]'])
    expect(findPrintedTokens('see [[ PARTY_ ७ ]] here')).toEqual(['[[ PARTY_ ७ ]]'])
    expect(findPrintedTokens(['see [[PARTY_', '١', ']] here'].join(''))).toEqual([['[[PARTY_', '١', ']]'].join('')])
    expect(findPrintedTokens(['see [[PARTY_', '１', ']] here'].join(''))).toEqual([['[[PARTY_', '１', ']]'].join('')])
    expect(findPrintedTokens(['see [[PARTY', '\u202f', '_1]] here'].join(''))).toEqual([['[[PARTY', '\u202f', '_1]]'].join('')])
    expect(findPrintedTokens(['see [[PARTY_1', '\u200b', ']] here'].join(''))).toEqual([['[[PARTY_1', '\u200b', ']]'].join('')])
    expect(findPrintedTokens(['see [[', '\n', 'PARTY_1]] here'].join(''))).toEqual([['[[', '\n', 'PARTY_1]]'].join('')])
    expect(findPrintedTokens('see [[PARTY__1]] here')).toEqual(['[[PARTY__1]]'])
    expect(findPrintedTokens(['see [[PARTY_1', '\u{E0020}', ']] x'].join(''))).toEqual([['[[PARTY_1', '\u{E0020}', ']]'].join('')])
    expect(findPrintedTokens('see PARTY_\u00AD1 x')).toEqual(['PARTY_\u00AD1'])
    expect(findPrintedTokens('The reply of [Respondent 1] is filed.')).toEqual([])
    expect(findPrintedTokens('The reply of [Party 1] is filed.')).toEqual([])
    // 50aecd18's scan matched the party_ part inside an underscore-joined word; kept as it was.
    expect(findPrintedTokens('my_party_1 paid the fee.')).toEqual(['party_1'])
    expect(findPrintedTokens('see ［［PARTY_1］］ x')).toEqual(['［［PARTY_1］］'])
    expect(findPrintedTokens(['see [[RESPONDENT_', '2', ']] here'].join(''))).toEqual([['[[RESPONDENT_', '2', ']]'].join('')])
    // A name in brackets and words in brackets are nobody's token: the export drops the brackets and the words stand.
    expect(findPrintedTokens('see [[the note]] and [[Zorvan Quillfeather]] and [[Annexure 1]] here')).toEqual([])
    // A word that is not one the app writes for a mark before a number is ordinary text, in any script.
    expect(findPrintedTokens('see [[SECTION १]] here')).toEqual([])
    expect(findPrintedTokens('see [[A १]] here')).toEqual([])
    expect(findPrintedTokens('see [[१२३]] here')).toEqual([])
    // A capitals word in double brackets without an underscore is still a printed token, as on main.
    expect(findPrintedTokens(['[[PARTY', '9', ']]'].join(''))).toEqual(['[[PARTY9]]'])
    expect(findPrintedTokens('The petitioner [[PARTY 1]] filed it.')).toEqual(['[[PARTY 1]]'])
    expect(findPrintedTokens('The petitioner [[PARTY1]] filed it.')).toEqual(['[[PARTY1]]'])
    expect(findPrintedTokens('The side [[RESPONDENT 2]] replied.')).toEqual(['[[RESPONDENT 2]]'])
    expect(findPrintedTokens('The side [[RESPONDENT2]] replied.')).toEqual(['[[RESPONDENT2]]'])
    expect(findPrintedTokens('The side [[Party 1]] and [[Respondent 1]] replied.')).toEqual([])
    expect(findPrintedTokens('plain invented words')).toEqual([])
    expect(findPrintedTokens('')).toEqual([])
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

describe('maskWithContext', () => {
  it('reads the word beside an alias from the page before it', () => {
    const m = buildMaskMapFromParties([{ id: 'a', name: 'Tavrin Qoshelle', aliases: ['Qoshelle'], order: 1 }])
    expect(maskWithContext('Qoshelle filed', m, 'S/o Balmir', '')).toBe('[[PARTY_2]] filed')
    expect(maskWithContext('Qoshelle filed', m, '', '')).toBe('[[PARTY_1]] filed')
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

// Point 1 (blocker, sol7 #2): an alias that begins or ends with punctuation is still a whole word. The word edges
// come from the letters the pattern really matches, so "R." never bites inside "Records" and "Rovan S." never bites
// inside "Rovan Stone". Point 2: the punctuation an alias carries is matched as typed, so unmask loses nothing.
const PUNCTUATED: P[] = [
  { id: 'pa', name: 'Rovan Selk', aliases: ['R.', 'Rovan S.'], order: 1 },
  { id: 'pb', name: 'Mirel Tandakar', aliases: [], order: 2 },
  { id: 'pc', name: 'Zorvan Quillfeather', aliases: ['M/s Zorvan', 'Z. Quillfeather'], order: 3 },
]

// A token is a whole word of the masked text: what stands on either side of it is never part of a word.
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u
const tokensIn = (text: string): { start: number; end: number }[] =>
  [...text.matchAll(/\[\[PARTY_\d+\]\]/g)].map((match) => ({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length }))

const insideAWord = (masked: string): string[] => {
  const bad: string[] = []
  for (const { start, end } of tokensIn(masked)) {
    const before = masked.slice(0, start).replace(/[\u200b-\u200d\u2060\ufeff\u00ad]+$/u, '')
    const after = masked.slice(end).replace(/^[\u200b-\u200d\u2060\ufeff\u00ad]+/u, '')
    if (WORD_CHAR.test(before.slice(-1))) bad.push(`${masked} → token starts after "${before.slice(-1)}"`)
    if (WORD_CHAR.test(after.slice(0, 1))) bad.push(`${masked} → token ends before "${after.slice(0, 1)}"`)
  }
  return bad
}

describe('an alias that ends or begins with punctuation (point 1, blocker)', () => {
  const m = () => buildMaskMapFromParties(PUNCTUATED)

  // text, masked, and what unmask puts back: the party's own name.
  const CASES: [string, string, string][] = [
    // left alone: the alias is not inside another word
    ['Records for Rovan Stone were copied', 'Records for Rovan Stone were copied', 'Records for Rovan Stone were copied'],
    ['Rovington Selk filed a caveat', 'Rovington Selk filed a caveat', 'Rovington Selk filed a caveat'],
    ['Xr. Selk wrote to the office', 'Xr. Selk wrote to the office', 'Xr. Selk wrote to the office'],
    ['Rs. Selk signed the memo', 'Rs. Selk signed the memo', 'Rs. Selk signed the memo'],
    ['R said nothing', 'R said nothing', 'R said nothing'],
    ['Mirelton met the Quillfeathers', 'Mirelton met the Quillfeathers', 'Mirelton met the Quillfeathers'],
    ['MirelTandakar was named in the index', 'MirelTandakar was named in the index', 'MirelTandakar was named in the index'],
    ['signed by Mirel. Tandakar then', 'signed by Mirel. Tandakar then', 'signed by Mirel. Tandakar then'],
    ['Quillfeathers, Tandakars and Selks attended', 'Quillfeathers, Tandakars and Selks attended', 'Quillfeathers, Tandakars and Selks attended'],
    // caught, and put back exactly
    ['Notice to Rovan Selk was served', 'Notice to [[PARTY_1]] was served', 'Notice to Rovan Selk was served'],
    ['Mirel Tandakar filed the reply', '[[PARTY_2]] filed the reply', 'Mirel Tandakar filed the reply'],
    ['the Zorvan Quillfeather memo', 'the [[PARTY_3]] memo', 'the Zorvan Quillfeather memo'],
    ['Mirel Tandakar, R. and Zorvan Quillfeather attended', '[[PARTY_2]], [[PARTY_1]] and [[PARTY_3]] attended',
      'Mirel Tandakar, Rovan Selk and Zorvan Quillfeather attended'],
    [`Mirel\u00adton met Mirel Tandakar`, `Mirel\u00adton met [[PARTY_2]]`, `Mirel\u00adton met Mirel Tandakar`],
    ['mirel.tandakar@', '[[PARTY_2]]@', 'Mirel Tandakar@'],
    // caught through punctuation the alias itself carries
    ['R. Sharma is the applicant', '[[PARTY_1]] Sharma is the applicant', 'Rovan Selk Sharma is the applicant'],
    ['Rovan S. filed the reply', '[[PARTY_1]] filed the reply', 'Rovan Selk filed the reply'],
    ['M/s Zorvan filed the reply', '[[PARTY_3]] filed the reply', 'Zorvan Quillfeather filed the reply'],
    ['the Z. Quillfeather memo', 'the [[PARTY_3]] memo', 'the Zorvan Quillfeather memo'],
    ['R. & Sons wrote', '[[PARTY_1]] & Sons wrote', 'Rovan Selk & Sons wrote'],
    ['R. Selk appeared', '[[PARTY_1]] Selk appeared', 'Rovan Selk Selk appeared'],
    ['the office of R.', 'the office of [[PARTY_1]]', 'the office of Rovan Selk'],
    [`the Z. Quillfeather's memo`, `the [[PARTY_3]]'s memo`, `the Zorvan Quillfeather's memo`],
    ['Zorvan Quillfeather, Rovan Selk and Mirel Tandakar', '[[PARTY_3]], [[PARTY_1]] and [[PARTY_2]]',
      'Zorvan Quillfeather, Rovan Selk and Mirel Tandakar'],
  ]

  it.each(CASES)('masks and restores %s', (text, masked, restored) => {
    expect(mask(text, m())).toBe(masked)
    expect(unmask(masked, m())).toBe(restored)
  })

  it('never starts or ends a match inside a word', () => {
    const offenders: string[] = []
    for (const [text] of CASES) offenders.push(...insideAWord(mask(text, m())))
    // Marked text too: the same check on the ordinary prose the brief names.
    for (const sentence of ['Records for Rovan Stone were copied', 'M/s Zorvan v. Rovan S. Selk']) {
      offenders.push(...insideAWord(mask(sentence, m())))
    }
    expect(offenders).toEqual([])
  })

  it('round-trips every sentence typed with the names the register spells out', () => {
    const canonical = [
      'Notice to Rovan Selk was served on Mirel Tandakar',
      "Zorvan Quillfeather's reply is on the file",
      'Rovan Selk and Zorvan Quillfeather attended, and Mirel Tandakar was absent',
      `the Mirel Tandakar\u200d file and the Zorvan Quillfeather memo`,
    ]
    for (const text of canonical) expect(unmask(mask(text, m()), m())).toBe(text)
  })

  it('keeps the guard on the side of refusing: a name it cannot mask is reported', () => {
    // The split form is not read as one name (point 2), so the looser guard refuses the text instead.
    expect(findUnmasked('signed by Mirel. Tandakar then', m())).toEqual(['Mirel Tandakar'])
    // A bare "R" left in the text is reported even though only "R." was registered.
    expect(findUnmasked('R attended', m())).toEqual(['R.'])
    expect(findUnmasked(mask('R. attended', m()), m())).toEqual([])
    // What the masker did catch leaves nothing behind, and what is not a name is not reported.
    for (const [text] of CASES) {
      if (text === 'R said nothing' || text === 'signed by Mirel. Tandakar then') continue
      const hits = findUnmasked(mask(text, m()), m())
      // Two names written as one word stay readable, so that form is refused as well.
      expect(hits, text).toEqual(text.startsWith('MirelTandakar') ? ['Mirel Tandakar'] : [])
    }
  })
  it('never finds the letters of a punctuation alias inside a longer word', () => {
    const m3 = buildMaskMapFromParties([
      { id: 'x', name: 'Rovan Selk', aliases: ['R.', 'Rovan S.'], order: 1 },
      { id: 'y', name: 'Zorvan Quillfeather', aliases: ['M/s Zorvan'], order: 2 },
    ])
    for (const word of ['Records', 'Rovington', 'Rovans', 'Selkar', 'Zorvane', 'Quillfeathers', 'M/sZorvans', 'Selky',
      'R2', 'Rs', 'Xr']) {
      expect(mask(word, m3), word).toBe(word)
    }
  })
})

describe('unmasking loses no character (point 2)', () => {
  const m = () => buildMaskMap(['Mirel Tandakar'])

  it('keeps a full stop between a name and the next word as typed', () => {
    const text = 'signed by Mirel. Tandakar then'
    expect(mask(text, m())).toBe(text)
    expect(unmask(mask(text, m()), m())).toBe(text)
  })

  it('keeps the full stop that ends a name and keeps masking the dotted forms', () => {
    expect(mask('mirel.tandakar@', m())).toBe('[[PARTY_1]]@')
    expect(mask('mirel . .- tandakar', m())).toBe('[[PARTY_1]]')
    const m2 = buildMaskMapFromParties([{ id: 'x', name: 'Rovan Selk', aliases: ['R.'], order: 1 }])
    expect(unmask(mask('R. Selk filed', m2), m2)).toBe('Rovan Selk Selk filed')
  })

  it('a joiner inside a longer word is no word end, and the guard refuses it', () => {
    const m2 = buildMaskMap(['Mirel'])
    for (const joiner of ['\u00ad', '\u200c', '\u200d', '\u2060']) {
      const longer = `Mirel${joiner}ton`
      expect(mask(longer, m2), joiner).toBe(longer)
      // The guard is looser than the masker: its edge is the neighbouring character itself, so a joiner never
      // hides a name from it. Refusing is the allowed branch.
      expect(findUnmasked(longer, m2), joiner).toEqual(['Mirel'])
      expect(unmask(mask(`Mirel${joiner} Tandakar`, m2), m2), joiner).toBe(`Mirel${joiner} Tandakar`)
    }
  })

  // A zero-width space and a byte-order mark are word separators, not joiners: they are never part of a word edge.
  it('a zero-width space or a byte-order mark never hides a name beside it', () => {
    const m2 = buildMaskMap(['Mirel'])
    for (const separator of ['\u200b', '\ufeff']) {
      const masked = mask(`Mirel${separator}ton`, m2)
      expect(masked, separator).toBe(`[[PARTY_1]]${separator}ton`)
      expect(findUnmasked(masked, m2), separator).toEqual([])
    }
  })

  it('a name split by a comma and a space stays refused by the guard', () => {
    expect(mask('Mirel, Tandakar', m())).toBe('Mirel, Tandakar')
    expect(findUnmasked('Mirel, Tandakar', m())).toEqual(['Mirel Tandakar'])
  })
})

// Point 1 (blocker, all three reviews): an invisible character directly beside a registered name must never let the
// name leave the browser. U+200B and U+FEFF are word separators, so the masker takes the name beside them; the other
// four may stay inside a word in the masker, and then the guard reports the name and the send is refused.
const INVISIBLES = ['\u200b', '\u200c', '\u200d', '\u2060', '\ufeff', '\u00ad']
const SEPARATORS = new Set(['\u200b', '\ufeff'])
const invisibleFree = (text: string): string => text.replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/gu, ' ')

// The name as a reader sees it once the invisible characters are read as separators: a whole word, not a prefix.
const readableIn = (text: string, name: string): boolean => {
  const words = name.normalize('NFC').split(' ').filter((word) => word !== '').map((word) => Array.from(word)
    .map((char) => char.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('[^\\p{L}\\p{M}\\p{N}]*'))
  const body = words.join('[^\\p{L}\\p{M}\\p{N}]+')
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${body}(?![\\p{L}\\p{M}\\p{N}])`, 'iu').test(invisibleFree(text))
}

const NAMED: [string, string, string, string][] = [
  // label, name, the word before it, the word after it
  ['one Latin word', 'Mirel', 'Shri', 'signed'],
  ['two Latin words', 'Mirel Tandakar', 'Shri', 'signed'],
  ['one Devanagari word', KHAMIL_DEV, '\u0936\u094d\u0930\u0940', '\u0928\u0947'],
  ['two Devanagari words', `${KHAMIL_DEV} ${ZORVAN_DEV}`, '\u0936\u094d\u0930\u0940', '\u0928\u0947'],
]

describe('an invisible character beside a name (blocker 1)', () => {
  const grid = NAMED.flatMap(([label, name, before, after]) => INVISIBLES.flatMap((joiner) => [
    [`${label}, ${JSON.stringify(joiner)} before`, `${before}${joiner}${name} ${after}`, name, joiner],
    [`${label}, ${JSON.stringify(joiner)} after`, `${name}${joiner}${after}`, name, joiner],
    [`${label}, ${JSON.stringify(joiner)} inside the name`,
      name.includes(' ') ? name.split(' ').join(joiner) : `${before}${joiner}${name}${joiner}${after}`, name, joiner],
  ]))

  it.each(grid)('%s', (label, text, name, joiner) => {
    const m = buildMaskMap([name])
    const masked = mask(text, m)
    const hits = findUnmasked(masked, m)
    if (SEPARATORS.has(joiner as string)) {
      // A word separator: the masker reaches the name, so nothing is left for the guard.
      expect(readableIn(masked, name as string)).toBe(false)
      expect(hits).toEqual([])
    } else if (label.endsWith('inside the name') && (name as string).includes(' ')) {
      // Two words with such a sign between them read as the same two words.
      expect(readableIn(masked, name as string)).toBe(false)
      expect(hits).toEqual([])
    } else {
      // Allowed to stay as typed, never allowed past the guard.
      expect(hits).toEqual([m.entries[0]!.original])
      expect(masked).toBe(text)
    }
  })

  // An invisible character inside one of the name's own words: the word reads whole on screen, so the name is in
  // the text. The masker may leave it, the guard must report it.
  it.each(NAMED.flatMap(([label, name]) => INVISIBLES.flatMap((joiner) => [
    [`${label} ${JSON.stringify(joiner)} inside the first word`, name.slice(0, 1) + joiner + name.slice(1), name],
    [`${label} ${JSON.stringify(joiner)} inside the last word`, `${name.slice(0, -1)}${joiner}${name.slice(-1)}`, name],
  ])))('%s', (_label, split, name) => {
    const m = buildMaskMap([name as string])
    expect(findUnmasked(split as string, m)).toEqual([m.entries[0]!.original])
  })

  // The property: if the name is still readable once the invisible characters are read as separators, the guard
  // reports it. A name that leaks is a name that is readable; the guard never lets one through silently.
  it('reports every name that stays readable, over names, joiners and neighbours', () => {
    const offenders: string[] = []
    for (const [, name, before, after] of NAMED) {
      const m = buildMaskMap([name])
      for (const joiner of INVISIBLES) {
        for (const glue of ['', ' ', '.']) {
          for (const text of [`${before}${joiner}${glue}${name}${glue}${after}`, `${name}${joiner}${glue}${after}`,
            `${before}${glue}${name}${joiner}${glue}${after}`, `${name}${joiner}${before}`, `${name}${glue}${after}${joiner}`,
            `${before} ${name.slice(0, 1)}${joiner}${name.slice(1)} ${after}`, `${before} ${name.slice(0, -1)}${joiner}${name.slice(-1)}`]) {
            const masked = mask(text, m)
            if (!readableIn(masked, name)) continue
            if (findUnmasked(masked, m).length === 0) offenders.push(`${JSON.stringify(text)} → ${JSON.stringify(masked)}`)
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('never lets a name through on the serialised body the guard reads', () => {
    const m = buildMaskMapFromParties([{ id: 'p', name: 'Mirel Tandakar', aliases: [], order: 1 }])
    for (const joiner of INVISIBLES) {
      const body = JSON.stringify(maskDeep({ text: `Deponent${joiner}Mirel Tandakar signed.` }, m))
      const hits = findUnmasked(body, m)
      if (SEPARATORS.has(joiner)) {
        expect(readableIn(body, 'Mirel Tandakar'), JSON.stringify(joiner)).toBe(false)
        expect(hits).toEqual([])
      } else {
        expect(hits, JSON.stringify(joiner)).toEqual(['Mirel Tandakar'])
      }
    }
  })
})

describe('the guard reads a text as the eye does', () => {
  const INVISIBLES = [0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x061c, 0x202a, 0x202e, 0x2060, 0x2063, 0x2068, 0x2069, 0x034f,
    0x180e, 0xfe0f, 0xfeff, 0x00ad, 0xe0020, 0x0640, 0x0002, 0x0003, 0x0007, 0x001f, 0x007f, 0x0085].map((code) => String.fromCodePoint(code))
  const NAMES = ['Mirel Tandakar', 'Zorvan', '\u0631\u06cc\u062d\u0627\u0646 \u062e\u0627\u0646', '\u0930\u093e\u092e \u0928\u093e\u0925', 'Ren\u00e9e Duval']

  it('reports a name with any invisible character at any place in it or beside it', () => {
    const missed: string[] = []
    for (const name of NAMES) {
      const map = buildMaskMapFromParties([{ id: 'p1', name, aliases: [], order: 0 }])
      const letters = Array.from(name)
      for (const invisible of INVISIBLES) {
        for (let at = 0; at <= letters.length; at += 1) {
          const typed = letters.slice(0, at).join('') + invisible + letters.slice(at).join('')
          const body = JSON.stringify(maskDeep({ text: `Signed by ${typed} today.` }, map))
          const clean = (JSON.parse(body) as { text: string }).text.replace(/[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}\u0640]/gu, '')
          if (clean.includes(name) && findUnmasked(body, map).length === 0) missed.push(`${name} ${invisible.codePointAt(0)?.toString(16) ?? ''} ${String(at)}`)
        }
      }
    }
    expect(missed).toEqual([])
  })

  it.each([
    ['a hyphen inside a word', 'Signed by Mirel Tan-dakar today.'],
    ['a word cut at a line end', 'Signed by Mirel Tan-\ndakar today.'],
    ['a word cut at a line end without a hyphen', 'Signed by Mirel Tan\ndakar today.'],
    ['a line break before the name', 'Signed by\nMirel Tandakar\ntoday.'],
    ['a control character between the words', 'Signed by Mirel\u0003Tandakar today.'],
    ['a heading in spaced letters', 'M I R E L  T A N D A K A R, the petitioner'],
    ['a space inside a word', 'Signed by Mirel Tan dakar today.'],
    ['a tab inside a word', 'Signed by Mirel Tan\tdakar today.'],
    ['a carriage return inside a word', 'Signed by Mirel Tan\rdakar today.'],
    ['a line separator inside a word', 'Signed by Mirel Tan\u2028dakar today.'],
    ['a spaced hyphen', 'Signed by Mirel Tan - dakar today.'],
    ['a half-spaced heading', 'MIREL T A N D A K A R, the petitioner'],
    ['a heading in spaced letters with one space throughout', 'M I R E L T A N D A K A R, the petitioner'],
  ])('finds a name behind %s in the request body', (_label, typed) => {
    const map = buildMaskMapFromParties([{ id: 'p1', name: 'Mirel Tandakar', aliases: [], order: 0 }])
    expect(findUnmasked(JSON.stringify({ text: typed }), map)).toEqual(['Mirel Tandakar'])
    const body = JSON.stringify(maskDeep({ text: typed }, map))
    expect(!/tan[^a-z]*(?:\\[nrt])?[^a-z]*dakar|t a n d a k a r/i.test(body) || findUnmasked(body, map).length === 1).toBe(true)
  })

  it.each(['The order of 3-4-2031 is void.\nThe petitioner prays.', 'A B C D are the annexures.', 'Re-\ninstatement is sought.',
    'C:\\records\\tandem was opened.', 'The State of U P filed a reply.',
    'A N N E X U R E  P-1', 'It is an and not a but.', 'The order was made by the Board; notice was not given.'])('leaves ordinary text alone: %s', (text) => {
    const map = buildMaskMapFromParties([{ id: 'p1', name: 'Mirel Tandakar', aliases: ['Ram Nath', 'Anne', 'Anand'], order: 0 }])
    expect(findUnmasked(JSON.stringify({ text }), map)).toEqual([])
  })

  it('says nothing about a text with invisible characters and no name', () => {
    const map = buildMaskMapFromParties([{ id: 'p1', name: 'Mirel Tandakar', aliases: ['R.'], order: 0 }])
    for (const invisible of INVISIBLES) expect(findUnmasked(`The${invisible} order ${invisible}is void.`, map)).toEqual([])
  })
})

describe('the forms a name takes in ordinary drafting', () => {
  const party = (name: string, ...aliases: string[]) => buildMaskMapFromParties([{ id: 'p1', name, aliases, order: 0 }])
  const leaves = (text: string, map: ReturnType<typeof party>) => {
    const body = JSON.stringify(maskDeep({ text }, map))
    return findUnmasked(body, map).length > 0 ? 'refused' : body.includes('[[PARTY_1]]') ? 'masked' : 'sent as typed'
  }

  it.each([
    ['Smt. Mirel Tandakar', 'Mirel Tandakar was dismissed.'],
    ['Late Shri Mirel Tandakar', 'Shri Mirel Tandakar was dismissed.'],
    ['\u0936\u094d\u0930\u0940\u092e\u0924\u0940 \u092e\u093f\u0930\u0947\u0932 \u0924\u0902\u0921\u0915\u0930', '\u092e\u093f\u0930\u0947\u0932 \u0924\u0902\u0921\u0915\u0930 \u0909\u092a\u0938\u094d\u0925\u093f\u0924 \u0925\u0947'],
    ['Mirel Tandakar @ Miru', 'Mirel Tandakar was dismissed.'],
    ['Mirel Tandakar @ Miru', 'Then Miru replied.'],
    ['Mirel Tandakar alias Miru', 'Then Miru replied.'],
    ['Mirel Tandakar r/o Lucknow', 'Mirel Tandakar was dismissed.'],
    ['Mirel Tandakar, s/o Rovan Selk', 'Mirel Tandakar was dismissed.'],
    ["Nerin D'Sorvil", 'Nerin D\u2019Sorvil was dismissed.'],
    ['Nerin D\u2019Sorvil', "Nerin D'Sorvil was dismissed."],
  ])('masks %s written as: %s', (registered, text) => {
    const map = party(registered)
    expect(leaves(text, map)).toBe('masked')
  })

  const register = (...names: string[]) => buildMaskMapFromParties(names.map((name, order) => ({ id: 'p' + String(order), name, aliases: [], order })))

  it('keeps a relative who is named in an entry apart from the party', () => {
    const map = register('Mirel Tandakar s/o Late Shri Joran Tandakar, r/o Lucknow')
    const text = 'Joran Tandakar is the father. The Lucknow Bench heard Mirel Tandakar.'
    expect(mask(text, map)).toBe('[[PARTY_2]] is the father. The Lucknow Bench heard [[PARTY_1]].')
    expect(unmask(mask('Joran Tandakar is the father.', map), map)).toBe('Joran Tandakar is the father.')
  })

  it('leaves a party who is also the husband or the father of another one their own number', () => {
    const map = register('Smt. Sita Varrow w/o Rovan Selk', 'Rovan Selk')
    expect(mask('Sita Varrow and Rovan Selk', map)).toBe('[[PARTY_1]] and [[PARTY_2]]')
    expect(unmask('[[PARTY_2]]', map)).toBe('Rovan Selk')
  })

  it('gives a father whom two parties share one number of his own', () => {
    const map = register('Anil Varrow s/o Joran Chand', 'Sunil Varrow son of Joran Chand')
    expect(mask('Sunil Varrow, son of Joran Chand, is the brother of Anil Varrow', map))
      .toBe('[[PARTY_2]], son of [[PARTY_3]], is the brother of [[PARTY_1]]')
    expect(unmask('[[PARTY_3]]', map)).toBe('Joran Chand')
  })

  it.each([
    ['M/s Zorvan Traders through its proprietor Kelan Brisk', 'Kelan Brisk is the proprietor.'],
    ['Arin Velo (minor) through his mother and natural guardian Smt. Sita Varrow', 'Smt. Sita Varrow signed for Arin Velo.'],
    ['ARIN VELO THROUGH HER NEXT FRIEND ROVAN SELK', 'Rovan Selk signed for Arin Velo.'],
    ['Joran Chand (since deceased)', 'Joran Chand appeared.'],
    ['Joran Chand (minor) (since deceased)', 'Joran Chand appeared.'],
    ['M/s Zorvan Traders through its Managing Director, Kelan Brisk', 'The managing director Kelan Brisk signed.'],
    ['Arin Velo (minor) through his mother and natural guardian, Smt. Sita Varrow', 'The guardian Sita Varrow signed.'],
    ['Smt. Sita Varrow w/o Rovan Nigam', 'Rovan Nigam is the husband of Sita Varrow.'],
    ['Arin Velo through his father Jagat Nigam', 'Jagat Nigam signed for Arin Velo.'],
    ['Zorvan Inter College through its Principal Dr. Rovan Selk', 'The principal Rovan Selk signed.'],
    ['M/s Zorvan Mills through its General Manager Kelan Brisk', 'The general manager Kelan Brisk signed.'],
    ['Zorvan Family through its Karta Rovan Selk', 'The karta Rovan Selk signed.'],
    ['M/s Zorvan Mills through Pairokar, Kelan Brisk', 'Kelan Brisk signed.'],
    ['Zorvan Gram Sabha through its Pradhan, Rovan Selk', 'The pradhan Rovan Selk signed.'],
    ['M/s Zorvan Traders through its proprietor Pradhan Nigam', 'Pradhan Nigam signed the reply.'],
    ['Zorvan Mills through its Typist Rovan Selk', 'Rovan Selk signed the memo.'],
    ['Zorvan Bank through its Constituted Attorney, Kelan Brisk', 'The attorney Kelan Brisk signed.'],
    ['Zorvan Trust through its Manager/Secretary, Kelan Brisk', 'Kelan Brisk signed.'],
    ['Zorvan Trust through its Manager-cum-Secretary Kelan Brisk', 'Kelan Brisk signed.'],
    ['Zorvan Mills through its Dispatch Lead, Kelan Brisk', 'Kelan Brisk signed.'],
    ['Zorvan Mills through its Head Clerk Rovan Selk', 'Rovan Selk signed.'],
    ['Arin Velo through his father Raj Nigam', 'Raj Nigam signed for Arin Velo.'],
    ['Arin Velo through his father, Jagat', 'Jagat signed for Arin Velo.'],
    ['M/s Zorvan Mills through Kelan Brisk, proprietor', 'Kelan Brisk signed.'],
    ['M/s Zorvan Traders through its authorised signatory, Rovan Selk and another', 'The authorised signatory Rovan Selk signed.'],
    ['Shri Ram', 'Ram filed an affidavit.'],
    ['Dr. Sen', 'Sen appeared.'],
    ['Sita Varrow c/o 12 Invented Lane, Lucknow, aged about 40 years', 'Sita Varrow lives at 12 Invented Lane, Lucknow.'],
  ])('hides every person and typed address in the field: %s', (name, text) => {
    const map = register(name)
    const masked = mask(text, map)
    expect(masked).not.toMatch(/Nigam|Pradhan|Raj|Jagat|Kelan|Brisk|Arin|Velo|Sita|Varrow|Joran|Chand|Rovan|Selk|Ram|Sen|Invented/)
    if (name !== name.toUpperCase()) expect(unmask(masked, map)).toBe(text)
  })

  it.each(['The State of U.P. through its Principal Secretary, Basic Education, Lucknow', 'Union of India through its Secretary, Ministry of Home Affairs',
    'Union of India through its Secretary, Home', 'State of U.P. through its Secretary, Irrigation', 'State of U.P. through Secretary, Panchayati Raj',
    'State of U.P. through Collector, Unnao', 'State of U.P. through its Principal Secretary, Medical Health and Family Welfare',
    'Union of India through General Manager, Northern Railway Board', 'M/s Zorvan Traders through its proprietor'])('never hides an office or a role: %s', (name) => {
    const ordinary = 'The secretary of the society, the managing director, the proprietor and the guardian wrote about the irrigation canal and the family home in Unnao to the principal secretary.'
    expect(mask(ordinary, register(name))).toBe(ordinary)
  })

  it('tells two parties with one main name apart where the text gives the whole field', () => {
    const map = register('Union of India through Secretary, Home', 'Union of India through Secretary, Finance')
    expect(mask('Union of India through Secretary, Finance filed a reply.', map)).toBe('[[PARTY_2]] filed a reply.')
  })

  it('reads a long table of numbers quickly with an address in the register', () => {
    const map = register('Sita Varrow r/o 12 Invented Lane, Lucknow', 'Joran Chand r/o 12 12 Invented Lane, Lucknow')
    const started = performance.now()
    expect(findUnmasked('12 '.repeat(100_000), map)).toEqual([])
    expect(performance.now() - started).toBeLessThan(3_000)
  })

  it('puts every sentence back exactly, whatever else stands in the name field', () => {
    const map = register('Smt. Mirel Tandakar w/o Rovan Selk, aged about 45 years, r/o 12 Invented Lane, Lucknow',
      'The State of U.P. through Principal Secretary, Basic Education, Lucknow', 'Union of India through Secretary, Home',
      'M/s Zorvan Traders through its proprietor Kelan Brisk')
    for (const text of ['Smt. Mirel Tandakar w/o Rovan Selk was appointed.', 'Mirel Tandakar was dismissed.', 'Rovan Selk is her husband.',
      'The State of U.P. through Secretary has failed to pay.', 'The State of U.P. filed no counter affidavit.',
      'The Union of India is a proforma respondent.', 'M/s Zorvan Traders supplied the uniforms.', 'M/s Zorvan Traders through its proprietor Kelan Brisk',
      'Smt. Mirel Tandakar w/o Rovan Selk, aged about 45 years, r/o 12 Invented Lane, Lucknow', 'The Lucknow Bench heard it.']) {
      const masked = mask(text, map)
      expect(findUnmasked(masked, map), text).toEqual([])
      expect(masked, text).not.toMatch(/Mirel|Rovan|Invented|Zorvan|Union|State of|Kelan/)
      expect(unmask(masked, map)).toBe(text)
    }
  })

  it.each(['The State of U.P. through Secretary, Home', 'Union of India', 'M/s Zorvan Traders', 'District Magistrate, Lucknow',
    'Board of Revenue, U.P. at Lucknow'])('adds no stray word for an office or a firm: %s', (name) => {
    const ordinary = 'The Secretary, the Magistrate and the Board at Lucknow heard the traders of India.'
    const map = register(name)
    expect(mask(ordinary, map)).toBe(ordinary)
    expect(findUnmasked(ordinary, map)).toEqual([])
  })

  it.each(['The petitionerMirel Tandakar was dismissed.', 'Mirel Tandakarson of Rovan', 'Mirel Tandakar1 was dismissed.',
    'Mirel Tandakar\u00b9 was dismissed.', 'Write to mireltandakar1985 at the office.', 'See Mirel_Tandakar2019.pdf',
    'Mirel Tandakarji was dismissed.', 'Write to mirel.tandakar1983 at the office.', 'See MirelTandakarDeed.pdf',
    'See /files/Mirel%20Tandakar.pdf', 'Mirel&nbsp;Tandakar was dismissed.', 'M&#105;rel Tandakar was dismissed.',
    '\uff2d\uff49\uff52\uff45\uff4c \uff34\uff41\uff4e\uff44\uff41\uff4b\uff41\uff52 was dismissed.', 'Mirel_1_Tandakar.docx', 'Mirel\u0966Tandakar was dismissed.'])('never sends as typed: %s', (text) => {
    expect(leaves(text, party('Mirel Tandakar'))).not.toBe('sent as typed')
  })

  it.each(['Tandakarji was dismissed.', 'The Tandakars were heard.', 'Tandakar2 was dismissed.'])('never sends a one-word name as typed: %s', (text) => {
    expect(leaves(text, party('Tandakar'))).not.toBe('sent as typed')
  })

  it.each([
    ['Rafiq Zorvan', 'The petitioner Ra\ufb01q Zorvan bought the plot.'],
    ['Joffra', 'Notice was served on Jo\ufb00ra.'],
    ['\u0632\u0648\u0631\u0648', '\ufeaf\ufeed\ufead\ufeed'],
    ['Ravi Das', 'Write to ravi.das1983 at the office.'],
    ['Ravi Das', 'See /files/Ravi%20Das.pdf'],
  ])('never sends %s in the characters a PDF or a link uses: %s', (registered, text) => {
    expect(leaves(text, party(registered))).not.toBe('sent as typed')
  })

  it.each([
    ['Ravi Das', 'A margin of 20%20 and 5% was kept; AT&T and R&D filed.'],
    ['Ramesh', 'Rameshwar deposed that he was present.'],
    ['Smt. Mirel Tandakar', 'The Smt. prefix is only a title.'],
    ['The State of U.P.', 'The state of the record is poor.'],
    ['Union of India', 'The union filed a reply for India.'],
  ])('leaves other words alone with %s in the register: %s', (registered, text) => {
    expect(leaves(text, party(registered))).toBe('sent as typed')
  })
})

describe('visibleNameParts', () => {
  type Named = { id: string; name: string; aliases: string[] };
  const QUILL: Named = { id: 'pa', name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'] };
  const TAND: Named = { id: 'pb', name: 'Mirel Tandakar', aliases: [] };

  it('names the surname left as typed, with the party it belongs to', () => {
    expect(visibleNameParts('Shri Tandakar replied.', [TAND])).toEqual([{ partyId: 'pb', word: 'Tandakar' }]);
  });

  it('names nothing once the full name is masked', () => {
    expect(visibleNameParts(mask('Mirel Tandakar replied.', map()), [MIREL, ZORVAN])).toEqual([]);
  });

  it('reads nothing out of a placeholder', () => {
    expect(visibleNameParts('[[PARTY_1]] was heard.', [{ id: 'px', name: 'Party Anand', aliases: [] }])).toEqual([]);
  });

  it('never offers a title, an ordinary word or a word of an office', () => {
    const offices: Named[] = [{ id: 'po', name: 'State Bank of India', aliases: [] },
      { id: 'pu', name: 'Union of India', aliases: [] },
      { id: 'pm', name: 'District Magistrate', aliases: [] }];
    expect(visibleNameParts('The Bank filed the Union reply; the Magistrate read the district file.', offices)).toEqual([]);
    expect(visibleNameParts('Shri Bank said so; the State and the Board were heard.', [TAND])).toEqual([]);
    expect(visibleNameParts('Late Zorvan was heard by the Board, the Bank and the Department.',
      [{ id: 'pa', name: 'Zorvan Quillfeather', aliases: [] }])).toEqual([{ partyId: 'pa', word: 'Zorvan' }]);
  });

  it('asks four letters of a word, and three in Devanagari', () => {
    expect(visibleNameParts('Ram replied.', [{ id: 'pc', name: 'Ram Kumar', aliases: [] }])).toEqual([]);
    expect(visibleNameParts('\u0930\u093e\u092e \u0928\u0947 \u0915\u0939\u093e',
      [{ id: 'pd', name: '\u0930\u093e\u092e \u0915\u0941\u092e\u093e\u0930', aliases: [] }]))
      .toEqual([{ partyId: 'pd', word: '\u0930\u093e\u092e' }]);
  });

  it('lists each pair once, in the order of the text, as the register spells it', () => {
    const text = 'The order was passed against tandakar; Quillfeather then filed; Tandakar replied.';
    expect(visibleNameParts(text, [QUILL, TAND])).toEqual([
      { partyId: 'pb', word: 'Tandakar' },
      { partyId: 'pa', word: 'Quillfeather' },
    ]);
  });

  it('names the same word once for each party that holds it', () => {
    const other: Named = { id: 'pe', name: 'Rovan Tandakar', aliases: [] };
    expect(visibleNameParts('Tandakar replied.', [TAND, other])).toEqual([
      { partyId: 'pb', word: 'Tandakar' },
      { partyId: 'pe', word: 'Tandakar' },
    ]);
  });


  // The fix is pushed from both sides: what must be named, and what must never be named.
  it.each([
    ['Tandakar signed.', 'Tandakar'],
    ['TANDaKAR signed.', 'Tandakar'],
    ['Tan\u00addakar signed.', 'Tandakar'],
    ['Tan\u200dda\u200ckar signed.', 'Tandakar'],
    ['Tandakar\u2019s signature.', 'Tandakar'],
    ['the Tandakar, the Quillfeather.', 'Tandakar'],
  ])('finds the word in %s', (text, word) => {
    expect(visibleNameParts(text, [TAND, QUILL]).map((part) => part.word)).toContain(word);
  });

  it.each([
    ['Tandakars signed.', [TAND]],
    ['Sun\u200bdakar signed.', [TAND]],
    ['Tan-dakar signed.', [TAND]],
    ['', [TAND]],
    ['Tandakar signed.', [] as Named[]],
    ['Tand\u093e\u0915\u0930 signed.', [TAND]],
  ])('never names a word in %s', (text, list) => {
    expect(visibleNameParts(text as string, list as Named[])).toEqual([]);
  });

  it('is a read only: the text and the map are left as they are', () => {
    const m: MaskMap = buildMaskMapFromParties([{ ...TAND, order: 1 }]);
    const before = JSON.stringify(m);
    const maskedText = mask('Mirel Tandakar replied; Tandakar signed.', m);
    expect(visibleNameParts(maskedText, [TAND])).toEqual([{ partyId: 'pb', word: 'Tandakar' }]);
    expect(mask('Mirel Tandakar replied; Tandakar signed.', m)).toBe(maskedText);
    expect(JSON.stringify(m)).toBe(before);
  });
});
