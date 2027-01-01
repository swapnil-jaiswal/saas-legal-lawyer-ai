// Every core reader of a paragraph basis reads the draft-wide choice through basisOf: the section request builder,
// the sworn check it runs, the prompt paragraphs it carries, and the verification clause.
import { describe, expect, it } from 'vitest'
import { appendRevision, affidavitVerificationClauseOf, buildSectionRequest } from './sections'
import type { Basis, MatterBodyV1, Paragraph, SectionId } from './matter'

const AT = '2030-01-01T00:00:00Z'
const para = (id: string, basis: Basis | null, factIds: string[] = []): Paragraph =>
  ({ id, text: `Invented paragraph ${id}.`, factIds, basis })
const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})
const draft = (m: MatterBodyV1, id: SectionId, paragraphs: Paragraph[]): MatterBodyV1 =>
  appendRevision(m, id, paragraphs, { instruction: null, model: 'made-up', promptVersion: 'v1', at: AT })
const request = (m: MatterBodyV1, sectionId: SectionId, instruction: string | null = null) => buildSectionRequest({
  m, matterId: 'm1', requestId: 'r1', sectionId, instruction, passageText: () => null,
} as Parameters<typeof buildSectionRequest>[0])

describe('the section request reads the draft-wide basis', () => {
  const facts = (m: MatterBodyV1, basis: Basis | null): MatterBodyV1 =>
    draft(m, 'facts', [para('f1', basis, ['fact-1'])])

  it('builds a verification request when the facts have no own basis and the draft states one', () => {
    const m = facts(base({ oneBasis: 'records' }), null)
    const out = request(m, 'verification')
    expect(out.context.find((c) => c.sectionId === 'facts')?.paragraphs[0]?.basis).toBe('records')
  })

  it('refuses a verification request when neither the paragraph nor the draft states a basis', () => {
    expect(() => request(facts(base(), null), 'verification')).toThrow(/basis/)
  })

  it('keeps a paragraph own basis in the request over the draft-wide choice', () => {
    const out = request(facts(base({ oneBasis: 'records' }), 'legal_advice'), 'verification')
    expect(out.context.find((c) => c.sectionId === 'facts')?.paragraphs[0]?.basis).toBe('legal_advice')
  })

  it('accepts a sworn section own paragraph with no own basis when the draft states one', () => {
    const m = draft(base({ oneBasis: 'personal_knowledge' }), 'affidavit', [para('a1', null)])
    const out = request(m, 'affidavit', 'Shorten it.')
    expect('current' in out ? out.current?.paragraphs[0]?.basis : null).toBe('personal_knowledge')
  })

  it('still refuses a sworn section own paragraph when no basis is stated anywhere', () => {
    const m = draft(base(), 'affidavit', [para('a1', null)])
    expect(() => request(m, 'affidavit')).toThrow(/basis/)
  })
})

describe('the verification clause reads the draft-wide basis', () => {
  const labelOf = (p: Paragraph): string | null => (p.id === 'a1' ? '1' : null)

  it('describes a paragraph without its own basis with the draft-wide choice', () => {
    const clause = affidavitVerificationClauseOf([{ paragraphs: [para('a1', null)], labelOf, oneBasis: 'records' }])
    expect(clause).toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 are true as per records.')
  })

  it('keeps a paragraph own basis over the draft-wide choice and groups runs', () => {
    const clause = affidavitVerificationClauseOf([{ paragraphs: [para('a1', 'personal_knowledge'), para('a2', null)],
      labelOf: (p) => (p.id === 'a1' ? '1' : '2'), oneBasis: 'records' }])
    expect(clause).toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 are true to my '
      + 'personal knowledge and that the contents of paragraph 2 are true as per records.')
  })

  it('returns null when no paragraph and no draft basis exists', () => {
    expect(affidavitVerificationClauseOf([{ paragraphs: [para('a1', null)], labelOf }])).toBeNull()
  })
})
