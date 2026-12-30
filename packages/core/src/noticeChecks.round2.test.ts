// Check-screen faults of a notice: a blank address at the foot, an empty Dated line, a stored case date read as printed
// text, and a party the notice never prints. Invented names and data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { exportGate } from './exportGate'
import { notesBeforeDownload } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party, Paragraph, SectionDraft } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: string, texts: string[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: texts.map((text, at) => para(`${sectionId}-${String(at + 1)}`, text)),
    instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: Party['role'], order: number, name: string, extra: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...extra })
const make = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'notice_ni_138', paperLayout: 2,
  parties: [
    party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: '14 Mall Road, Invented Town' }),
    party('a1', 'respondent', 2, 'Mirel Tandakar', { address: '22 Station Road, Invented Town' }),
  ],
  dateValues: { cheque_date: '2026-10-01', return_memo_date: '2026-10-22', notice_date: '2026-11-10' },
  docAnswers: { filed_under: 'Section 138 of the Negotiable Instruments Act' },
  caseDetails: { advocateName: 'A. Counsel', advocateEnrolment: 'UP/12345/2020', counselFor: 'the sender',
    place: 'Lucknow', date: '2026-11-10' },
  sections: {
    notice_subject: sec('notice_subject', ['Payment of the cheque amount.']),
    notice_body: sec('notice_body', ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']),
  } as MatterBodyV1['sections'], ...over,
})
const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'notice_ni_138', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string => b.kind === 'heading' || b.kind === 'paragraph' ? b.runs.map((r) => r.text).join('') : ''
const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks).map(textOf).filter((x) => x !== '')
const gateOf = (m: MatterBodyV1) => exportGate({ matter: m, documentId: 'notice_ni_138', template: tpl(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [] } as never)
const notesOf = (m: MatterBodyV1) => notesBeforeDownload({ matter: m, document: 'notice_ni_138', template: tpl(), left: [] })

describe('a notice whose opening sentence is already in the body', () => {
  it.each([
    ['en', 'Under instructions from and on behalf of my client, I hereby serve upon you the following notice:'],
    ['hi', 'मेरे मुवक्किल के निर्देशानुसार मैं आपको निम्नलिखित नोटिस देता हूँ:'],
  ] as const)('blocks a missing sender address while the sender block prints a blank (%s)', (lang, opening) => {
    const m = make({
      draftLanguage: lang, caseDetails: { place: 'Lucknow' },
      parties: [party('s1', 'petitioner', 1, 'Zorvan Quillfeather'), party('a1', 'respondent', 2, 'Mirel Tandakar',
        { address: '22 Station Road, Invented Town' })],
      sections: { notice_body: sec('notice_body', [opening, 'Pay within fifteen days.']) } as MatterBodyV1['sections'],
    })
    const paper = lines(build(m))
    expect(paper.at(-1)).toBe('________')
    const gate = gateOf(m)
    expect(gate.canExport).toBe(false)
    expect(gate.items.find((one) => one.id === 'details_missing')).toMatchObject({
      status: 'block', detail: expect.arrayContaining(['sender address']),
    })
  })
})

describe('a notice with an empty notice date', () => {
  it.each(['en', 'hi'] as const)('blocks the download while the head line prints a blank (%s)', (lang) => {
    const m = make({ draftLanguage: lang, dateValues: { cheque_date: '2026-10-01', return_memo_date: '2026-10-22', notice_date: '' } })
    expect(lines(build(m)).some((line) => /^(?:Dated|दिनांक):\s*_{2,}$/.test(line))).toBe(true)
    const gate = gateOf(m)
    expect(gate.canExport).toBe(false)
    expect(gate.items.find((one) => one.id === 'required_date_missing')).toMatchObject({
      status: 'block', detail: expect.arrayContaining([lang === 'hi' ? 'Date of the notice' : 'Date of the notice']),
    })
  })
})

describe('the date checks of a notice', () => {
  it('do not read a stored case date as text the notice prints', () => {
    const m = make()
    expect(notesOf(m).filter((one) => one.kind === 'date_two_forms')).toEqual([])
  })

  it('do not let a stored case date satisfy a date the notice does not hold', () => {
    const m = make({
      caseDetails: { advocateName: 'A. Counsel', advocateEnrolment: 'UP/12345/2020', counselFor: 'the sender',
        place: 'Lucknow', date: '2026-10-01' },
      sections: {
        notice_subject: sec('notice_subject', ['Payment of the cheque amount.']),
        notice_body: sec('notice_body', ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']),
      } as MatterBodyV1['sections'],
    })
    const gate = gateOf(m)
    expect(gate.items.find((one) => one.id === 'dates_not_printed')).toMatchObject({
      status: 'warn', detail: expect.arrayContaining(['Date on the cheque', "Date of the bank's return memo"]),
    })
  })
})

describe('party addresses on a notice', () => {
  it('notes no address for a proforma respondent the notice does not print', () => {
    const m = make({ parties: [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: '14 Mall Road' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { address: '22 Station Road' }),
      party('p1', 'proforma_respondent', 3, 'Ivo Cracknell'),
    ] })
    expect(notesOf(m).filter((one) => one.kind === 'party_address' && one.itemId === 'p1')).toEqual([])
  })
})
