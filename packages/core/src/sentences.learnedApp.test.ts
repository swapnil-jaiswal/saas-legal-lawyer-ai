// After "learned APP." an ordinary word or a witness mark starts a sentence, and a name goes on. Invented names only.
import { expect, it } from 'vitest'
import { splitSentences } from './sentences'

it.each(['Notice was issued.', 'Two witnesses were present.', 'Several witnesses were present.', 'PW-1 was examined.', 'PW1 was examined.'])(
  'starts a new sentence with "%s"', (second) => {
    expect(splitSentences(`The State was represented by the learned APP. ${second}`))
      .toEqual(['The State was represented by the learned APP.', second])
  })

it.each(['It is not the case of the learned APP. Quill that notice was given.', 'The learned APP. More, however, does not dispute the notice.', 'It is not the case of the learned APP. A. K. Quill that notice was given.'])(
  'keeps "%s" whole', (text) => {
    expect(splitSentences(text)).toEqual([text])
  })

it.each(['भवन में स्थित है.', 'धन से चुकाया गया.'])('ends "पिता के." before "%s"', (second) => {
  expect(splitSentences(`यह मकान मेरे पिता के. ${second}`)).toEqual(['यह मकान मेरे पिता के.', second])
})
