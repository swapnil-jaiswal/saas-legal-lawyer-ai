// The Devanagari verb forms 'दें', 'लें' and 'हों' end a sentence at the stop, as 'दे' and 'हो' do.
import { expect, it } from 'vitest'
import { splitSentences } from './sentences'

it('"निर्देश दें." ends the sentence, so the next name starts a new one', () => {
  expect(splitSentences('निर्देश दें. राम कुमार उपस्थित हुए.')).toEqual(['निर्देश दें.', 'राम कुमार उपस्थित हुए.'])
})

it('"लें." and "हों." end a sentence too', () => {
  expect(splitSentences('अनुमति लें. श्याम लाल उपस्थित हुए.')).toHaveLength(2)
  expect(splitSentences('वे दोषी हों. मोहन सिंह उपस्थित हुए.')).toHaveLength(2)
})
