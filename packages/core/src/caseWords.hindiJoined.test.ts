// Hindi words written together with a hidden name: a postposition attached without a space, a longer word that
// merely begins with a name, ordinary words, and a long mixed text with many hidden people.
import { describe, expect, it } from 'vitest'
import { matterOf, personOf, stampOf } from './caseFixtures'
import { withCaseNames } from './caseWords'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'

const registerMatter = () => matterOf({ caseRegister: { version: 1, state: 'in', links: [] } })
const mapFor = (texts: readonly string[], name: string) => {
  const guarded = withCaseNames(registerMatter(), texts, [personOf('p1', name)], stampOf().newId)
  return buildMaskMapFromParties(guarded.matter.parties)
}

const POSTPOSITIONS = ['ने', 'को', 'का', 'की', 'के', 'से', 'में', 'पर', 'तक', 'द्वारा', 'वाला', 'वाले', 'वाली', 'जी']
const joined = (word: string, post: string): string => (post === 'ने' ? `${word}ने कहा।` : `${word}${post}`)

describe('a Hindi postposition written together with a hidden name', () => {
  const miraMap = mapFor(['मिरेल टंडाकर ने कहा।'], 'मिरेल टंडाकर')
  for (const word of ['टंडाकर', 'टन्डाकर', 'टण्डाकर', 'टंडाक़र']) {
    for (const post of POSTPOSITIONS) {
      it.fails(`hides ${word} and keeps ${post} outside the token in "${joined(word, post)}"`, () => {
        const text = joined(word, post)
        const tail = post === 'ने' ? 'ने कहा।' : post
        const masked = mask(text, miraMap)
        expect(masked).toMatch(new RegExp(`^\\[\\[PARTY_\\d+\\]\\]${tail}$`))
        expect(unmask(masked, miraMap)).toBe(text)
        expect(findUnmasked(masked, miraMap)).toEqual([])
      })
    }
  }

  // Keshav Zorvan is named in a Latin sentence and in a Devanagari sentence before the joined spellings are read.
  const zorvanMap = mapFor(['Keshav Zorvan signed the deed.', 'ज़ोरवन ने कहा।'], 'Keshav Zorvan')
  for (const word of ['ज़ोरवन', 'जोरवन']) {
    for (const post of POSTPOSITIONS) {
      it.fails(`hides ${word} and keeps ${post} outside the token in "${joined(word, post)}"`, () => {
        const text = joined(word, post)
        const tail = post === 'ने' ? 'ने कहा।' : post
        const masked = mask(text, zorvanMap)
        expect(masked).toMatch(new RegExp(`^\\[\\[PARTY_\\d+\\]\\]${tail}$`))
        expect(unmask(masked, zorvanMap)).toBe(text)
        expect(findUnmasked(masked, zorvanMap)).toEqual([])
      })
    }
  }
})

describe('a longer word that begins with a hidden surname stays whole', () => {
  it('leaves राजस्थान, राजकीय and राजनीति unchanged for a hidden Mohan Raj', () => {
    const map = mapFor(['मोहन राज ने कहा।'], 'Mohan Raj')
    for (const text of ['राजस्थान', 'राजकीय', 'राजनीति']) {
      expect(mask(text, map)).toBe(text)
      expect(unmask(mask(text, map), map)).toBe(text)
      expect(findUnmasked(mask(text, map), map)).toEqual([])
    }
    // The surname standing alone is still hidden.
    expect(mask('राज ने कहा।', map)).not.toContain('राज')
  })

  it('leaves रामायण unchanged for a hidden राम प्रसाद', () => {
    const map = mapFor(['राम प्रसाद ने कहा।'], 'राम प्रसाद')
    const text = 'रामायण पढ़ी गई।'
    expect(mask(text, map)).toBe(text)
    expect(unmask(mask(text, map), map)).toBe(text)
    expect(findUnmasked(mask(text, map), map)).toEqual([])
  })
})

describe('ordinary Hindi words beside a hidden name', () => {
  const ramMap = () => mapFor(['राम प्रसाद ने कहा।'], 'राम प्रसाद')
  const rajMap = () => mapFor(['राज कुमार ने कहा।'], 'राज कुमार')

  it.fails('leaves राम नवमी की छुट्टी unchanged when राम प्रसाद is hidden', () => {
    const text = 'राम नवमी की छुट्टी है।'
    expect(mask(text, ramMap())).toBe(text)
  })

  it('hides राम प्रसाद ने कहा when राम प्रसाद is hidden', () => {
    const text = 'राम प्रसाद ने कहा।'
    const masked = mask(text, ramMap())
    expect(masked).not.toContain('राम प्रसाद')
    expect(unmask(masked, ramMap())).toBe(text)
    expect(findUnmasked(masked, ramMap())).toEqual([])
  })

  it.fails('leaves राज का मामला unchanged when राज कुमार is hidden', () => {
    const text = 'राज का मामला है।'
    expect(mask(text, rajMap())).toBe(text)
  })

  it('hides राज कुमार आए when राज कुमार is hidden', () => {
    const text = 'राज कुमार आए।'
    const masked = mask(text, rajMap())
    expect(masked).not.toContain('राज कुमार')
    expect(unmask(masked, rajMap())).toBe(text)
    expect(findUnmasked(masked, rajMap())).toEqual([])
  })

  it('keeps hiding राम when the sentence names a person', () => {
    const texts = ['श्री राम ने कहा।', 'राम ने गवाही दी।']
    for (const text of texts) {
      const masked = mask(text, ramMap())
      expect(masked).not.toContain('राम')
      expect(unmask(masked, ramMap())).toBe(text)
      expect(findUnmasked(masked, ramMap())).toEqual([])
    }
  })
})

describe('a long mixed text with many hidden people', () => {
  // Measured on f17b015d: withCaseNames + mask took about 35 seconds for the text below. After the texts are read once
  // for all people it takes about 3.3 seconds on this machine.
  it('guards and masks a 200,000-character mixed Hindi and English text for 200 hidden people under 10 seconds', () => {
    const people = Array.from({ length: 200 }, (_, index) => personOf(`h${index}`, `Person${String(index).padStart(3, '0')} Rao`))
    const sentence = 'The clerk read the statement of Person007 Rao and Person123 Rao in the court today and recorded it in the file. '
    const hindi = 'श्री राम ने कहा कि यह दस्तावेज़ पढ़ा गया और राज का मामला सुनाया गया। '
    const block = `${sentence}${sentence}${sentence}${sentence}${hindi}`
    const text = block.repeat(Math.ceil(200000 / block.length) + 1).slice(0, 200000)
    const started = performance.now()
    const guarded = withCaseNames(registerMatter(), [text], people, stampOf().newId)
    const map = buildMaskMapFromParties(guarded.matter.parties)
    mask(text, map)
    const totalMs = performance.now() - started
    process.stdout.write(`\n200 hidden people, 200,000 characters: withCaseNames and mask took ${totalMs.toFixed(0)} ms\n`)
    expect(totalMs).toBeLessThan(10_000)
  }, 300_000)
})
