// A Hindi initial before a name that starts with a noun, a "No12" reference and everyday words after "learned APP." do not
// end a sentence. Invented names only.
import { expect, it } from 'vitest'
import { splitSentences } from './sentences'

it('keeps "के. धन सिंह" whole, because धन starts a name', () => {
  const text = 'के. धन सिंह उपस्थित नहीं थे।'
  expect(splitSentences(text)).toEqual([text])
})

it('still cuts "के." before a noun that is not followed by a name ending', () => {
  expect(splitSentences('उस मकान के. धन वापस मिला।')).toEqual(['उस मकान के.', 'धन वापस मिला।'])
})

it.each(['In Crl. App. No12 of 2030 the court held so.', 'In Crl. App. No. 12 of 2030 the court held so.'])(
  'keeps "%s" whole', (text) => {
    expect(splitSentences(text)).toEqual([text])
  })

it.each(['Much', 'Still', 'Nor', 'Till', 'Thereupon', 'Instead', 'Again', 'Today', 'Yesterday', 'Next', 'Last', 'Time', 'Parties', 'Documents', 'Records'])(
  'starts a new sentence with "%s" after "learned APP."', (word) => {
    expect(splitSentences(`He met the learned APP. ${word} was sought.`))
      .toEqual(['He met the learned APP.', `${word} was sought.`])
  })
