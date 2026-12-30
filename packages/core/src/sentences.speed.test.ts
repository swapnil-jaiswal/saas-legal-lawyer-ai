import { describe, expect, it } from 'vitest'
import { propositionFor } from './checks'
import { selfCheckProposition } from './selfCheck'

const M = '{{cite:abc#p1}}'

describe('performance', () => {
  it('cuts a 50,000-character paragraph in under 200 ms', () => {
    const sentence = 'The Board of Quillmere Ld. Counsel held that नोटिस ज़रूरी है {{cite:abc#p1}}। '
    const paragraph = sentence.repeat(Math.ceil(50000 / sentence.length))
    expect(paragraph.length).toBeGreaterThanOrEqual(50000)
    const started = performance.now()
    const result = propositionFor(paragraph, paragraph.indexOf(M))
    const elapsed = performance.now() - started
    expect(result).toBe('The Board of Quillmere Ld. Counsel held that नोटिस ज़रूरी है।')
    expect(elapsed).toBeLessThan(200)
  })

  it('builds the sentence index once for 782 markers in 50,000 characters', () => {
    // Decision (bug 28 round 4 MEDIUM 7): the sentence index is built once per text and cached, not rebuilt for
    // every marker. The marker count is above 782; main takes seconds, this stays well under half a second.
    const sentence = `The Board held that notice was required ${M}. `
    const paragraph = sentence.repeat(Math.ceil(50000 / sentence.length)).slice(0, 50000)
    const markers: number[] = []
    for (let at = paragraph.indexOf(M); at >= 0; at = paragraph.indexOf(M, at + 1)) markers.push(at)
    expect(markers.length).toBeGreaterThanOrEqual(782)
    const started = performance.now()
    for (const at of markers) expect(propositionFor(paragraph, at)).toBe('The Board held that notice was required.')
    for (const at of markers) selfCheckProposition(paragraph, at, at + M.length)
    expect(performance.now() - started).toBeLessThan(500)
  })
})
