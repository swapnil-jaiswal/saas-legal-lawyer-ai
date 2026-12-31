// C1: the petition's verification is built by rule from the facts and the affidavit, the two sections its context
// names, and the basis the advocate chose for each paragraph, through the same closing clause code the stay
// affidavit uses. Every printed paragraph is named once, numbers are qualified by section because both sections
// start at 1; a paragraph with no basis stops the build and is named. Invented data only.
import { describe, expect, it } from 'vitest'
import { definitionFor, verificationClauseByRule, verificationRuleNeedsReview,
  verificationRulePromptVersion } from './buildDocument'
import { setParagraphBasis } from './paragraphEdit'
import { revisionInForce } from './sections'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const sec = (sectionId: SectionId, paras: [string, string, Basis | null][], promptVersion: string | null = null):
  SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion,
    paragraphs: paras.map(([id, text, basis]): Paragraph => ({ id, text, factIds: [], basis })) }],
})
const matter = (sections: Record<string, SectionDraft>): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, impugnedOrder: null, bareFacts: '',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  sections,
})

const labelsOf = (labels: Record<string, string>) => (_key: string, p: Paragraph): string | null =>
  labels[p.id] ?? null

describe('petition verification by rule', () => {
  it('names every printed paragraph of the facts and the affidavit once, qualified by section', () => {
    const m = matter({
      facts: sec('facts', [
        ['f1', 'Invented fact one.', 'personal_knowledge'],
        ['f2', 'Invented fact two.', 'personal_knowledge'],
      ]),
      affidavit: sec('affidavit', [
        ['a1', 'Invented first paragraph.', 'personal_knowledge'],
        ['a2', 'Invented second paragraph.', 'records'],
      ]),
    })
    const definition = definitionFor('petition')!
    const out = verificationClauseByRule(m, definition, labelsOf({ f1: '1', f2: '2', a1: '1', a2: '2' }))
    expect(out.missing).toEqual([])
    expect(out.clause).toBe('I, the deponent above named, do hereby verify that the contents of paragraphs 1 to 2 '
      + 'of the facts and paragraph 1 of the affidavit are true to my personal knowledge and that the contents of '
      + 'paragraph 2 of the affidavit are true as per records.')
  })

  it('stops and names a paragraph with no basis in the facts or the affidavit', () => {
    const m = matter({
      facts: sec('facts', [
        ['f1', 'Invented fact one.', 'personal_knowledge'],
        ['f2', 'Invented fact two.', null],
      ]),
      affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', null]]),
    })
    const definition = definitionFor('petition')!
    const out = verificationClauseByRule(m, definition, labelsOf({ f1: '1', f2: '2', a1: '1' }))
    expect(out.clause).toBeNull()
    expect(out.missing).toEqual(['Facts paragraph 2', 'Affidavit paragraph 1'])
    // The stored text is untouched by the refusal.
    expect(revisionInForce(m.sections.verification)).toBeNull()
  })

  it('asks for review, without rewriting the clause, when a source basis changes after the rule wrote it', () => {
    const definition = definitionFor('petition')!
    const sources = {
      facts: sec('facts', [['f1', 'Invented fact one.', 'personal_knowledge']]),
      affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', 'personal_knowledge']]),
    }
    const before = matter(sources)
    const clause = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts and '
      + 'paragraph 1 of the affidavit are true to my personal knowledge.'
    const stamped: MatterBodyV1 = {
      ...before,
      sections: { ...before.sections,
        verification: sec('verification', [['v1', clause, null]], verificationRulePromptVersion(before, definition)) },
    }
    expect(verificationRuleNeedsReview(stamped, definition)).toBe(false)
    const changed = setParagraphBasis(stamped, 'affidavit', 'a1', 'records')
    expect(verificationRuleNeedsReview(changed, definition)).toBe(true)
    expect(changed.sections.verification?.status).toBe('stale')
    // The advocate's stored words are never replaced automatically.
    expect(revisionInForce(changed.sections.verification)?.paragraphs[0]?.text).toBe(clause)
  })
})
