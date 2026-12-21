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

describe('ordinary Hindi words end a run as common words do', () => {
  it('offers nothing for ordinary legal phrases and sentences', () => {
    for (const text of [
      'अस्थायी निषेधाज्ञा', 'अपूरणीय क्षति', 'विवादित भूमि', 'राजस्व अभिलेखों', 'अंतिम निर्णय', 'प्रथम दृष्टया',
      'अस्थायी निषेधाज्ञा के अंतर्गत विवादित भूमि पर अपूरणीय क्षति की प्रार्थना की गई है',
      'राजस्व अभिलेखों के अनुसार अंतिम निर्णय प्रथम दृष्टया सही है',
      'अपूरणीय क्षति की भरपाई के लिए प्रार्थना की गई',
      'विवादित भूमि का राजस्व अभिलेखों में अंतिम निर्णय दर्ज है',
    ]) {
      expect(suggestHindiNames(text), text).toEqual([])
    }
  })

  it('ends a run at an ordinary word on either side', () => {
    expect(suggestHindiNames('रमेश शर्मा अस्थायी निषेधाज्ञा')).toEqual(['रमेश शर्मा'])
    expect(suggestHindiNames('अस्थायी निषेधाज्ञा रमेश शर्मा')).toEqual(['रमेश शर्मा'])
    expect(suggestHindiNames('श्री रमेश शर्मा ने अस्थायी निषेधाज्ञा के आदेश पर कहा')).toEqual(['श्री रमेश शर्मा'])
  })

  it('reads a spelling with a nukta, anusvara or chandrabindu as the same word', () => {
    expect(suggestHindiNames('कागज और काग़ज़ बरामद हुए')).toEqual([])
    expect(suggestHindiNames('संबंध और सम्बन्ध स्पष्ट है')).toEqual([])
    expect(suggestHindiNames('गाँव और गांव दोनों स्थान हैं')).toEqual([])
  })
})

describe('invented full names of common Indian first names and surnames', () => {
  const FIRST_NAMES = [
    'रमेश', 'सुरेश', 'महेश', 'राहुल', 'अमित', 'सुनील', 'राजेश', 'दिनेश', 'मुकेश', 'अनिल', 'पवन', 'मनोज',
    'संजय', 'अजय', 'विजय', 'प्रकाश', 'दीपक', 'कमल', 'विकास', 'सत्य', 'आनंद', 'अमर', 'विनय', 'संतोष', 'मोहन',
    'राम', 'लक्ष्मी', 'आशा', 'ज्योति', 'शांति',
  ]
  const SURNAMES = ['शर्मा', 'वर्मा', 'यादव', 'सिंह', 'गुप्ता']
  const FULL_NAMES = FIRST_NAMES.flatMap((first) => SURNAMES.map((surname) => `${first} ${surname}`))

  it('has 150 invented full names', () => {
    expect(FULL_NAMES).toHaveLength(150)
    expect(new Set(FULL_NAMES).size).toBe(150)
  })

  it.each(FULL_NAMES)('finds %s alone, with a cue and without a cue', (name) => {
    expect(suggestHindiNames(name)).toEqual([name])
    expect(suggestHindiNames(`श्री ${name} ने कहा`)).toEqual([`श्री ${name}`])
    expect(suggestHindiNames(`${name} ने न्यायालय में याचिका दायर की`)).toEqual([name])
  })
})
