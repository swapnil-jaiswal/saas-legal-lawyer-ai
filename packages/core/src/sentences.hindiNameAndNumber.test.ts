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

it.each(['Much', 'Nor', 'Thereupon', 'Instead', 'Again', 'Today', 'Yesterday'])(
  'starts a new sentence with "%s" after "learned APP."', (word) => {
    expect(splitSentences(`He met the learned APP. ${word} was sought.`))
      .toEqual(['He met the learned APP.', `${word} was sought.`])
  })

// A word that can also begin a name or an office is no opener: a wrong cut there could drop a "not".
it.each(['He is the learned Add. Records Officer of the court.', 'Heard the learned APP. Next Kumar did not appear.',
  'Heard learned APP. Till Varma was not served.', 'The Crl. App. Records were not produced.', 'Heard the learned APP. Last Kumar did not appear.'])(
  'keeps "%s" whole', (text) => {
    expect(splitSentences(text)).toEqual([text])
  })
