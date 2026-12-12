// Hostile name tests for the rule "no name of the register leaves the browser in readable form", with the text as a
// bad scan or a careless paste delivers it: a name with a line break, a hyphen, a page header or a table between its
// words; doubled and lost spaces; Devanagari with every matra, a nukta, a halant, a half letter and a joiner, in NFC
// and NFD; a postposition written against the name; a Hindi sentence with an English name and the reverse; capitals;
// and the forms a cause title gives a party (a number, "and others", "& Ors.", "through", "s/o", "aged about",
// brackets).
//
// Every case runs on the real ./masking code. Nothing here is faked: masking is pure, so it touches neither the
// network, nor Google Drive, nor the clock.
//
// The judge (asRead / wordsOf / readable / verdict below) shares no code with ./masking. It reads a text as a reader
// reads a bad scan: an invisible character and a page-number line are the gap between two words, a digit ends a word
// it stands in, and a name is a run of its whole words. A case passes when the text after masking either holds no
// name the judge can read, or holds a name that findUnmasked reports, so the send is refused. A readable name that
// nothing reports is a leak, and the one case of it met here is marked it.fails with a DEFECT comment.
//
// Decided points that are not reopened here: a different script on the other side (a Hindi name in the text while the
// register holds the English one), a surname or first name alone, a name with another letter on its end, look-alike
// letters, a nukta written or left out, and a Turkish dotted I.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import type { MaskMap } from './masking'
import { buildMaskMapFromParties, findUnmasked, mask, previewMask, unmask } from './masking'

type P = Pick<Party, 'id' | 'name' | 'aliases' | 'order'>

const party = (name: string, aliases: string[] = [], order = 1): P => ({ id: `p${String(order)}`, name, aliases, order })
const mapOf = (...parties: P[]): MaskMap => buildMaskMapFromParties(parties)
/** One party per name, numbered in the order given. */
const register = (...names: string[]): MaskMap => buildMaskMapFromParties(names.map((name, at) => party(name, [], at + 1)))
const T1 = '[[PARTY_1]]'

// ---- the judge: no code from ./masking ----

/** Characters that draw nothing: a joiner, a direction mark, a control character from a bad PDF. */
const INVISIBLE = /[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}\u0640]/gu
/** A line a scan puts between two pages: a page number, with or without the word Page, an index, a slash. */
const PAGE_LINE = /^[^\S\n]*(?:page\s*(?:no\.?\s*)?)?\d+(?:\s*(?:of|\/)\s*\d+)?[^\S\n]*$/iu

/** The text as a reader of a bad scan reads it: an invisible character and a page-number line are gaps. */
const asRead = (text: string): string => text.normalize('NFC').split('\n')
  .map((line) => (PAGE_LINE.test(line) ? ' ' : line.replace(INVISIBLE, ' '))).join('\n')

/** The words of a text: a run holding a digit is not a word (a footnote digit ends the word it stands in). */
const wordsOf = (text: string): string[] =>
  text.normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word !== '' && !/\p{N}/u.test(word)).map((word) => word.toLowerCase())

/** True when a reader can read the name in the text, as whole words in a row or with nothing between its words. */
const readable = (text: string, name: string): boolean => {
  const target = wordsOf(name)
  if (target.length === 0) return false
  const found = wordsOf(asRead(text))
  for (let at = 0; at + target.length <= found.length; at += 1) {
    if (target.every((word, step) => found[at + step] === word)) return true
  }
  return target.length > 1 && found.includes(target.join(''))
}

/** The names of the register that a reader can still read. */
const readableNames = (masked: string, map: MaskMap): string[] =>
  map.entries.map((entry) => entry.original).filter((name) => readable(masked, name))

type Verdict = 'masked' | 'refused' | 'typed' | 'LEAK'

/**
 * What happened to one text: the masker replaced something, or the guard refused the body, or the text went as typed
 * with no name a reader could find. A readable name that the guard does not report is the leak.
 */
const verdict = (text: string, map: MaskMap): Verdict => {
  const masked = mask(text, map)
  const refused = findUnmasked(JSON.stringify({ text: masked }), map).length > 0
  const readable_ = readableNames(masked, map).length > 0
  if (readable_ && !refused) return 'LEAK'
  if (refused) return 'refused'
  return masked !== text ? 'masked' : 'typed'
}

/** Every name in the register is hidden or the send is refused, and the text is never sent with a name readable. */
const expectPrivate = (text: string, map: MaskMap): void => {
  expect(verdict(text, map), JSON.stringify(text)).not.toBe('LEAK')
  if (verdict(text, map) === 'typed') expect(readableNames(text, map), JSON.stringify(text)).toEqual([])
}

// ---- Devanagari, invented words ----

// मिरेल तंडकर: the Hindi spelling of the invented party Mirel Tandakar. ख़मील and ज़ोरवन are invented too.
const DEV_MIREL = '\u092e\u093f\u0930\u0947\u0932'                       // मिरेल
const DEV_TANDAKAR = '\u0924\u0902\u0921\u0915\u0930'                    // तंडकर
const DEV_NAME = `${DEV_MIREL} ${DEV_TANDAKAR}`
const DEV_QUILL = '\u091c\u093c\u094b\u0930\u0935\u0928'                 // ज़ोरवन, ja + nukta
const DEV_TANDAKAR_KHA = '\u0916\u093c\u092e\u0940\u0932'                // ख़मील, kha + nukta
const NUKTA_ROW = '\u091d\u095c\u0942\u0932\u0940'                       // झड़ूली, invented, DDA precomposed
const SHRI = '\u0936\u094d\u0930\u0940'
const NE = '\u0928\u0947'

describe('the judge itself', () => {
  // A judge that cannot see a name would pass every case below for the wrong reason.
  it('reads a name through a gap a scan leaves, and through a page-number line', () => {
    for (const form of ['Mirel Tandakar', 'Mirel\nTandakar', 'Mirel\tTandakar', 'Mirel  Tandakar', 'Mirel\u200bTandakar',
      'Mirel\nPage 3 of 12\nTandakar', 'Mirel\n3 of 12\nTandakar', 'MirelTandakar']) {
      expect(readable(form, 'Mirel Tandakar'), JSON.stringify(form)).toBe(true)
    }
  })

  it('does not read a name where its letters only begin or end a longer word', () => {
    for (const form of ['Mirelton Tandakar', 'Mirel Tandakars', 'Tandakar Mirel']) {
      expect(readable(form, 'Mirel Tandakar'), form).toBe(false)
    }
    // A comma between the words is a gap a reader crosses, so this one is a name.
    expect(readable('Mirel, Tandakar', 'Mirel Tandakar')).toBe(true)
  })

  it('reads a page-number line as a gap but a line of prose as prose', () => {
    expect(readable('Mirel\nPage 3 of 12\nTandakar', 'Mirel Tandakar')).toBe(true)
    expect(readable('Mirel\nsee note\nTandakar', 'Mirel Tandakar')).toBe(false)
  })
})

// ---- 1. a bad scan and a careless paste ----

describe('a bad scan or a careless paste, Latin names', () => {
  const map = (): MaskMap => register('Mirel Tandakar', 'Zorvan Quillfeather', 'Rovan Selk')

  it.each([
    ['a line break between the words', 'Signed by Mirel\nTandakar today.'],
    ['a CRLF break', 'Signed by Mirel\r\nTandakar today.'],
    ['two blank lines between the words', 'Signed by Mirel\n\nTandakar today.'],
    ['doubled spaces', 'Signed by Mirel  Tandakar today.'],
    ['a run of spaces and a tab', 'Signed by Mirel \t  Tandakar today.'],
    ['a table cell break', 'Signed by Mirel\tTandakar today.'],
  ])('masks a name broken by %s', (_label, text) => {
    // The words around the name are the advocate's own text, character for character.
    expect(mask(text, map())).toBe(`Signed by ${T1} today.`)
    expect(findUnmasked(JSON.stringify({ text: mask(text, map()) }), map())).toEqual([])
  })

  it('masks the words of a name in separate cells of a table', () => {
    expect(mask('Name\nMirel\nTandakar\nZorvan\nQuillfeather', map()))
      .toBe(`Name\n${T1}\n[[PARTY_2]]`)
    expect(mask('| Rovan | Selk |', map())).toBe('| Rovan | Selk |')
  })

  it('masks a hyphenated name, whichever way the register spells it', () => {
    const hyphen = register('Mirel-Tandakar')
    expect(mask('Mirel Tandakar appeared', hyphen)).toBe(`${T1} appeared`)
    expect(mask('Mirel-Tandakar appeared', hyphen)).toBe(`${T1} appeared`)
    expect(mask('Mirel-Tandakar appeared', map())).toBe(`${T1} appeared`)
  })

  it.each([
    ['a word cut over a line with a hyphen', 'Mirel Tan-\ndakar'],
    ['a word cut over a line without one', 'Mirel Tan\ndakar'],
    ['a soft hyphen at the line end', 'Mirel Tan\u00ad\ndakar'],
    ['a word cut with a spaced hyphen', 'Mirel Tan - dakar'],
    ['a word cut with a non-breaking hyphen', 'Mirel Tan\u2010\ndakar'],
    ['a space lost in the paste', 'MirelTandakar'],
    ['a word of a column fence', '| Mirel | Tandakar |'],
  ])('does not send a name whose letters %s', (_label, typed) => {
    const text = `Signed by ${typed} today.`
    expect(verdict(text, map())).not.toBe('LEAK')
    // The masker cannot read this form, so the guard refuses the body: nothing is sent.
    expect(findUnmasked(JSON.stringify({ text: 'Signed by ' + typed }), map()).length).toBeGreaterThan(0)
  })

  // DEFECT: a page header or a markup cell between the two halves of a name is a gap neither the masker nor the
  // guard can cross, so the name leaves the browser in readable form ("Mirel\nPage 3 of 12\nTandakar"). Nothing
  // here changes the source: the smallest fix belongs to the masker's owner (see H1-NOISE.progress.txt).
  it('never sends a name split by a page header or a markup cell', () => {
    for (const typed of ['Mirel\nPage 3 of 12\nTandakar', 'Mirel\nPage No. 3\nTandakar', 'Mirel\n3 of 12\nTandakar',
      '<td>Mirel</td><td>Tandakar</td>']) {
      expect(verdict(`Signed by ${typed} today.`, map()), JSON.stringify(typed)).not.toBe('LEAK')
    }
  })

  it('masks a name whose words the scan set a long way apart', () => {
    expect(mask('Mirel ......... Tandakar appeared', map())).toBe(`${T1} appeared`)
    expect(mask('Mirel \u2022 Tandakar appeared', map())).toBe('Mirel \u2022 Tandakar appeared')
    expect(findUnmasked('Mirel \u2022 Tandakar', map())).toEqual(['Mirel Tandakar'])
  })

  it('masks the name in capitals, wherever the words are broken', () => {
    expect(mask('MIREL\nTANDAKAR was dismissed.', map())).toBe(`${T1} was dismissed.`)
    expect(mask('ZORVAN\t\tQUILLFEATHER filed.', map())).toBe('[[PARTY_2]] filed.')
    expect(mask('ROVAN SELK & ORS.', map())).toBe('[[PARTY_3]] & ORS.')
  })

  it('leaves a scanned sentence without a name exactly as typed', () => {
    const text = 'Paragraph 4\n\n  of the petition reads:\r\nThe order is void.'
    expect(mask(text, map())).toBe(text)
    expect(findUnmasked(JSON.stringify({ text }), map())).toEqual([])
  })

  it('keeps the preview spans on the masked text a scan produces', () => {
    const text = 'Signed by Mirel\nTandakar today.'
    const preview = previewMask(text, map())
    expect(preview.masked).toBe(`Signed by ${T1} today.`)
    expect(preview.spans.map((span) => preview.masked.slice(span.start, span.end))).toEqual([T1])
    expect(preview.unmaskedHits).toEqual([])
  })
})

// ---- 2. Devanagari: matra, nukta, halant, half letters and joiners ----

// Every vowel sign and the anusvara, visarga and candrabindu, each in a name of its own (invented syllables).
const MATRAS: [string, string][] = [
  ['aa', '\u093e'], ['i', '\u093f'], ['ii', '\u0940'], ['u', '\u0941'], ['uu', '\u0942'], ['ri', '\u0943'],
  ['e', '\u0947'], ['ai', '\u0948'], ['o', '\u094b'], ['au', '\u094c'], ['anusvara', '\u0902'],
  ['candrabindu', '\u0901'], ['visarga', '\u0903'],
]

describe('Devanagari: every kind of matra, in NFC and NFD', () => {
  it.each(MATRAS)('masks a name with the %s vowel sign or mark, from either form to the other', (_label, matra) => {
    const name = `\u0915\u092e${matra}\u0930\u0940` // क + म + the matra + र + ी, invented
    for (const [registered, typed] of [
      [name.normalize('NFC'), name.normalize('NFC')],
      [name.normalize('NFC'), name.normalize('NFD')],
      [name.normalize('NFD'), name.normalize('NFC')],
    ] as [string, string][]) {
      const map = register(registered)
      const text = `${SHRI} ${typed} ${NE}`
      expect(mask(text, map), JSON.stringify(typed)).toBe(`${SHRI} ${T1} ${NE}`)
      expect(findUnmasked(JSON.stringify({ text: mask(text, map) }), map)).toEqual([])
      expect(unmask(mask(text, map), map)).toBe(`${SHRI} ${registered} ${NE}`)
    }
  })

  it.each([
    ['a nukta typed as one letter', '\u095b\u094b\u0930\u0935\u0928', '\u095b\u094b\u0930\u0935\u0928'],
    ['a nukta typed as two', '\u095b\u094b\u0930\u0935\u0928', '\u091c\u093c\u094b\u0930\u0935\u0928'],
    ['a nukta name stored in NFD, typed in NFC', '\u091d\u095c\u0942\u0932\u0940'.normalize('NFD'), NUKTA_ROW],
  ])('masks a name with %s', (_label, registered, typed) => {
    const map = register(registered)
    expect(mask(`${SHRI} ${typed} ${NE}`, map)).toBe(`${SHRI} ${T1} ${NE}`)
    // The way back gives the register's spelling, which is its NFC form.
    expect(unmask(mask(`${SHRI} ${typed} ${NE}`, map), map)).toBe(`${SHRI} ${registered.normalize('NFC')} ${NE}`)
  })

  it.each([
    ['a halant and two half letters', '\u0938\u0924\u094d\u092f\u0928\u093e\u0930\u093e\u092f\u0923', '\u0938\u0924\u094d\u092f\u0928\u093e\u0930\u093e\u092f\u0923'],
    ['a conjunct with a half letter', '\u0915\u094d\u0937\u092e\u094b\u0932', '\u0915\u094d\u0937\u092e\u094b\u0932'],
    ['a conjunct whose half letter carries a zero-width non-joiner', '\u0915\u094d\u0937\u092e\u093e', '\u0915\u094d\u200c\u0937\u092e\u093e'],
    ['a zero-width joiner after the vowel sign', DEV_NAME, `${DEV_MIREL.slice(0, 4)}\u200d${DEV_MIREL.slice(4)} ${DEV_TANDAKAR}`],
  ])('masks a name written with %s', (_label, registered, typed) => {
    const map = register(registered)
    expect(mask(`${SHRI} ${typed} ${NE}`, map)).toBe(`${SHRI} ${T1} ${NE}`)
    expect(findUnmasked(JSON.stringify({ text: mask(`${SHRI} ${typed} ${NE}`, map) }), map)).toEqual([])
  })

  it('refuses a Devanagari name with a byte-order mark inside a word rather than send it', () => {
    // U+FEFF is a word separator, so the masker reads two words here and the looser guard refuses the text.
    const typed = `${DEV_MIREL.slice(0, 1)}\ufeff${DEV_MIREL.slice(1)} ${DEV_TANDAKAR}`
    const text = `${SHRI} ${typed} ${NE}`
    const map = register(DEV_NAME)
    expect(mask(text, map)).toBe(text)
    expect(findUnmasked(JSON.stringify({ text }), map)).toEqual([DEV_NAME])
  })

  it('masks a Devanagari name broken by a line or a table cell, as a scan leaves it', () => {
    for (const typed of [`${DEV_MIREL}\n${DEV_TANDAKAR}`, `${DEV_MIREL}\r\n${DEV_TANDAKAR}`, `${DEV_MIREL}\t${DEV_TANDAKAR}`,
      `${DEV_MIREL}\n\n${DEV_TANDAKAR}`]) {
      const map = register(DEV_NAME)
      expect(mask(typed, map), JSON.stringify(typed)).toBe(T1)
    }
  })

  it('never sends a joined Devanagari name as typed', () => {
    for (const typed of [`| ${DEV_MIREL} | ${DEV_TANDAKAR} |`, `${DEV_MIREL}${DEV_TANDAKAR}`]) {
      expectPrivate(`${SHRI} ${typed} ${NE}`, register(DEV_NAME))
    }
  })
})

describe('a postposition written against the name', () => {
  // A postposition is a word of its own in Hindi, but a careless paste glues it on. The guard must see the name.
  it.each(['\u091c\u0940', '\u0928\u0947', '\u0915\u094b', '\u0915\u093e', '\u0915\u0940', '\u0915\u0947', '\u0938\u0947',
    '\u092e\u0947\u0902', '\u092a\u0930'])('never sends a name with %s written on it', (suffix) => {
    const text = `${SHRI} ${DEV_NAME}${suffix} ${NE}`
    expect(verdict(text, register(DEV_NAME))).not.toBe('LEAK')
    expect(findUnmasked(JSON.stringify({ text }), register(DEV_NAME))).toEqual([DEV_NAME])
  })

  it('keeps a postposition written apart outside the token, and puts it back', () => {
    const map = register(DEV_NAME)
    const text = `${SHRI} ${DEV_NAME} ${NE} ${DEV_MIREL} ${DEV_TANDAKAR} \u0915\u093e \u0935\u093f\u0930\u094b\u0927 \u0915\u0930\u0924\u0947 \u0939\u0948\u0902\u0964`
    expect(mask(text, map)).toBe(`${SHRI} ${T1} ${NE} ${T1} \u0915\u093e \u0935\u093f\u0930\u094b\u0927 \u0915\u0930\u0924\u0947 \u0939\u0948\u0902\u0964`)
    expect(unmask(mask(text, map), map)).toBe(text)
  })

  it("keeps a Latin name's -ji, -s and -es on the side of refusing", () => {
    for (const typed of ['Mirel Tandakarji', 'Mirel Tandakars', 'Mirel Tandakares', 'Zorvan Quillfeatherji']) {
      expect(verdict(`${typed} appeared`, register('Mirel Tandakar', 'Zorvan Quillfeather'))).not.toBe('LEAK')
      expect(findUnmasked(typed, register('Mirel Tandakar', 'Zorvan Quillfeather')).length).toBeGreaterThan(0)
    }
  })
})

// ---- 3. the two scripts in one text ----

describe('a Hindi sentence with an English name, and the reverse', () => {
  it('masks an English name of the register inside a Hindi sentence', () => {
    const map = register('Mirel Tandakar')
    const text = `\u092f\u0939 \u0906\u0926\u0947\u0936 Mirel Tandakar \u0915\u0947 \u0935\u093f\u0930\u0941\u0926\u094d\u0927 \u092a\u093e\u0930\u093f\u0924 \u0939\u0948\u0964`
    expect(mask(text, map)).toBe(`\u092f\u0939 \u0906\u0926\u0947\u0936 ${T1} \u0915\u0947 \u0935\u093f\u0930\u0941\u0926\u094d\u0927 \u092a\u093e\u0930\u093f\u0924 \u0939\u0948\u0964`)
    expect(findUnmasked(JSON.stringify({ text: mask(text, map) }), map)).toEqual([])
  })

  it('masks a Devanagari name of the register inside an English sentence', () => {
    const map = register(DEV_QUILL)
    const text = `The order names ${DEV_QUILL} in its body.`
    expect(mask(text, map)).toBe(`The order names ${T1} in its body.`)
  })

  it('masks both names of a cause title written in both scripts', () => {
    const map = mapOf(party('Mirel Tandakar', [DEV_NAME], 1), party('Zorvan Quillfeather', [DEV_QUILL], 2))
    expect(mask(`${SHRI} ${DEV_NAME} ${NE} Mirel Tandakar ${NE} ZORVAN QUILLFEATHER`, map))
      .toBe(`${SHRI} ${T1} ${NE} ${T1} ${NE} [[PARTY_2]]`)
  })
})

// ---- 4. the forms a cause title gives a party ----

describe('names as a cause title writes them', () => {
  const map = (): MaskMap => register('Mirel Tandakar', 'Zorvan Quillfeather', 'Rovan Selk')

  it.each([
    ['a numbered party', '1. Mirel Tandakar', `1. ${T1}`],
    ['a bracketed number', '(2) Zorvan Quillfeather', '(2) [[PARTY_2]]'],
    ['"and others"', 'Mirel Tandakar and others', `${T1} and others`],
    ['"and Ors."', 'Mirel Tandakar and Ors.', `${T1} and Ors.`],
    ['"& Ors."', 'Mirel Tandakar & Ors.', `${T1} & Ors.`],
    ['"through"', 'Mirel Tandakar through Rovan Selk', `${T1} through [[PARTY_3]]`],
    ['"through his next friend"', 'Mirel Tandakar through his next friend Zorvan Quillfeather',
      `${T1} through his next friend [[PARTY_2]]`],
    ['"s/o"', 'Mirel Tandakar s/o Rovan Selk', `${T1} s/o [[PARTY_3]]`],
    ['"w/o"', 'Mirel Tandakar w/o Rovan Selk', `${T1} w/o [[PARTY_3]]`],
    ['"d/o"', 'Mirel Tandakar d/o Rovan Selk', `${T1} d/o [[PARTY_3]]`],
    ['"aged about"', 'Mirel Tandakar aged about 45 years', `${T1} aged about 45 years`],
    ['"aged about" in brackets', 'Mirel Tandakar (aged about 45 years)', `${T1} (aged about 45 years)`],
    ['a note in brackets', 'Zorvan Quillfeather (since deceased)', `[[PARTY_2]] (since deceased)`],
    ['a note in square brackets', 'Rovan Selk [minor]', `[[PARTY_3]] [minor]`],
    ['a title', 'Smt. Mirel Tandakar', `Smt. ${T1}`],
    ['a cause title line', '... Petitioner\nVersus\nZorvan Quillfeather ... Respondent',
      `... Petitioner\nVersus\n[[PARTY_2]] ... Respondent`],
    ['curly quotation marks', '\u201cMirel Tandakar\u201d', `\u201c${T1}\u201d`],
  ])('masks %s and puts it back', (_label, text, masked) => {
    const m = map()
    expect(mask(text, m)).toBe(masked)
    expect(unmask(masked, m)).toBe(text)
    expect(findUnmasked(JSON.stringify({ text: masked }), m)).toEqual([])
  })

  it('masks a heading in capitals, and the way back gives the register spelling', () => {
    const text = 'SMT. MIREL TANDAKAR AND OTHERS'
    expect(mask(text, map())).toBe(`SMT. ${T1} AND OTHERS`)
    expect(unmask(mask(text, map()), map())).toBe('SMT. Mirel Tandakar AND OTHERS')
    expect(findUnmasked(JSON.stringify({ text: mask(text, map()) }), map())).toEqual([])
  })

  it('masks every party of a cause title in one table, with the names in separate cells', () => {
    const text = '1\nMirel Tandakar\n2\nZorvan\nQuillfeather\n3\nRovan Selk\n'
    expect(mask(text, map())).toBe(`1\n${T1}\n2\n[[PARTY_2]]\n3\n[[PARTY_3]]\n`)
    expect(findUnmasked(JSON.stringify({ text: mask(text, map()) }), map())).toEqual([])
  })

  it('leaves the words a cause title adds, and puts each name back exactly', () => {
    const text = 'Mirel Tandakar, aged about 45 years, s/o Rovan Selk & Ors.'
    expect(unmask(mask(text, map()), map())).toBe(text)
  })
})

// ---- 5. another script: out of scope, and the alias that closes it ----

describe('a name in another script', () => {
  // Decided, do not reopen: a Hindi name in the text while the register holds the English one is out of scope, and
  // the remedy the app offers is the alias. This is the whole of that point: what happens today, and the one change
  // that fixes it without touching the code.
  it('leaves a Hindi name of an English register entry alone, and masks it once the alias is Hindi', () => {
    const text = `${SHRI} ${DEV_NAME} ${NE} \u0915\u0939\u093e\u0964`
    const english = register('Mirel Tandakar')
    expect(mask(text, english)).toBe(text)
    expect(findUnmasked(JSON.stringify({ text }), english)).toEqual([])

    const withAlias = mapOf(party('Mirel Tandakar', [DEV_NAME]))
    expect(mask(text, withAlias)).toBe(`${SHRI} ${T1} ${NE} \u0915\u0939\u093e\u0964`)
    expect(mask('Mirel Tandakar appeared.', withAlias)).toBe(`${T1} appeared.`)
    expect(unmask(mask(text, withAlias), withAlias)).toBe(`${SHRI} Mirel Tandakar ${NE} \u0915\u0939\u093e\u0964`)
  })
})

// ---- 6. sixty ordinary filing sentences ----

const ORDINARY_EN = [
  'The petition was presented in the office of the Stamp Reporter.',
  'The opposite party no. 2 did not appear at the time of hearing.',
  'A copy of the application has been served on the standing counsel.',
  'The impugned judgment and order is dated 9 October 2025.',
  'The petitioner challenges the order of the court below on a question of law.',
  'The land of the petitioner was acquired without any award under the Act.',
  'The respondents have raised an unauthorised construction on the land in dispute.',
  'The report of the Amin is annexed to this petition.',
  'The relief claimed in the petition is not barred by limitation.',
  'The learned Additional Chief Standing Counsel has produced the record.',
  'The matter was adjourned with liberty to file a reply.',
  'The petitioner has placed on record the khatauni of the year 2019.',
  'The order is bad in law for want of an application of mind.',
  'The applicant is the widow of the recorded tenure holder.',
  'The counter affidavit of the opposite party is dated 12 April 2026.',
  'The court below has jurisdiction to entertain the suit.',
  'The petitioner has sought a direction to decide the representation.',
  'The authorities have failed to consider the report of the Tehsildar.',
  'The sanction of the competent authority was not obtained before the sale.',
  'The property in dispute bears House No. 27 in Ward 5 of the town.',
  'The writ petition has been filed for the issuance of a mandamus.',
  'The State has not disputed the possession of the petitioner.',
  'The order of suspension was revoked by the Appointing Authority.',
  'The charge sheet was issued without any preliminary enquiry.',
  'The petitioner has completed nine years of service on the post.',
  'The observation of the learned Single Judge is contrary to the record.',
  'The appeal is within time as reckoned from the date of knowledge.',
  'The bank has initiated proceedings under the Recovery Act.',
  'The respondent no. 3 has filed a caveat in the matter.',
  'The petitioner prays that the operation of the order be stayed.',
  'The entire record of the court below is before this Court.',
  'The transaction was made without any consideration or payment.',
  'The notice of demand was published in a daily newspaper.',
  'The petitioner has been paying the electricity charges regularly.',
  'The lease of the shop was renewed for a period of three years.',
  'The authorities have not provided any opportunity of hearing.',
  'The petitioner is a duly registered society under the Act.',
  'Annexure No. 6 is a copy of the application dated 3 March 2026.',
  'The judgment of the court below has been set aside in appeal.',
  'The writ petition is confined to the relief of quashing of the order.',
]

const ORDINARY_HI = [
  'यह रिट याचिका उत्तर प्रदेश राज्य के विरुद्ध दायर की गई है।',
  'आदेश दिनांक 5 जनवरी 2026 बिना सुनवाई के पारित किया गया।',
  'याची ने भूमि पर कब्जा होने के संबंध में कहा है।',
  'विपक्षी संख्या 2 ने कोई जवाब दाखिल नहीं किया।',
  'प्रश्नगत आदेश विधि विरुद्ध और दुर्भावनापूर्ण है।',
  'याची ने अंतरिम आदेश के लिए प्रार्थना पत्र दिया है।',
  'तहसीलदार की रिपोर्ट अभिलेख में उपलब्ध है।',
  'लेखपाल ने मौके पर जाकर नाप तामील की है।',
  'याची भूमि का वैध स्वामी और कब्जाधारक है।',
  'यह याचिका सीमा अवधि के भीतर दाखिल है।',
  'सरकारी वकील ने अभिलेखों को न्यायालय के समक्ष रखा।',
  'मामले में सुनवाई की अगली तिथि 12 मार्च 2026 नियत है।',
  'याची की आयु लगभग 45 वर्ष है।',
  'विलंब का कोई विश्वसनीय कारण नहीं दिया गया है।',
  'याची से अवैध वसूली की गई है।',
  'नगर पालिका ने स्वच्छता के निर्देशों का पालन नहीं किया।',
  'विद्वान न्यायालय ने नोटिस जारी करने का आदेश दिया।',
  'अभिलेख में यह प्रमाणित नहीं है कि सूचना दी गई थी।',
  'याची ने वैकल्पिक उपचार का भी उपयोग नहीं किया।',
  'इस निर्णय के विरुद्ध अपील दायर करना आवश्यक है।',
]

describe('sixty ordinary filing sentences', () => {
  const ORDINARY = [...ORDINARY_EN, ...ORDINARY_HI]
  // A register in both scripts, so a sentence is read against Hindi and English names alike.
  const map = (): MaskMap => register('Mirel Tandakar', 'Zorvan Quillfeather', 'Rovan Selk', DEV_NAME, DEV_QUILL,
    DEV_TANDAKAR_KHA)

  it('holds sixty sentences, forty in English and twenty in Hindi', () => {
    expect(ORDINARY.length).toBe(60)
    expect(ORDINARY_EN.length).toBe(40)
    expect(ORDINARY_HI.length).toBe(20)
  })

  it('leaves every one of them unchanged and unreported', () => {
    const changed: string[] = []
    const reported: string[] = []
    for (const text of ORDINARY) {
      const masked = mask(text, map())
      if (masked !== text) changed.push(`${text} -> ${masked}`)
      const hits = findUnmasked(JSON.stringify({ text: masked }), map())
      if (hits.length > 0) reported.push(`${text} ${JSON.stringify(hits)}`)
    }
    expect(changed).toEqual([])
    expect(reported).toEqual([])
  })
})

// ---- 7. the way back ----

describe('mask, then unmask gives the text back', () => {
  const map = (): MaskMap => mapOf(party('Mirel Tandakar', [], 1), party('Zorvan Quillfeather', [], 2), party(DEV_NAME, [], 3))

  it.each([
    'Notice to Mirel Tandakar was served on Zorvan Quillfeather.',
    'Signed by Mirel Tandakar\non 5 January 2026.',
    'The reply of Mirel Tandakar is at Annexure No. 4, page 9.',
    '"Mirel Tandakar" and \u201cZorvan Quillfeather\u201d were heard.',
    '1. Mirel Tandakar and others\n2. Zorvan Quillfeather & Ors.',
    'Mirel Tandakar, aged about 45 years, s/o Zorvan Quillfeather.',
    `${SHRI} ${DEV_NAME} ${NE} \u0915\u0939\u093e\u0964`,
    `${SHRI} ${DEV_NAME} ${NE} Mirel Tandakar ${NE} \u0909\u092a\u0938\u094d\u0925\u093f\u0924 \u0925\u0947\u0964`,
  ])('%s comes back exactly as typed', (text) => {
    const m = map()
    expect(unmask(mask(text, m), m)).toBe(text)
    expect(findUnmasked(JSON.stringify({ text: mask(text, m) }), m)).toEqual([])
  })

  it('comes back for a text in NFD, in the register spelling', () => {
    const m = register('Ren\u00e9e Duval')
    const text = 'Rene\u0301e Duval signed at 4 p.m.'
    expect(mask(text, m)).toBe(`${T1} signed at 4 p.m.`)
    expect(unmask(mask(text, m), m)).toBe('Ren\u00e9e Duval signed at 4 p.m.')
  })
})

// ---- 8. many varied inputs in both directions ----

const random = (seed: number) => {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const GAPS = [' ', '  ', '\t', '\n', '\r\n', ' \n ', '\n\n', '\u00a0', '\u200b', '\u200c', '\u200d', '\u00ad']
const FILLER = ['the', 'order', 'dated', 'notice', 'land', 'at', 'Lucknow', 'and', 'was', 'served', 'vide',
  'annexure', 'records', 'petitioner', 'counsel', 'reply', 'affidavit', 'hearing', 'bench', 'file']

describe('three hundred disturbed sentences, fixed seed', () => {
  const map = (): MaskMap => mapOf(party('Mirel Tandakar', [], 1), party('Zorvan Quillfeather', [], 2),
    party('Rovan Selk', [], 3), party(DEV_NAME, [], 4), party(DEV_QUILL, [], 5))
  const names = map().entries.map((entry) => entry.original)

  it('leaves no name readable that the guard does not report', () => {
    const r = random(20311213)
    const pick = <X,>(list: X[]): X => list[Math.floor(r() * list.length)]!
    const disturb = (name: string): string => {
      const spoken = name.split(' ').map((word) => {
        let text = word
        if (r() < 0.5) text = Array.from(text).map((char) => (r() < 0.5 ? char.toUpperCase() : char.toLowerCase())).join('')
        return text
      }).join(pick(GAPS))
      let out = spoken + pick(['', '', '', "s", "'s", 'ji'])
      if (r() < 0.3) out = pick(['(', '"', "'", 'Shri ', 'SMT. ', 's/o ', '| ', '']) + out
      if (r() < 0.3) out = out + pick([')', '"', "'", ' .', ',', ' & Ors.'])
      return out
    }
    const offenders: string[] = []
    for (let round = 0; round < 300; round += 1) {
      const parts = Array.from({ length: 1 + Math.floor(r() * 5) },
        () => (r() < 0.4 ? disturb(pick(names)) : pick(FILLER)))
      const text = parts.join(pick([' ', '\n', ', ', '; ', ' \u2022 ']))
      const masked = mask(text, map())
      const seen = readableNames(masked, map())
      if (seen.length === 0) continue
      if (findUnmasked(JSON.stringify({ text: masked }), map()).length === 0) offenders.push(`${JSON.stringify(text)} -> ${JSON.stringify(masked)}`)
    }
    expect(offenders).toEqual([])
  })

  it('leaves a sentence without a name exactly as typed, in both scripts', () => {
    const r = random(773313)
    const pick = <X,>(list: X[]): X => list[Math.floor(r() * list.length)]!
    const changed: string[] = []
    for (let round = 0; round < 200; round += 1) {
      const text = Array.from({ length: 3 + Math.floor(r() * 6) }, () => pick(FILLER)).join(pick([' ', ', ', '.\n', '\t', ' \u2013 ']))
      if (mask(text, map()) !== text) changed.push(`masked ${text}`)
      if (findUnmasked(JSON.stringify({ text }), map()).length > 0) changed.push(`refused ${text}`)
    }
    for (const text of ORDINARY_HI) {
      if (mask(text, map()) !== text) changed.push(`masked ${text}`)
      if (findUnmasked(JSON.stringify({ text }), map()).length > 0) changed.push(`refused ${text}`)
    }
    expect(changed).toEqual([])
  })
})

describe('a long noisy paste', () => {
  it('reads a page of a bad scan and hides every name in it', () => {
    const map = (): MaskMap => mapOf(party('Mirel Tandakar', [], 1), party('Zorvan Quillfeather', [], 2))
    const block = 'The order dated 5 January 2026 was read.\nMirel\nTandakar filed a reply.\n'
    const text = block.repeat(400) + 'Signed by Zorvan Quillfeather.'
    const masked = mask(text, map())
    expect(masked.startsWith('The order dated 5 January 2026 was read.\n')).toBe(true)
    expect(masked.length).toBeLessThan(text.length)
    expect(masked.split(T1).length - 1).toBe(400)
    expect(findUnmasked(JSON.stringify({ text: masked }), map())).toEqual([])
    expect(previewMask(text, map()).spans.length).toBe(401)
  })
})
