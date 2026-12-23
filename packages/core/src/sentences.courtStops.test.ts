// "के." holds only at the start of a text or after another stop, and never before a role or family word; "No12" after
// "learned APP." is a witness code, not a number. Invented names only.
import { describe, expect, it } from 'vitest'
import { splitSentences } from './sentences'

describe('"के." before a listed noun and a name ending', () => {
  it.each([
    ['ये शब्द थे वादी के. गवाह राम लाल ने कहा कि नोटिस देना ज़रूरी है।', ['ये शब्द थे वादी के.', 'गवाह राम लाल ने कहा कि नोटिस देना ज़रूरी है।']],
    ['वह दस्तखत कर के. भाई लाल ने पैसे नहीं दिए।', ['वह दस्तखत कर के.', 'भाई लाल ने पैसे नहीं दिए।']],
    ['यह मकान मेरे पिता के. धन सिंह उपस्थित नहीं थे।', ['यह मकान मेरे पिता के.', 'धन सिंह उपस्थित नहीं थे।']],
  ])('ends the sentence in the middle of a text: %s', (text, expected) => {
    expect(splitSentences(text)).toEqual(expected)
  })

  it.each(['गवाह', 'वारिस', 'भाई', 'बहन', 'पुत्र', 'पुत्री', 'पत्नी', 'माता', 'पिता', 'बेटे'])(
    'ends before the family or role word "%s"', (word) => {
      const text = `वह दस्तखत कर के. ${word} लाल ने पैसे नहीं दिए।`
      expect(splitSentences(text)).toEqual(['वह दस्तखत कर के.', `${word} लाल ने पैसे नहीं दिए।`])
    },
  )

  it('holds before a listed noun and a name ending at the start of the text', () => {
    const text = 'के. कब्ज़ा राम लाल ने लिया।'
    expect(splitSentences(text)).toEqual([text])
  })

  it('holds the same way after another stop', () => {
    expect(splitSentences('वह आया। के. कब्ज़ा राम लाल ने लिया।')).toEqual(['वह आया।', 'के. कब्ज़ा राम लाल ने लिया।'])
  })
})

describe('"No12" after "learned APP." or "Ld. APP." is a witness', () => {
  it.each([
    ['Heard learned APP. No12 was not examined.', ['Heard learned APP.', 'No12 was not examined.']],
    ['Heard Ld. APP. No12 was not examined.', ['Heard Ld. APP.', 'No12 was not examined.']],
  ])('starts a new sentence: %s', (text, expected) => {
    expect(splitSentences(text)).toEqual(expected)
  })

  it.each(['In Crl. App. No12 of 2030 the court held so.', 'In Crl. App. Nos12 and 13 of 2030 the court held so.'])(
    'keeps "%s" whole, as a number after Crl. App.', (text) => {
      expect(splitSentences(text)).toEqual([text])
    },
  )
})
