// The request of a document type after version 1 reads the draft-wide basis through basisOf: a sworn paragraph with
// no own basis is accepted and sent with the draft-wide choice, and a draft with no choice still refuses as before.
import { describe, expect, it } from 'vitest'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft } from '@arzi/core/matter'
import { buildDocRequest } from './useDrafting'

const AT = '2030-01-01T00:00:00Z'
const para = (id: string, basis: Basis | null, factIds: string[] = []): Paragraph =>
  ({ id, text: `Invented paragraph ${id}.`, factIds, basis })
const draft = (sectionId: SectionDraft['sectionId'], paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }] })
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], docTypeId: 'misc_application',
  ...over,
})
const build = (m: MatterBodyV1, sectionId: string, instruction: string | null = null) => buildDocRequest({
  matter: m, matterId: 'd1', docType: 'misc_application', sectionId: sectionId as Parameters<typeof buildDocRequest>[0]['sectionId'],
  instruction, requestId: 'r1', passageText: () => null,
})

describe('buildDocRequest reads the draft-wide basis', () => {
  it('builds an affidavit request when application paragraphs have no own basis and the draft states one', () => {
    const m = matter({ oneBasis: 'records', sections: {
      application: draft('application', [para('ap1', null)]),
      application_affidavit: draft('application_affidavit', [para('aa1', null)]),
    } })
    const request = build(m, 'application_affidavit', 'Shorten it.')
    expect(request.context.find((c) => c.sectionId === 'application')?.paragraphs[0]?.basis).toBe('records')
    expect('current' in request ? request.current?.paragraphs[0]?.basis : null).toBe('records')
  })

  it('keeps a paragraph own basis over the draft-wide choice', () => {
    const m = matter({ oneBasis: 'records', sections: {
      application: draft('application', [para('ap1', 'legal_advice')]),
      application_affidavit: draft('application_affidavit', [para('aa1', 'personal_knowledge')]),
    } })
    const request = build(m, 'application_affidavit', 'Shorten it.')
    expect(request.context.find((c) => c.sectionId === 'application')?.paragraphs[0]?.basis).toBe('legal_advice')
    expect('current' in request ? request.current?.paragraphs[0]?.basis : null).toBe('personal_knowledge')
  })

  it('still refuses when neither the paragraph nor the draft states a basis', () => {
    const m = matter({ sections: {
      application: draft('application', [para('ap1', null)]),
      application_affidavit: draft('application_affidavit', [para('aa1', null)]),
    } })
    expect(() => build(m, 'application_affidavit', 'Shorten it.')).toThrow(/basis/)
  })

  it('refuses a verification request when a reply paragraph is explicitly not set beside a draft-wide basis', () => {
    const replyParagraph: Paragraph = { id: 'r1', text: 'Zorvan Quillfeather reply paragraph.', factIds: ['fact-1'],
      basis: null, basisNotSet: true }
    const m = matter({ oneBasis: 'records', docTypeId: 'replication', sections: {
      reply: draft('reply', [replyParagraph]),
      verification: draft('verification', [para('v1', 'personal_knowledge')]),
    } })
    expect(() => buildDocRequest({ matter: m, matterId: 'd1', docType: 'replication', sectionId: 'verification',
      instruction: null, requestId: 'r1', passageText: () => null }))
      .toThrow('a sworn section needs a basis for every paragraph: reply/r1')
  })

  it('refuses a verification request when its own paragraph is explicitly not set beside a draft-wide basis', () => {
    const ownParagraph: Paragraph = { id: 'v1', text: 'Zorvan Quillfeather verification paragraph.', factIds: [],
      basis: null, basisNotSet: true }
    const m = matter({ oneBasis: 'records', docTypeId: 'replication', sections: {
      reply: draft('reply', [para('r1', 'records')]),
      verification: draft('verification', [ownParagraph]),
    } })
    expect(() => buildDocRequest({ matter: m, matterId: 'd1', docType: 'replication', sectionId: 'verification',
      instruction: null, requestId: 'r1', passageText: () => null }))
      .toThrow('a sworn section needs a basis for every paragraph: verification/v1')
  })
})
