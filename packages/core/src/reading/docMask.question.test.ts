// S1-FIX: a follow-up question before it leaves the browser. An advocate types a surname, not a full name, so every
// single word of a name, an alias or a hidden word is masked with its own token; a word that names two parties, or an
// ordinary word of a name, is reported and left for the advocate to decide. Invented names and places only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, mask } from '@arzi/core/masking'
import { maskDocument, maskQuestion, questionMap, surnameWords } from './docMask'

const NAME = 'Harbans Tolwalkar'
const OTHER = 'Kamini Devrukh'
const map = buildMaskMap([NAME, OTHER])
const docHidden = ['Chandpur dak bangla']

describe('a word of a name in a follow-up question', () => {
  it('hides a surname that stands alone, and the possessive stays outside the token', () => {
    const out = maskQuestion("What did Tolwalkar say, and what is in Tolwalkar's reply?", map)
    expect(out.text).toBe("What did [[PARTY_1]] say, and what is in [[PARTY_1]]'s reply?")
    expect(out.text).not.toContain('Tolwalkar')
    expect(out.doubtful).toEqual([])
    expect(out.replaced).toBe(true)
  })

  it('hides a first name that stands alone, in any capitals and with a plural ending', () => {
    const upper = maskQuestion('Did HARBANS admit the notice?', map)
    expect(upper.text).toBe('Did [[PARTY_1]] admit the notice?')
    const plural = maskQuestion('Did the Tolwalkars sign it?', map)
    expect(plural.text).toBe('Did the [[PARTY_1]] sign it?')
    expect(plural.text).not.toContain('Tolwalkar')
  })

  it('hides a full name and a shortened one in one question, whole before shortened', () => {
    const out = maskQuestion('What did Harbans Tolwalkar say, and what did Devrukh reply?', map)
    expect(out.text).toBe('What did [[PARTY_1]] say, and what did [[PARTY_2]] reply?')
  })

  it('hides a word of a hidden word of the document', () => {
    const full = questionMap(map, docHidden)
    const out = maskQuestion('What was kept at the dak bangla?', full)
    expect(out.text).not.toContain('bangla')
    expect(out.doubtful).toEqual([])
  })

  it('leaves a word of two letters alone, because it points to too many people', () => {
    const short = buildMaskMap(['Ram Kumar'])
    const out = maskQuestion('Did Ram sign it?', short)
    // "Ram" is three letters and is a word of the name, so it is hidden; "it" is two and cannot be a word of a name.
    expect(out.text).toBe('Did [[PARTY_1]] sign it?')
  })
})

describe('a word the advocate has to judge', () => {
  it('reports a word two parties share, and sends nothing by itself', () => {
    const shared = buildMaskMap(['Asha Pradesh', 'Ravi Pradesh'])
    const out = maskQuestion('What did Pradesh file?', shared)
    expect(out.doubtful).toEqual(['Pradesh'])
    expect(out.text).toBe('What did Pradesh file?')
    // Two tokens claim the word, so no single token can stand for it.
    expect(out.text).not.toContain('[[PARTY_')
  })

  it('reports an ordinary word of a name, and leaves it as typed', () => {
    const office = buildMaskMap(['Ramesh State', 'Karuna Bank'])
    const state = maskQuestion('Did the State pay?', office)
    expect(state.doubtful).toEqual(['State'])
    expect(state.text).toBe('Did the State pay?')
    const bank = maskQuestion('Has the Bank replied?', office)
    expect(bank.doubtful).toEqual(['Bank'])
    const month = maskQuestion('Was it signed in May by Meera May?', buildMaskMap(['Meera May']))
    expect(month.doubtful).toEqual(['May'])
  })

  it('hides the word once the advocate hides it for the document, and then it is not doubtful', () => {
    const office = buildMaskMap(['Ramesh State'])
    const hiding = questionMap(office, ['State'])
    const out = maskQuestion('Did the State pay?', hiding)
    expect(out.text).not.toContain('State')
    expect(out.doubtful).toEqual([])
  })
})

describe('the question and the pages hide the same words', () => {
  it('uses the same token as the masked page, so the answer comes back named right', () => {
    const doc = { name: 'j.pdf', source: 'pdf' as const, pages: [
      { ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: 'Notice to Harbans Tolwalkar was served.' },
    ] }
    const masked = maskDocument(doc, map, [])
    expect(masked.pages[0]?.text).toContain('[[PARTY_1]]')
    const asked = maskQuestion('What did Tolwalkar say about the notice?', masked.map)
    expect(asked.text).toBe('What did [[PARTY_1]] say about the notice?')
    // And the token of the question is a token of the map the pages were sent with.
    expect(mask(asked.text, masked.map)).toBe(asked.text)
  })

  it('leaves a question with no name in it exactly as it was typed', () => {
    const asked = 'What did the court order about the rent?'
    const out = maskQuestion(asked, map)
    expect(out).toEqual({ text: asked, replaced: false, doubtful: [] })
  })

  it('reads a document with no register at all without a throw', () => {
    const out = maskQuestion('What did Tolwalkar say?', { entries: [] })
    expect(out).toEqual({ text: 'What did Tolwalkar say?', replaced: false, doubtful: [] })
  })

  it('never reads a word inside a placeholder as a word of the question', () => {
    const out = maskQuestion('Did [[PARTY_9]] sign?', map)
    expect(out.text).toBe('Did [[PARTY_9]] sign?')
    expect(out.doubtful).toEqual([])
  })
})

describe('the page preview lists a first name standing alone', () => {
  it('lists a given name as it lists a surname, once each, in the order it stands', () => {
    const doc = { name: 'j.pdf', source: 'pdf' as const, pages: [
      { ref: { kind: 'page' as const, n: 1 }, status: 'read' as const,
        text: 'Harbans came first. Then Tolwalkar signed. Later Kamini and the rest met.' },
    ] }
    const masked = maskDocument(doc, map, [])
    const words = surnameWords(masked.pages, masked.map)
    expect(words).toEqual(['Harbans', 'Tolwalkar', 'Kamini'])
    // The whole name is masked, so the sentence that holds it offers nothing.
    expect(words).not.toContain(NAME)
  })
})
