// C1 petition verification by rule: points in files L1 holds (packages/core/src/buildDocument.ts), kept as failing
// tests for L1. Invented data only.
import { describe, expect, it } from 'vitest'
import { definitionFor, verificationClauseByRule, verificationRuleNeedsReview,
  verificationRulePromptVersion, verificationRuleScope } from './buildDocument'
import { editParagraph, setParagraphBasis } from './paragraphEdit'
import { revisionInForce } from './sections'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const CLAUSE = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts and '
  + 'paragraph 1 of the affidavit are true to my personal knowledge.'

const sec = (sectionId: SectionId, paras: [string, string, Basis | null][], promptVersion: string | null = null):
  SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion,
    paragraphs: paras.map(([id, text, basis]): Paragraph => ({ id, text, factIds: [], basis })) }],
})

const matter = (sections: Record<string, SectionDraft>, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, impugnedOrder: null, bareFacts: '',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  sections, ...over,
})

const labelsOf = (labels: Record<string, string>) => (_key: string, p: Paragraph): string | null =>
  labels[p.id] ?? null

const stamped = (): { m: MatterBodyV1; definition: NonNullable<ReturnType<typeof definitionFor>> } => {
  const definition = definitionFor('petition')!
  const base = matter({
    facts: sec('facts', [
      ['f1', 'Invented fact one.', 'personal_knowledge'],
      ['f2', 'Invented fact two.', 'personal_knowledge'],
    ]),
    affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', 'personal_knowledge']]),
  })
  const m = {
    ...base,
    sections: { ...base.sections,
      verification: sec('verification', [['v1', CLAUSE, null]],
        verificationRulePromptVersion(base, definition)) },
  }
  return { m, definition }
}

describe('petition verification by rule: points for L1', () => {
  it('a source paragraph text changed while its basis stays: review mark', () => {
    const { m, definition } = stamped()
    const facts = revisionInForce(m.sections.facts)!
    const edited: MatterBodyV1 = {
      ...m, sections: { ...m.sections, facts: {
        ...m.sections.facts!,
        revisions: m.sections.facts!.revisions.map((r) => r === facts ? { ...r,
          paragraphs: r.paragraphs.map((p) => p.id === 'f1'
            ? { ...p, text: 'Invented fact edited directly.' } : p) } : r),
      } },
    }
    expect(verificationRuleNeedsReview(edited, definition)).toBe(true)
    expect(revisionInForce(edited.sections.verification)?.paragraphs[0]?.text).toBe(CLAUSE)
  })

  it('the same choice made twice after an edit: the review mark stays', () => {
    const { m, definition } = stamped()
    const outcome = editParagraph(m, {
      sectionId: 'facts', paragraphId: 'f1', text: 'Invented fact changed.', at: AT })
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    const again = setParagraphBasis(outcome.matter, 'facts', 'f1', 'personal_knowledge')
    expect(verificationRuleNeedsReview(again, definition)).toBe(true)
    expect(revisionInForce(again.sections.verification)?.paragraphs[0]?.text).toBe(CLAUSE)
    const twice = setParagraphBasis(again, 'facts', 'f1', 'personal_knowledge')
    expect(verificationRuleNeedsReview(twice, definition)).toBe(true)
  })

  it('appeal and other papers: no clause by rule', () => {
    const appeal = definitionFor('first_appeal')!
    expect(verificationRuleScope(appeal)).toEqual([])
    const replication = definitionFor('replication')!
    expect(verificationRuleScope(replication)).toEqual([])
    const counter = definitionFor('counter_affidavit')!
    expect(verificationRuleScope(counter)).toEqual([])
    const m = matter({
      reply: sec('reply', [['r1', 'Invented reply paragraph.', 'personal_knowledge']]),
      preliminary_submissions: sec('preliminary_submissions', [['p1', 'Invented submission.', 'records']]),
      para_wise_reply: sec('para_wise_reply', [['w1', 'Invented reply.', 'records']]),
    })
    expect(verificationClauseByRule(m, replication, labelsOf({ r1: '1' })))
      .toEqual({ clause: null, missing: [] })
    expect(verificationClauseByRule(m, counter, labelsOf({ p1: '1', w1: '1' })))
      .toEqual({ clause: null, missing: [] })
  })
})
