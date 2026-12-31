// The replication's reply and verification print their paragraph numbers with a full stop, in English and Hindi.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { CaseDocument, DocParagraph } from './document'
import type { PartValues } from './export'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text]): Paragraph => ({ id, text, factIds: [], basis: null })) }],
})

const matter = (lang: 'en' | 'hi', oldDraft = false): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', ...(oldDraft ? {} : { paperLayout: 2 }),
  impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1' },
  docTypeId: 'replication', draftLanguage: lang,
  sections: {
    reply: sec('reply', [['r1', 'Zorvan Quillfeather bought a loom from Mirel Tandakar.'],
      ['r2', 'The written statement denies the sale.']]),
    verification: sec('verification', [['v1', 'The facts stated above are true.']]),
  },
})

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null,
  deponent: null }

const build = (m: MatterBodyV1): CaseDocument => {
  const labels = paragraphLabels(m, 'replication', tpl().numbering)
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'replication', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels, values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const labelsIn = (doc: CaseDocument, sectionId: SectionId): string[] =>
  (doc.sections.find((s) => s.sectionId === sectionId)?.blocks ?? [])
    .filter((b): b is DocParagraph => b.kind === 'paragraph' && b.label !== null)
    .map((b) => b.label as string)

describe('replication paragraph numbering', () => {
  it.each(['en', 'hi'] as const)('prints the reply numbers with a full stop in %s', (lang) => {
    const doc = build(matter(lang))
    expect(labelsIn(doc, 'reply')).toEqual(['1.', '2.'])
    // A new draft prints the verification as one clause, not a numbered paragraph.
    expect(labelsIn(doc, 'verification')).toEqual([])
  })

  it.each(['en', 'hi'] as const)('keeps the old draft reply and verification numbers without a full stop in %s', (lang) => {
    const doc = build(matter(lang, true))
    expect(labelsIn(doc, 'reply')).toEqual(['1', '2'])
    expect(labelsIn(doc, 'verification')).toEqual(['1'])
  })
})
