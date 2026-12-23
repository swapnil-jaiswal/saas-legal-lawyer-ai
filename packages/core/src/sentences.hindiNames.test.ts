// A name after an initial with a stop stays in its sentence, also when the name's first word is an ordinary word too:
// a cut there would leave "राज कुमार दोषी हैं" without the "नहीं" before it. Invented names only.
import { expect, it } from 'vitest'
import { propositionFor } from './checks'

it.each(['राज कुमार', 'राम प्रसाद'])('keeps the whole sentence around "के. %s"', (words) => {
  const sentence = `यह नहीं माना गया कि श्री के. ${words} दोषी हैं।`
  const text = `पहला वाक्य यहाँ है। ${sentence} {{cite:a1#p1}}`
  expect(propositionFor(text, text.indexOf('{{'))).toBe(sentence)
})
