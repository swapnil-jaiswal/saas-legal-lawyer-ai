import { describe, expect, it, vi } from 'vitest'
import { buildCaseDocument, definitionFor, documentTitleHeadingFor, verificationScopeLabelsOk } from './buildDocument'
import { BLANK_DETAIL } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { AuthorityEntry, CitationConfirmation } from './citations'
import type { MatterBodyV1, SectionDraft, SectionId, DocumentId } from './matter'
import type { CaseDocument, DocParagraph } from './document'
import type { BuildIndexPlanFn, BuildPartFn, ResolveExportRefsFn } from './signatures45'
import type { PartValues } from './export'

const probe = vi.hoisted(() => ({
  kind: 'arzi-doctype', version: 1, id: 'vguard_probe', title: 'Invented unsworn paper',
  family: 'pleading', forum: 'high_court', confirmed: false, parent: null,
  parties: [{ role: 'petitioner', label: 'Petitioner' }],
  sections: [
    { key: 'verification', title: 'Verification', source: 'model', sworn: false, required: false,
      requiresFacts: false, contextFrom: [] },
  ],
  layout: [
    { kind: 'part', part: 'verification_block', sectionId: 'verification' },
    { kind: 'part', part: 'advocate_block', sectionId: null },
  ],
  questions: [], dateFields: [], limitationCheck: false, numbering: {},
}))

vi.mock('./doctypes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./doctypes')>()
  return { ...actual, ALL_DEFINITIONS: [...actual.ALL_DEFINITIONS, probe] }
})

vi.mock('./hindiPrint', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./hindiPrint')>()
  return { ...actual, hindiDocumentTitle: (id: string) => (id === 'injunction_application' ? 'काल्पनिक शीर्षक' : actual.hindiDocumentTitle(id)) }
})

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) }],
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], sections: {},
  ...over,
})

function deps(over: Partial<{ refs: ResolveExportRefsFn }> = {}) {
  const refs = vi.fn<ResolveExportRefsFn>(over.refs ?? ((text) => ({ text, missingRefs: [], citations: [], damaged: [] })))
  const part = vi.fn<BuildPartFn>((id, _ctx, newId) => ({
    blocks: [{ kind: 'paragraph', id: newId(), label: null, runs: [{ text: `part:${id}`, use: null, bold: false, italic: false }],
      align: 'left', keepWithNext: false, bookmark: null } as DocParagraph],
    warnings: [],
  }))
  const indexPlan = vi.fn<BuildIndexPlanFn>(() => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }))
  return { refs, part, indexPlan }
}

function build(o: { m?: MatterBodyV1; document?: DocumentId; labels?: Map<string, string>;
  d?: ReturnType<typeof deps> } = {}): CaseDocument {
  let n = 0
  const d = o.d ?? deps()
  return buildCaseDocument({
    matter: o.m ?? matter(), document: o.document ?? 'petition', template: tpl(), usedFallback: false,
    unconfirmed: [], paperSize: 'A4', title: 'Invented petition',
    labels: o.labels ?? new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: d.refs, part: d.part, indexPlan: d.indexPlan })
}

const paras = (doc: CaseDocument): DocParagraph[] =>
  doc.sections.flatMap((s) => [...s.blocks]).filter((b): b is DocParagraph => b.kind !== 'table' && b.kind !== 'pageBreak')
const textOf = (p: DocParagraph): string => p.runs.map((r) => r.text).join('')

describe('buildCaseDocument guards', () => {
  it('refuses a verification clause when two paragraphs would carry the same label', () => {
    const definition = definitionFor('stay')!
    const m = matter({ sections: { stay_affidavit: sec('stay_affidavit', [['sa1', 'First.'], ['sa2', 'Second.']]) } })
    expect(verificationScopeLabelsOk(m, definition, 'stay_affidavit', () => '1')).toBe(false)
    expect(verificationScopeLabelsOk(m, definition, 'stay_affidavit', (p) => (p.id === 'sa1' ? '1' : '2'))).toBe(true)
  })

  it('prints no maintainability declaration when the advocate marked the question not applicable', () => {
    const m = matter({
      interview: [{ key: 'maintainability_alternative_remedy', answer: 'Invented answer.', notApplicable: true, answeredAt: NOW }],
      sections: { facts: sec('facts', [['f1', 'Invented fact.']]) },
    })
    const doc = build({ m })
    expect(doc.sections.some((s) => s.part === 'alternative_remedy')).toBe(false)
  })

  it('prints UNDER with the blank detail when a required filed-under answer is empty', () => {
    const m = matter({
      docAnswers: { filed_under: '' },
      sections: {
        notice_subject: sec('notice_subject', [['ns1', 'Invented subject.']]),
        notice_body: sec('notice_body', [['nb1', 'Invented body.']]),
      },
    })
    const texts = paras(build({ m, document: 'notice_tpa_106' })).map(textOf)
    expect(texts).toContain(`UNDER ${BLANK_DETAIL}`)
  })

  it('sets the UNDER line after the opening heading of a notice', () => {
    const m = matter({
      docAnswers: { filed_under: 'Section 1 of the Made-up Act' },
      sections: {
        notice_subject: sec('notice_subject', [['ns1', 'Invented subject.']]),
        notice_body: sec('notice_body', [['nb1', 'Invented body.']]),
      },
    })
    const doc = build({ m, document: 'notice_tpa_106' })
    const first = doc.sections[0]!
    const headingAt = first.blocks.findIndex((b) => b.kind === 'heading')
    const underAt = first.blocks.findIndex((b) => b.kind !== 'table' && b.kind !== 'pageBreak'
      && (b as DocParagraph).runs.map((r) => r.text).join('') === 'UNDER Section 1 of the Made-up Act')
    expect(headingAt).toBeGreaterThanOrEqual(0)
    expect(underAt).toBeGreaterThan(headingAt)
  })

  it('carries no confirmation for a citation that printed the blank marker', () => {
    const authority: AuthorityEntry = {
      authority: { id: 'au1', ikDocId: 'made-up-1', title: 'Made-up judgment', citation: '(2031) 4 ZQX 912',
        court: 'Made-up High Court', date: '2031-05-04', fetchedAt: NOW },
      source: 'search', addedAt: NOW, identity: 'found', passages: [{ id: 'ps1', start: 0, end: 12, sha256: 'aa'.repeat(32) }],
    }
    const confirmation: CitationConfirmation = {
      key: 'f1:au1#ps1:0', passageId: 'ps1', ikDocId: 'made-up-1',
      confirmedAt: '2030-01-05T06:07:08.000Z',
      paragraphHash: 'bb'.repeat(32), propositionHash: 'cc'.repeat(32), passageHash: 'dd'.repeat(32),
      paragraphId: 'f1', authorityId: 'au1',
    }
    const m = matter({
      authorities: [authority], confirmations: [confirmation],
      sections: { facts: sec('facts', [['f1', 'Invented fact citing {{cite:au1#ps1}} here.']]) },
    })
    const d = deps({ refs: (text) => ({ text, missingRefs: [], damaged: [],
      citations: [{ authorityId: 'au1', passageId: 'ps1', unresolved: true }] }) })
    const doc = build({ m, labels: new Map([['f1', '1']]), d })
    expect(doc.confirmedCitations).toBeUndefined()
  })

  it('does not sign an unsworn verification as a deponent', () => {
    const doc = build({
      m: matter({ sections: { verification: sec('verification', [['v1', 'Invented verification.']]) } }),
      document: 'vguard_probe' as DocumentId,
    })
    const texts = paras(doc).map(textOf)
    expect(texts).toContain('Invented verification.')
    expect(texts).not.toContain('part:deponent_signature')
  })

  it('prints the Hindi title heading of a type that prints its own title in a Hindi draft', () => {
    const definition = definitionFor('injunction_application')!
    const heading = documentTitleHeadingFor(definition, matter({ draftLanguage: 'hi' }))
    expect(heading).toBe('काल्पनिक शीर्षक')
  })
})
