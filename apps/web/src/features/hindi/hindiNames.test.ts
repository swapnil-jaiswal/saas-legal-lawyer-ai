// The Devanagari half of the name check (piece S4-FIN). Local only: these words are invented, and nothing here is
// sent, stored or hidden by this file.
import { describe, expect, it } from 'vitest'
import { suggestHindiNames } from './hindiNames'

describe('the names suggested in Devanagari text', () => {
  it('offers a run of two words, and three words whole', () => {
    expect(suggestHindiNames('कमला देवि ने कहा')).toEqual(['कमला देवि'])
    expect(suggestHindiNames('कमला देवि प्रसाद ने कहा')).toEqual(['कमला देवि प्रसाद'])
  })

  it('offers nothing in a sentence of the everyday Hindi of a petition', () => {
    // Every pair here holds a common word, so no pair is a name: prose suggests nothing at all.
    expect(suggestHindiNames('न्यायालय ने आदेश दिया कि वादी उपस्थित रहे')).toEqual([])
    expect(suggestHindiNames('यह याचिका इस न्यायालय के समक्ष प्रस्तुत की गई है')).toEqual([])
  })

  it('ends a run at a mark, a line break, a number or a word of one letter', () => {
    expect(suggestHindiNames('कमला, देवि')).toEqual([])
    expect(suggestHindiNames('कमला\nदेवि')).toEqual([])
    expect(suggestHindiNames('कमला 2 देवि')).toEqual([])
    expect(suggestHindiNames('कमला क देवि')).toEqual([])
    // A run of four words is offered and the text after it starts a new run.
    expect(suggestHindiNames('कमला देवि प्रसाद कुंवर अनीता सिंह'))
      .toEqual(['कमला देवि प्रसाद कुंवर', 'अनीता सिंह'])
  })

  it('offers the same name once, however often it is written', () => {
    expect(suggestHindiNames('कमला देवि, कमला देवि')).toEqual(['कमला देवि'])
  })

  it('offers a name written with a nukta and a matra as it stands', () => {
    // An invented spelling with a nukta and a long vowel sign.
    expect(suggestHindiNames('ख़ुर्शीद नज़र')).toEqual(['ख़ुर्शीद नज़र'])
  })

  it('reads a value that is not text as no name at all, and never throws', () => {
    for (const value of [null, undefined, 42, {}, []]) {
      expect(suggestHindiNames(value as unknown as string)).toEqual([])
    }
    expect(suggestHindiNames('😀 कमला देवि 😀')).toEqual(['कमला देवि'])
  })
})

describe('a Hindi date is never a name', () => {
  it.each(['उसे ३ मार्च २०३१ को हटाया गया।', 'दिनांक ५ जून २०३०', 'जुलाई २०२९ में', '12 अगस्त 2028 को', '१२ फ़रवरी २०२७ से'])(
    'offers nothing for %s', (text) => { expect(suggestHindiNames(text)).toEqual([]) })
  it('still offers a name that stands beside a date', () => {
    expect(suggestHindiNames('३ मार्च २०३१ को रमेश वर्मा ने')).toEqual(['रमेश वर्मा'])
    expect(suggestHindiNames('रमेश वर्मा ३ मार्च २०३१')).toEqual(['रमेश वर्मा'])
  })
})
