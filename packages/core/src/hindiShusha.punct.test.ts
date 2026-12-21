// Piece shusha-keys: comma and full stop typing rules, plus the five reviewed words kept unchanged.
// All strings here are invented.
import { describe, expect, it } from 'vitest'
import { shushaCommit, shushaToUnicode } from './hindiShusha'

describe('Shusha comma rule', () => {
  it('puts a nukta only directly after a letter that takes one', () => {
    expect(shushaToUnicode('k,')).toBe('\u0958')
    expect(shushaToUnicode('K,')).toBe('\u0959')
    expect(shushaToUnicode('ga,')).toBe('\u095A')
    expect(shushaToUnicode('ja,')).toBe('\u095B')
    expect(shushaToUnicode('D,')).toBe('\u095C')
    expect(shushaToUnicode('Z,')).toBe('\u095D')
    expect(shushaToUnicode('f,')).toBe('\u095E')
  })

  it('types a plain comma everywhere else', () => {
    expect(shushaToUnicode(',')).toBe(',')
    expect(shushaToUnicode('t,')).toBe('त,')
    expect(shushaToUnicode('rama,')).toBe('राम,')
    expect(shushaToUnicode('1,')).toBe('1,')
    expect(shushaToUnicode('nyaayaalaya,')).toBe('न्यायालय,')
    expect(shushaToUnicode('ya,')).toBe('य,')
    // The same comma after Devanagari that is already in the field stays a plain comma.
    expect(shushaToUnicode('न्यायालय,')).toBe('न्यायालय,')
    expect(shushaToUnicode('य,')).toBe('य,')
  })

  it('removes the nukta and types a plain comma on a second comma', () => {
    expect(shushaToUnicode('k,,')).toBe('क,')
    expect(shushaToUnicode('K,,')).toBe('ख,')
    expect(shushaToUnicode('ga,,')).toBe('ग,')
    expect(shushaToUnicode('ja,,')).toBe('ज,')
    expect(shushaToUnicode('D,,')).toBe('ड,')
    expect(shushaToUnicode('Z,,')).toBe('ढ,')
    expect(shushaToUnicode('f,,')).toBe('फ,')
    // The exact example in the brief: ek,, gives एक,
    expect(shushaToUnicode('ek,,')).toBe('एक,')
    // One comma still puts the nukta on the same word.
    expect(shushaToUnicode('ek,')).toBe('ए\u0958')
  })

  it('keeps the precomposed nukta letter for ख़ and handles short i and reph around it', () => {
    expect(shushaToUnicode('K,')).toBe('\u0959')
    expect(shushaToUnicode('ij,')).toBe('\u095B\u093F\u094D')
    expect(shushaToUnicode('k,a-')).toBe('\u0930\u094D\u0958\u093E')
    expect(shushaToUnicode('ik,,')).toBe('कि,')
  })
})

describe('Shusha full stop rule', () => {
  it('types a danda after a non-digit', () => {
    expect(shushaToUnicode('k.')).toBe('क।')
    expect(shushaToUnicode('rama.')).toBe('राम।')
  })

  it('types a plain full stop directly after a digit', () => {
    expect(shushaToUnicode('1.5')).toBe('1.5')
    expect(shushaToUnicode('1.')).toBe('1.')
    expect(shushaToUnicode('12.')).toBe('12.')
  })

  it('replaces a freshly typed danda with a plain full stop on a second full stop', () => {
    // Changed by the Shusha review fix: a leading full stop with no preceding letter stays plain,
    // so '..' at the start of the field gives '..' while a second stop after a typed danda still gives '.'.
    expect(shushaToUnicode('..')).toBe('..')
    expect(shushaToUnicode('k..')).toBe('क.')
    expect(shushaToUnicode('क..')).toBe('क.')
  })
})

describe('Shusha reviewed words stay unchanged', () => {
  it('keeps the five words from the review', () => {
    expect(shushaToUnicode('iktaba')).toBe('किताब')
    expect(shushaToUnicode('nyaayaalaya')).toBe('न्यायालय')
    expect(shushaToUnicode('Praqa-naa p~')).toBe('प्रार्थना पत्र')
    expect(shushaToUnicode('yaaicaka')).toBe('याचिका')
    expect(shushaToUnicode('Sapqa p~')).toBe('शपथ पत्र')
  })

  it('converts a finished word with the new comma and full stop in the typing step', () => {
    expect(shushaCommit('ek,, ', '', 5).text).toBe('एक, ')
    expect(shushaCommit('1.5 ', '', 4).text).toBe('1.5 ')
    expect(shushaCommit('1. ', '', 3).text).toBe('1. ')
  })
})
