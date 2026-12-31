// The draft-wide basis after a redraft, explicit overrides at paragraph and section level, and a change of basis on an
// approved section: the same stale mark and re-approval as a paragraph's own basis change.
import { describe, expect, it } from 'vitest'
import { appendRevision, buildSectionRequest, revisionInForce } from './sections'
import { setParagraphBasis } from './paragraphEdit'
import { basisOf, setOneBasis } from './oneBasis'
import type { Basis, MatterBodyV1, Paragraph, SectionId } from './matter'

const AT = '2030-01-01T00:00:00Z'
const para = (id: string, basis: Basis | null, factIds: string[] = []): Paragraph =>
  ({ id, text: `Invented paragraph ${id}.`, factIds, basis })
const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})
const draft = (m: MatterBodyV1, id: SectionId, paragraphs: Paragraph[], status: 'drafted' | 'approved' = 'drafted') => {
  const next = appendRevision(m, id, paragraphs, { instruction: null, model: 'made-up', promptVersion: 'v1', at: AT })
  const section = next.sections[id]!
  return { ...next, sections: { ...next.sections, [id]: { ...section, status } } }
}
const requestVerification = (m: MatterBodyV1) => buildSectionRequest({
  m, matterId: 'm1', requestId: 'r1', sectionId: 'verification', instruction: null, passageText: () => null,
} as Parameters<typeof buildSectionRequest>[0])
const paras = (m: MatterBodyV1, id: SectionId) => revisionInForce(m.sections[id])?.paragraphs ?? []

describe('a redraft under a draft-wide basis', () => {
  it('fills the redrafted paragraphs with the draft-wide choice and lets the verification build', () => {
    let m = setOneBasis(base(), 'records')
    m = draft(m, 'facts', [para('f1', 'personal_knowledge', ['fact-1'])])
    m = draft(m, 'facts', [para('f1', null, ['fact-1'])])
    expect(paras(m, 'facts')[0]?.basis).toBeNull()
    expect(basisOf(m, paras(m, 'facts')[0]!)).toBe('records')
    expect(() => requestVerification(m)).not.toThrow()
  })
})

describe('explicit overrides stay explicit', () => {
  it('keeps a paragraph basis over the draft-wide choice and makes a not set choice explicit', () => {
    const m = draft(setOneBasis(base(), 'records'), 'facts', [para('f1', null, ['fact-1'])])
    const own = setParagraphBasis(m, 'facts', 'f1', 'legal_advice')
    expect(paras(own, 'facts')[0]?.basis).toBe('legal_advice')
    expect(basisOf(own, paras(own, 'facts')[0]!)).toBe('legal_advice')
    const cleared = setParagraphBasis(own, 'facts', 'f1', null)
    expect(paras(cleared, 'facts')[0]?.basis).toBeNull()
    expect(paras(cleared, 'facts')[0]?.basisNotSet).toBe(true)
    expect(basisOf(cleared, paras(cleared, 'facts')[0]!)).toBeNull()
  })

  it('sets every paragraph with no stored basis explicitly for a section, and the stored value wins', () => {
    const m = draft(setOneBasis(base(), 'records'), 'facts', [para('f1', null), para('f2', null)])
    const set = setParagraphBasis(m, 'facts', null, 'personal_knowledge')
    expect(paras(set, 'facts').map((p) => p.basis)).toEqual(['personal_knowledge', 'personal_knowledge'])
    expect(paras(set, 'facts').map((p) => basisOf(set, p))).toEqual(['personal_knowledge', 'personal_knowledge'])
  })

  it('leaves a stored paragraph basis alone when the draft-wide choice changes', () => {
    const m = draft(setOneBasis(base(), 'records'), 'facts', [para('f1', 'personal_knowledge', ['fact-1'])])
    const changed = setOneBasis(m, 'legal_advice')
    expect(paras(changed, 'facts')[0]?.basis).toBe('personal_knowledge')
    expect(basisOf(changed, paras(changed, 'facts')[0]!)).toBe('personal_knowledge')
  })
})

describe('a change of basis on an approved section', () => {
  const BASIS_STALE_REASON = 'a basis changed'

  it('marks the approved section stale when the draft-wide choice changes, and the same when a paragraph basis changes', () => {
    const m = draft(base({ oneBasis: 'records' }), 'facts', [para('f1', null, ['fact-1'])], 'approved')
    const viaDraft = setOneBasis(m, 'legal_advice')
    const viaParagraph = setParagraphBasis(draft(base(), 'facts', [para('f1', 'records', ['fact-1'])], 'approved'),
      'facts', 'f1', 'legal_advice')
    expect(viaDraft.sections.facts?.status).toBe('stale')
    expect(viaDraft.sections.facts?.staleBecause).toBe(BASIS_STALE_REASON)
    expect(viaParagraph.sections.facts?.status).toBe(viaDraft.sections.facts?.status)
    expect(viaParagraph.sections.facts?.staleBecause).toBe(viaDraft.sections.facts?.staleBecause)
  })

  it('leaves an approved section whose paragraphs all state their own basis approved', () => {
    const m = draft(setOneBasis(base(), 'records'), 'facts', [para('f1', 'personal_knowledge', ['fact-1'])], 'approved')
    expect(setOneBasis(m, 'legal_advice').sections.facts?.status).toBe('approved')
  })

  it('changes nothing when the draft-wide choice is set to its own value', () => {
    const m = draft(setOneBasis(base(), 'records'), 'facts', [para('f1', null, ['fact-1'])], 'approved')
    expect(setOneBasis(m, 'records').sections.facts?.status).toBe('approved')
  })

  it('leaves an approved facts section of an appeal definition approved when the draft-wide choice is set', () => {
    const m = draft(base({ docTypeId: 'first_appeal', oneBasis: 'records' }), 'facts', [para('f1', null, ['fact-1'])], 'approved')
    const out = setOneBasis(m, 'legal_advice')
    expect(out.sections.facts?.status).toBe('approved')
    expect(out.sections.facts?.staleBecause).toBeNull()
  })

  it('marks an approved section stale when a not set choice changes the effective basis and keeps it approved when the effective basis stays', () => {
    const stored = draft(base({ oneBasis: 'records' }), 'facts', [para('f1', 'records', ['fact-1'])], 'approved')
    const cleared = setParagraphBasis(stored, 'facts', 'f1', null)
    expect(paras(cleared, 'facts')[0]?.basis).toBeNull()
    expect(basisOf(cleared, paras(cleared, 'facts')[0]!)).toBeNull()
    expect(cleared.sections.facts?.status).toBe('stale')
    expect(cleared.sections.facts?.staleBecause).toBe(BASIS_STALE_REASON)
    const inherited = draft(base({ oneBasis: 'records' }), 'facts', [para('f1', null, ['fact-1'])], 'approved')
    const stated = setParagraphBasis(inherited, 'facts', 'f1', 'records')
    expect(paras(stated, 'facts')[0]?.basis).toBe('records')
    expect(stated.sections.facts?.status).toBe('approved')
  })

  it('marks the approved stay sections of a petition draft stale when the draft-wide choice changes', () => {
    const staySection = (id: SectionId) => ({ sectionId: id, status: 'approved' as const, currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [para('p1', null)] }] })
    const m = base({ docTypeId: 'petition', oneBasis: 'records',
      sections: { stay_affidavit: staySection('stay_affidavit'), stay_application: staySection('stay_application') } })
    const out = setOneBasis(m, 'legal_advice')
    expect(out.sections.stay_affidavit?.status).toBe('stale')
    expect(out.sections.stay_affidavit?.staleBecause).toBe(BASIS_STALE_REASON)
    expect(out.sections.stay_application?.status).toBe('stale')
    expect(out.sections.stay_application?.staleBecause).toBe(BASIS_STALE_REASON)
  })

  it('leaves approved grounds and prayer approved when the draft-wide choice is set', () => {
    const p: Paragraph = { id: 'p1', text: 'Invented words.', factIds: [], basis: null }
    const drafted = draft(draft(base(), 'grounds', [p], 'approved'), 'prayer', [p], 'approved')
    const out = setOneBasis(drafted, 'records')
    expect(out.sections.grounds?.status).toBe('approved')
    expect(out.sections.prayer?.status).toBe('approved')
  })
})
