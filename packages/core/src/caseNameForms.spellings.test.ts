import { describe, expect, it } from 'vitest'
import { ENDINGS, findPieces, foldName, wordsOfForms } from './caseNameForms'

const person = (id: string, name: string, aliases: string[] = [], visible = false) =>
  ({ id, name, aliases, visible })

const forms = (out: ReturnType<typeof findPieces>) => out.hide.filter((piece) => piece.kind === 'form')
const rowOf = (out: ReturnType<typeof findPieces>, personId: string, word: string) =>
  out.rows.find((row) => row.personId === personId && row.word === word)

describe('forms with every kind of gap and cut', () => {
  it('finds a form across dots, hyphens, underscores, brackets, commas and dandas', () => {
    const people = [person('p1', 'Mirel Tandakar')]
    const texts = [
      'Mirel Tandakar', 'Mirel.Tandakar', 'Mirel_Tandakar', 'Mirel-Tandakar', 'Mirel (Tandakar)',
      '(Mirel) Tandakar', 'Mirel, Tandakar', 'Mirel। Tandakar', 'Mirel॥ Tandakar', 'Mirel\nTandakar',
      'Mirel\n\nTandakar', '"Mirel" Tandakar', 'Mirel/Tandakar',
    ]
    for (const text of texts) {
      const out = findPieces([text], people, { p1: {} })
      const found = forms(out)
      expect(found, text).toHaveLength(1)
      const piece = found[0]!
      expect(text.slice(piece.start, piece.end)).toBe(piece.text)
      expect(piece.text.toLowerCase()).toContain('mirel')
      expect(piece.text.toLowerCase()).toContain('tandakar')
    }
  })

  it('finds a form across any run of spaces, tabs and line ends', () => {
    const people = [person('p1', 'Mirel Tandakar')]
    expect(forms(findPieces(['Mirel      Tandakar'], people, { p1: {} }))).toHaveLength(1)
    expect(forms(findPieces(['Mirel       Tandakar'], people, { p1: {} }))).toHaveLength(1)
    expect(forms(findPieces(['Mirel\n\t\t        Tandakar'], people, { p1: {} }))).toHaveLength(1)
  })

  it('reads the same initials written with dots, spaces or joined', () => {
    const people = [person('p1', 'R.K. Sharma')]
    for (const text of ['R.K. Sharma took oath.', 'R. K. Sharma took oath.', 'RK Sharma took oath.', 'r.k. sharma took oath.']) {
      const out = findPieces([text], people, { p1: {} })
      const found = forms(out)
      expect(found, text).toHaveLength(1)
      expect(found[0]!.text.toLowerCase().replace(/[^a-z]/gu, '')).toBe('rksharma')
      expect(text.slice(found[0]!.start, found[0]!.end)).toBe(found[0]!.text)
    }
  })

  it('finds titles written with a dot in English and Hindi', () => {
    const english = [person('p1', 'Dr. Mirel Tandakar')]
    expect(forms(findPieces(['Dr. Mirel Tandakar signed.'], english, { p1: {} }))).toHaveLength(1)
    const hindi = [person('p2', 'डॉ. मिरेल राव')]
    const out = findPieces(['डॉ. मिरेल राव ने कहा।'], hindi, { p2: {} })
    const found = forms(out)
    expect(found).toHaveLength(1)
    expect(found[0]!.text).toBe('डॉ. मिरेल राव')
    expect(found[0]!.ending).toBe('ने')
  })

  it('finds a word cut once or many times by hyphen or soft hyphen at a line end', () => {
    const one = [person('p1', 'Quillfeather Rao')]
    const a = findPieces(['The Quill-\nfea-\nther Rao signed.'], one, { p1: {} })
    expect(forms(a).map((piece) => piece.text)).toEqual(['Quill-\nfea-\nther Rao'])

    const b = findPieces(['The Quill\u00AD\nfeather Rao signed.'], one, { p1: {} })
    expect(forms(b).map((piece) => piece.text)).toEqual(['Quill\u00AD\nfeather Rao'])

    const two = [person('p2', 'Tandakar Rao')]
    const c = findPieces(['The Tanda-\n\nkar Rao signed.'], two, { p2: {} })
    expect(forms(c).map((piece) => piece.text)).toEqual(['Tanda-\n\nkar Rao'])

    const d = findPieces(['The Quill\nfeather Rao signed.'], one, { p1: {} })
    expect(forms(d).map((piece) => piece.text)).toEqual(['Quill\nfeather Rao'])
  })

  it('keeps the offsets of a cut last word with its ending outside', () => {
    const people = [person('p1', 'Mohan Sharma')]
    const text = "Mohan Shar-\nma's house was sold."
    const out = findPieces([text], people, { p1: {} })
    const found = forms(out)
    expect(found).toHaveLength(1)
    const piece = found[0]!
    expect(piece.text).toBe('Mohan Shar-\nma')
    expect(piece.start).toBe(0)
    expect(piece.end).toBe(14)
    expect(piece.ending).toBe("'s")
    expect(piece.endingStart).toBe(14)
    expect(piece.endingEnd).toBe(16)
    expect(text.slice(piece.start, piece.end)).toBe(piece.text)
  })

  it('reads up to two endings, an apostrophe before an ending and जी between or after words', () => {
    const people = [person('p1', 'अनिल राव')]
    const texts: [string, string][] = [
      ['अनिल रावकोभी बोले।', 'कोभी'],
      ["अनिल राव'ने कहा।", "'ने"],
      ['अनिल रावजी ने कहा।', 'जी ने'],
      ['अनिल राव जी ने कहा।', 'जी ने'],
    ]
    for (const [text, ending] of texts) {
      const out = findPieces([text], people, { p1: {} })
      const found = forms(out)
      expect(found, text).toHaveLength(1)
      expect(found[0]!.ending, text).toBe(ending)
    }
    const middle = findPieces(['अनिल जी राव आए।'], people, { p1: {} })
    expect(forms(middle).map((piece) => piece.text)).toEqual(['अनिल जी राव'])

    const english = [person('p2', 'Mirel Tandakar')]
    const poss = findPieces(["Mirel Tandakarji's house."], english, { p2: {} })
    expect(forms(poss)).toHaveLength(1)
    expect(forms(poss)[0]!.text).toBe('Mirel Tandakar')
    expect(forms(poss)[0]!.ending).toBe("ji's")

    const word = findPieces(['रावजी ने कहा।'], people, { p1: { राव: 'hide' } })
    const wordPiece = word.hide.find((one) => one.kind === 'word')!
    expect(wordPiece.text).toBe('राव')
    expect(wordPiece.ending).toBe('जी ने')
  })
})

describe('folding the text as the name folds', () => {
  it('reads decomposed and compatibility spellings as the same name with exact original offsets', () => {
    const jose = [person('p1', 'José Dias')]
    const text = 'Jose\u0301 Dias came.'
    const out = findPieces([text], jose, { p1: {} })
    const found = forms(out)
    expect(found).toHaveLength(1)
    expect(found[0]!.text).toBe('Jose\u0301 Dias')
    expect(text.slice(found[0]!.start, found[0]!.end)).toBe('Jose\u0301 Dias')

    const wide = [person('p2', 'Mirel Tandakar')]
    const wideText = 'Ｍirel Tandakar came.'
    const wideOut = findPieces([wideText], wide, { p2: {} })
    expect(forms(wideOut)).toHaveLength(1)
    expect(forms(wideOut)[0]!.text).toBe('Ｍirel Tandakar')
  })

  it('skips invisible marks and reads a nukta inside the piece', () => {
    const people = [person('p1', 'Mirel Tandakar')]
    const lrm = findPieces(['Mi\u200Erel Tandakar came.'], people, { p1: {} })
    expect(forms(lrm)).toHaveLength(1)
    expect(forms(lrm)[0]!.text).toBe('Mi\u200Erel Tandakar')

    const zwsp = findPieces(['Mirel\u200BTandakar came.'], people, { p1: {} })
    expect(forms(zwsp)).toHaveLength(1)
    expect(forms(zwsp)[0]!.text).toBe('Mirel\u200BTandakar')

    const hindi = [person('p2', 'राज शर्मा')]
    const decomposed = 'राज\u093Cने कहा।'
    const decOut = findPieces([decomposed], hindi, { p2: { राज: 'hide' } })
    const piece = decOut.hide.find((one) => one.kind === 'word')!
    expect(piece.text).toBe('राज\u093C')
    expect(piece.end).toBe(4)
    expect(piece.ending).toBe('ने')
    expect(decomposed.slice(piece.start, piece.end)).toBe(piece.text)

    const composed = 'राज़ने कहा।'
    const compOut = findPieces([composed], hindi, { p2: { राज: 'hide' } })
    const compPiece = compOut.hide.find((one) => one.kind === 'word')!
    expect(composed.slice(compPiece.start, compPiece.end)).toBe('राज़')
    expect(compPiece.ending).toBe('ने')

    const nuktaForm = [person('p3', 'ज़ैद राव')]
    expect(forms(findPieces(['जैद राव आए।'], nuktaForm, { p3: {} }))).toHaveLength(1)
  })
})

describe('word choices', () => {
  it('asks about a word with no choice and folds choice keys before comparing', () => {
    const people = [person('p1', 'Mirel Tandakar', ['Rao'])]
    const lost = findPieces(['Rao left.', 'Tandakar spoke.'], people, {})
    expect(rowOf(lost, 'p1', 'rao')?.sentences).toEqual(['Rao left.'])
    expect(rowOf(lost, 'p1', 'tandakar')?.sentences).toEqual(['Tandakar spoke.'])

    const askKey = findPieces(['Rao left.'], people, { p1: { Rao: 'ask' } })
    expect(rowOf(askKey, 'p1', 'rao')?.sentences).toEqual(['Rao left.'])

    const disagree = findPieces(['Rao left.'], people, { p1: { Rao: 'ask', rao: 'hide' } })
    expect(disagree.hide.some((piece) => piece.kind === 'word' && piece.text === 'Rao')).toBe(true)
    const disagree2 = findPieces(['Rao left.'], people, { p1: { RAO: 'hide', Rao: 'ask' } })
    expect(disagree2.hide.some((piece) => piece.kind === 'word' && piece.text === 'Rao')).toBe(true)
  })
})

describe('rows and joined words', () => {
  it('gives a row for ask and hide at a digit border, at the start and inside an email or file name', () => {
    const people = [person('p1', 'Mirel Sharma')]
    for (const text of ['2Sharma came.', 'Sharma2 came.', '2Sharma2 came.']) {
      const out = findPieces([text], people, { p1: { sharma: 'hide' } })
      expect(out.hide.filter((piece) => piece.kind === 'word'), text).toEqual([])
      expect(rowOf(out, 'p1', 'sharma')?.sentences, text).toContain(text)
    }
    const file = findPieces(['MohanSharma.pdf'], people, { p1: { sharma: 'hide' } })
    expect(file.hide.filter((piece) => piece.kind === 'word')).toEqual([])
    expect(rowOf(file, 'p1', 'sharma')?.joined).toContain('mohansharma')

    const askedBorder = findPieces(['Tandakar2 spoke.'], [person('p2', 'Mirel Tandakar')], { p2: {} })
    expect(rowOf(askedBorder, 'p2', 'tandakar')?.sentences).toEqual(['Tandakar2 spoke.'])
  })

  it('treats ask with plain endings as the word itself and hide as a piece', () => {
    const people = [person('p1', 'अनिल राव')]
    const asked = findPieces(['रावने कहा।'], people, { p1: { राव: 'ask' } })
    const row = rowOf(asked, 'p1', 'राव')!
    expect(row.sentences).toEqual(['रावने कहा।'])
    expect(row.joined).toEqual([])

    const hidden = findPieces(['रावने कहा।'], people, { p1: { राव: 'hide' } })
    const piece = hidden.hide.find((one) => one.kind === 'word')!
    expect(piece.text).toBe('राव')
    expect(piece.ending).toBe('ने')
    expect(rowOf(hidden, 'p1', 'राव')).toBeUndefined()
  })

  it('handles की by a piece when clear and a row when the joined word stands as a name or is cut', () => {
    const clear = [person('p1', 'अनिल राव')]
    const pieceOut = findPieces(['रावकी बात।'], clear, { p1: { राव: 'hide' } })
    const piece = pieceOut.hide.find((one) => one.kind === 'word')!
    expect(piece.text).toBe('राव')
    expect(piece.ending).toBe('की')

    const nameContext = [person('p1', 'Mohan जान'), person('p2', 'Kiran शर्मा')]
    const rowOut = findPieces(['जानकी शर्मा ने कहा।'], nameContext, { p1: { जान: 'hide' } })
    expect(rowOf(rowOut, 'p1', 'जान')?.joined).toContain('जानकी')
    expect(rowOut.hide.filter((one) => one.kind === 'word' && one.personId === 'p1')).toEqual([])

    const cut = [person('p1', 'Mohan जान')]
    const cutOut = findPieces(['जान-\nकी आई।'], cut, { p1: { जान: 'hide' } })
    expect(rowOf(cutOut, 'p1', 'जान')?.joined).toContain('जानकी')
    expect(cutOut.hide.filter((one) => one.kind === 'word' && one.personId === 'p1')).toEqual([])
  })

  it('gives no row for a token already found as a piece', () => {
    const people = [person('p1', 'Mirel Tandakar')]
    const poss = findPieces(["Tandakar's house."], people, { p1: { tandakar: 'hide' } })
    const piece = poss.hide.find((one) => one.kind === 'word')!
    expect(piece.text).toBe('Tandakar')
    expect(piece.ending).toBe("'s")
    expect(rowOf(poss, 'p1', 'tandakar')).toBeUndefined()

    const ji = findPieces(['Tandakarji came.'], people, { p1: { tandakar: 'hide' } })
    const jiPiece = ji.hide.find((one) => one.kind === 'word')!
    expect(jiPiece.text).toBe('Tandakar')
    expect(jiPiece.ending).toBe('ji')
    expect(rowOf(ji, 'p1', 'tandakar')).toBeUndefined()
  })
})

describe('visible parties and short words', () => {
  it('lets a visible party suppress only by a form of two or more words', () => {
    const people = [person('p1', 'Mirel Rao'), person('p2', 'Asha Zed', ['Rao'], true)]
    const hidden = findPieces(['Rao came.'], people, { p1: { rao: 'hide' }, p2: {} })
    expect(hidden.hide.some((piece) => piece.personId === 'p1' && piece.text === 'Rao')).toBe(true)
    const asked = findPieces(['Rao came.'], people, { p1: { rao: 'ask' }, p2: {} })
    expect(rowOf(asked, 'p1', 'rao')?.sentences).toEqual(['Rao came.'])

    const covered = [person('p3', 'Mirel Tandakar'), person('p4', 'Tandakar Rao', [], true)]
    const coveredOut = findPieces(['Tandakar Rao signed.'], covered, { p3: { tandakar: 'hide' }, p4: {} })
    expect(coveredOut.hide.filter((piece) => piece.personId === 'p3' && piece.kind === 'word')).toEqual([])
    expect(rowOf(coveredOut, 'p3', 'tandakar')).toBeUndefined()
  })

  it('counts letters plus vowel signs and lists the left out words', () => {
    const out = wordsOfForms(person('p1', 'राज दे', ['K Rao', 'R.K. Sharma']))
    expect(out.words).toEqual(expect.arrayContaining(['राज', 'दे', 'rao', 'rk', 'sharma']))
    expect(out.notLookedForAlone).toEqual(expect.arrayContaining(['k']))
    const short = wordsOfForms(person('p2', 'क राव'))
    expect(short.words).toEqual(['राव'])
    expect(short.notLookedForAlone).toEqual(expect.arrayContaining(['क']))

    const out2 = findPieces(['दे आया।'], [person('p1', 'राज दे')], { p1: { दे: 'hide' } })
    expect(out2.hide.some((piece) => piece.text === 'दे')).toBe(true)
  })
})

describe('long texts and speed', () => {
  it('finds 20,000 hits in 200,000 characters without a full stop under 1 s', () => {
    const text = 'Rao spoke '.repeat(20_000)
    expect(text.length).toBe(200_000)
    const started = performance.now()
    const out = findPieces([text], [person('p1', 'Mirel Rao')], { p1: { rao: 'ask' } })
    const ms = performance.now() - started
    console.log(`caseNameForms long text: ${ms.toFixed(1)} ms for ${text.length} characters`)
    expect(rowOf(out, 'p1', 'rao')!.sentences.length).toBeGreaterThan(0)
    expect(ms).toBeLessThan(1000)
  })

  it('keeps a shown sentence to about 300 characters around the word', () => {
    const text = `${'word '.repeat(200)}Tandakar came ${'word '.repeat(200)}`
    const out = findPieces([text], [person('p1', 'Mirel Tandakar')], { p1: {} })
    const sentence = rowOf(out, 'p1', 'tandakar')!.sentences[0]!
    expect(sentence).toContain('Tandakar')
    expect(sentence.length).toBeLessThanOrEqual(310)
  })
})

describe('random spellings', () => {
  const rand32 = (seed: number): () => number => {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6D2B79F5) >>> 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  interface Template { words: string[]; lang: 'en' | 'hi'; initials?: boolean }
  const TEMPLATES: Template[] = [
    { words: ['Mirel', 'Tandakar'], lang: 'en' },
    { words: ['Zorvan', 'Quillfeather'], lang: 'en' },
    { words: ['Asha', 'Rao'], lang: 'en' },
    { words: ['Mohan', 'Sharma'], lang: 'en' },
    { words: ['José', 'Dias'], lang: 'en' },
    { words: ['अनिल', 'राव'], lang: 'hi' },
    { words: ['मोहन', 'शर्मा'], lang: 'hi' },
    { words: ['ज़ैद', 'राव'], lang: 'hi' },
    { words: ['राज', 'दे'], lang: 'hi' },
    { words: ['R.K.', 'Sharma'], lang: 'en', initials: true },
  ]
  const GAPS = [' ', '  ', '.', '_', '-', ', ', ' (', ') ', '। ', '॥ ', '\n', '\n\n', '-\n', '.\n', '  ,  ', ' / ']
  const CUTS = ['-\n', '\u00AD\n', '-\n\n']
  const SUFFIX = ['', '.', '. Signed.', ' today.', '।', ' ने कहा।', ', noted.']
  const PREFIX = ['', 'The clerk read ', 'Note: ', 'प्रार्थी ']
  const NUKTA_MAP: Record<string, string[]> = {
    'ज': ['ज', 'ज़', 'ज\u093C'], 'क': ['क', 'क़', 'क\u093C'], 'ड': ['ड', 'ड़', 'ड\u093C'],
    'फ': ['फ', 'फ़', 'फ\u093C'], 'र': ['र', 'ऱ', 'र\u093C'],
  }

  const vary = (rand: () => number, word: string, lang: string, initials: boolean): string => {
    let out = word
    if (word === 'R.K.') {
      const modes = ['R.K.', 'R. K.', 'RK', 'r.k.', 'R.K']
      return modes[Math.floor(rand() * modes.length)] as string
    }
    if (word === 'José' && rand() < 0.4) out = 'Jose\u0301'
    for (const [plain, options] of Object.entries(NUKTA_MAP)) {
      if (out.includes(plain) && rand() < 0.3) {
        const pick = options[Math.floor(rand() * options.length)] as string
        out = out.replace(plain, pick)
      }
    }
    if (lang === 'en' && rand() < 0.3) {
      const mode = Math.floor(rand() * 3)
      if (mode === 0) out = out.toUpperCase()
      else if (mode === 1) out = out.toLowerCase()
      else out = out.charAt(0).toLowerCase() + out.slice(1)
    }
    if (lang === 'en' && rand() < 0.15) {
      const first = out.charAt(0)
      const code = first.toUpperCase().charCodeAt(0)
      if (code >= 65 && code <= 90) {
        out = String.fromCharCode(0xFF21 + (code - 65)) + out.slice(1)
      }
    }
    if (!initials && rand() < 0.45) {
      const chars = Array.from(out)
      const boundaries: number[] = []
      for (let i = 1; i < chars.length; i++) {
        const prev = chars[i - 1] as string
        const next = chars[i] as string
        if (!/\p{M}/u.test(next) && prev !== '\u094D') boundaries.push(i)
      }
      if (boundaries.length > 0) {
        const at = boundaries[Math.floor(rand() * boundaries.length)] as number
        const marker = CUTS[Math.floor(rand() * CUTS.length)] as string
        out = chars.slice(0, at).join('') + marker + chars.slice(at).join('')
      }
    }
    return out
  }

  const varyEnding = (rand: () => number, text: string, lang: string): string => {
    const roll = rand()
    if (roll < 0.35) return text
    const pool = ENDINGS.filter((ending) => ending !== "'s")
    const count = rand() < 0.75 ? 1 : 2
    if (lang === 'en' && roll < 0.5) {
      const english = rand() < 0.5 ? "'s" : (rand() < 0.5 ? 'ji' : "ji's")
      return text + english
    }
    const first = pool[Math.floor(rand() * pool.length)] as string
    let suffix = first
    if (count === 2) {
      const second = ENDINGS[Math.floor(rand() * ENDINGS.length)] as string
      suffix += second
    }
    if (rand() < 0.2 && !suffix.startsWith("'")) suffix = `'${suffix}`
    if (rand() < 0.3 && !suffix.includes("'")) return `${text} ${suffix}`
    return text + suffix
  }

  it('finds every planted form and word across 2,000 random spellings', () => {
    const rand = rand32(20261224)
    const failures: string[] = []
    for (let n = 0; n < 2000 && failures.length < 5; n++) {
      const template = TEMPLATES[Math.floor(rand() * TEMPLATES.length)] as Template
      const people = [person('p1', template.words.join(' '))]
      const wholeForm = rand() < 0.55 || template.initials === true
      let planted: string
      if (wholeForm) {
        const parts = template.words.map((word) => vary(rand, word, template.lang, template.initials === true && word === 'R.K.'))
        if (template.initials) {
          const gap = GAPS[Math.floor(rand() * GAPS.length)] as string
          planted = `${parts[0]}${gap}${parts[1]}`
        } else {
          let joined = parts[0] as string
          for (let i = 1; i < parts.length; i++) {
            const gap = GAPS[Math.floor(rand() * GAPS.length)] as string
            joined += gap + (parts[i] as string)
          }
          planted = joined
        }
        planted = varyEnding(rand, planted, template.lang)
        const text = `${PREFIX[Math.floor(rand() * PREFIX.length)]}${planted}${SUFFIX[Math.floor(rand() * SUFFIX.length)]}`
        const out = findPieces([text], people, { p1: {} })
        const found = forms(out)
        if (found.length === 0) {
          failures.push(`form ${JSON.stringify(planted)} in ${JSON.stringify(text)}`)
          continue
        }
        for (const piece of out.hide) {
          if (text.slice(piece.start, piece.end) !== piece.text) failures.push(`offset ${JSON.stringify(planted)}`)
        }
      } else {
        const wordIndex = Math.floor(rand() * template.words.length)
        const baseWord = template.words[wordIndex] as string
        const foldedWord = foldName(baseWord)
        if (foldedWord.split(/[^\p{L}\p{M}']+/u).filter((one) => one !== '').join('') !== foldedWord) {
          // only words with at least two letters are offered alone
        }
        const offered = wordsOfForms(people[0]!).words
        if (!offered.includes(foldedWord)) continue
        let occurrence = vary(rand, baseWord, template.lang, false)
        occurrence = varyEnding(rand, occurrence, template.lang)
        const text = `${PREFIX[Math.floor(rand() * PREFIX.length)]}${occurrence}${SUFFIX[Math.floor(rand() * SUFFIX.length)]}`
        const choice = rand() < 0.5 ? 'hide' : 'ask'
        const choices = choice === 'hide' ? { p1: { [foldedWord]: 'hide' as const } } : { p1: { [foldedWord]: 'ask' as const } }
        const out = findPieces([text], people, choices)
        const piece = out.hide.some((one) => one.personId === 'p1' && text.slice(one.start, one.end) === one.text)
        const row = out.rows.some((one) => one.personId === 'p1' && one.word === foldedWord)
        if (!piece && !row) {
          failures.push(`word ${JSON.stringify(occurrence)} choice ${choice} in ${JSON.stringify(text)}`)
          continue
        }
        for (const one of out.hide) {
          if (text.slice(one.start, one.end) !== one.text) failures.push(`offset ${JSON.stringify(occurrence)}`)
        }
      }
    }
    expect(failures).toEqual([])
  })
})

describe('more joined spellings and visible titles', () => {
  it('keeps a line-end cut inside a form or word beside a joined ending', () => {
    const cases: {
      text: string; people: ReturnType<typeof person>[]; choices: Record<string, Record<string, 'hide' | 'ask'>>
      expected: string; ending: string
    }[] = [
      { text: 'Zorvan Quill-\nfeatherने कहा।', people: [person('p1', 'Zorvan Quillfeather')], choices: { p1: {} }, expected: 'Zorvan Quill-\nfeather', ending: 'ने' },
      { text: 'Kestre-\nlanji spoke.', people: [person('p1', 'Kestrelan')], choices: { p1: { kestrelan: 'hide' } }, expected: 'Kestre-\nlan', ending: 'ji' },
      { text: 'Mira Ra-\noने', people: [person('p1', 'Mira Rao')], choices: { p1: {} }, expected: 'Mira Ra-\no', ending: 'ने' },
      { text: 'रा-\nवने कहा।', people: [person('p1', 'राव')], choices: { p1: { राव: 'hide' } }, expected: 'रा-\nव', ending: 'ने' },
    ]
    for (const one of cases) {
      const out = findPieces([one.text], one.people, one.choices)
      const found = out.hide.filter((piece) => piece.text === one.expected && piece.ending === one.ending)
      expect(found, one.text).toHaveLength(1)
      expect(one.text.slice(found[0]!.start, found[0]!.end)).toBe(one.expected)
    }
  })

  it('gives a row for a hidden word with a plain ending whether it stands in a form or alone', () => {
    const inForm = findPieces(['रावने कहा।'], [person('p1', 'अनिल राव')], { p1: { राव: 'ask' } })
    expect(rowOf(inForm, 'p1', 'राव')?.sentences).toEqual(['रावने कहा।'])
    expect(inForm.hide).toEqual([])
    const alone = findPieces(['रावने कहा।'], [person('p1', 'राव')], { p1: { राव: 'ask' } })
    expect(rowOf(alone, 'p1', 'राव')?.sentences).toEqual(['रावने कहा।'])
    expect(alone.hide).toEqual([])
  })

  it('leaves the title off a visible party form before comparing it', () => {
    const people = [person('p1', 'Asha Quill'), person('p2', 'Shri Asha Rao', [], true)]
    for (const text of ['Asha Rao signed.', 'Shri Asha Rao signed.']) {
      const out = findPieces([text], people, { p1: { asha: 'hide' } })
      expect(out.hide, text).toEqual([])
      expect(rowOf(out, 'p1', 'asha'), text).toBeUndefined()
    }
  })

  it('finds a form across a dot, slash, hyphen and double danda', () => {
    const mira = [person('p1', 'Mira Rao')]
    for (const text of ['Mira.Rao', 'Mira/Rao', 'Mira-Rao']) {
      expect(forms(findPieces([text], mira, { p1: {} })).map((piece) => piece.text), text).toEqual([text])
    }
    const mirel = [person('p2', 'Mirel Tandakar')]
    expect(forms(findPieces(['Mirel॥ Tandakar'], mirel, { p2: {} })).map((piece) => piece.text)).toEqual(['Mirel॥ Tandakar'])
  })

  it('keeps a nukta at the end of a piece in both spellings', () => {
    const people = [person('p1', 'राज शर्मा')]
    const texts = ['\u0930\u093E\u095B\u0928\u0947 \u0915\u0939\u093E\u0964', '\u0930\u093E\u091C\u093C\u0928\u0947 \u0915\u0939\u093E\u0964']
    for (const text of texts) {
      const out = findPieces([text], people, { p1: { राज: 'hide' } })
      const piece = out.hide.find((one) => one.kind === 'word' && one.personId === 'p1')
      expect(piece, text).toBeDefined()
      expect(piece!.ending).toBe('ने')
      expect(text.slice(piece!.start, piece!.end)).toBe(piece!.text)
      expect(piece!.text.normalize('NFD')).toContain('\u093C')
    }
  })

  it('gives a row for a hidden word with की when the joined word can be a name, and a piece with का', () => {
    const jan = [person('p1', 'Mohan जान')]
    const ranOut = findPieces(['जानकी आई।'], jan, { p1: { जान: 'hide' } })
    expect(ranOut.hide.filter((one) => one.personId === 'p1')).toEqual([])
    const ran = rowOf(ranOut, 'p1', 'जान')
    expect(ran?.joined).toContain('जानकी')
    expect(ran?.sentences).toEqual(['जानकी आई।'])

    const ram = [person('p1', 'Mohan राम')]
    const ramOut = findPieces(['रामका आया।'], ram, { p1: { राम: 'hide' } })
    const piece = ramOut.hide.find((one) => one.kind === 'word' && one.personId === 'p1')
    expect(piece?.text).toBe('राम')
    expect(piece?.ending).toBe('का')
  })

  it('finds a one-word form with a mark inside in its own spelling', () => {
    expect(wordsOfForms(person('p1', 'Mira-Rao')).words).toContain('mira-rao')
    expect(wordsOfForms(person('p2', 'A.B.')).words).toContain('a.b.')

    const miraHide = findPieces(['Mira-Rao signed.'], [person('p1', 'Mira-Rao')], { p1: { 'Mira-Rao': 'hide' } })
    expect(miraHide.hide.map((piece) => piece.text)).toEqual(['Mira-Rao'])
    const miraAsk = findPieces(['Mira-Rao signed.'], [person('p1', 'Mira-Rao')], { p1: { 'Mira-Rao': 'ask' } })
    expect(miraAsk.hide).toEqual([])
    expect(rowOf(miraAsk, 'p1', 'mira-rao')?.sentences).toContain('Mira-Rao signed.')

    const abHide = findPieces(['A.B. signed.'], [person('p2', 'A.B.')], { p2: { 'A.B.': 'hide' } })
    expect(abHide.hide.map((piece) => piece.text)).toEqual(['A.B.'])
    const abAsk = findPieces(['A.B. signed.'], [person('p2', 'A.B.')], { p2: {} })
    expect(abAsk.hide).toEqual([])
    expect(rowOf(abAsk, 'p2', 'a.b.')).toBeDefined()
  })

  it('folds choice keys to one row and lets hide win', () => {
    const hindi = [person('p1', 'Mohan जोरवन')]
    const asked = findPieces(['जोरवन आए।'], hindi, { p1: { 'ज़ोरवन': 'ask', 'जोरवन': 'ask' } })
    expect(asked.rows.filter((one) => one.personId === 'p1' && one.word === 'जोरवन')).toHaveLength(1)
    const hidden = findPieces(['ज़ोरवन आए।'], hindi, { p1: { 'ज़ोरवन': 'ask', 'जोरवन': 'hide' } })
    expect(hidden.rows.filter((one) => one.personId === 'p1' && one.word === 'जोरवन')).toEqual([])
    expect(hidden.hide.some((one) => one.kind === 'word' && one.text === 'ज़ोरवन')).toBe(true)

    const latin = [person('p1', 'Mohan Kamal')]
    const latinAsked = findPieces(['Kamal आए।'], latin, { p1: { Kamal: 'ask', kamal: 'ask' } })
    expect(latinAsked.rows.filter((one) => one.personId === 'p1' && one.word === 'kamal')).toHaveLength(1)
    const latinHidden = findPieces(['Kamal आए।'], latin, { p1: { Kamal: 'ask', kamal: 'hide' } })
    expect(latinHidden.rows.filter((one) => one.personId === 'p1' && one.word === 'kamal')).toEqual([])
    expect(latinHidden.hide.some((one) => one.kind === 'word' && one.text === 'Kamal')).toBe(true)
  })

  it('gives a row for Ramji with ram hidden', () => {
    const out = findPieces(['Ramji came.'], [person('p1', 'Mohan Ram')], { p1: { ram: 'hide' } })
    expect(out.hide.filter((one) => one.personId === 'p1' && one.kind === 'word')).toEqual([])
    expect(rowOf(out, 'p1', 'ram')?.sentences).toEqual(['Ramji came.'])
  })
})

describe('shared words and sentences in long texts', () => {
  it('hides 200 people sharing Rao in 200,000 characters under 500 ms', () => {
    const people = Array.from({ length: 200 }, (_, i) =>
      person(`q${i}`, `Zorvan${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))} Quill`, ['Rao']))
    const choices: Record<string, Record<string, 'hide' | 'ask'>> = {}
    for (const one of people) choices[one.id] = { rao: 'hide' }
    const text = 'Rao spoke today and signed the note. '.repeat(6000).slice(0, 200_000)
    const started = performance.now()
    const out = findPieces([text], people, choices)
    const ms = performance.now() - started
    expect(out.hide.length).toBeGreaterThan(0)
    expect(out.rows).toEqual([])
    expect(ms).toBeLessThan(500)
  })

  it('gives 10,000 sentences for one word on ask under 500 ms', () => {
    const text = 'Rao spoke today. '.repeat(10_000)
    const started = performance.now()
    const out = findPieces([text], [person('p1', 'Mirel Rao')], { p1: { rao: 'ask' } })
    const ms = performance.now() - started
    expect(rowOf(out, 'p1', 'rao')?.sentences).toHaveLength(10_000)
    expect(ms).toBeLessThan(500)
  })
})

describe('forms and words with digits', () => {
  it('finds a whole form with digits as written in either script', () => {
    const cases: [string, string][] = [
      ['Person012 Rao12', 'Person012 Rao12'],
      ['3F Industries', '3F Industries'],
      ['Shree 108 Trust', 'Shree 108 Trust'],
      ['Flat2 Traders', 'Flat2 Traders'],
      ['क2ख राव1', 'क2ख राव1'],
      ['श्री 108 ट्रस्ट', 'श्री 108 ट्रस्ट'],
    ]
    for (const [name, planted] of cases) {
      const text = `The note read ${planted} today.`
      const out = findPieces([text], [person('p1', name)], { p1: {} })
      const found = forms(out)
      expect(found.map((piece) => piece.text), name).toEqual([planted])
      expect(text.slice(found[0]!.start, found[0]!.end), name).toBe(planted)
    }
  })

  it('cuts a single word with digits at the same borders, with its ending apart', () => {
    const single = [person('p1', 'Flat2')]
    const hide = findPieces(['Flat2ने कहा।'], single, { p1: { flat2: 'hide' } })
    const piece = hide.hide.find((one) => one.kind === 'word')!
    expect(piece.text).toBe('Flat2')
    expect(piece.ending).toBe('ने')
    const ask = findPieces(['Flat2 ने कहा।'], single, { p1: { flat2: 'ask' } })
    expect(ask.hide).toEqual([])
    expect(rowOf(ask, 'p1', 'flat2')?.sentences).toEqual(['Flat2 ने कहा।'])

    const digits = [person('p2', 'Person012')]
    const asked = findPieces(['Person012 came.'], digits, { p2: {} })
    expect(rowOf(asked, 'p2', 'person012')?.sentences).toEqual(['Person012 came.'])
    const hidden = findPieces(['Person012 came.'], digits, { p2: { person012: 'hide' } })
    expect(hidden.hide.map((one) => one.text)).toEqual(['Person012'])

    const ending = findPieces(['Person012 Rao12ने कहा।'], [person('p3', 'Person012 Rao12')], { p3: {} })
    const found = forms(ending)
    expect(found.map((one) => one.text)).toEqual(['Person012 Rao12'])
    expect(found[0]!.ending).toBe('ने')
  })
})

describe('bare initials of a form', () => {
  it('gives no piece and no row for two bare initials on Ask, but honours an explicit Hide of them', () => {
    const people = [person('p1', 'Kiran Zorawar Rao', ['K. Z. Rao'])]
    const asked = findPieces(['K. Z. signed the deed.'], people, {})
    expect(asked.hide).toEqual([])
    expect(asked.rows).toEqual([])
    const hidden = findPieces(['K. Z. signed the deed.'], people, { p1: { kz: 'hide' } })
    expect(hidden.hide.map((piece) => piece.text)).toEqual(['K. Z'])
    expect(hidden.rows).toEqual([])
    const dotted = findPieces(['K. Z. Rao signed the deed.'], people, { p1: {} })
    expect(forms(dotted).map((piece) => piece.text)).toEqual(['K. Z. Rao'])
    const joined = findPieces(['KZ Rao signed the deed.'], people, { p1: {} })
    expect(forms(joined).map((piece) => piece.text)).toEqual(['KZ Rao'])
  })
})

describe('random forms of letters, digits, dots, hyphens and apostrophes', () => {
  const rand32 = (seed: number): () => number => {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6D2B79F5) >>> 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  const pick = (rand: () => number, list: readonly string[]): string => list[Math.floor(rand() * list.length)] as string
  const LATIN = 'abcdefghijklmnopqrstuvwxyz'
  const CONSONANTS = ['क', 'ख', 'ग', 'घ', 'च', 'ज', 'ट', 'ड', 'त', 'द', 'न', 'प', 'ब', 'म', 'य', 'र', 'ल', 'व', 'श', 'स', 'ह']
  const MATRAS = ['', '', '', 'ा', 'ि', 'ी', 'ु', 'ू', 'े', 'ो', 'ं']
  const INNER = ['.', '-', "'", '.-', '--', "''", '-.', "'-"]
  const DIGITS = '0123456789'.split('')

  const alnum = (rand: () => number, lang: 'en' | 'hi', len: number): string => {
    let out = ''
    for (let i = 0; i < len; i++) {
      const roll = rand()
      if (lang === 'en') {
        const ch = LATIN[Math.floor(rand() * LATIN.length)] as string
        out += roll < 0.3 ? ch.toUpperCase() : ch
      } else if (roll < 0.12) {
        out += pick(rand, ['ज़', 'ज\u093C', 'क़', 'ड़', 'फ़'])
      } else {
        out += pick(rand, CONSONANTS) + pick(rand, MATRAS)
      }
    }
    return out
  }
  const word = (rand: () => number, lang: 'en' | 'hi'): string => {
    const pieces: string[] = []
    const count = 1 + Math.floor(rand() * 3)
    for (let i = 0; i < count; i++) {
      const roll = rand()
      if (roll < 0.22) pieces.push(pick(rand, DIGITS))
      else if (roll < 0.3) {
        const digs = 1 + Math.floor(rand() * 2)
        let out = ''
        for (let k = 0; k < digs; k++) out += pick(rand, DIGITS)
        pieces.push(out)
      } else pieces.push(alnum(rand, lang, 1 + Math.floor(rand() * 3)))
      if (i + 1 < count && rand() < 0.35) pieces.push(pick(rand, INNER))
    }
    let out = pieces.join('')
    if (out === '') out = 'ab'
    const core = out.replace(/[^\p{L}\p{N}]/gu, '')
    if (/^[A-Za-z]$/u.test(core)) out += pick(rand, LATIN.split(''))
    return out
  }

  it('finds every random form planted as it is written as a piece', () => {
    const rand = rand32(20261224)
    const failures: string[] = []
    for (let n = 0; n < 400 && failures.length < 5; n++) {
      const lang: 'en' | 'hi' = rand() < 0.5 ? 'en' : 'hi'
      const count = 2 + Math.floor(rand() * 2)
      const words: string[] = []
      for (let i = 0; i < count; i++) {
        const wordLang: 'en' | 'hi' = rand() < 0.15 ? (lang === 'en' ? 'hi' : 'en') : lang
        words.push(word(rand, wordLang))
      }
      const form = words.join(' ')
      const prefix = pick(rand, lang === 'en' ? ['', 'The clerk read ', 'Note: '] : ['', 'प्रार्थी '])
      const suffix = pick(rand, lang === 'en' ? ['.', ' signed.', ' came today.'] : ['।', ' ने कहा।'])
      const text = `${prefix}${form}${suffix}`
      const out = findPieces([text], [person('p1', form)], { p1: {} })
      const found = out.hide.some((piece) => piece.kind === 'form' && piece.text === form
        && text.slice(piece.start, piece.end) === piece.text)
      if (!found) {
        failures.push(`form ${JSON.stringify(form)} in ${JSON.stringify(text)}`)
        continue
      }
      for (const piece of out.hide) {
        if (text.slice(piece.start, piece.end) !== piece.text) failures.push(`offset ${JSON.stringify(form)}`)
      }
    }
    expect(failures).toEqual([])
  })
})
