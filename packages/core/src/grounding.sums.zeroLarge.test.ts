// A sum of zero and a sum far larger than a crore: the words a pleading uses for them are read by value, as the
// digits beside them are. Invented parties, facts and figures only.
import { describe, expect, it } from 'vitest'
import { enforceGrounding, figureValues, statedSums } from './grounding'
import type { GroundingResult, ModelSectionId } from './matter'

const AT = '2026-12-13T10:00:00.000Z'
let n = 0
const ctx = (facts: readonly string[]) => ({
  sectionId: 'facts' as ModelSectionId, requiresFacts: true,
  facts: new Map(facts.map((text, index) => [`f${index + 1}`, text] as [string, string])),
  knownTokens: new Set<string>(), existingIds: new Set<string>(), now: AT,
  newId: () => `id-${++n}`,
})
const run = (text: string, facts: readonly string[]): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: facts.map((_, index) => `f${index + 1}`) }], questions: [] }, ctx(facts))

describe('a sum of zero written in words or with a scale word', () => {
  it('reads zero rupees, Rupees zero only and शून्य रुपये as a sum of zero', () => {
    expect(statedSums('The fee was zero rupees.')[0]?.value).toBe(0)
    expect(statedSums('Rupees zero only was paid.')[0]?.value).toBe(0)
    expect(statedSums('शून्य रुपये दिए गए।')[0]?.value).toBe(0)
  })

  it('keeps an explicit zero before a scale word as zero, never as one of that scale', () => {
    expect([...figureValues('Rs 0 lakh')]).toEqual([0])
    expect([...figureValues('Rs 0 thousand')]).toEqual([0])
    expect([...figureValues('0 hundred')]).toEqual([0])
    expect([...figureValues('0 crore')]).toEqual([0])
  })

  it('holds a paragraph saying Rs 0 lakh over a fact holding ₹0', () => {
    expect(run('The fee was Rs 0 lakh.', ['The fee was ₹0.']).dropped).toEqual([])
  })
})

describe('a very large sum in digits of scale words', () => {
  it('reads arab and billion with their scale', () => {
    expect(statedSums('Rs 1 arab')[0]?.value).toBe(1e11)
    expect(statedSums('₹2 billion')[0]?.value).toBe(2e11)
    expect(statedSums('रुपये 1 अरब')[0]?.value).toBe(1e11)
  })

  it('multiplies a smaller scale into a larger one after it', () => {
    expect(statedSums('one thousand crore')[0]?.value).toBe(1e12)
    expect(statedSums('1 lakh crore')[0]?.value).toBe(1e14)
  })

  it('holds a paragraph saying Rs 1 arab over a fact holding the same sum in digits', () => {
    expect(run('The fee was Rs 1 arab.', ['The fee was Rs 1,00,00,00,000.']).dropped).toEqual([])
  })
})
