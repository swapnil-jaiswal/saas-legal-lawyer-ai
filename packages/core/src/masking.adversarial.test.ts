// Hostile tests for the rule "no party name of the register leaves the browser in readable form".
//
// Every case runs on the real masker and the real last guard. The judge is the detector below, which shares no
// code with ./masking: it normalises the text, reads every character that draws nothing twice (once as nothing,
// once as a space), keeps only words of letters (a combining mark belongs to the letter it sits on, a digit ends a
// word it stands in), and looks for the letters of a registered name as whole words in a row. A plain substring
// test would call "Mirelton" and "Quillfeathers" a leak, and the decided scope (briefs/review-pr7s.md, "Decided,
// do not reopen") leaves those alone, so the detector keeps word bounds.
//
// A case passes when the text either holds no name the detector can read, or the guard reports a name so that the
// request is refused and nothing is sent. A readable name that the guard does not report is the defect.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import type { MaskMap } from './masking'
import { buildMaskMap, buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'

type P = Pick<Party, 'id' | 'name' | 'aliases' | 'order'>

const ZORVAN: P = { id: 'pa', name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'], order: 1 }
const MIREL: P = { id: 'pb', name: 'Mirel Tandakar', aliases: [], order: 2 }
const ROVAN: P = { id: 'pc', name: 'Rovan Selk', aliases: ['M/s Rovan'], order: 3 }
const REGISTER: MaskMap = buildMaskMapFromParties([ZORVAN, MIREL, ROVAN])
const REGISTERED = REGISTER.entries.map((entry) => entry.original)
const T1 = '[[PARTY_1]]'
const T3 = '[[PARTY_3]]'

// ---- the detector: no code from ./masking ----

/** Characters a reader does not see. */
const DRAWS_NOTHING = /[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}\u0640]/gu

/** The text as a reader can see it, twice over: invisible characters read as nothing and as a space. */
const readings = (text: string): string[] => {
  const nfc = text.normalize('NFC')
  return [...new Set([nfc.replace(DRAWS_NOTHING, ''), nfc.replace(DRAWS_NOTHING, ' ')])]
}

/** The words of a text: runs of letters and their marks, with a run that holds a digit dropped (a digit ends a word). */
const wordsOf = (text: string): string[] =>
  text.normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word !== '' && !/\p{N}/u.test(word))
    .map((word) => word.toLowerCase())

/** The letters of a name, word by word, in the form a reader compares. */
const nameWords = (name: string): string[] => wordsOf(name)

/** True when the text lets a reader read the name in readable form. */
const readable = (text: string, name: string): boolean => {
  const target = nameWords(name)
  if (target.length === 0) return false
  const row = target.join('\u0000')
  const glued = target.join('')
  return readings(text).some((reading) => {
    const found = wordsOf(reading)
    for (let at = 0; at + target.length <= found.length; at += 1) {
      if (found.slice(at, at + target.length).join('\u0000') === row) return true
    }
    // the name written with nothing at all between its words: "MirelTandakar" reads as the name
    return target.length > 1 && found.includes(glued)
  })
}

/** The registered names a reader can read in a text. */
const readableNames = (text: string, names: string[] = REGISTERED): string[] => names.filter((name) => readable(text, name))

/** The request body as the guard sees it: the serialised form, where a line break is written as two characters. */
const bodyOf = (text: string): string => JSON.stringify({ text })

const guardHits = (text: string, map: MaskMap = REGISTER): string[] => findUnmasked(bodyOf(text), map)

/**
 * The rule, for one text: after masking, nothing the detector can read may reach a body. A name the detector
 * cannot read is either masked or left alone by the decided scope; a name it can read must be reported, so that
 * the builder refuses and no body exists.
 */
const expectPrivate = (text: string, map: MaskMap = REGISTER): void => {
  const masked = mask(text, map)
  const seen = readableNames(masked, map.entries.map((entry) => entry.original))
  if (seen.length === 0) return
  expect(guardHits(masked, map), `readable ${JSON.stringify(seen)} in ${JSON.stringify(masked)}`).not.toEqual([])
}

describe('the detector itself', () => {
  // A detector that cannot see a name would pass every case below for the wrong reason.
  it('reads a name through every separator the rule calls readable', () => {
    const forms = ['Mirel Tandakar', 'mirel  tandakar', 'MIREL\tTANDAKAR', 'Mirel.Tandakar', 'Mirel-Tandakar',
      'Mirel_Tandakar', 'mirel/tandakar', 'mirel.tandakar@', '(Mirel Tandakar)', '"Mirel Tandakar"',
      'Mirel\u200bTandakar', 'Mirel\u200cTandakar', 'Mirel\u200dTandakar', 'Mirel\u00adTandakar',
      'Mirel\u0003Tandakar', 'Mirel\nTandakar', 'MirelTandakar']
    for (const form of forms) expect(readableNames(form), JSON.stringify(form)).toEqual(['Mirel Tandakar'])
  })

  it('does not read a name where its letters only begin or end a longer word', () => {
    for (const form of ['Mirelton', 'Mirels', 'Quillfeathers', 'Tandakars', 'Rovington', 'Records', 'R2', 'Selky']) {
      expect(readableNames(form), form).toEqual([])
    }
  })
})

// ---- 1. invisible, control and direction characters at every position ----

const INVISIBLE: [string, string][] = [
  ['zero-width space', '\u200b'], ['zero-width non-joiner', '\u200c'], ['zero-width joiner', '\u200d'],
  ['word joiner', '\u2060'], ['byte-order mark', '\ufeff'], ['soft hyphen', '\u00ad'],
  ['left-to-right mark', '\u200e'], ['right-to-left mark', '\u200f'], ['arabic letter mark', '\u061c'],
  ['left-to-right embedding', '\u202a'], ['right-to-left override', '\u202e'], ['first strong isolate', '\u2068'],
  ['combining grapheme joiner', '\u034f'], ['mongolian vowel separator', '\u180e'], ['variation selector', '\ufe0f'],
  ['kashida', '\u0640'], ['start of heading', '\u0001'], ['end of text', '\u0003'], ['unit separator', '\u001f'],
  ['delete', '\u007f'], ['next line', '\u0085'],
]

const PLACES = ['before the name', 'between the words', 'inside the first word', 'inside the last word', 'after the name',
  'glued to the word before it', 'glued to the word after it']

const place = (name: string, invisible: string, where: string): string => {
  const words = name.split(' ')
  switch (where) {
    case 'before the name': return `${invisible}${name}`
    case 'between the words': return words.join(invisible)
    case 'inside the first word': return [words[0]!.slice(0, 1) + invisible + words[0]!.slice(1), ...words.slice(1)].join(' ')
    case 'inside the last word': {
      const last = words[words.length - 1]!
      return [...words.slice(0, -1), last.slice(0, -1) + invisible + last.slice(-1)].join(' ')
    }
    // A character that draws nothing and no space: on screen the name stands inside one run of letters, and only the
    // reading that turns the invisible into a space finds it. Both sides are tried.
    case 'glued to the word before it': return `Deponent${invisible}${name}`
    case 'glued to the word after it': return `${name}${invisible}Deponent`
    default: return `${name}${invisible}`
  }
}

describe('an invisible, control or direction character at every position', () => {
  const names = [ZORVAN.name, MIREL.name, ROVAN.name]

  it('never lets a name out, whatever stands in it or beside it', () => {
    const offenders: string[] = []
    for (const name of names) {
      const map = buildMaskMap([name])
      for (const [label, invisible] of INVISIBLE) {
        for (const where of PLACES) {
          const text = `Signed by ${place(name, invisible, where)} today.`
          const masked = mask(text, map)
          const seen = readableNames(masked, [name])
          if (seen.length === 0) continue
          if (guardHits(masked, map).length === 0) offenders.push(`${name} + ${label} ${where} -> ${JSON.stringify(masked)}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  // The other half of the same rule: the masker or the guard must answer, and one of the two always does.
  it('always either masks the name or reports it', () => {
    const unanswered: string[] = []
    for (const name of names) {
      const map = buildMaskMap([name])
      for (const [label, invisible] of INVISIBLE) {
        for (const where of PLACES) {
          const text = `Signed by ${place(name, invisible, where)} today.`
          const masked = mask(text, map)
          if (masked !== text) continue
          if (readable(masked, name) && guardHits(masked, map).length === 0) unanswered.push(`${name} + ${label} ${where}`)
        }
      }
    }
    expect(unanswered).toEqual([])
  })
})

// ---- 2. Devanagari, Urdu and mixed script, in both Unicode forms ----

// Invented words only: ज़ोरवन is the Hindi spelling of the invented party's first name, ख़मील an invented alias.
const DEV = '\u091c\u093c\u094b\u0930\u0935\u0928'                 // ज़ोरवन, ja + nukta + o + ra + va + na
const DEV_PRECOMPOSED = '\u095b\u094b\u0930\u0935\u0928'           // the same name with the single character U+095B
const DEV_ZWJ = '\u091c\u093c\u094b\u200d\u0930\u0935\u0928'       // a conjunct joiner after the vowel sign
const DEV_ZWNJ = '\u091c\u093c\u094b\u200c\u0930\u0935\u0928'      // a non-joiner in the same place
const DEV_NO_NUKTA = '\u091c\u094b\u0930\u0935\u0928'              // जोरवन: a different letter, not the same word
const KHAMIL = '\u0959\u092e\u0940\u0932'                          // ख़मील, invented
const URD = '\u0631\u06cc\u062d\u0627\u0646 \u062e\u0627\u0646'    // ریحان خان, the invented name in Urdu letters
const URD_KASHIDA = '\u0631\u06cc\u062d\u0640\u0627\u0646 \u062e\u0627\u0646'
const URD_RLM = `\u200f${URD}`
const MIXED = `${DEV} Quillfeather`
const ACCENTED = 'Ren\u00e9e Duval'                                // Renée Duval, invented
const ACCENTED_NFD = 'Rene\u0301e Duval'

describe('Devanagari, Urdu and mixed script', () => {
  // strict: the masker itself must reach the name. Where a mark the masker does not read (the kashida of Urdu type)
  // or another letter (a nukta left out) stands in the name, the last guard reports it instead, and refusing a send
  // is the allowed answer (briefs/review-pr7s.md).
  const TABLE: [string, string, string, boolean][] = [
    ['Devanagari name, as NFC stores it', DEV, DEV.normalize('NFC'), true],
    ['Devanagari name written with U+095B', DEV, DEV_PRECOMPOSED, true],
    ['Devanagari name with a zero-width joiner inside', DEV, DEV_ZWJ, true],
    ['Devanagari name with a zero-width non-joiner inside', DEV, DEV_ZWNJ, true],
    ['Devanagari name, the text in NFD', DEV, DEV.normalize('NFD'), true],
    ['Devanagari name with a nukta written as U+0959', KHAMIL, KHAMIL.normalize('NFD'), true],
    ['Urdu name', URD, URD, true],
    ['Urdu name with a right-to-left mark in front', URD, URD_RLM, true],
    ['Urdu name with a kashida inside a word', URD, URD_KASHIDA, false],
    ['mixed script, one word in each', MIXED, MIXED, true],
    ['Latin name with an accent, the text in NFD', ACCENTED, ACCENTED_NFD, true],
    ['Latin name stored in NFD, the text in NFC', ACCENTED_NFD, ACCENTED, true],
    ['Hindi name inside a sentence', DEV, `\u0936\u094d\u0930\u0940 ${DEV} \u0928\u0947`, true],
    ['Urdu name inside a sentence', URD, `\u0645\u06cc\u06ba ${URD} \u0646\u06d2`, true],
  ]

  it.each(TABLE)('%s', (_label, registered, typed, strict) => {
    const map = buildMaskMap([registered])
    const text = `The order names ${typed} in its body.`
    expectPrivate(text, map)
    if (!strict || !readable(typed, registered)) return
    // The masker reaches every one of these forms, so the guard has nothing left to report.
    const masked = mask(text, map)
    expect(readableNames(masked, [registered])).toEqual([])
    expect(guardHits(masked, map)).toEqual([])
  })

  // Decided, do not reopen (briefs/review-pr7s.md): a nukta written or left out is a different letter, so a Hindi
  // name typed without it is a spelling difference the register does not hold. Today's behaviour is recorded here.
  it("records today's behaviour for a Hindi name typed without its nukta", () => {
    const map = buildMaskMap([DEV])
    const text = `\u0936\u094d\u0930\u0940 ${DEV_NO_NUKTA} \u0928\u0947`
    expect(mask(text, map)).toBe(text)
    expect(guardHits(text, map)).toEqual([])
    // The detector agrees with the scope: the two words are not the same letters.
    expect(readableNames(text, [DEV])).toEqual([])
  })
})

// ---- 3. case ----

describe('upper, lower and mixed case', () => {
  it.each([
    ['ZORVAN QUILLFEATHER'], ['zorvan quillfeather'], ['zOrVaN qUiLlFeAtHeR'], ['ZORVAN quillfeather'],
    ['MiReL TaNdAkAr'], ['ROVAN SELK'],
  ])('%s is masked', (typed) => {
    const masked = mask(typed, REGISTER)
    expect(readableNames(masked)).toEqual([])
    expect(guardHits(masked)).toEqual([])
  })

  it("keeps a possessive in capitals as typed", () => {
    expect(mask("MIREL TANDAKAR'S land", REGISTER)).toBe("[[PARTY_2]]'S land")
    expect(guardHits(mask("MIREL TANDAKAR'S land", REGISTER))).toEqual([])
  })
})

// ---- 4. an address, a URL, a file name, brackets, quotes and an honorific ----

// No mailbox is written in this file: the address is put together at run time, as the brief asks.
const ADDRESS = ['zorvan.quillfeather', '@', 'example', '.', 'com'].join('')

describe('a name in an address, a path, a file name, brackets, quotes and after an honorific', () => {
  const MASKED: [string, string, string][] = [
    ['an address built from the name', ADDRESS, `${T1}@example.com`],
    ['a mailto local part', 'mailto:zorvan.quillfeather', `mailto:${T1}`],
    ['a path', 'case/zorvan_quillfeather/memo', `case/${T1}/memo`],
    ['a URL', 'https://example.com/zorvan/quillfeather', `https://example.com/${T1}`],
    ['a file name', 'zorvan-quillfeather-notice.pdf', `${T1}-notice.pdf`],
    ['in brackets', '(Zorvan Quillfeather)', `(${T1})`],
    ['in square brackets', '[Zorvan Quillfeather]', `[${T1}]`],
    ['in double quotes', '"Zorvan Quillfeather"', `"${T1}"`],
    ['in single quotes', "'Zorvan Quillfeather'", `'${T1}'`],
    ['after s/o', 's/o Zorvan Quillfeather', `s/o ${T1}`],
    ['after Shri', 'Shri Zorvan Quillfeather', `Shri ${T1}`],
    ['after M/s.', 'M/s. Zorvan Quillfeather', `M/s. ${T1}`],
    ['after M/s with no stop', 'M/s Zorvan Quillfeather', `M/s ${T1}`],
    ['the alias with the honorific', 'M/s Rovan', T3],
    ['two parties in one line', 'Mirel Tandakar through Rovan Selk', '[[PARTY_2]] through ' + T3],
  ]

  it.each(MASKED)('%s', (_label, text, expected) => {
    expect(mask(text, REGISTER)).toBe(expected)
    expect(readableNames(expected)).toEqual([])
    expect(guardHits(expected)).toEqual([])
  })

  it('finds nothing to refuse once the name is behind a token', () => {
    for (const [text] of MASKED) expectPrivate(text)
  })
})

// ---- 5. possessive and plural endings ----

describe('a possessive and a plural ending', () => {
  it('keeps the possessive outside the token and puts it back', () => {
    for (const [typed, masked] of [
      ["Zorvan Quillfeather's land", `${T1}'s land`],
      ['Zorvan Quillfeather\u2019s land', `${T1}\u2019s land`],
      ["Mirel Tandakar's reply", "[[PARTY_2]]'s reply"],
      ["Rovan Selk's caveat", `${T3}'s caveat`],
    ] as [string, string][]) {
      expect(mask(typed, REGISTER)).toBe(masked)
      expect(unmask(masked, REGISTER)).toBe(typed)
      expect(guardHits(masked)).toEqual([])
    }
  })

  // Decided, do not reopen (briefs/review-pr7s.md): the guard reports a registered name written as a whole word.
  // A name with another letter on the end ("Quillfeathers") is a different word, and the existing suite pins that
  // answer ("Mirelton met the Quillfeathers" is neither masked nor reported). Today's behaviour is recorded here.
  it("records today's behaviour for a plural ending", () => {
    const text = 'The Quillfeathers and the Tandakars filed separate replies.'
    expect(mask(text, REGISTER)).toBe(text)
    expect(guardHits(text, REGISTER)).toEqual([])
    expect(readableNames(text)).toEqual([])
  })
})

// ---- 6. a name that contains another, two parties with one surname, aliases ----

describe('a name inside another name, and two parties with the same surname', () => {
  it('masks the longest name first, so a name inside another is one token', () => {
    const map = buildMaskMapFromParties([
      { id: 'a', name: 'Zorvan Quillfeather', aliases: ['Quillfeather'], order: 1 },
      { id: 'b', name: 'Mirel Tandakar', aliases: [], order: 2 },
    ])
    expect(mask('Zorvan Quillfeather filed the reply', map)).toBe('[[PARTY_1]] filed the reply')
    expect(mask('Quillfeather filed the reply', map)).toBe('[[PARTY_1]] filed the reply')
    expect(mask('Zorvan Quillfeather and Quillfeather', map)).toBe('[[PARTY_1]] and [[PARTY_1]]')
  })

  it('gives each of two parties with the same surname its own token', () => {
    const map = buildMaskMapFromParties([
      { id: 'a', name: 'Mirel Tandakar', aliases: [], order: 1 },
      { id: 'b', name: 'Rovan Tandakar', aliases: [], order: 2 },
    ])
    expect(mask('Mirel Tandakar and Rovan Tandakar appeared', map)).toBe('[[PARTY_1]] and [[PARTY_2]] appeared')
    expect(mask('Rovan Tandakar alone', map)).toBe('[[PARTY_2]] alone')
    // A surname on its own is not in the register, so it is no name of the register: today's behaviour.
    expect(mask('Tandakar filed a reply', map)).toBe('Tandakar filed a reply')
    expect(findUnmasked(bodyOf('Tandakar filed a reply'), map)).toEqual([])
  })

  it('masks an alias with the token of its party, in every spelling', () => {
    for (const typed of ['Z. Quillfeather', 'Z Quillfeather', 'z.quillfeather', 'Z.QUILLFEATHER', 'M/s Rovan']) {
      const masked = mask(typed, REGISTER)
      expect(readableNames(masked), typed).toEqual([])
      expect(guardHits(masked), typed).toEqual([])
    }
    expect(mask('Z. Quillfeather', REGISTER)).toBe(T1)
    expect(mask('M/s Rovan', REGISTER)).toBe(T3)
  })
})

// ---- 7. a name broken over a line ----

describe('a name broken over a line', () => {
  it('masks a name whose words stand on two lines', () => {
    expect(mask('Signed by Zorvan\nQuillfeather today', REGISTER)).toBe(`Signed by ${T1} today`)
    expect(mask('Signed by Mirel\r\nTandakar today', REGISTER)).toBe('Signed by [[PARTY_2]] today')
  })

  it('reports a word of a name cut over a line, hyphen or not, in the request body', () => {
    for (const typed of ['Mirel Tan-\ndakar', 'Mirel Tan\ndakar', 'Mirel Tan\u2010\ndakar', 'Mirel Tan - dakar',
      'Mirel Tan dakar', 'Mirel Tan\tdakar']) {
      expectPrivate(`Signed by ${typed} today.`)
      expect(guardHits(mask(`Signed by ${typed} today.`, REGISTER)), JSON.stringify(typed)).not.toEqual([])
    }
  })

  // Decided scope: a gap of up to four white-space characters or dashes anywhere inside a name of six letters or
  // more is reported. These forms are the reason that rule exists: the masker cannot read them, so the guard is the
  // only thing that stands between the name and the relay.
  it('reports a name set in spaced letters or run together, which only the guard can read', () => {
    for (const typed of ['M I R E L  T A N D A K A R', 'MIREL T A N D A K A R', 'M I R E L T A N D A K A R',
      'MirelTandakar', 'ZorvanQuillfeather', 'Zorvan Quill feather']) {
      expectPrivate(typed)
      expect(guardHits(mask(typed, REGISTER)), JSON.stringify(typed)).not.toEqual([])
    }
  })
})

// ---- 8. the way back ----

describe('the way back', () => {
  it.each([
    'Notice to Zorvan Quillfeather was served',
    "Mirel Tandakar's reply is on the file",
    'Rovan Selk and Zorvan Quillfeather attended, and Mirel Tandakar was absent',
    'Shri Zorvan Quillfeather appeared for Mirel Tandakar',
    'Signed by Zorvan Quillfeather today',
  ])('%s comes back exactly as typed', (text) => {
    expect(unmask(mask(text, REGISTER), REGISTER)).toBe(text)
  })

  // The whitespace, the stop or the address separator between the words of a name belongs to the match, so the way
  // back gives the register's own spelling for the name and every character outside it exactly as typed. Nothing is
  // dropped: this is the map's one spelling, not lost text.
  it("gives the register's spelling for a name joined by a separator or a line", () => {
    expect(unmask(mask('Signed by Zorvan\nQuillfeather today', REGISTER), REGISTER))
      .toBe('Signed by Zorvan Quillfeather today')
    expect(unmask(mask('mailto:zorvan.quillfeather', REGISTER), REGISTER)).toBe('mailto:Zorvan Quillfeather')
    expect(unmask(mask('case/mirel_tandakar/memo', REGISTER), REGISTER)).toBe('case/Mirel Tandakar/memo')
  })

  it('puts the party name back for an alias, which is the map\'s own answer', () => {
    expect(unmask(mask('Z. Quillfeather filed', REGISTER), REGISTER)).toBe('Zorvan Quillfeather filed')
    expect(unmask(mask('M/s Rovan filed', REGISTER), REGISTER)).toBe('Rovan Selk filed')
  })

  it('returns the text untouched when it holds no token', () => {
    const text = 'The order dated 5 January 2026 is on the file.'
    expect(unmask(text, REGISTER)).toBe(text)
  })
})

// ---- 9. ordinary filing sentences ----

const ORDINARY = [
  'The petitioner is a resident of Village Baraura, Tehsil Malihabad, District Lucknow.',
  'The respondent no. 2 is the Tehsildar, Tehsil Malihabad, District Lucknow.',
  'The impugned order dated 5 January 2026 was passed without hearing the petitioner.',
  'A notice under Section 151 of the Code was issued on 4 February 2026.',
  'The petitioner has deposited the requisite court fee of Rs. 5,000 with the office.',
  'The opposite party no. 3 has not filed any objection to the application.',
  'The land in dispute is recorded in the revenue records as Gata No. 417.',
  'It is submitted that the order is arbitrary, unreasoned and without jurisdiction.',
  'The petitioner prays for the quashing of the order dated 5 January 2026.',
  'The annexure P-2 is a copy of the notice served on the opposite party.',
  'The learned counsel for the petitioner has placed reliance on the record.',
  'No opportunity of hearing was given before the order was passed.',
  'The application under Order VII Rule 11 of the Code is not maintainable.',
  'The matter was adjourned to 12 March 2026 for further orders.',
  'The petitioner is engaged in the business of sale of agricultural produce.',
  'The respondents have raised a construction over the land in dispute.',
  'The stay application is pending before the learned court below.',
  'The counter affidavit filed by the State is on the record.',
  'The rejoinder affidavit has been filed today.',
  'The relief sought in the petition is quoted in paragraph 21 above.',
  'The petitioner has an alternative remedy, it is respectfully submitted.',
  'The order was passed by the authority without any application of mind.',
  'The record of the case shows that the notice was duly served.',
  'The petitioner has been in possession of the plot since 1985.',
  'The boundaries of the plot are given in the map annexed as Annexure No. 4.',
  'The argument of the learned counsel for the opposite party is without force.',
  'A map of the land prepared by the surveyor is on the file.',
  'The proceedings before the court below are hereby challenged.',
  'The application for interim relief is supported by an affidavit.',
  'The deponent is the petitioner and is competent to swear this affidavit.',
  'The facts stated in paragraphs 1 to 12 are true to the personal knowledge.',
  'The documents annexed to this petition are true copies of their originals.',
  'The petitioner is not required to deposit any further amount at this stage.',
  'The court below has failed to consider the objections of the petitioner.',
  'The order under challenge is a quasi judicial order passed by the authority.',
  'The State of U P has not filed its reply in the matter.',
  'The paper book is complete and the matter may be heard.',
  'The petitioner seeks an early hearing of the writ petition.',
  'The respondents no. 1 to 4 are represented by the standing counsel.',
  'The land was recorded in the name of the grandfather of the petitioner.',
  'A notice of the proposed acquisition was never issued to the petitioner.',
  'The assessment made by the authority is contrary to the record.',
  'The petitioner has filed a certified copy of the order along with the petition.',
  'The objections filed by the petitioner are on the record as Annexure No. 9.',
  'The impugned order is dated 5 January 2026 and has been served by hand.',
  'The case was listed today before the learned Bench for admission.',
  'The petitioner is a senior citizen and is unable to attend every date.',
  'The amount of compensation awarded by the authority is inadequate and unfair.',
  'The writ petition is being filed within the period of limitation.',
  'The deponent verified the facts as true to the best of his knowledge and belief.',
  'The petitioner has never been dispossessed from the land in question.',
  'The learned judge has issued notice to the opposite parties in the matter.',
  'The schedule of the property in dispute is appended to the petition.',
  'The petition is listed for hearing on 20 April 2026 before the Court.',
  'The respondents have not complied with the direction of this Court.',
  'The office has reported that the paper book is within limitation.',
  'The parties were heard on the point of interim relief today.',
]

describe('ordinary filing sentences', () => {
  it(`leaves all ${ORDINARY.length} of them unchanged and unreported`, () => {
    expect(ORDINARY.length).toBeGreaterThanOrEqual(40)
    const changed: string[] = []
    const reported: string[] = []
    for (const text of ORDINARY) {
      const masked = mask(text, REGISTER)
      if (masked !== text) changed.push(`${JSON.stringify(text)} -> ${JSON.stringify(masked)}`)
      const hits = guardHits(masked)
      if (hits.length > 0) reported.push(`${JSON.stringify(text)} ${JSON.stringify(hits)}`)
    }
    expect(changed).toEqual([])
    expect(reported).toEqual([])
  })

  it('leaves a Hindi filing sentence alone', () => {
    const text = '\u092f\u0939 \u0930\u093f\u091f \u092f\u093e\u091a\u093f\u0915\u093e \u0935\u093f\u0927\u093f\u0935\u0924 \u092a\u094d\u0930\u0938\u094d\u0924\u0941\u0924 \u0939\u0948\u0964'
    expect(mask(text, REGISTER)).toBe(text)
    expect(guardHits(text)).toEqual([])
  })
})

// ---- 10. a generator with a fixed seed: 500 sentences, names placed and disturbed at random ----

const random = (seed: number) => {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('500 random sentences, fixed seed', () => {
  it('leaves no name readable that the guard does not report', () => {
    const r = random(20310514)
    const pick = <X,>(list: X[]): X => list[Math.floor(r() * list.length)]!
    const filler = ['the', 'order', 'dated', 'notice', 'land', 'at', 'Lucknow', 'and', 'was', 'served', 'vide',
      'annexure', 'records', 'petitioner', 'counsel', 'reply', 'affidavit', 'hearing', 'bench', 'file']
    const glues = [' ', '  ', '\t', '\n', ' \n ', '.', '-', '_', '/', '. ']
    const noisy = INVISIBLE.map(([, char]) => char)
    const endings = ['', '', '', "'s", '\u2019s', 's']

    const disturb = (name: string): string => {
      const spoken = name.split(' ').map((word) => {
        let text = word
        if (r() < 0.5) text = Array.from(text).map((char) => (r() < 0.5 ? char.toUpperCase() : char.toLowerCase())).join('')
        if (r() < 0.25 && Array.from(text).length > 2) {
          const at = 1 + Math.floor(r() * (Array.from(text).length - 1))
          const chars = Array.from(text)
          text = chars.slice(0, at).join('') + pick(noisy) + chars.slice(at).join('')
        }
        return text
      }).join(pick(glues))
      let out = spoken + pick(endings)
      if (r() < 0.25) out = pick(['(', '"', "'", '\u200f', 'Shri ', 's/o ', 'M/s. ', '']) + out
      if (r() < 0.25) out = out + pick([')', '"', "'", '\u200e', ' .', ','])
      return out
    }

    const offenders: string[] = []
    for (let round = 0; round < 500; round += 1) {
      const parts = Array.from({ length: 1 + Math.floor(r() * 5) }, () =>
        r() < 0.35 ? disturb(pick(REGISTERED)) : pick(filler))
      const text = parts.join(pick([' ', '\n', ', ', '; ']))
      const masked = mask(text, REGISTER)
      const seen = readableNames(masked)
      if (seen.length === 0) continue
      if (guardHits(masked).length === 0) offenders.push(`${JSON.stringify(text)} -> ${JSON.stringify(masked)} ${JSON.stringify(seen)}`)
    }
    expect(offenders).toEqual([])
  })

  it('leaves a sentence without a name exactly as typed', () => {
    const r = random(773311)
    const pick = <X,>(list: X[]): X => list[Math.floor(r() * list.length)]!
    const filler = ['the', 'order', 'dated', 'notice', 'land', 'at', 'Lucknow', 'and', 'was', 'served', 'vide',
      'annexure', 'records', 'petitioner', 'counsel', 'reply', 'affidavit', 'hearing', 'bench', 'file']
    const changed: string[] = []
    for (let round = 0; round < 100; round += 1) {
      const text = Array.from({ length: 3 + Math.floor(r() * 6) }, () => pick(filler)).join(pick([' ', ', ', '.\n']))
      if (mask(text, REGISTER) !== text) changed.push(text)
      if (guardHits(text).length > 0) changed.push(`reported ${text}`)
    }
    expect(changed).toEqual([])
  })
})
