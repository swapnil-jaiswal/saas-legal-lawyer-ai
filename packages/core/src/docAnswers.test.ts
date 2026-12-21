// Document type question answers: the stored field reads back, an older body is unchanged, malformed values are
// dropped without refusing the matter, and a yes answer selects the matching title variant on the built document.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, definitionFor } from './buildDocument'
import { docAnswerLines, docAnswerOf, documentTitleFor, matchingTitleVariant } from './docAnswers'
import { emptyMatter, parseMatterBody } from './matterOps'
import { buildIndexPlan } from './indexPlan'
import { buildPart } from './parts'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const build = (m: MatterBodyV1, document: string): ReturnType<typeof buildCaseDocument> => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

describe('docAnswers on the matter body', () => {
  it('keeps text and yes/no answers and drops a malformed value without refusing the body', () => {
    const answers = JSON.parse(
      '{"__proto__":"x","setting_aside_abatement":true,"deceased_party":"Invented party","bad":7}')
    expect(Object.hasOwn(answers, '__proto__')).toBe(true)
    const body = { ...emptyMatter(), docTypeId: 'substitution_application', docAnswers: answers }
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.docAnswers).toEqual({ setting_aside_abatement: true, deceased_party: 'Invented party' })
    expect(Object.hasOwn(parsed.matter.docAnswers!, '__proto__')).toBe(false)
    expect(Object.getPrototypeOf(parsed.matter.docAnswers)).toBe(Object.prototype)
  })

  it('never refuses the body for a field that is not an object, and writes no key for it', () => {
    for (const bad of ['text', 7, null, [true], { only: 7 }]) {
      const parsed = parseMatterBody({ ...emptyMatter(), docAnswers: bad } as unknown as Record<string, unknown>)
      expect(parsed.ok, JSON.stringify(bad)).toBe(true)
      if (!parsed.ok) continue
      expect(parsed.matter).not.toHaveProperty('docAnswers')
    }
  })

  it('leaves a body saved before the field exactly as it was', () => {
    const body = { ...emptyMatter(), bareFacts: 'Invented bare facts.' }
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter).not.toHaveProperty('docAnswers')
    expect(parsed.matter).toEqual(body)
  })
})

describe('docAnswerLines', () => {
  const definition = definitionFor('injunction_application')!;
  const filedUnder = 'Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908';

  it('sends the default answer of a question that was never edited, and omits one the advocate cleared', () => {
    const untouched = docAnswerLines(definition, { court: 'Invented Court' });
    expect(untouched).toContainEqual({ question: 'Filed under (section, order or rule, and the Act)', answer: filedUnder });
    expect(docAnswerLines(definition, undefined)).toContainEqual({
      question: 'Filed under (section, order or rule, and the Act)', answer: filedUnder });
    const cleared = docAnswerLines(definition, { filed_under: '' });
    expect(cleared.some((line) => line.question.startsWith('Filed under'))).toBe(false);
    const edited = docAnswerLines(definition, { filed_under: 'Order XXXIX Rule 3' });
    expect(edited).toContainEqual({ question: 'Filed under (section, order or rule, and the Act)', answer: 'Order XXXIX Rule 3' });
  });
});

describe('title variants from answers', () => {
  const definition = definitionFor('substitution_application')!
  const variant = 'Application for substitution and for setting aside abatement'

  it('matches only the selected answer', () => {
    expect(matchingTitleVariant(definition, { setting_aside_abatement: true })?.title).toBe(variant)
    expect(matchingTitleVariant(definition, { setting_aside_abatement: false })).toBeNull()
    expect(matchingTitleVariant(definition, undefined)).toBeNull()
    expect(docAnswerOf({ setting_aside_abatement: false }, 'setting_aside_abatement')).toBe(false)
    expect(documentTitleFor(definition, { setting_aside_abatement: false })).toBe('Substitution application')
    expect(documentTitleFor(definition, { setting_aside_abatement: true })).toBe(variant)
  })

  it('carries the variant title on the built document only when selected', () => {
    const chosen = build({ ...emptyMatter(), docTypeId: 'substitution_application', docAnswers: { setting_aside_abatement: true } },
      'substitution_application')
    expect(chosen.documentTitle).toBe(variant)
    const plain = build({ ...emptyMatter(), docTypeId: 'substitution_application' }, 'substitution_application')
    expect(plain).not.toHaveProperty('documentTitle')
  })
})
