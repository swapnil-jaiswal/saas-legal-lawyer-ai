// Review rv-crn3 H2: every Devanagari spelling of a hidden person's stored name hides in a later text, and a Hindi
// phrase that names the person hides whole. The caps that drop readings today (MAX_WORD_READINGS, MAX_SCRIPT_PRELOAD,
// MAX_PRELOAD_READINGS, MAX_PHRASE_READINGS) are the subject of ~/projects/cr-names-lazy.design.md. Each test below
// states the expected behaviour and uses it.fails so the suite stays green until the lazy readings land.
import { describe, expect, it } from 'vitest'
import { factOf, matterOf, personOf, stampOf, versionOf } from './caseFixtures'
import { putRegisterWords, withCaseNames } from './caseWords'
import { buildMaskMapFromParties, findUnmasked, mask } from './masking'

const TOKEN = /\[\[PARTY_\d+\]\]/gu
const registerMatter = () => matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties: [] })
const stored = (name: string, sentence: string) => putRegisterWords(registerMatter(),
  [{ entryId: 'e1', version: versionOf('v1', { content: factOf(sentence) }), as: 'fact', replaces: null }],
  [personOf('p1', name)], stampOf())

const expectFullyHidden = (masked: string, words: readonly string[], rest: string): void => {
  for (const word of words) expect(masked).not.toContain(word)
  expect(masked.replace(TOKEN, '').replace(/\s+/gu, ' ').trim()).toBe(rest)
}

describe('Devanagari readings of a stored hidden name', () => {
  it.fails('hides टन्डाकर after a stored paper names Mirel Tandakar', () => {
    const result = stored('Mirel Tandakar', 'Mirel Tandakar signed the deed.')
    expect(result.hiddenAdded).toEqual(['Mirel Tandakar'])
    const map = buildMaskMapFromParties(result.matter.parties)
    const sent = mask('टन्डाकर ने कहा।', map)
    expectFullyHidden(sent, ['टन्डाकर'], 'ने कहा।')
    expect(findUnmasked(sent, map)).toEqual([])
  })

  it.fails('hides ज़ज़फर when the stored person is जज़फ़र', () => {
    const guarded = withCaseNames(registerMatter(), ['ज़ज़फर ने कहा।'], [personOf('p1', 'जज़फ़र')], stampOf().newId)
    expect(guarded.added).toEqual(['जज़फ़र'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const sent = mask('ज़ज़फर ने कहा।', map)
    expectFullyHidden(sent, ['ज़ज़फर'], 'ने कहा।')
    expect(findUnmasked(sent, map)).toEqual([])
  })

  it.fails.each([
    ['Ram Prasad', 'राम प्रसाद', ['राम', 'प्रसाद']],
    ['Raj Kumar', 'राज कुमार', ['राज', 'कुमार']],
    ['Zamin Khan', 'ज़मीन खान', ['ज़मीन', 'खान']],
    ['Asha Kumar', 'आशा कुमार', ['आशा', 'कुमार']],
    ['Suraj Yadav', 'सूरज यादव', ['सूरज', 'यादव']],
  ])('hides the full Hindi name %s in %s after a stored paper', (name, phrase, words) => {
    const result = stored(name, `${name} signed the deed.`)
    expect(result.hiddenAdded).toEqual([name])
    const map = buildMaskMapFromParties(result.matter.parties)
    const sent = mask(`${phrase} ने कहा।`, map)
    expectFullyHidden(sent, words, 'ने कहा।')
    expect(findUnmasked(sent, map)).toEqual([])
  })
})
