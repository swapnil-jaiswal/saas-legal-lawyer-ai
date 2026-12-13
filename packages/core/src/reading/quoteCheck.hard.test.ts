// S1-3 QUOTE, hard cases beyond the planner's test: input that a weak check would let through.
import { describe, expect, it } from 'vitest'
import { normaliseForMatch, quoteIsOnPage } from './quoteCheck'
import type { ReadDocument, ReadPage } from './contract'

const readPage = (n: number, text: string): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text })
const pdf = (texts: string[]): ReadDocument => ({
  name: 'order.pdf', source: 'pdf', pages: texts.map((text, i) => readPage(i + 1, text)),
})
const paraDoc = (texts: string[]): ReadDocument => ({
  name: 'reply.docx', source: 'docx',
  pages: texts.map((text, i) => ({ ref: { kind: 'para', n: i + 1 }, status: 'read', text })),
})

describe('normaliseForMatch, the parts the contract leaves to this piece', () => {
  it('joins a hyphen at a line end before a lower case letter', () => {
    expect(normaliseForMatch('the respon-\ndent filed')).toBe('the respondent filed')
    expect(normaliseForMatch('the respon-\r\n  dent filed')).toBe('the respondent filed')
    expect(normaliseForMatch('in the peti\u2010\ntioner reply')).toBe('in the petitioner reply')
  })
  it('joins a Devanagari word and a vowel sign that starts the next line', () => {
    // Devanagari has no case, so the lower case rule would never join a Hindi word and the check would refuse a
    // passage that is on the page. A letter and a vowel sign are both a piece of the word.
    expect(normaliseForMatch('\u092a\u094d\u0930\u0924\u093f\u0935\u093e\u0926-\n\u0940 \u0915\u094b'))
      .toBe('\u092a\u094d\u0930\u0924\u093f\u0935\u093e\u0926\u0940 \u0915\u094b')
    expect(normaliseForMatch('\u0932\u0947\u0916\u093e-\n\u092c\u0939\u0940')).toBe('\u0932\u0947\u0916\u093e\u092c\u0939\u0940')
  })
  it('does not join across a digit, an upper case letter or a word that is only hyphenated', () => {
    // 'COVID-19' and 'Act-No' are not words broken by a line end, so the hyphen and the break stay.
    expect(normaliseForMatch('the COVID-\n19 rules')).toBe('the covid- 19 rules')
    expect(normaliseForMatch('under Act-\nNo 4')).toBe('under act- no 4')
    expect(normaliseForMatch('\u0905\u0928\u0941\u091a\u094d\u091b\u0947\u0926-\n4')).toBe('\u0905\u0928\u0941\u091a\u094d\u091b\u0947\u0926- 4')
    expect(normaliseForMatch('a self-help group')).toBe('a self-help group')
  })
  it('reads every kind of dash and space as one', () => {
    expect(normaliseForMatch('a\u2013b\u2014c\u2212d\u2011e')).toBe('a-b-c-d-e')
    expect(normaliseForMatch('one\u00a0two\u2009three')).toBe('one two three')
  })
  it('removes the soft hyphen but keeps the zero-width joiner and the zero-width space', () => {
    expect(normaliseForMatch('Mi\u00adrel')).toBe('mirel')
    // A conjunct joiner and a Devanagari nukta are not decorations: removing them changes the word.
    expect(normaliseForMatch('\u0915\u094d\u200d\u0937')).toBe('\u0915\u094d\u200d\u0937')
    expect(normaliseForMatch('a\u200bb')).toBe('a\u200bb')
  })
  it('gives one NFC form to both spellings of a nukta letter', () => {
    expect(normaliseForMatch('\u0958\u093e\u0928\u0942\u0928'))
      .toBe(normaliseForMatch('\u0915\u093c\u093e\u0928\u0942\u0928'))
  })
  it('does not invent an equivalence between a matra and a part of another matra', () => {
    // U+094B (o matra) and U+093E U+0947 (aa plus e) are different strings; NFC does not join them.
    expect(normaliseForMatch('\u0938\u094b')).not.toBe(normaliseForMatch('\u0938\u093e\u0947'))
  })
  it('answers with an empty string rather than throwing on a value that is not text', () => {
    expect(normaliseForMatch(undefined as unknown as string)).toBe('')
    expect(normaliseForMatch(12 as unknown as string)).toBe('')
  })
})

describe('quoteIsOnPage, length rule on the normalised quote', () => {
  const doc = pdf(['The appeal was listed for hearing on 5 May 2021 before the bench.'])
  it('refuses a short quote padded with spaces and quotes', () => {
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, '  appeal  ')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, `"${' appeal '.repeat(4)}"`)).toBe(false)
  })
  it('accepts a quote of exactly the smallest length that is on the page', () => {
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'on 5 May 20')).toBe(false)   // 11 characters
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'on 5 May 202')).toBe(true)   // 12 characters
  })
  it('refuses punctuation only, spaces only and a quote with no letter or digit', () => {
    const ruled = pdf(['Rule 4 follows: . . . . . . . . . . . . . . . .'])
    expect(quoteIsOnPage(ruled, { kind: 'page', n: 1 }, '. . . . . . . . . . . . . . . .')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, '                    ')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, '- - - - - - - - - - - -')).toBe(false)
  })
  it('takes a quote of digits as a passage', () => {
    const dated = pdf(['Order dated 05.05.2021 in the matter.'])
    expect(quoteIsOnPage(dated, { kind: 'page', n: 1 }, '05.05.2021')).toBe(false)  // 10 characters
    expect(quoteIsOnPage(dated, { kind: 'page', n: 1 }, 'dated 05.05.2021')).toBe(true)
  })
  it('measures the longest quote after normalising, so its own spaces do not push it over', () => {
    const solid = pdf(['a'.repeat(400)])
    expect(quoteIsOnPage(solid, { kind: 'page', n: 1 }, 'a'.repeat(400))).toBe(true)
    expect(quoteIsOnPage(solid, { kind: 'page', n: 1 }, 'a'.repeat(401))).toBe(false)
    const spaced = pdf([`${'a'.repeat(300)} ${'a'.repeat(99)}`])                  // 400 characters, one space
    const padded = `${'a'.repeat(300)}${' '.repeat(50)}${'a'.repeat(99)}`         // 449 as written
    expect(padded.length).toBe(449)
    expect(quoteIsOnPage(spaced, { kind: 'page', n: 1 }, padded)).toBe(true)      // 400 once spaces are one
    expect(quoteIsOnPage(spaced, { kind: 'page', n: 1 }, `${padded}a`)).toBe(false) // 401 after normalising
  })
})

describe('quoteIsOnPage, what the page is', () => {
  it('finds a quote across a hyphen at a line end and refuses the same quote written with the hyphen', () => {
    const doc = pdf(['The respon-\ndent filed the written reply on 4 May 2021.'])
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'the respondent filed the written reply')).toBe(true)
    // The piece joins the line end on the page side. A quote that keeps a hyphen where the page broke the word is
    // refused: this check only ever refuses a passage, never accepts one the page does not have.
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'the respon-dent filed the written reply')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'the respon dent filed the written reply')).toBe(false)
  })
  it('refuses a page that was not read even when it holds text', () => {
    const damaged: ReadDocument = { name: 'order.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'scanned', text: 'The appeal was listed for hearing today.' },
      { ref: { kind: 'page', n: 2 }, status: 'unreadable', text: 'The appeal was listed for hearing today.' },
    ] }
    expect(quoteIsOnPage(damaged, { kind: 'page', n: 1 }, 'the appeal was listed for hearing')).toBe(false)
    expect(quoteIsOnPage(damaged, { kind: 'page', n: 2 }, 'the appeal was listed for hearing')).toBe(false)
  })
  it('refuses a ref of a kind the document does not have', () => {
    const doc = pdf(['The appeal was listed for hearing on 5 May 2021.'])
    expect(quoteIsOnPage(doc, { kind: 'para', n: 1 }, 'the appeal was listed for hearing')).toBe(false)
    const words = paraDoc(['The appeal was listed for hearing on 5 May 2021.'])
    expect(quoteIsOnPage(words, { kind: 'page', n: 1 }, 'the appeal was listed for hearing')).toBe(false)
    expect(quoteIsOnPage(words, { kind: 'para', n: 1 }, 'the appeal was listed for hearing')).toBe(true)
  })
  it('refuses a ref that is not a whole number from one', () => {
    const doc = pdf(['The appeal was listed for hearing on 5 May 2021.'])
    for (const n of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(quoteIsOnPage(doc, { kind: 'page', n }, 'the appeal was listed for hearing')).toBe(false)
    }
  })
  it('refuses a quote that is on another page only', () => {
    const doc = pdf(['The appeal was listed for hearing on 5 May 2021.', 'The delay is condoned.'])
    expect(quoteIsOnPage(doc, { kind: 'page', n: 2 }, 'the appeal was listed for hearing')).toBe(false)
  })
  it('takes the first page with a repeated ref, so a duplicate cannot lend its text to an unread page', () => {
    const doc: ReadDocument = { name: 'order.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'scanned', text: '' },
      readPage(1, 'The appeal was listed for hearing on 5 May 2021.'),
    ] }
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'the appeal was listed for hearing')).toBe(false)
  })
  it('reports a changed page text, so a cached page never answers for text it no longer holds', () => {
    const page = readPage(1, 'The appeal was listed for hearing on 5 May 2021.')
    const doc: ReadDocument = { name: 'order.pdf', source: 'pdf', pages: [page] }
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'the appeal was listed for hearing')).toBe(true)
    page.text = 'The matter is reserved for judgment.'
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'the appeal was listed for hearing')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'the matter is reserved for judgment')).toBe(true)
  })
})

describe('quoteIsOnPage, hostile and damaged input', () => {
  it('treats brackets, stops and stars in the quote as plain characters', () => {
    const doc = pdf(['By order under Section 12(3) the appeal was dismissed.'])
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'section 12(3) the appeal')).toBe(true)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'section 12(.) the appeal')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 's.ction 12(3) the appeal')).toBe(false)
  })
  it('does not match when one letter is missing or one word is skipped', () => {
    const doc = pdf(['The appeal was listed for hearing on 5 May 2021.'])
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'appeal was listed for hearing')).toBe(true)  // a prefix cut is still there
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'The was listed for hearing')).toBe(false)    // a word skipped
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'The apeal was listed for hearing')).toBe(false)
  })
  it('answers false instead of throwing on a document that is not whole', () => {
    const empty = { name: 'x.pdf', source: 'pdf', pages: [] } as ReadDocument
    expect(quoteIsOnPage(empty, { kind: 'page', n: 1 }, 'the appeal was listed')).toBe(false)
    const broken = { name: 'x.pdf', source: 'pdf' } as unknown as ReadDocument
    expect(quoteIsOnPage(broken, { kind: 'page', n: 1 }, 'the appeal was listed')).toBe(false)
    const junk = { name: 'x.pdf', source: 'pdf', pages: [null, 3, { ref: null }] } as unknown as ReadDocument
    expect(quoteIsOnPage(junk, { kind: 'page', n: 1 }, 'the appeal was listed')).toBe(false)
    const noRef = { name: 'x.pdf', source: 'pdf', pages: [readPage(1, 'the appeal was listed')] } as ReadDocument
    expect(quoteIsOnPage(noRef, null as unknown as { kind: 'page'; n: number }, 'the appeal')).toBe(false)
    expect(quoteIsOnPage(noRef, { kind: 'page', n: 1 }, null as unknown as string)).toBe(false)
  })
  it('reads a quote in Devanagari only in the form NFC gives it', () => {
    const doc = pdf(['\u0928\u094d\u092f\u093e\u092f\u093e\u0932\u092f \u0915\u093e \u0906\u0926\u0947\u0936 '
      + '\u0905\u092a\u0940\u0932 \u0915\u094b \u0916\u093e\u0930\u093f\u091c \u0915\u0930\u0924\u093e \u0939\u0948\u0964'])
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 },
      '\u0905\u092a\u0940\u0932 \u0915\u094b \u0916\u093e\u0930\u093f\u091c')).toBe(true)
    // A different matra is a different word.
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 },
      '\u0905\u092a\u0940\u0932 \u0915\u094b \u0916\u093e\u0930\u0940\u091c')).toBe(false)
    // A conjunct joiner (ZWJ) inside a word changes it, so the quote without it is not on the page.
    const joined = pdf(['\u0906\u0926\u0947\u0936 \u0915\u094d\u200d\u0937\u0947\u0924\u094d\u0930 '
      + '\u092e\u0947\u0902 \u0932\u093e\u0917\u0942 \u0939\u094b\u0917\u093e'])
    expect(quoteIsOnPage(joined, { kind: 'page', n: 1 },
      '\u0915\u094d\u0937\u0947\u0924\u094d\u0930 \u092e\u0947\u0902 \u0932\u093e\u0917\u0942')).toBe(false)
  })
  it('reads a no-break space and a soft hyphen on the page as the plain forms', () => {
    const doc = pdf(['The order was passed\u00a0on 5 May 2021 by the regis\u00adtrar.'])
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'was passed on 5 May 2021 by the registrar')).toBe(true)
  })
  it('finds a Hindi quote across a line end that split the word', () => {
    const doc = pdf(['\u0928\u094d\u092f\u093e\u092f\u093e\u0932\u092f \u0928\u0947 \u092a\u094d\u0930\u0924\u093f'
      + '\u0935\u093e\u0926-\n\u0940 \u0915\u094b \u0938\u0941\u0928\u093e\u0964'])
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 },
      '\u092a\u094d\u0930\u0924\u093f\u0935\u093e\u0926\u0940 \u0915\u094b \u0938\u0941\u0928\u093e')).toBe(true)
  })
  it('refuses a quote of marks only, which would be one strip of a decorative line', () => {
    const doc = pdf([`Rule 4${'\u0301\u0308'.repeat(12)} follows.`])
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, '\u0301\u0308'.repeat(12))).toBe(false)
  })
})
