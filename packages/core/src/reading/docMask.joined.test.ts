// FX5: an ending joined to a name in a follow-up question. Indian drafting hangs an honorific or a postposition on a
// name without a space ("Tolwalkarji", "टोलवलकरजी", "Tolwalkar-saab"), and a longer word that only begins like a name
// ("Ramp" for "Ram", "रामनगर" for "राम") must never leave as typed without the advocate seeing it. A name of two
// letters ("Om") is in the register and names a person, so it is reported too. Invented names and places only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, findUnmasked, mask } from '@arzi/core/masking'
import { maskQuestion, questionMap } from './docMask'

const ENGLISH = buildMaskMap(['Harbans Tolwalkar'])
const HINDI = buildMaskMap(['हरबंस टोलवलकर'])

describe('an ending joined to the name of a question', () => {
  it('masks the name and keeps the honorific outside the token, in English', () => {
    const out = maskQuestion('Tolwalkarji ne kya kaha?', ENGLISH)
    expect(out.text).toBe('[[PARTY_1]]ji ne kya kaha?')
    expect(out.text).not.toContain('Tolwalkar')
    expect(out.doubtful).toEqual([])
    expect(out.replaced).toBe(true)
  })

  it('masks the name and keeps the honorific outside the token, in Hindi', () => {
    const out = maskQuestion('टोलवलकरजी ने क्या कहा', HINDI)
    expect(out.text).toBe('[[PARTY_1]]जी ने क्या कहा')
    expect(out.text).not.toContain('टोलवलकर')
    expect(out.doubtful).toEqual([])
    expect(out.replaced).toBe(true)
  })

  it('reads the other honorifics and the Hindi postpositions the same way', () => {
    expect(maskQuestion('Tolwalkarsahab was there.', ENGLISH).text).toBe('[[PARTY_1]]sahab was there.')
    expect(maskQuestion('Tolwalkarsaab was there.', ENGLISH).text).toBe('[[PARTY_1]]saab was there.')
    expect(maskQuestion('टोलवलकरने कहा', HINDI).text).toBe('[[PARTY_1]]ने कहा')
    expect(maskQuestion('टोलवलकरका कहना', HINDI).text).toBe('[[PARTY_1]]का कहना')
    expect(maskQuestion('टोलवलकरको पता था', HINDI).text).toBe('[[PARTY_1]]को पता था')
  })

  it('keeps an ending written after a hyphen as two words, as it was typed', () => {
    const out = maskQuestion('Tolwalkar-saab was there.', ENGLISH)
    expect(out.text).toBe('[[PARTY_1]]-saab was there.')
    expect(out.text).not.toContain('Tolwalkar')
  })

  it('leaves the question with no readable name the guard can still find', () => {
    const out = maskQuestion('टोलवलकरजी ने क्या कहा', HINDI)
    expect(findUnmasked(out.text, HINDI)).toEqual([])
    // And the token of the question is a token of the map the pages were sent with.
    expect(mask(out.text, HINDI)).toBe(out.text)
  })

  it('hides every word of a whole name with an ending joined to it, and keeps the ending', () => {
    // The masker hides a name whole and never inside a longer word, so the ending is cut off first and each word of
    // the name takes its token: the model reads two tokens and the honorific, never a letter of the name.
    const out = maskQuestion('Harbans Tolwalkarji said so.', ENGLISH)
    expect(out.text).toBe('[[PARTY_1]] [[PARTY_1]]ji said so.')
    expect(out.text).not.toContain('Tolwalkar')
    expect(out.doubtful).toEqual([])
  })
})

describe('a longer word that only begins like a name', () => {
  it('reports "Ramp" where the register holds "Ram", and sends nothing by itself', () => {
    const map = buildMaskMap(['Ram Kumar'])
    const out = maskQuestion('What did Ramp say?', map)
    expect(out.doubtful).toEqual(['Ramp'])
    expect(out.text).toBe('What did Ramp say?')
    expect(out.replaced).toBe(false)
  })

  it('reports a place named after a first name, in Hindi', () => {
    const map = buildMaskMap(['राम कुमार'])
    const out = maskQuestion('रामनगर में क्या हुआ', map)
    expect(out.doubtful).toEqual(['रामनगर'])
    expect(out.text).not.toContain('[[PARTY_')
  })

  it('leaves an ordinary word of three letters and more alone', () => {
    const map = buildMaskMap(['Ram Kumar'])
    const out = maskQuestion('What did the court order about the rent?', map)
    expect(out).toEqual({ text: 'What did the court order about the rent?', replaced: false, doubtful: [] })
  })

  it('does not report a word that only ends like a name', () => {
    const map = buildMaskMap(['Ram Kumar'])
    expect(maskQuestion('Was the param checked?', map).doubtful).toEqual([])
  })
})

describe('a name of two letters in the register', () => {
  const map = buildMaskMap(['Om Behl'])

  it('is reported as doubtful, never sent without a word', () => {
    const out = maskQuestion('What did Om say?', map)
    expect(out.doubtful).toEqual(['Om'])
    expect(out.text).toBe('What did Om say?')
  })

  it('names a whole name of three letters as the register does, as before', () => {
    const out = maskQuestion('What did Behl say?', map)
    expect(out.text).toBe('What did [[PARTY_1]] say?')
    expect(out.doubtful).toEqual([])
  })

  it('is hidden once the advocate hides it for this document, and then it is not doubtful', () => {
    const hiding = questionMap(map, ['Om'])
    const out = maskQuestion('What did Om say?', hiding)
    expect(out.text).toBe('What did [[PARTY_2]] say?')
    expect(out.doubtful).toEqual([])
    expect(findUnmasked(out.text, hiding)).toEqual([])
  })

  it('hides a two letter name the register holds on its own, as every entry of the register is hidden', () => {
    // An alias "Ki" is an entry of its own, so the masker hides the whole word; a word of a longer name ("Om" of
    // "Om Behl") is no entry of its own and can only be reported.
    const aliased = buildMaskMap(['Kamini Behl', 'Ki'])
    const out = maskQuestion('Did Ki sign it?', aliased)
    expect(out.text).toBe('Did [[PARTY_2]] sign it?')
    expect(out.doubtful).toEqual([])
    expect(findUnmasked(out.text, aliased)).toEqual([])
  })
})
