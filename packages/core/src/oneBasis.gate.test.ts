// The download gate reads the draft-wide basis through basisOf: a paragraph with no own basis inherits the
// draft-wide choice and the gate passes, and with neither the gate still blocks and names the section.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3,
  numbering: { facts: { group: 'facts', style: 'arabic' }, grounds: { group: 'grounds', style: 'arabic' },
    prayer: { group: 'prayer', style: 'arabic' } } } as unknown as CourtTemplateV1
const para = (id: string, basis: Basis | null): Paragraph =>
  ({ id, text: `Zorvan Quillfeather says ${id} for Mirel Tandakar.`, factIds: [], basis })
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const DETAILS = { court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq No. 42',
  advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Invented Side',
  deponent: 'Zorvan Quillfeather', place: 'Zq Invented Town', date: 'Zq 1 of Month, 2030' }
const SIDES: MatterBodyV1['parties'] = [
  { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
]
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Zorvan Quillfeather bare facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [...SIDES], facts: [], chronology: [],
  annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { ...DETAILS },
  sections: {
    synopsis: section('synopsis', [para('sy-1', null)]),
    facts: section('facts', [para('f-1', null)]),
    grounds: section('grounds', [para('g-1', null)]),
    prayer: section('prayer', [para('pr-1', null)]),
    affidavit: section('affidavit', [para('a-1', null)]),
    verification: section('verification', [para('v-1', null)]),
  },
  ...over,
})
const report: AnnexureReport = { items: [], complete: true }
const input = (over: Partial<ExportGateInput> = {}): ExportGateInput => ({
  matter: matter(), template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: report, importPending: false, defects: [], ...over,
})
const item = (g: ReturnType<typeof exportGate>, id: string) => g.items.find((i) => i.id === id)

describe('the export gate reads the draft-wide basis', () => {
  it('passes the sworn basis check when paragraphs state no own basis and the draft states one', () => {
    const g = exportGate(input({ matter: matter({ oneBasis: 'records' }) }))
    expect(item(g, 'sworn_basis')?.status).toBe('pass')
    expect(g.blockedBy).not.toContain('sworn_basis')
  })

  it('still blocks and names the section when neither the paragraph nor the draft states a basis', () => {
    const g = exportGate(input())
    expect(item(g, 'sworn_basis')?.status).toBe('block')
    expect(item(g, 'sworn_basis')?.detail).toContain('Facts')
  })

  it('passes when every paragraph states its own basis and the draft states none', () => {
    const own = matter({ sections: {
      synopsis: section('synopsis', [para('sy-1', 'records')]),
      facts: section('facts', [para('f-1', 'legal_advice')]),
      grounds: section('grounds', [para('g-1', null)]),
      prayer: section('prayer', [para('pr-1', null)]),
      affidavit: section('affidavit', [para('a-1', 'personal_knowledge')]),
      verification: section('verification', [para('v-1', 'personal_knowledge')]),
    } })
    const g = exportGate(input({ matter: own }))
    expect(item(g, 'sworn_basis')?.status).toBe('pass')
  })
})
