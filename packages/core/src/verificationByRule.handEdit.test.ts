// C1 petition verification by rule: a hand change of the clause is stamped with the sources as they stand at that
// moment, so a hand correction clears the review block and the block returns only when a source changes again.
// A hand change that leaves the words the same writes no new stamp. Invented data only.
import { describe, expect, it } from 'vitest'
import { definitionFor, verificationRuleNeedsReview, verificationRulePromptVersion } from './buildDocument'
import { editParagraph, setParagraphBasis, undoEdit } from './paragraphEdit'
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
      verification: sec('verification', [['v1', CLAUSE, null]], verificationRulePromptVersion(base, definition)) },
  }
  return { m, definition }
}

const handEdit = (m: MatterBodyV1, text: string): MatterBodyV1 => {
  const outcome = editParagraph(m, { sectionId: 'verification', paragraphId: 'v1', text, at: AT })
  if (!outcome.ok) throw new Error(outcome.refused)
  return outcome.matter
}

describe('verification by rule: a hand change of the clause carries the present stamp', () => {
  it('row 2: a hand change while no source changed is stamped with the present sources: no review', () => {
    const { m, definition } = stamped()
    const next = handEdit(m, `${CLAUSE} Changed by hand.`)
    expect(verificationRuleNeedsReview(next, definition)).toBe(false)
    expect(revisionInForce(next.sections.verification)?.promptVersion)
      .toBe(verificationRulePromptVersion(next, definition))
  })

  it('row 3: hand change, basis change blocks, correcting the clause by hand ends the block, another change blocks again', () => {
    const { m, definition } = stamped()
    const edited = handEdit(m, `${CLAUSE} Changed by hand.`)
    expect(verificationRuleNeedsReview(edited, definition)).toBe(false)
    const blocked = setParagraphBasis(edited, 'facts', 'f1', 'records')
    expect(verificationRuleNeedsReview(blocked, definition)).toBe(true)
    const corrected = handEdit(blocked, `${CLAUSE} Changed by hand, corrected.`)
    expect(verificationRuleNeedsReview(corrected, definition)).toBe(false)
    const again = setParagraphBasis(corrected, 'affidavit', 'a1', 'records')
    expect(verificationRuleNeedsReview(again, definition)).toBe(true)
    expect(revisionInForce(again.sections.verification)?.paragraphs.map((p) => p.text))
      .toEqual([`${CLAUSE} Changed by hand, corrected.`])
  })

  it('row 5: a hand change with the same words writes no new stamp and the block stays', () => {
    const { m, definition } = stamped()
    const blocked = setParagraphBasis(m, 'facts', 'f1', 'records')
    expect(verificationRuleNeedsReview(blocked, definition)).toBe(true)
    const before = revisionInForce(blocked.sections.verification)?.promptVersion
    const spaced = handEdit(blocked, CLAUSE.replace('verify that', 'verify  that'))
    expect(revisionInForce(spaced.sections.verification)?.promptVersion).toBe(before)
    expect(verificationRuleNeedsReview(spaced, definition)).toBe(true)
  })

  it('row 9a: undo of the hand change puts the revision\'s own stamp back', () => {
    const { m, definition } = stamped()
    const before = revisionInForce(m.sections.verification)?.promptVersion
    const blocked = setParagraphBasis(m, 'facts', 'f1', 'records')
    const outcome = editParagraph(blocked, {
      sectionId: 'verification', paragraphId: 'v1', text: `${CLAUSE} Changed by hand.`, at: AT })
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(verificationRuleNeedsReview(outcome.matter, definition)).toBe(false)
    const undone = undoEdit(outcome.matter, 'verification', 'v1', outcome.before)
    expect(revisionInForce(undone.sections.verification)?.paragraphs[0]?.text).toBe(CLAUSE)
    expect(revisionInForce(undone.sections.verification)?.promptVersion).toBe(before)
    expect(verificationRuleNeedsReview(undone, definition)).toBe(true)
  })

  it('row 9b: going back to an earlier revision lets that revision\'s own stamp count', () => {
    const definition = definitionFor('petition')!
    const base = matter({
      facts: sec('facts', [['f1', 'Invented fact one.', 'personal_knowledge']]),
      affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', 'personal_knowledge']]),
    })
    const stamp = verificationRulePromptVersion(base, definition)
    const first = sec('verification', [['v1', CLAUSE, null]], stamp)
    const changed: MatterBodyV1 = { ...base, sections: { ...base.sections,
      facts: sec('facts', [['f1', 'Invented fact one.', 'records']]),
      verification: first } }
    const secondStamp = verificationRulePromptVersion(changed, definition)
    const twoRev: SectionDraft = { ...first, currentRev: 2, revisions: [
      ...first.revisions,
      { rev: 2, createdAt: AT, instruction: null, model: null, promptVersion: secondStamp,
        paragraphs: [{ id: 'v2', text: `${CLAUSE} Corrected.`, factIds: [], basis: null }] },
    ] }
    const atTwo = { ...changed, sections: { ...changed.sections, verification: twoRev } }
    expect(verificationRuleNeedsReview(atTwo, definition)).toBe(false)
    const backToOne = { ...atTwo, sections: { ...atTwo.sections,
      verification: { ...twoRev, currentRev: 1 } } }
    expect(verificationRuleNeedsReview(backToOne, definition)).toBe(true)
  })

  it('row 10: rule off, a clause not written by rule is not stamped and behaves as before', () => {
    const definition = definitionFor('petition')!
    const base = matter({
      facts: sec('facts', [['f1', 'Invented fact one.', 'personal_knowledge']]),
      affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', 'personal_knowledge']]),
      verification: sec('verification', [['v1', 'A model verification.', null]], 'v3'),
    })
    const edited = handEdit(base, 'My own verification words.')
    expect(revisionInForce(edited.sections.verification)?.promptVersion).toBe('v3')
    const changed = setParagraphBasis(edited, 'facts', 'f1', 'records')
    expect(revisionInForce(changed.sections.verification)?.promptVersion).toBe('v3')
    expect(verificationRuleNeedsReview(changed, definition)).toBe(false)
  })
})
