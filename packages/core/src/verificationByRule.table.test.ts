// C1 petition verification by rule: the input/output table of what exists. Every row states the input and the exact
// output wanted. Invented data only.
import { describe, expect, it } from 'vitest'
import { definitionFor, verificationClauseByRule, verificationRuleNeedsReview,
  verificationRulePromptVersion, verificationRuleScope } from './buildDocument'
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

describe('petition verification by rule: the table', () => {
  it('old draft (no paperLayout 2): stored text stays and no rule review is added', () => {
    const old = matter({
      facts: sec('facts', [['f1', 'Invented fact one.', 'personal_knowledge']]),
      affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', 'records']]),
      verification: sec('verification', [['v1', 'My stored old words.', null]]),
    }, { paperLayout: undefined })
    const definition = definitionFor('petition')!
    expect(verificationRuleNeedsReview(old, definition)).toBe(false)
    const changed = setParagraphBasis(old, 'facts', 'f1', 'records')
    expect(revisionInForce(changed.sections.verification)?.paragraphs[0]?.text).toBe('My stored old words.')
    expect(changed.sections.verification?.status).toBe('approved')
    expect(changed.sections.verification?.staleBecause).toBeNull()
    expect(verificationRuleNeedsReview(changed, definition)).toBe(false)
  })

  it('new draft: writes the clause from the facts and the affidavit bases', () => {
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
    const out = verificationClauseByRule(m, definitionFor('petition')!,
      labelsOf({ f1: '1', f2: '2', a1: '1', a2: '2' }))
    expect(out.missing).toEqual([])
    expect(out.clause).toBe('I, the deponent above named, do hereby verify that the contents of paragraphs 1 to 2 '
      + 'of the facts and paragraph 1 of the affidavit are true to my personal knowledge and that the contents of '
      + 'paragraph 2 of the affidavit are true as per records.')
  })

  it('every basis kind: personal knowledge, records and legal advice', () => {
    const m = matter({
      facts: sec('facts', [
        ['f1', 'Invented fact one.', 'personal_knowledge'],
        ['f2', 'Invented fact two.', 'records'],
        ['f3', 'Invented fact three.', 'legal_advice'],
      ]),
    })
    const out = verificationClauseByRule(m, definitionFor('petition')!, labelsOf({ f1: '1', f2: '2', f3: '3' }))
    expect(out.missing).toEqual([])
    expect(out.clause).toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 of the '
      + 'facts are true to my personal knowledge, that the contents of paragraph 2 of the facts are true as per '
      + 'records and that the contents of paragraph 3 of the facts are based on legal advice, which I believe to be '
      + 'true.')
  })

  it('one paragraph with no basis: stops and names it by section title and visible number', () => {
    const m = matter({
      facts: sec('facts', [
        ['f1', 'Invented fact one.', 'personal_knowledge'],
        ['f2', 'Invented fact two.', null],
      ]),
      affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', null]]),
    })
    const out = verificationClauseByRule(m, definitionFor('petition')!,
      labelsOf({ f1: '1', f2: '2', a1: '1' }))
    expect(out.clause).toBeNull()
    expect(out.missing).toEqual(['Facts paragraph 2', 'Affidavit paragraph 1'])
    expect(revisionInForce(m.sections.verification)).toBeNull()
  })

  it('a blank paragraph before it does not change the number the advocate sees', () => {
    const m = matter({
      facts: sec('facts', [
        ['f1', '   ', 'personal_knowledge'],
        ['f2', 'Invented fact two.', null],
      ]),
    })
    const out = verificationClauseByRule(m, definitionFor('petition')!, labelsOf({ f2: '1' }))
    expect(out.clause).toBeNull()
    expect(out.missing).toEqual(['Facts paragraph 1'])
  })

  it('mixed bases across Facts and Affidavit: each number stands once, qualified by section', () => {
    const m = matter({
      facts: sec('facts', [
        ['f1', 'Invented fact one.', 'personal_knowledge'],
        ['f2', 'Invented fact two.', 'records'],
      ]),
      affidavit: sec('affidavit', [
        ['a1', 'Invented first paragraph.', 'records'],
        ['a2', 'Invented second paragraph.', 'personal_knowledge'],
      ]),
    })
    const out = verificationClauseByRule(m, definitionFor('petition')!,
      labelsOf({ f1: '1', f2: '2', a1: '1', a2: '2' }))
    expect(out.missing).toEqual([])
    expect(out.clause).toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 of the '
      + 'facts and paragraph 2 of the affidavit are true to my personal knowledge and that the contents of '
      + 'paragraph 2 of the facts and paragraph 1 of the affidavit are true as per records.')
    for (const phrase of ['paragraph 1 of the facts', 'paragraph 2 of the facts', 'paragraph 1 of the affidavit',
      'paragraph 2 of the affidavit']) {
      expect(out.clause!.split(phrase)).toHaveLength(2)
    }
  })

  it('the same basis twice apart: each paragraph number stands exactly once', () => {
    const m = matter({
      facts: sec('facts', [
        ['f1', 'Invented fact one.', 'personal_knowledge'],
        ['f2', 'Invented fact two.', 'records'],
        ['f3', 'Invented fact three.', 'personal_knowledge'],
      ]),
    })
    const out = verificationClauseByRule(m, definitionFor('petition')!, labelsOf({ f1: '1', f2: '2', f3: '3' }))
    expect(out.missing).toEqual([])
    expect(out.clause).toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 of the '
      + 'facts and paragraph 3 of the facts are true to my personal knowledge and that the contents of paragraph 2 '
      + 'of the facts are true as per records.')
  })

  it('Hindi: stored text stays and no rule review is added', () => {
    const hi = matter({
      facts: sec('facts', [['f1', 'काल्पनिक तथ्य एक।', 'personal_knowledge']]),
      affidavit: sec('affidavit', [['a1', 'काल्पनिक पहला अनुच्छेद।', 'personal_knowledge']]),
      verification: sec('verification', [['v1', 'मेरे अपने शब्द।', null]]),
    }, { draftLanguage: 'hi', draftNumerals: 'devanagari' })
    const definition = definitionFor('petition')!
    expect(verificationRuleNeedsReview(hi, definition)).toBe(false)
    const changed = setParagraphBasis(hi, 'facts', 'f1', 'records')
    expect(revisionInForce(changed.sections.verification)?.paragraphs[0]?.text).toBe('मेरे अपने शब्द।')
    expect(verificationRuleNeedsReview(changed, definition)).toBe(false)
  })

  it('a source paragraph edited after the rule wrote: review mark, stored text never rewritten', () => {
    const { m, definition } = stamped()
    const outcome = editParagraph(m, {
      sectionId: 'facts', paragraphId: 'f1', text: 'Invented fact changed.', at: AT })
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(verificationRuleNeedsReview(outcome.matter, definition)).toBe(true)
    expect(revisionInForce(outcome.matter.sections.verification)?.paragraphs[0]?.text).toBe(CLAUSE)
    expect(outcome.matter.sections.verification?.status).toBe('stale')
  })

  it('a source basis changed after the rule wrote: review mark, stored text never rewritten', () => {
    const { m, definition } = stamped()
    const changed = setParagraphBasis(m, 'affidavit', 'a1', 'records')
    expect(verificationRuleNeedsReview(changed, definition)).toBe(true)
    expect(revisionInForce(changed.sections.verification)?.paragraphs[0]?.text).toBe(CLAUSE)
    expect(changed.sections.verification?.status).toBe('stale')
  })

  it('a source paragraph added, deleted or moved after the rule wrote: review mark', () => {
    const { m, definition } = stamped()
    const revisionOf = (body: MatterBodyV1, key: SectionId) => revisionInForce(body.sections[key])!
    const withFacts = (paras: Paragraph[]): MatterBodyV1 => ({
      ...m, sections: { ...m.sections, facts: {
        ...m.sections.facts!,
        revisions: m.sections.facts!.revisions.map((r) => r === revisionOf(m, 'facts') ? { ...r, paragraphs: paras }
          : r),
      } },
    })
    const facts = revisionOf(m, 'facts').paragraphs
    const added = withFacts([...facts,
      { id: 'f3', text: 'Invented added fact.', factIds: [], basis: 'records' }])
    expect(verificationRuleNeedsReview(added, definition), 'added').toBe(true)
    const deleted = withFacts([facts[0]!])
    expect(verificationRuleNeedsReview(deleted, definition), 'deleted').toBe(true)
    const moved = withFacts([facts[1]!, facts[0]!])
    expect(verificationRuleNeedsReview(moved, definition), 'moved').toBe(true)
  })

  it('a source paragraph edit undone: the clause matches again and the mark is never turned into an approval', () => {
    const { m, definition } = stamped()
    const outcome = editParagraph(m, {
      sectionId: 'facts', paragraphId: 'f1', text: 'Invented fact changed.', at: AT })
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.matter.sections.verification?.status).toBe('stale')
    const undone = undoEdit(outcome.matter, 'facts', 'f1', outcome.before)
    expect(verificationRuleNeedsReview(undone, definition)).toBe(false)
    expect(undone.sections.verification?.status).toBe('stale')
  })

  it('an unapproved rule verification is never approved by undoing a source edit', () => {
    const { m } = stamped()
    const verification = m.sections.verification!
    const drafted: MatterBodyV1 = { ...m, sections: { ...m.sections,
      verification: { ...verification, status: 'drafted', staleBecause: null } } }
    const outcome = editParagraph(drafted, {
      sectionId: 'facts', paragraphId: 'f1', text: 'Invented fact changed.', at: AT })
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    const undone = undoEdit(outcome.matter, 'facts', 'f1', outcome.before)
    expect(undone.sections.verification?.status).not.toBe('approved')
  })

  it('a draft reopened after JSON save keeps the stamp and its review readings', () => {
    const { m, definition } = stamped()
    const reopened = JSON.parse(JSON.stringify(m)) as MatterBodyV1
    expect(verificationRuleNeedsReview(reopened, definition)).toBe(false)
    const changed = setParagraphBasis(reopened, 'facts', 'f1', 'records')
    expect(verificationRuleNeedsReview(changed, definition)).toBe(true)
  })

  it('the advocate edited the clause by hand: never overwritten, source change still flags review', () => {
    const { m, definition } = stamped()
    const outcome = editParagraph(m, {
      sectionId: 'verification', paragraphId: 'v1', text: 'My own verification words.', at: AT })
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    const revision = revisionInForce(outcome.matter.sections.verification)
    expect(revision?.paragraphs.map((p) => p.text)).toEqual(['My own verification words.'])
    expect(revision?.promptVersion).toBe(revisionInForce(m.sections.verification)?.promptVersion)
    expect(verificationRuleNeedsReview(outcome.matter, definition)).toBe(false)
    const changed = setParagraphBasis(outcome.matter, 'facts', 'f1', 'records')
    expect(verificationRuleNeedsReview(changed, definition)).toBe(true)
    expect(revisionInForce(changed.sections.verification)?.paragraphs.map((p) => p.text))
      .toEqual(['My own verification words.'])
  })

  it('appeal: no clause by rule', () => {
    const appeal = definitionFor('first_appeal')!
    expect(verificationRuleScope(appeal)).toEqual([])
    const m = matter({ facts: sec('facts', [['f1', 'Invented fact one.', 'personal_knowledge']]) })
    expect(verificationClauseByRule(m, appeal, labelsOf({ f1: '1' })))
      .toEqual({ clause: null, missing: [] })
  })

  it('the stored text and stored promptVersion of an existing draft stay after a source change', () => {
    const definition = definitionFor('petition')!
    const base = matter({
      facts: sec('facts', [['f1', 'Invented fact one.', 'personal_knowledge']], 'model-facts-v1'),
      affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', 'personal_knowledge']], 'model-aff-v1'),
      verification: sec('verification', [['v1', 'A stored model verification.', null]], 'model-ver-v1'),
    })
    const outcome = editParagraph(base, {
      sectionId: 'facts', paragraphId: 'f1', text: 'Invented fact changed.', at: AT })
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    const changed = setParagraphBasis(outcome.matter, 'affidavit', 'a1', 'records')
    expect(revisionInForce(changed.sections.verification)?.paragraphs[0]?.text).toBe('A stored model verification.')
    expect(revisionInForce(changed.sections.verification)?.promptVersion).toBe('model-ver-v1')
    expect(revisionInForce(changed.sections.facts)?.promptVersion).toBe('model-facts-v1')
    expect(revisionInForce(changed.sections.affidavit)?.promptVersion).toBe('model-aff-v1')
    expect(verificationRuleNeedsReview(changed, definition)).toBe(false)
  })

  it('the same choice made twice without a change leaves everything as it was', () => {
    const { m, definition } = stamped()
    const once = setParagraphBasis(m, 'facts', 'f1', 'personal_knowledge')
    const twice = setParagraphBasis(once, 'facts', 'f1', 'personal_knowledge')
    expect(revisionInForce(twice.sections.verification)?.paragraphs[0]?.text).toBe(CLAUSE)
    expect(twice.sections.verification?.status).toBe('approved')
    expect(verificationRuleNeedsReview(twice, definition)).toBe(false)
  })

  it('empty sections: no clause and no missing name', () => {
    const m = matter({
      facts: sec('facts', []),
      affidavit: sec('affidavit', []),
    })
    expect(verificationClauseByRule(m, definitionFor('petition')!, labelsOf({})))
      .toEqual({ clause: null, missing: [] })
  })
})
