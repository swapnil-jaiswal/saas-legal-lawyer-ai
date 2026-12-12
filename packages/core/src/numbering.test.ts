// Expects exports numberParagraphs, resolveCrossRefs, formatNumber, numberGroups, resolveCrossRefLabels from './numbering'.
import { describe, expect, it } from 'vitest'
import { formatNumber, numberGroups, numberParagraphs, resolveCrossRefLabels, resolveCrossRefs } from './numbering'
import type { NumberingGroup, SectionInput } from './numbering'

const facts: SectionInput = { sectionId: 'facts', paragraphs: [
  { id: 'f1', text: 'Zorvan Quillfeather was appointed on 1 March 2020.' },
  { id: 'f2', text: 'As stated in paragraph {{para:f1}}, the order followed.' },
] }
const grounds: SectionInput = { sectionId: 'grounds', paragraphs: [
  { id: 'g1', text: 'Because the order ignores paragraph {{para:f2}}.' },
] }

describe('numberParagraphs', () => {
  it('numbers in order from 1 and keeps ids, section ids and text', () => {
    expect(numberParagraphs([facts, grounds])).toEqual([
      { id: 'f1', sectionId: 'facts', number: 1, text: facts.paragraphs[0]!.text },
      { id: 'f2', sectionId: 'facts', number: 2, text: facts.paragraphs[1]!.text },
      { id: 'g1', sectionId: 'grounds', number: 3, text: grounds.paragraphs[0]!.text },
    ])
  })

  it('leaves text unnumbered and references unresolved', () => {
    const out = numberParagraphs([facts])
    expect(out[1]!.text).toBe('As stated in paragraph {{para:f1}}, the order followed.')
    expect(out.every((p) => !/^\s*\d+[.)]/.test(p.text))).toBe(true)
  })

  it('keeps ids when sections are reordered; only numbers move', () => {
    const before = numberParagraphs([facts, grounds])
    const after = numberParagraphs([grounds, facts])
    expect(after.map((p) => p.id).sort()).toEqual(before.map((p) => p.id).sort())
    expect(after.find((p) => p.id === 'g1')!.number).toBe(1)
    expect(after.find((p) => p.id === 'f1')!.number).toBe(2)
    for (const p of after) expect(p.text).toBe(before.find((b) => b.id === p.id)!.text)
  })

  it('does not change its input', () => {
    const input = structuredClone([facts, grounds])
    numberParagraphs(input)
    expect(input).toEqual([facts, grounds])
  })
})

describe('resolveCrossRefs', () => {
  const numbers = new Map([['f1', 1], ['f2', 2]])
  it('replaces every reference with the paragraph number', () => {
    expect(resolveCrossRefs('See paragraphs {{para:f1}} and {{para:f2}}.', numbers)).toBe('See paragraphs 1 and 2.')
  })
  it('leaves text without references unchanged', () => {
    expect(resolveCrossRefs('No references here.', numbers)).toBe('No references here.')
  })
  it("throws Error('unknown paragraph: <id>') for an unknown id", () => {
    expect(() => resolveCrossRefs('See {{para:zz9}}.', numbers)).toThrow('unknown paragraph: zz9')
  })
})

describe('formatNumber', () => {
  it('formats arabic', () => {
    expect(formatNumber(1, 'arabic')).toBe('1')
    expect(formatNumber(12, 'arabic')).toBe('12')
  })
  it('formats upper_alpha with 27 as AA', () => {
    expect([1, 2, 26, 27, 28, 52, 53].map((n) => formatNumber(n, 'upper_alpha'))).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA'])
  })
  it('formats lower_alpha', () => {
    expect([1, 3, 26, 27].map((n) => formatNumber(n, 'lower_alpha'))).toEqual(['a', 'c', 'z', 'aa'])
  })
  it('formats lower_roman', () => {
    expect([1, 4, 9, 14, 40, 90].map((n) => formatNumber(n, 'lower_roman'))).toEqual(['i', 'iv', 'ix', 'xiv', 'xl', 'xc'])
  })
  it('throws for n < 1', () => {
    expect(() => formatNumber(0, 'arabic')).toThrow()
    expect(() => formatNumber(-1, 'upper_alpha')).toThrow()
    expect(formatNumber(1, 'upper_alpha')).toBe('A')
  })
  it('throws for an unknown style', () => {
    expect(() => formatNumber(1, 'upper_roman_ish')).toThrow()
    expect(() => formatNumber(1, '')).toThrow()
    expect(formatNumber(1, 'lower_alpha')).toBe('a')
  })
})

describe('numberGroups', () => {
  const groups: NumberingGroup[] = [
    { groupId: 'facts', style: 'arabic', sections: [facts] },
    { groupId: 'grounds', style: 'upper_alpha', sections: [grounds, { sectionId: 'grounds2', paragraphs: [{ id: 'g2', text: 'Further.' }] }] },
  ]
  it('restarts numbering in each group and labels with the group style', () => {
    const out = numberGroups(groups)
    expect(out.map((p) => [p.id, p.groupId, p.number, p.label])).toEqual([
      ['f1', 'facts', 1, '1'], ['f2', 'facts', 2, '2'], ['g1', 'grounds', 1, 'A'], ['g2', 'grounds', 2, 'B'],
    ])
  })
  it('numbers continuously across sections that share a group and keeps text', () => {
    const out = numberGroups(groups)
    expect(out.find((p) => p.id === 'g2')!.sectionId).toBe('grounds2')
    expect(out.find((p) => p.id === 'f2')!.text).toBe(facts.paragraphs[1]!.text)
  })
  it('takes the style from the group, not from the section id', () => {
    const out = numberGroups([{ groupId: 'x', style: 'lower_roman', sections: [facts] }])
    expect(out.map((p) => p.label)).toEqual(['i', 'ii'])
  })
})

describe('resolveCrossRefLabels', () => {
  it('replaces references with labels and lists nothing missing', () => {
    const labels = new Map([['f1', '1'], ['g1', 'A']])
    expect(resolveCrossRefLabels('See {{para:f1}} and ground {{para:g1}}.', labels)).toEqual({ text: 'See 1 and ground A.', missing: [] })
  })
  it('turns a missing reference into [?] and lists its id without throwing', () => {
    const r = resolveCrossRefLabels('See {{para:f1}} and {{para:gone}}.', new Map([['f1', '1']]))
    expect(r.text).toBe('See 1 and [?].')
    expect(r.missing).toEqual(['gone'])
  })
})
