import { describe, expect, it } from 'vitest'
import { propositionFor } from './checks'
import { splitSentences } from './sentences'

// A reference abbreviation before a number or a rule ("s. 138", "p. 12", "O. 7 R. 11", "पृ. 12") is
// part of one sentence, as the citation check reads it.
describe('a reference abbreviation before a number does not end the sentence', () => {
  const oneSentence = [
    'The complaint under s. 138 of the Negotiable Instruments Act was filed.',
    'See p. 12 of the paper book.',
    'The offence falls under Sec. 420 of the Code.',
    'The writ is filed under Art. 226 of the Constitution.',
    'The pleading is read with Cl. 5 of the agreement.',
    'The objection is taken under O. 7 R. 11 CPC.',
    'The averment is found in para. 4 of the plaint.',
    'The extract is at pp. 3-5 of the compilation.',
    'धा. 138 के अधीन परिवाद दायर किया गया।',
    'पृ. 12 देखें।',
  ]

  it.each(oneSentence)('reads as one sentence: %s', (text) => {
    expect(splitSentences(text)).toHaveLength(1)
  })

  it.each(oneSentence)('the citation check reads the same one sentence: %s', (text) => {
    expect(propositionFor(`${text}{{cite:a1#p1}}`, text.length)).toBe(text)
  })

  it('ends a sentence at a stop after the number, and starts the next one', () => {
    const text = 'The notice was sent under the said s. 138. The court then heard the matter.'
    expect(splitSentences(text)).toHaveLength(2)
    expect(splitSentences(text)[0]).toBe('The notice was sent under the said s. 138.')
  })

  it('still ends a sentence at an ordinary word written as p.', () => {
    const text = 'He read page p. The claim stands on the record.'
    expect(splitSentences(text)).toHaveLength(2)
  })
})
