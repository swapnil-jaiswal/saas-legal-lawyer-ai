// The deponent's age, parentage and address print as blanks in the affidavit's opening line when the register has
// none; the notes before the download say so and point at the register entry. Invented words only.
import { describe, expect, it } from 'vitest'
import { PARTY_REGISTER_PLACE, noteIsLeft, notesBeforeDownload, readLeftNotes, setLeftNote } from './notesBeforeDownload'
import type { DownloadNote } from './notesBeforeDownload'
import { exportGate } from './exportGate'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { AnnexureReport, ExportGateInput, ExportGateItem } from './export'
import type { DocumentId, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from './matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const report = (m: MatterBodyV1): AnnexureReport => ({
  items: m.annexures.map((a) => ({ annexureId: a.id, label: a.label, status: 'attached' as const,
    referencedIn: [], query: null })), complete: true,
})
const gateDetails = (m: MatterBodyV1, docTypeId: DocumentId, t: CourtTemplateV1): ExportGateItem | undefined => {
  const input: ExportGateInput = { matter: { ...m, docTypeId }, template: t, unconfirmed: [],
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: report(m), importPending: false,
    defects: [], documentId: docTypeId }
  return exportGate(input).items.find((one) => one.id === 'details_missing')
}

const AT = '2099-01-01T00:00:00Z'

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })

const paper = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'petition',
  parties: [
    party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
    party('r-1', 'respondent', 2, 'Mirel Tandakar'),
    party('d-1', 'deponent', 3, 'Kavren Solwick', { age: '44', parentage: 'son of Invented Father',
      address: '9 Invented Lane' }),
  ],
  caseDetails: { deponent: 'Kavren Solwick', place: 'Invented Town', date: '1 June 2031' },
  sections: {
    affidavit: section('affidavit', [para('a-1', 'I say that the facts above are true.')]),
    verification: section('verification', [para('v-1', 'I verify that the facts are true.')]),
  },
  ...over,
})

const notes = (m: MatterBodyV1, document: DocumentId = 'petition'): DownloadNote[] =>
  notesBeforeDownload({ matter: m, document, template: null, left: [] })
const missing = (list: readonly DownloadNote[]): DownloadNote[] =>
  list.filter((note) => note.kind === 'deponent_particulars')

describe('notesBeforeDownload: the deponent particulars in the opening line', () => {
  it('says nothing when age, parentage and address are all in the register entry', () => {
    expect(missing(notes(paper()))).toEqual([])
  })

  it('notes each missing particular once, at the deponent register row it is filled in at', () => {
    const m = paper({ parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick', { address: '9 Invented Lane' }),
    ] })
    const list = missing(notes(m))
    expect(list.map((note) => note.detail)).toEqual(['age', 'parentage'])
    expect(list.map((note) => note.place)).toEqual(['Party register, row 3', 'Party register, row 3'])
    expect(list.map((note) => note.sectionId)).toEqual([PARTY_REGISTER_PLACE, PARTY_REGISTER_PLACE])
    expect(list.map((note) => note.itemId)).toEqual(['d-1', 'd-1'])
    expect(list.map((note) => note.document)).toEqual(['petition', 'petition'])
  })

  it('notes all three when the register entry has none of them', () => {
    const m = paper({ parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick'),
    ] })
    expect(missing(notes(m)).map((note) => note.detail)).toEqual(['age', 'parentage', 'address'])
  })

  it('stays quiet where the paper prints no opening line', () => {
    const m = paper({ parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick'),
    ], docTypeId: 'notice_ni_138' })
    expect(missing(notes(m, 'notice_ni_138'))).toEqual([])
  })

  it('takes the particulars from the sole plaintiff of an injunction and notes no blank name', () => {
    const m = paper({
      docTypeId: 'injunction_application',
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      ],
      caseDetails: { deponent: '', place: 'Invented Town', date: '1 June 2031' },
      sections: {
        application_affidavit: section('application_affidavit', [para('a-1', 'I say that the facts above are true.')]),
      },
    })
    const list = missing(notes(m, 'injunction_application'))
    expect(list.map((note) => note.detail)).toEqual(['age', 'parentage', 'address'])
    expect(list.map((note) => note.place)).toEqual(['Party register, row 1', 'Party register, row 1', 'Party register, row 1'])
  })

  it('notes a blank deponent name where the register holds no sole applicant', () => {
    const m = paper({
      docTypeId: 'injunction_application',
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('p-2', 'petitioner', 2, 'Kavren Solwick'),
        party('r-1', 'respondent', 3, 'Mirel Tandakar'),
      ],
      caseDetails: { deponent: '', place: 'Invented Town', date: '1 June 2031' },
      sections: {
        application_affidavit: section('application_affidavit', [para('a-1', 'I say that the facts above are true.')]),
      },
    })
    const list = missing(notes(m, 'injunction_application'))
    expect(list.map((note) => note.detail)).toContain('name')
  })

  it('marks the deponent particulars as blocking on a current draft and not on an old one', () => {
    const current = paper({ paperLayout: 2, parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick'),
    ] })
    expect(missing(notes(current)).map((note) => note.blocks)).toEqual([true, true, true])
    const old = paper({ parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick'),
    ] })
    expect(missing(notes(old)).map((note) => note.blocks ?? false)).toEqual([false, false, false])
  })

  it('stays quiet when the affidavit has no text, because no opening line prints', () => {
    const m = paper({
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        party('d-1', 'deponent', 3, 'Kavren Solwick'),
      ],
      sections: {
        affidavit: section('affidavit', [para('a-1', '\u200D')]),
        verification: section('verification', [para('v-1', 'I verify that the facts are true.')]),
      },
    })
    expect(missing(notes(m))).toEqual([])
  })
})

describe('notesBeforeDownload: a blocking deponent note agrees with the download gate', () => {
  it('keeps Leave blank where the gate only warns on an application whose sole applicant swears', () => {
    const m: MatterBodyV1 = {
      ...emptyMatter(), paperLayout: 2, docTypeId: 'injunction_application',
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r-1', 'respondent', 2, 'Mirel Tandakar')],
      caseDetails: { court: 'Invented District Court', bench: 'Bench One', advocateName: 'Invented Advocate',
        advocateEnrolment: 'ENR-1', counselFor: 'Invented Side', place: 'Invented Town', date: 'Invented date line' },
      sections: { application_affidavit: section('application_affidavit',
        [para('a-1', 'I, Zorvan Quillfeather, say as follows.')]) },
    }
    const t = template()
    const list = missing(notesBeforeDownload({ matter: m, document: 'injunction_application', template: t, left: [] }))
    const details = gateDetails(m, 'injunction_application', t)
    expect(details?.status).toBe('warn')
    expect(list.map((note) => note.detail)).toEqual(['age', 'parentage', 'address'])
    expect(list.map((note) => note.blocks ?? false)).toEqual([false, false, false])
  })

  it('keeps Leave blank where the template opening prints no particular placeholder', () => {
    const t = template()
    t.parts.affidavitOpening = { heading: null, lines: ['I, {{deponent}}, state as follows:'], align: 'justify' }
    const m: MatterBodyV1 = {
      ...emptyMatter(), paperLayout: 2, docTypeId: 'petition',
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        party('d-1', 'deponent', 3, 'Ilona Pembroke')],
      caseDetails: { court: 'Invented District Court', bench: 'Bench One', advocateName: 'Invented Advocate',
        advocateEnrolment: 'ENR-1', counselFor: 'Invented Side', place: 'Invented Town', date: 'Invented date line',
        deponent: 'Ilona Pembroke' },
      sections: { affidavit: section('affidavit', [para('a-1', 'I, Ilona Pembroke, state as follows.')]) },
    }
    const list = missing(notesBeforeDownload({ matter: m, document: 'petition', template: t, left: [] }))
    const details = gateDetails(m, 'petition', t)
    expect(details?.status).toBe('warn')
    expect(list.map((note) => note.blocks ?? false)).toEqual([false, false, false])
  })

  it('shows a blocking deponent note again even when a stored record says it was left', () => {
    const t = template()
    const m = paper({ paperLayout: 2, parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick'),
    ], caseDetails: { deponent: 'Kavren Solwick', place: 'Invented Town', date: '1 June 2031' } })
    const before = missing(notesBeforeDownload({ matter: m, document: 'petition', template: t, left: [] }))
    expect(before).toHaveLength(3)
    expect(before.map((note) => note.blocks)).toEqual([true, true, true])
    const stored = setLeftNote(m, before[0]!.key, before[0]!.fingerprint, true)
    const records = readLeftNotes(stored)
    const after = missing(notesBeforeDownload({ matter: stored, document: 'petition', template: t, left: records }))
    expect(gateDetails(stored, 'petition', t)?.status).toBe('block')
    expect(after).toHaveLength(3)
    expect(noteIsLeft(records, before[0]!)).toBe(false)
  })
})
