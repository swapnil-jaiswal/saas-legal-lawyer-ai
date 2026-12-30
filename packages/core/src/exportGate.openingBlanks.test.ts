// A blank in an affidavit opening line (deponent name, age, parentage or address) stops the download and names it.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { AnnexureReport, ExportGateInput, ExportGateItem } from './export'
import type { DocumentId, MatterBodyV1, Party, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const section = (sectionId: string, text: string, basis: 'records' | 'personal_knowledge' = 'personal_knowledge'): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis }] }],
})
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })

const report = (m: MatterBodyV1): AnnexureReport => ({
  items: m.annexures.map((a) => ({ annexureId: a.id, label: a.label, status: 'attached' as const,
    referencedIn: [], query: null })), complete: true,
})

const gate = (docTypeId: DocumentId, m: MatterBodyV1, t: CourtTemplateV1 = template()) => {
  const input: ExportGateInput = { matter: { ...m, docTypeId }, template: t, unconfirmed: [],
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: report(m), importPending: false,
    defects: [], documentId: docTypeId }
  return exportGate(input)
}
const item = (g: ReturnType<typeof exportGate>, id: string): ExportGateItem | undefined =>
  g.items.find((one) => one.id === id)

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  // A new draft: the blank opening line blocks a new draft only, an old draft keeps its warning.
  paperLayout: 2,
  parties: [
    party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
    party('r-1', 'respondent', 2, 'Mirel Tandakar'),
    party('d-1', 'deponent', 3, 'Kavren Solwick'),
  ],
  caseDetails: { court: 'Invented District Court', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
    counselFor: 'Invented Side', place: 'Invented Town', date: 'Invented date line' },
  ...over,
})

describe('exportGate: a blank in the sworn opening line stops the download', () => {
  it('names blank deponent age, parentage and address for the evidence affidavit and blocks', () => {
    const m = base({
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        party('d-1', 'deponent', 3, 'Ilona Pembroke'),
      ],
      sections: {
        deponent_particulars: section('deponent_particulars', 'I, Ilona Pembroke, state as follows.'),
        statement_of_facts: section('statement_of_facts', 'The facts are true.'),
        affidavit_closing: section('affidavit_closing', 'Nothing further.'),
      },
    })
    const g = gate('evidence_affidavit', m)
    const details = item(g, 'details_missing')
    expect(g.canExport).toBe(false)
    expect(details?.status).toBe('block')
    expect(details?.detail).toEqual(expect.arrayContaining(['deponent age', 'deponent parentage', 'deponent address']))
  })

  it('leaves an old draft as it was: no deponent particulars named, the detail only warns', () => {
    const m = base({
      paperLayout: undefined,
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        party('d-1', 'deponent', 3, 'Ilona Pembroke'),
      ],
      sections: {
        deponent_particulars: section('deponent_particulars', 'I, Ilona Pembroke, state as follows.'),
        statement_of_facts: section('statement_of_facts', 'The facts are true.'),
        affidavit_closing: section('affidavit_closing', 'Nothing further.'),
      },
    })
    const g = gate('evidence_affidavit', m)
    const details = item(g, 'details_missing')
    expect(details?.status).toBe('warn')
    expect(details?.detail ?? []).not.toContain('deponent age')
    expect(details?.detail ?? []).not.toContain('deponent parentage')
    expect(details?.detail ?? []).not.toContain('deponent address')
  })

  it('names a blank deponent name for the stay affidavit when the register holds none', () => {
    const m = base({
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      ],
      sections: {
        stay_application: section('stay_application', 'The application is made.', 'records'),
        stay_affidavit: section('stay_affidavit', 'I state the stay facts.'),
      },
    })
    const g = gate('stay', m)
    const details = item(g, 'details_missing')
    expect(g.canExport).toBe(false)
    expect(details?.detail).toContain('deponent')
  })

  it('fills what the register knows and blocks only the remaining blank', () => {
    const m = base({
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        party('d-1', 'deponent', 3, 'Zorvan Quillfeather', { age: '40', parentage: 'son of Invented Father' }),
      ],
      caseDetails: { court: 'Invented District Court', deponent: 'Zorvan Quillfeather' },
      sections: {
        reply: section('reply', 'The reply answers.', 'records'),
        rejoinder_affidavit: section('rejoinder_affidavit', 'I state the rejoinder facts.'),
      },
    })
    const g = gate('rejoinder', m)
    const details = item(g, 'details_missing')
    expect(g.canExport).toBe(false)
    expect(details?.detail).toContain('deponent address')
    expect(details?.detail).not.toContain('deponent age')
    expect(details?.detail).not.toContain('deponent parentage')
  })

  it('names blank deponent particulars for a petition whose affidavit section carries the opening line', () => {
    const m = base({
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        party('d-1', 'deponent', 3, 'Kavren Solwick'),
      ],
      caseDetails: { court: 'Invented District Court', bench: 'Bench One', advocateName: 'Invented Advocate',
        advocateEnrolment: 'ENR-1', counselFor: 'Invented Side', place: 'Invented Town', date: 'Invented date line' },
      sections: { affidavit: section('affidavit', 'I, Kavren Solwick, state as follows.') },
    })
    const g = gate('petition', m)
    const details = item(g, 'details_missing')
    expect(details?.status).toBe('block')
    expect(details?.detail).toEqual(expect.arrayContaining(['deponent age', 'deponent parentage', 'deponent address']))
  })

  it('names blank deponent particulars for a condonation application with its application affidavit', () => {
    const m = base({
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        party('d-1', 'deponent', 3, 'Kavren Solwick'),
      ],
      caseDetails: { court: 'Invented District Court', bench: 'Bench One', advocateName: 'Invented Advocate',
        advocateEnrolment: 'ENR-1', counselFor: 'Invented Side', place: 'Invented Town', date: 'Invented date line' },
      sections: { application_affidavit: section('application_affidavit', 'I, Kavren Solwick, state as follows.') },
    })
    const g = gate('condonation_application', m)
    const details = item(g, 'details_missing')
    expect(details?.status).toBe('block')
    expect(details?.detail).toEqual(expect.arrayContaining(['deponent age', 'deponent parentage', 'deponent address']))
  })

  it('does not name deponent particulars when the template opening prints no such placeholder', () => {
    const t = template()
    t.parts.affidavitOpening = { heading: null, lines: ['I, {{deponent}}, state as follows:'], align: 'justify' }
    const m = base({
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        party('d-1', 'deponent', 3, 'Ilona Pembroke'),
      ],
      caseDetails: { court: 'Invented District Court', bench: 'Bench One', advocateName: 'Invented Advocate',
        advocateEnrolment: 'ENR-1', counselFor: 'Invented Side', place: 'Invented Town', date: 'Invented date line' },
      sections: {
        deponent_particulars: section('deponent_particulars', 'I, Ilona Pembroke, state as follows.'),
        statement_of_facts: section('statement_of_facts', 'The facts are true.'),
        affidavit_closing: section('affidavit_closing', 'Nothing further.'),
      },
    })
    const g = gate('evidence_affidavit', m, t)
    const details = item(g, 'details_missing')
    expect(details?.status).not.toBe('block')
    expect(details?.detail ?? []).not.toEqual(expect.arrayContaining(['deponent age']))
    expect(details?.detail ?? []).not.toEqual(expect.arrayContaining(['deponent parentage']))
    expect(details?.detail ?? []).not.toEqual(expect.arrayContaining(['deponent address']))
  })
})
