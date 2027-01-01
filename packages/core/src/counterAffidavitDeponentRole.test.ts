// An old counter affidavit draft that stored the deponent as role 'deponent' prints no respondent in the cause
// title; the download gate stops the paper instead of letting it go on a warning alone.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput, PartValues } from './export'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const section = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' } as Paragraph] }],
})

const matter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p2', role: 'deponent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '',
      age: '44', parentage: 'son of Invented Father', address: '9 Invented Lane' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  docTypeId: 'counter_affidavit', paperLayout: 2,
  caseDetails: { court: 'Invented High Court', bench: 'Invented Bench', caseNumber: 'Invented Writ 2026',
    advocateName: 'Invented Mira Counsel', advocateEnrolment: 'UP 0000/2020',
    counselFor: 'Counsel for the Invented Respondent', place: 'Invented Town', date: '2030-01-10',
    deponent: '' },
  sections: {
    preliminary_submissions: section('preliminary_submissions', 'Invented preliminary reply.'),
    para_wise_reply: section('para_wise_reply', 'Invented para-wise reply.'),
    verification: section('verification', 'Invented verification.'),
  },
})

describe('a counter affidavit whose only other party was stored as Deponent', () => {
  it('blocks the download when no respondent is printed instead of warning', () => {
    const m = matter()
    const t = tpl()
    let n = 0
    const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
      caseNumber: null, deponent: null }
    buildCaseDocument({
      matter: m, document: 'counter_affidavit', template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
      title: 'Invented filing', labels: paragraphLabels(m, 'counter_affidavit', t.numbering),
      values,
      now: NOW, newId: () => `id-${++n}`,
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
    const gate = exportGate({
      matter: m, template: t, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true } as never, importPending: false, defects: [],
      documentId: 'counter_affidavit',
    } as unknown as ExportGateInput)
    const item = gate.items.find((entry) => entry.id === 'details_missing')
    expect(item?.status).toBe('block')
    expect(item?.detail).toContain('respondent')
  })

  // An old draft (no paperLayout mark) keeps the live rule: the missing respondent only warns.
  it('warns on an old draft when no respondent is printed', () => {
    const m = matter()
    delete (m as { paperLayout?: unknown }).paperLayout
    const gate = exportGate({
      matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true } as never, importPending: false, defects: [],
      documentId: 'counter_affidavit',
    } as unknown as ExportGateInput)
    const item = gate.items.find((entry) => entry.id === 'details_missing')
    expect(item?.status).toBe('warn')
    expect(item?.detail).toContain('respondent')
  })
})
