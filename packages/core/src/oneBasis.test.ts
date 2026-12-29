// One basis for the whole draft: a paragraph with no stated basis of its own reads the draft's choice, and a stated
// paragraph basis always wins. Nothing here writes a paragraph's basis, and a draft with no draft-wide choice opens
// exactly as it did before.
import { describe, expect, it } from 'vitest'
import { basisOf, setOneBasis } from './oneBasis'
import { parseMatterBody } from './matterOps'
import type { Basis, MatterBodyV1, Paragraph } from './matter'

const AT = '2030-01-01T00:00:00Z'
const para = (basis: Basis | null): Paragraph => ({ id: 'p1', text: 'Invented words.', factIds: [], basis })
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})

describe('basisOf', () => {
  it('prefers the paragraph own basis over the draft-wide choice', () => {
    expect(basisOf({ oneBasis: 'records' }, para('personal_knowledge'))).toBe('personal_knowledge')
  })

  it('falls back to the draft-wide choice when the paragraph states none', () => {
    expect(basisOf({ oneBasis: 'records' }, para(null))).toBe('records')
  })

  it('is null when neither the paragraph nor the draft states a basis', () => {
    expect(basisOf({}, para(null))).toBeNull()
    expect(basisOf({ oneBasis: undefined }, para(null))).toBeNull()
  })
})

describe('setOneBasis', () => {
  it('writes only the top-level field and never a paragraph basis', () => {
    const m = matter({ sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: [para(null)] }] } } })
    const out = setOneBasis(m, 'legal_advice')
    expect(out.oneBasis).toBe('legal_advice')
    expect(out.sections.facts?.revisions[0]?.paragraphs[0]?.basis).toBeNull()
  })

  it('removes the key when cleared, so a draft with no choice stays as it was', () => {
    const out = setOneBasis(matter({ oneBasis: 'records' }), null)
    expect('oneBasis' in out).toBe(false)
    expect(basisOf(out, para(null))).toBeNull()
  })

  it('keeps a paragraph basis when the draft-wide choice changes', () => {
    const m = matter({ sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [para('personal_knowledge')] }] } } })
    const out = setOneBasis(m, 'records')
    expect(out.sections.facts?.revisions[0]?.paragraphs[0]?.basis).toBe('personal_knowledge')
    expect(basisOf(out, out.sections.facts!.revisions[0]!.paragraphs[0]!)).toBe('personal_knowledge')
  })
})

describe('stored draft-wide basis', () => {
  const stored = (extra: Record<string, unknown>): Record<string, unknown> =>
    ({ ...JSON.parse(JSON.stringify(matter())), ...extra }) as Record<string, unknown>

  it('round-trips a chosen draft-wide basis', () => {
    const parsed = parseMatterBody(stored({ oneBasis: 'records' }))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.matter.oneBasis).toBe('records')
  })

  it('adds no key to a draft saved without one', () => {
    const parsed = parseMatterBody(stored({}))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect('oneBasis' in parsed.matter).toBe(false)
  })

  it('drops a damaged value without refusing the draft', () => {
    const parsed = parseMatterBody(stored({ oneBasis: 'made_up' }))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect('oneBasis' in parsed.matter).toBe(false)
  })
})
