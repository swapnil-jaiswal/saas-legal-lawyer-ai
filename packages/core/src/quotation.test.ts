// Expects exports compareQuotation, normalizeForQuote, findPassage, extractQuotations from './quotation', and
// propositionFor from './checks': both must attribute a marker to the same sentence.
import { describe, expect, it } from 'vitest'
import { compareQuotation, extractQuotations, findPassage, legacyDifferenceIndex, normalizeForQuote,
  normalizeForQuoteLegacy, sentenceSpanForMarker } from './quotation'
import { propositionFor } from './checks'

const NBSP = '\u00a0'
const source = 'The writ court observed that the petitioner, Mirel Tandakar, had no alternative remedy. ' +
  'It further held that the delay of six months stood explained by the record placed before it.'

describe('normalizeForQuote', () => {
  it('collapses whitespace and turns NBSP into a space', () => {
    expect(normalizeForQuote(`no${NBSP}alternative  \n\t remedy`)).toBe('no alternative remedy')
  })
  it('turns curly quotes into straight ones', () => {
    expect(normalizeForQuote('\u201chis\u201d client\u2019s \u2018case\u2019')).toBe('"his" client\'s \'case\'')
  })
  it('turns en and em dashes into hyphens', () => {
    expect(normalizeForQuote('2019\u20132020 \u2014 held')).toBe('2019-2020 - held')
  })
  it('keeps case and punctuation', () => {
    expect(normalizeForQuote('The Court, held: (a) No!')).toBe('The Court, held: (a) No!')
  })
})

describe('normalizeForQuoteLegacy is exactly main 1.8.0 (main2)', () => {
  it('keeps the space beside a danda, as main2 did', () => {
    // Frozen main2 output: whitespace runs collapse and the ends trim, nothing more.
    expect(normalizeForQuoteLegacy('है ।')).toBe('है ।')
    expect(normalizeForQuote('है ।')).toBe('है।')
  })
  it('keeps a precomposed nukta letter, without NFC, as main2 did', () => {
    expect(normalizeForQuoteLegacy('\u095bमानत')).toBe('\u095bमानत')
    expect(normalizeForQuote('\u095bमानत')).toBe('\u091c\u093cमानत')
  })
  it('keeps guillemets and folds only main2\'s quotes and dashes', () => {
    expect(normalizeForQuoteLegacy(' «guillemets» ')).toBe('«guillemets»')
    expect(normalizeForQuoteLegacy('\u201chello\u201d \u2014 okay  there ')).toBe('"hello" - okay there')
    expect(normalizeForQuote('«guillemets»')).toBe('"guillemets"')
  })
})

describe('legacyDifferenceIndex moves a main 1.8.0 index into the current normalisation', () => {
  // The raw quotation has a precomposed nukta letter (one unit in main 1.8.0, two under NFC) and a space before the
  // danda (kept by main 1.8.0, dropped now).
  const HINDI = 'न्यायालय  ने अभियुक्त को ज़मानत  दी है ।'
  const LEGACY = normalizeForQuoteLegacy(HINDI)
  const CURRENT = normalizeForQuote(HINDI)

  it('moves the index past the decomposed nukta and the dropped space', () => {
    expect(LEGACY.indexOf('मानत')).toBe(25)
    expect(CURRENT.indexOf('मानत')).toBe(26)
    // Old index 29 is the space after the nukta word: one unit later in the current text.
    expect(LEGACY.charAt(29)).toBe(' ')
    expect(CURRENT.charAt(30)).toBe(' ')
    expect(legacyDifferenceIndex(HINDI, 29)).toBe(30)
    expect(legacyDifferenceIndex(HINDI, 25)).toBe(26)
    // Before the rewritten part the index is unchanged.
    expect(legacyDifferenceIndex(HINDI, 4)).toBe(4)
  })

  it('keeps the ends as they are', () => {
    expect(legacyDifferenceIndex(HINDI, 0)).toBe(0)
    expect(legacyDifferenceIndex(HINDI, LEGACY.length)).toBe(CURRENT.length)
    expect(legacyDifferenceIndex('a b', 99)).toBe(normalizeForQuote('a b').length)
  })
})

describe('compareQuotation', () => {
  it('is exact when the normalised quote occurs in the normalised source', () => {
    const quote = `the petitioner,${NBSP}Mirel Tandakar,  had no alternative remedy`
    expect(compareQuotation(quote, source)).toEqual({ exact: true, firstDifferenceAt: null })
  })
  it('is not exact when only case differs', () => {
    expect(compareQuotation('The Petitioner, Mirel Tandakar, had no alternative remedy', source).exact).toBe(false)
  })
  it('is not exact when only punctuation differs', () => {
    expect(compareQuotation('the petitioner Mirel Tandakar had no alternative remedy', source).exact).toBe(false)
  })
  it('reports where the longest match ends in the normalised quote', () => {
    const quote = 'It further held that the delay of nine months stood explained'
    expect(compareQuotation(quote, source)).toEqual({ exact: false, firstDifferenceAt: 'It further held that the delay of '.length })
  })
  it('accepts ellipsis segments in order, with ... or \u2026', () => {
    expect(compareQuotation('The writ court observed ... the delay of six months stood explained', source).exact).toBe(true)
    expect(compareQuotation('The writ court observed\u2026the delay of six months stood explained', source).exact).toBe(true)
  })
  it('rejects ellipsis segments out of order', () => {
    expect(compareQuotation('the delay of six months stood explained ... The writ court observed', source).exact).toBe(false)
  })
  it('gives firstDifferenceAt 0 for an empty quote', () => {
    expect(compareQuotation('', source)).toEqual({ exact: false, firstDifferenceAt: 0 })
  })
})

describe('compareQuotation: a quotation that is itself bracketed', () => {
  const passage = 'The official transcript reads [Reserved] after the heading.'
  it('compares a quotation made only of bracketed words as it stands', () => {
    expect(compareQuotation('[Reserved]', passage)).toEqual({ exact: true, firstDifferenceAt: null })
    expect(compareQuotation('[Reserved]', 'The official transcript reads Reserved after the heading.').exact).toBe(false)
  })
  it('prefers the plain comparison of the whole quotation before reading brackets', () => {
    const both = 'the respondent [the buyer] had failed'
    expect(compareQuotation(both, `The source reads ${both} in terms.`).exact).toBe(true)
    expect(compareQuotation('the respondent [the buyer]', 'the respondent (the buyer)').exact).toBe(true)
  })
  it('keeps the outer word boundary when the quotation starts or ends with a bracket', () => {
    expect(compareQuotation('foo [bar]', 'food [bar] here').exact).toBe(false)
    expect(compareQuotation('[bar] foo', 'x [bar] barfoo').exact).toBe(false)
    expect(compareQuotation('foo [bar]', 'food here [bar]?').exact).toBe(false)
  })
})

describe('compareQuotation: word boundaries', () => {
  it('is not exact when the quote sits inside a longer word', () => {
    expect(compareQuotation('notice', 'The notices were issued to him.').exact).toBe(false)
    expect(compareQuotation('notice', 'The notice was issued to him.').exact).toBe(true)
  })

  it('treats Devanagari combining marks as part of the word', () => {
    expect(compareQuotation('न्याय', 'न्यायालय ने कहा').exact).toBe(false)
    expect(compareQuotation('न्याय', 'यह न्याय है').exact).toBe(true)
    expect(findPassage('न्याय', 'न्यायालय ने कहा')).toBeNull()
    expect(findPassage('न्याय', 'यह न्याय है')).toEqual({ start: 3, end: 8 })
  })

  it('locates a passage only at a word boundary', () => {
    expect(findPassage('notice', 'The notices were issued')).toBeNull()
    expect(findPassage('notice', 'The notice was issued')).not.toBeNull()
  })

  it('reports the differing position when the only match is inside a word', () => {
    const r = compareQuotation('notice', 'The notices were issued.')
    expect(r.exact).toBe(false)
    expect(r.firstDifferenceAt).not.toBeNull()
  })
})

describe('findPassage', () => {
  it('returns offsets into the original source, not the normalised one', () => {
    const raw = `Head${NBSP}note:   \u201cquoted\u201d \u2014 text.\n\nThe writ court  observed that the petitioner had no remedy.`
    const r = findPassage('The writ court observed that the petitioner', raw)
    expect(r).not.toBeNull()
    expect(raw.slice(r!.start, r!.end)).toBe('The writ court  observed that the petitioner')
  })
  it('spans from the first to the last ellipsis segment', () => {
    const r = findPassage('The writ court observed ... no alternative remedy', source)
    expect(r).toEqual({ start: 0, end: source.indexOf('no alternative remedy') + 'no alternative remedy'.length })
  })
  it('returns null when the passage is absent or out of order', () => {
    expect(findPassage('the delay of nine months', source)).toBeNull()
    expect(findPassage('no alternative remedy ... The writ court observed', source)).toBeNull()
  })
})

describe('extractQuotations', () => {
  const inner = 'the delay of six months stood explained by the record'
  it('finds a double-quoted passage of 8 or more words with its offsets', () => {
    const text = `The court held that "${inner}" and allowed the writ.`
    const r = extractQuotations(text)
    expect(r).toHaveLength(1)
    expect(r[0]!.text.replace(/^"|"$/g, '')).toBe(inner)
    expect(text.slice(r[0]!.start, r[0]!.end)).toContain(inner)
  })
  it('ignores quotations under 8 words and keeps one of exactly 8', () => {
    const seven = 'one two three four five six seven'
    const eight = 'one two three four five six seven eight'
    const r = extractQuotations(`He said "${seven}" and then "${eight}".`)
    expect(r.map((q) => q.text.replace(/^"|"$/g, ''))).toEqual([eight])
  })
  it('finds curly double-quoted passages too', () => {
    const r = extractQuotations(`It was held \u201c${inner}\u201d.`)
    expect(r).toHaveLength(1)
    expect(r[0]!.text).toContain(inner)
  })

  it('checks a short quotation in the same sentence as a citation marker', () => {
    const marker = ['{{cite', ':', 'a1', '#', 's1', '}}'].join('')
    const text = `As held in ${marker} the "delay stood explained" here. Another "two word" sentence sits apart.`
    const r = extractQuotations(text)
    expect(r.map((q) => q.text)).toContain('"delay stood explained"')
    expect(r.map((q) => q.text)).not.toContain('"two word"')
  })

  it('still ignores a short quotation far from any marker', () => {
    expect(extractQuotations('He said "one two three" quietly.')).toHaveLength(0)
  })
})

// ---- Second round: a marker just after the sentence stop, a one-word quotation, and linear work. ----

describe('extractQuotations: a marker beside the quotation', () => {
  const marker = ['{{cite', ':', 'a1', '#', 's1', '}}'].join('')

  it('checks a one-word quotation beside a marker', () => {
    const r = extractQuotations(`As held ${marker} the word "explained" here.`)
    expect(r.map((q) => q.text)).toContain('"explained"')
  })

  it('checks a quotation whose marker stands just after the full stop', () => {
    const r = extractQuotations(`The court said "delay stood explained". ${marker} Costs follow.`)
    expect(r.map((q) => q.text)).toContain('"delay stood explained"')
  })

  it('checks a one-word quotation whose marker stands just after the full stop', () => {
    const r = extractQuotations(`The court said "explained". ${marker} Costs follow.`)
    expect(r.map((q) => q.text)).toContain('"explained"')
  })

  it('still ignores a one-word quotation where no marker is near', () => {
    expect(extractQuotations('He said "explained" quietly.')).toHaveLength(0)
    expect(extractQuotations(`He said "explained". Another sentence follows with no marker.`)).toHaveLength(0)
  })

  it('does not borrow a marker from a following sentence that has its own text', () => {
    expect(extractQuotations(`He said "two words". Then ${marker} followed.`)).toHaveLength(0)
  })

  it('never borrows a marker from the next line', () => {
    expect(extractQuotations(`He said "two words".\n${marker} Costs follow.`)).toHaveLength(0)
  })

  it('takes a short quotation with the marker before it, after it or after the stop', () => {
    expect(extractQuotations(`As held ${marker}, "delay stood" here.`)).toHaveLength(1)
    expect(extractQuotations(`As held "delay stood" ${marker} here.`)).toHaveLength(1)
    expect(extractQuotations(`"delay stood". ${marker} Next.`)).toHaveLength(1)
  })

  it('leaves an empty quotation and an unclosed quotation alone', () => {
    expect(extractQuotations(`As held ${marker} "" here.`)).toHaveLength(0)
    expect(extractQuotations('He said "two words. Then more.')).toHaveLength(0)
  })
})

// ---- Third round: the quotation check and the proposition shown beside the marker are one assertion. ----

describe('extractQuotations and propositionFor agree on the sentence', () => {
  const m = (a: string): string => ['{{cite', ':', a, '#', 's1', '}}'].join('')

  // Every quotation the check takes must sit in the proposition the advocate is shown for the marker, and a
  // quotation outside that sentence is not taken at all: the two can never disagree.
  const agree = (text: string, at: number): string => {
    const proposition = propositionFor(text, at)
    const taken = extractQuotations(text)
    for (const quote of taken) {
      expect({ quote: quote.text, shown: proposition.includes(quote.text.slice(1, -1)) })
        .toEqual({ quote: quote.text, shown: true })
    }
    // The proposition is cut from exactly the span the quotation check attributes the marker to.
    const span = sentenceSpanForMarker(text, at)
    const cut = text.slice(span.from, span.to)
      .replace(/\{\{cite:[A-Za-z0-9_-]+#[A-Za-z0-9_-]+\}\}/g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,;:!?])/g, '$1')
      .trim()
    expect(proposition).toBe(cut)
    return proposition
  }

  it('gives a marker before the sentence stop the sentence it closes', () => {
    const text = `The court called the order "final" ${m('a1')}. Costs are awarded.`
    expect(agree(text, text.indexOf(m('a1')))).toBe('The court called the order "final".')
  })

  it('gives a marker after the sentence stop the sentence before it', () => {
    const text = `The court called the order "final". ${m('a1')} Costs are awarded.`
    expect(agree(text, text.indexOf(m('a1')))).toBe('The court called the order "final".')
  })

  it('gives two markers in a row after a stop the same sentence before it', () => {
    const text = `The court called the order "final". ${m('a1')} ${m('a2')} Costs are awarded.`
    expect(agree(text, text.indexOf(m('a1')))).toBe('The court called the order "final".')
    expect(agree(text, text.indexOf(m('a2')))).toBe('The court called the order "final".')
  })

  it('gives a marker at the start of a paragraph the sentence after it', () => {
    const text = `${m('a1')} The court called the order "final". Costs are awarded.`
    expect(agree(text, 0)).toBe('The court called the order "final".')
  })

  it('gives a marker after a line break the sentence after it, and takes no quotation for it', () => {
    const text = `The court called the order "final".\n${m('a1')} Costs are awarded.`
    expect(agree(text, text.indexOf(m('a1')))).toBe('Costs are awarded.')
    expect(extractQuotations(text)).toHaveLength(0)
  })

  it('keeps an abbreviation inside the sentence in both, so they still agree', () => {
    const dr = `The note was marked "quoted" by Dr. ${m('a1')} Mirel Tandakar signed it.`
    expect(agree(dr, dr.indexOf(m('a1')))).toContain('"quoted"')
    const no = `The witness was asked to answer "in writing" at No. ${m('a1')} 7 in the list.`
    expect(agree(no, no.indexOf(m('a1')))).toContain('"in writing"')
    const v = `The rule in Rovan v. ${m('a1')} Selk is "settled" law now.`
    expect(agree(v, v.indexOf(m('a1')))).toBe('The rule in Rovan v. Selk is "settled" law now.')
    expect(extractQuotations(v)).toHaveLength(1)
  })

  it('keeps legal short forms inside the sentence, so "not" is not dropped', () => {
    const cases: [string, string][] = [
      ['Ld. Counsel', 'It is not the case of Ld. Counsel that notice is required'],
      ["Hon'ble Court", "It is not the order of the Hon'ble Court that notice is required"],
      ['Ld. Sr. Adv.', 'It is not the view of the Ld. Sr. Adv. that notice is required'],
      ['Pvt. Ltd.', 'It is not the case that M/s Quill Pvt. Ltd. gave notice'],
      ['Shri Quill', 'It is not the case of Shri Quill that notice is required'],
      ["'Dr. Quill'", "It is not held in 'Dr. Quill' that notice is required"],
      ['‘Dr. Quill’', 'It is not held in ‘Dr. Quill’ that notice is required'],
      ['"Dr. Quill"', 'It is not held in "Dr. Quill" that notice is required'],
      ["'S. 138'", "It is not a case under 'S. 138' that notice is required"],
      ["O'B. Quill", "It is not the case of O'B. Quill that notice is required"],
      ["'Mr. Quill'", "It is not the case of 'Mr. Quill' that notice is required"],
      ["'Smt. Quill'", "It is not the case of 'Smt. Quill' that notice is required"],
      ["'No. 5'", "It is not a notice under 'No. 5' that is required"],
      ["'Art. 14'", "It is not an order under 'Art. 14' that is required"],
      ["'Govt.'", "It is not the view of 'Govt.' that notice is required"],
      ["'A. K. Quill'", "It is not the case of 'A. K. Quill' that notice is required"],
    ]
    for (const [label, sentence] of cases) {
      const text = `${sentence} ${m('a1')}.`
      expect({ label, proposition: agree(text, text.indexOf(m('a1'))) }).toEqual({ label, proposition: sentence + '.' })
    }
  })

  it('still ends a sentence at an ordinary word, even a short one', () => {
    const text = `There was no reply at all. The claim stands ${m('a1')}.`
    expect(agree(text, text.indexOf(m('a1')))).toBe('The claim stands.')
  })

  it('leaves a marker far from a short quotation out of it', () => {
    const text = `He said "two words". Then ${m('a1')} followed.`
    expect(agree(text, text.indexOf(m('a1')))).toBe('Then followed.')
    expect(extractQuotations(text)).toHaveLength(0)
  })
})

describe('extractQuotations: work grows with the length of the draft', () => {
  const unit = 'phrase "two words" tail '
  const run = (chars: number): string => unit.repeat(Math.ceil(chars / unit.length))
  const best = (text: string): number => {
    let fastest = Number.POSITIVE_INFINITY
    for (let i = 0; i < 3; i += 1) {
      const started = performance.now()
      extractQuotations(text)
      fastest = Math.min(fastest, performance.now() - started)
    }
    // A floor of one millisecond keeps a very fast machine from dividing by an unmeasurably small number.
    return Math.max(fastest, 1)
  }

  // Repeated on a busy machine: the two timings are taken one after the other, and other work can fall on one of them.
  it('reads 100 000 characters of short quotes in about the time of a quarter of that run', { retry: 4 }, () => {
    const small = run(25_000)
    const big = run(100_000)
    expect(extractQuotations(big)).toEqual([])
    const smallMs = best(small)
    const bigMs = best(big)
    // Four times the input costs about four times the work when the text is read once. A repeated scan of the same
    // sentence costs sixteen times as much, which this bound refuses.
    expect(bigMs).toBeLessThan(smallMs * 10)
    expect(bigMs).toBeLessThan(1_000)
  })
})

describe('compareQuotation: a quotation of dots', () => {
  it('is never exact, whatever dots the source holds', () => {
    const source = 'Notes.. are here. The order ... was made\u2026 and served.'
    for (const quote of ['...', '....', '.....', '......', '\u2026', '\u2026..', '... .', '. ...', '... .. ...', '\u2026 ,']) {
      expect(compareQuotation(quote, source).exact, quote).toBe(false)
    }
  })

  it('still reports a changed word beside the dots', () => {
    const source = 'the officer recorded that the respondent had failed to appear'
    expect(compareQuotation('...the officer stated that', source).exact).toBe(false)
    expect(compareQuotation('the officer recorded... the petitioner had failed.', source).exact).toBe(false)
    expect(compareQuotation('...the officer recorded that...', source).exact).toBe(true)
    expect(compareQuotation('the officer recorded ... ; ... had failed', source).exact).toBe(false)
    expect(compareQuotation('the officer recorded ... . ... had failed', source).exact).toBe(true)
  })
})

describe('compareQuotation: the marks around a quotation', () => {
  const source = 'A written notice is required before any adverse order. He said "stop" and left.'

  it('are the draft\'s own and are not looked for in the judgment', () => {
    for (const [open, close] of [['"', '"'], ['“', '”']] as const) {
      const quote = `${open}A written notice is required before any adverse order.${close}`
      expect(compareQuotation(quote, source)).toEqual({ exact: true, firstDifferenceAt: null })
      const found = findPassage(quote, source)
      expect(source.slice(found?.start, found?.end)).toBe('A written notice is required before any adverse order.')
    }
  })

  it('leave a changed word and its place as they were, and marks inside the quotation count', () => {
    const changed = '"A written notice is needed before any adverse order."'
    const at = compareQuotation(changed, source)
    expect(at.exact).toBe(false)
    expect(changed.slice(0, at.firstDifferenceAt ?? 0)).toMatch(/^"A written notice is/)
    expect(compareQuotation('"He said "stop" and left."', source).exact).toBe(true)
    expect(compareQuotation('"He said stop and left."', source).exact).toBe(false)
    expect(compareQuotation('""', source).exact).toBe(false)
  })

  it('an extracted quotation of the same words is exact', () => {
    const draft = 'The court held: "A written notice is required before any adverse order." {{cite:a1#p1}}'
    const [span] = extractQuotations(draft)
    expect(compareQuotation(span?.text ?? '', source).exact).toBe(true)
  })
})

// ---- Devanagari quotations: the same words in different Unicode or typographic forms are one quotation. ----

describe('quotation comparison: Devanagari forms that mean the same', () => {
  const PRE_Z = '\u095b' // precomposed nukta letter (U+095B)
  const DEC_Z = '\u091c\u093c' // the same letter as base + nukta (NFD / as typed)
  const PRE_F = '\u095e'
  const DEC_F = '\u092b\u093c'
  const ZWJ = '\u200d'
  const ZWNJ = '\u200c'
  const ZWSP = '\u200b'
  const BOM = '\ufeff'

  const SOURCE = `न्यायालय ने अभियुक्त को ${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया।`
  const PRE_SOURCE = `न्यायालय ने अभियुक्त को ${PRE_Z}मानत दी और ${PRE_F}ैसला सुनाया।`
  const WORDS = `न्यायालय ने अभियुक्त को ${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया`

  // One row per case: a quotation identical in meaning to its source is exact.
  const SAME: readonly (readonly [name: string, quote: string, source: string])[] = [
    ['precomposed nukta in the source, decomposed in the quotation', WORDS, PRE_SOURCE],
    ['decomposed nukta in the source, precomposed in the quotation',
      `न्यायालय ने अभियुक्त को ${PRE_Z}मानत दी और ${PRE_F}ैसला सुनाया`, SOURCE],
    ['precomposed nukta on both sides against decomposed on both sides',
      `न्यायालय ने अभियुक्त को ${PRE_Z}मानत दी और ${PRE_F}ैसला सुनाया`, SOURCE.normalize('NFC')],
    ['zero-width space between two words in the source', WORDS,
      SOURCE.replace('ने अभियुक्त', `ने${ZWSP}अभियुक्त`)],
    ['byte order mark inside a word of the source', WORDS, SOURCE.replace('न्यायालय', `न्या${BOM}यालय`)],
    ['soft hyphen inside a word of the source', WORDS, SOURCE.replace('अभियुक्त', `अभि\u00adयुक्त`)],
    ['bidi mark inside a word of the source', WORDS, SOURCE.replace('अभियुक्त', `अभि\u200eयुक्त`)],
    ['word joiner, invisible operators and Mongolian vowel separator inside words of the source', WORDS,
      SOURCE.replace('न्यायालय', `न्या\u2060य\u2064ालय`).replace('अभियुक्त', `अभि\u180eयुक्त`)],
    ['byte order mark before the source', WORDS, `${BOM}${SOURCE}`],
    ['line break between words in the quotation', `न्यायालय ने अभियुक्त को\n${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया`, SOURCE],
    ['carriage return and line feed in the source', WORDS, `न्यायालय ने\r\nअभियुक्त को ${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया।`],
    ['non-breaking space in the source', WORDS, `न्यायालय\u00a0ने अभियुक्त को ${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया।`],
    ['space before the danda in the quotation', `${WORDS} ।`, SOURCE],
    ['space before the danda in the source', `${WORDS}।`,
      `न्यायालय ने अभियुक्त को ${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया ।`],
    ['space after the danda in the source', `न्यायालय ने अभियुक्त को ${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया।`,
      `न्यायालय ने अभियुक्त को ${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया। अगला वाक्य।`],
    ['chandrabindu and matras on both sides', 'वह माँग पूरी करेगा', 'उसने कहा वह माँग पूरी करेगा॥'],
    ['Hindi curly double marks around the quotation', `“${WORDS}”`, SOURCE],
    ['guillemets around the quotation', `«${WORDS}»`, SOURCE],
    ['English curly marks in the quotation against straight marks in the source',
      `न्यायालय ने कहा कि “दोष सिद्ध नहीं हुआ” और छोड़ दिया`, 'न्यायालय ने कहा कि "दोष सिद्ध नहीं हुआ" और छोड़ दिया।'],
  ]

  for (const [name, quote, src] of SAME) {
    it(`is exact: ${name}`, () => {
      expect(compareQuotation(quote, src)).toEqual({ exact: true, firstDifferenceAt: null })
    })
  }

  // A real change of a word, a number or a name stays flagged, through every normalisation.
  const CHANGED: readonly (readonly [name: string, quote: string, source: string])[] = [
    ['a changed word', `न्यायालय ने अभियुक्त को ${DEC_Z}मानत नहीं दी और ${DEC_F}ैसला सुनाया`, SOURCE],
    ['a changed number', 'अपील की अवधि सात दिन है', 'अपील की अवधि तीस दिन है॥'],
    ['a changed name', `अभियुक्त रोवन सेल्क को ${DEC_Z}मानत मिलेगी`, `अभियुक्त मिरेल तंडाकर को ${DEC_Z}मानत मिलेगी।`],
    ['a nukta dropped from a letter', 'फल बेचा गया', `फ़ल बेचा गया।`],
    ['a chandrabindu dropped from a letter', 'वह माग पूरी करेगा', 'वह माँग पूरी करेगा॥'],
    ['a chandrabindu replaced by an anusvara', 'वह मांग पूरी करेगा', 'वह माँग पूरी करेगा॥'],
    ['Devanagari digits against ASCII digits', 'धारा ३० में', 'धारा 30 में'],
    ['a changed word beside a zero-width joiner', `न्यायालय ने अभियुक्त को ${DEC_Z}मानत दी नहीं`, `न्या${ZWJ}यालय ने अभियुक्त को ${DEC_Z}मानत दी।`],
    ['a zero-width joiner changes the Devanagari letter shape', WORDS, `न्या${ZWJ}यालय ने अभियुक्त को ${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया।`],
    ['a zero-width non-joiner changes the Devanagari letter shape',
      `न्या${ZWNJ}यालय ने अभियुक्त को ${DEC_Z}मानत दी और ${DEC_F}ैसला सुनाया`, SOURCE],
    ['a zero-width space between two words is not nothing', WORDS.replace('ने अभियुक्त', 'नेअभियुक्त'),
      SOURCE.replace('ने अभियुक्त', `ने${ZWSP}अभियुक्त`)],
  ]
  for (const [name, quote, src] of CHANGED) {
    it(`is not exact: ${name}`, () => {
      expect(compareQuotation(quote, src).exact).toBe(false)
    })
  }

  it('normalizeForQuote normalises nukta letters to one form, keeps ZWJ and ZWNJ and reads ZWSP as a space', () => {
    expect(normalizeForQuote(`${PRE_Z}मानत ${PRE_F}ैसला`)).toBe(`${DEC_Z}मानत ${DEC_F}ैसला`)
    expect(normalizeForQuote(`न्या${ZWJ}यालय अभि${ZWNJ}युक्त${ZWSP}`)).toBe(`न्या${ZWJ}यालय अभि${ZWNJ}युक्त`)
    expect(normalizeForQuote(`जज${ZWSP}ने ${BOM}अभि\u00adयुक्त`)).toBe('जज ने अभियुक्त')
    expect(normalizeForQuote(`न्या${BOM}यालय`)).toBe('न्यायालय')
    expect(normalizeForQuote(`${BOM}है । अगला`)).toBe('है।अगला')
    expect(normalizeForQuote('है॥  नया')).toBe('है॥नया')
  })

  it('keeps single marks literal; only a double pair around the whole quotation is the draft\'s', () => {
    // G4 (SOLB item 2): a single mark may be a real apostrophe, so the low-level helpers never strip it; the draft
    // reader passes the words inside the marks (DraftQuotation.inner) without them.
    expect(compareQuotation("'the court said'", "'the court said more'").exact).toBe(false)
    expect(compareQuotation("'the court said'", "'the court said'").exact).toBe(true)
    expect(compareQuotation("'the court said'", 'the court said').exact).toBe(false)
    expect(findPassage("'the court said'", 'the court said')).toBeNull()
  });

  it('normalizeForQuote drops word joiner, invisible operators and Mongolian vowel separator', () => {
    expect(normalizeForQuote('न्या\u2060य\u2061\u2062\u2063\u2064ालय अभि\u180eयुक्त')).toBe('न्यायालय अभियुक्त')
  })

  it('does not strip single quotes that are apostrophes of the words', () => {
    expect(compareQuotation("'tis the dogs'", 'tis the dogs were fed').exact).toBe(false)
    expect(compareQuotation("'tis the dogs'", 'The note reads tis the dogs were fed.').exact).toBe(false)
    // G4 (SOLB item 2): a source that holds only the matching words does not make the apostrophes delimiters.
    expect(compareQuotation("'tis the dogs'", 'tis the dogs').exact).toBe(false)
    expect(findPassage("'tis the dogs'", 'tis the dogs')).toBeNull()
    expect(findPassage("'tis the dogs'", 'The note reads tis the dogs were fed.')).toBeNull()
  })

  // G4 (SOLB item 2): single marks around a quotation are literal in the low-level helpers; the draft reader unwraps
  // the marks it knows wrapped the whole quotation before it calls them.
  it('does not strip single marks around the quotation in comparison or passage lookup', () => {
    for (const [open, close] of [["'", "'"], ['‘', '’']] as const) {
      const quote = `${open}${WORDS}${close}`
      expect(compareQuotation(quote, SOURCE).exact).toBe(false)
      expect(findPassage(quote, SOURCE)).toBeNull()
      expect(compareQuotation(quote, quote)).toEqual({ exact: true, firstDifferenceAt: null })
    }
    expect(compareQuotation(`"${WORDS}"`, SOURCE)).toEqual({ exact: true, firstDifferenceAt: null })
    // A judgment that itself holds the single marks matches, and the offsets cover the marks.
    const source = "The note reads 'tis the dogs' were fed."
    const found = findPassage("'tis the dogs'", source)
    expect(found).not.toBeNull()
    expect(source.slice(found!.start, found!.end)).toBe("'tis the dogs'")
  })

  it('findPassage returns offsets into the original source for these forms', () => {
    const rawPre = `शीर्षक। ${PRE_Z}मानत दी गई।`
    const foundPre = findPassage('ज़मानत दी गई', rawPre)
    expect(foundPre).not.toBeNull()
    expect(rawPre.slice(foundPre!.start, foundPre!.end)).toBe(`${PRE_Z}मानत दी गई`)

    const rawZwj = `पहला न्या${ZWJ}यालय ने कहा`
    expect(findPassage('न्यायालय ने कहा', rawZwj)).toBeNull()
    const foundZwj = findPassage(`न्या${ZWJ}यालय ने कहा`, rawZwj)
    expect(foundZwj).not.toBeNull()
    expect(rawZwj.slice(foundZwj!.start, foundZwj!.end)).toBe(`न्या${ZWJ}यालय ने कहा`);

    const rawDanda = 'है । अगला'
    const foundDanda = findPassage('है। अगला', rawDanda)
    expect(foundDanda).not.toBeNull()
    expect(rawDanda.slice(foundDanda!.start, foundDanda!.end)).toBe('है । अगला')
  })
})

describe('compareQuotation: a literal match never starts or ends inside a cluster', () => {
  it('does not match a bare symbol against the symbol followed by a variation selector', () => {
    const withSelector = 'Costs follow \u2696\ufe0f.'
    expect(compareQuotation('Costs follow \u2696', withSelector).exact).toBe(false)
    expect(compareQuotation('Costs follow \u2696\ufe0f', withSelector).exact).toBe(true)
    expect(compareQuotation('Costs [follow] \u2696', withSelector).exact).toBe(false)
    expect(findPassage('Costs follow \u2696', withSelector)).toBeNull()
    expect(findPassage('Costs follow \u2696\ufe0f', withSelector))
      .toEqual({ start: 0, end: 'Costs follow \u2696\ufe0f'.length })
  })

  it('does not start inside a cluster on the variation selector alone', () => {
    expect(compareQuotation('\ufe0f x', '\u2696\ufe0f x').exact).toBe(false)
    expect(findPassage('\ufe0f x', '\u2696\ufe0f x')).toBeNull()
  })
})

describe('a literal match never starts or ends inside a conjunct', () => {
  const ZWJ = '\u200d'
  const ZWNJ = '\u200c'
  const SOURCE_ZWJ = `लिखा है क्${ZWJ}ष।`
  const SOURCE_ZWNJ = `लिखा है क्${ZWNJ}ष।`

  it('rejects a quotation that ends after the halant of a joined conjunct', () => {
    expect(compareQuotation('लिखा है क्', SOURCE_ZWJ).exact).toBe(false)
    expect(compareQuotation('लिखा है क्', SOURCE_ZWNJ).exact).toBe(false)
    expect(findPassage('लिखा है क्', SOURCE_ZWJ)).toBeNull()
    expect(findPassage('लिखा है क्', SOURCE_ZWNJ)).toBeNull()
  })

  it('rejects a quotation that starts inside a joined conjunct', () => {
    expect(compareQuotation('ष।', SOURCE_ZWJ).exact).toBe(false)
    expect(compareQuotation('ष।', SOURCE_ZWNJ).exact).toBe(false)
    expect(compareQuotation('ष', SOURCE_ZWJ).exact).toBe(false)
    expect(findPassage('ष।', SOURCE_ZWJ)).toBeNull()
    expect(findPassage('ष।', SOURCE_ZWNJ)).toBeNull()
  })

  it('accepts the whole conjunct and returns its original source offsets', () => {
    const whole = `लिखा है क्${ZWJ}ष।`
    expect(compareQuotation(whole, SOURCE_ZWJ)).toEqual({ exact: true, firstDifferenceAt: null })
    const raw = `शीर्षक। ${SOURCE_ZWJ} आगे`
    const found = findPassage(`लिखा है क्${ZWJ}ष`, raw)
    expect(found).not.toBeNull()
    expect(raw.slice(found!.start, found!.end)).toBe(`लिखा है क्${ZWJ}ष`)
    const foundWhole = findPassage(whole, raw)
    expect(foundWhole).not.toBeNull()
    expect(raw.slice(foundWhole!.start, foundWhole!.end)).toBe(whole)
  })

  it('rejects a bracketed piece that ends inside the conjunct', () => {
    expect(compareQuotation('लिखा है [x]क्', SOURCE_ZWJ).exact).toBe(false)
    expect(compareQuotation('लिखा है [x]क्', SOURCE_ZWNJ).exact).toBe(false)
    expect(compareQuotation(`लिखा है [x]क्${ZWJ}ष`, SOURCE_ZWJ).exact).toBe(true)
  })
})

describe('quotation details that keep the position and the words right', () => {
  it('maps a plain legacy index to the same character in the current normalisation', () => {
    expect(legacyDifferenceIndex('a z', 0)).toBe(0)
    expect(legacyDifferenceIndex('a z', 2)).toBe(2)
  })

  it('keeps a legacy index on a kept space on that space', () => {
    expect(legacyDifferenceIndex('a b', 1)).toBe(1)
  })

  it('reports the end of the matching words when only a trailing stop differs', () => {
    const sentence = 'the delay of six months stood explained'
    const quote = `${sentence}.`
    expect(compareQuotation(quote, sentence))
      .toEqual({ exact: false, firstDifferenceAt: sentence.length })
  })

  it('treats an ideographic space as a space', () => {
    expect(normalizeForQuote('a\u3000b')).toBe('a b')
    expect(compareQuotation('a b', 'a\u3000b').exact).toBe(true)
  })

  it('counts the opening mark in the position of a changed word', () => {
    const sentence = 'A written notice is required before any adverse order.'
    const quote = '"A written notice is needed"'
    expect(compareQuotation(quote, sentence))
      .toEqual({ exact: false, firstDifferenceAt: '"A written notice is '.length })
  })
})
