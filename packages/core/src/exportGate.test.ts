import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import type { AnnexureReport, ExportGateInput, ExportGateItemId } from './export'
import type { CourtTemplateV1, DefectCheck } from './courtFormat'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const ORDER: ExportGateItemId[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures', 'details_missing',
  'sections_missing', 'format_unconfirmed', 'import_pending', 'registry_defects', 'template_invalid']
const AT = '2099-01-01T00:00:00Z'
// A made-up template: the gate only needs a valid one, never its values.
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1

const para = (id: string, basis: Basis | null): Paragraph =>
  ({ id, text: `Zorvan Quillfeather says ${id} for Mirel Tandakar.`, factIds: [], basis })
const section = (sectionId: SectionId, paragraphs: Paragraph[], older: Paragraph[] = []): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 2, staleBecause: null, revisions: [
    { rev: 1, createdAt: AT, paragraphs: older, instruction: null, model: null, promptVersion: null },
    { rev: 2, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const DETAILS = { court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq No. 42',
  advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Invented Side',
  deponent: 'Zorvan Quillfeather', place: 'Zq Invented Town', date: 'Zq 1 of Month, 2030' }
const SIDES: MatterBodyV1['parties'] = [
  { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
]
// A matter whose case details are filled in and whose two sides are there: everything the gate checks can pass.
const matter = (sections: MatterBodyV1['sections'] = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Zorvan Quillfeather bare facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [...SIDES], facts: [], chronology: [], annexures: [],
  interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { ...DETAILS },
})
const completeReport: AnnexureReport = { items: [{ annexureId: 'an-1', label: 'Made-up 1', status: 'attached', referencedIn: [], query: null }], complete: true }
const gapReport: AnnexureReport = { items: [{ annexureId: 'an-2', label: 'Made-up 2', status: 'not_attached',
  referencedIn: [{ sectionId: 'facts', paragraphId: 'f-1' }], query: 'Please attach the order dated in paragraph 1.' }], complete: false }
const defect: DefectCheck = { id: 'defect-1', question: 'Is the made-up page signed?', lookAt: 'Last page', severity: 'fix' }

const input = (over: Partial<ExportGateInput> = {}): ExportGateInput => ({
  matter: matter(requiredSections()),
  template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: completeReport,
  importPending: false, defects: [], ...over,
})
// Every section the petition needs, so that a matter called clean here has nothing left to say before a download.
const requiredSections = (over: MatterBodyV1['sections'] = {}): MatterBodyV1['sections'] => ({
  synopsis: section('synopsis', [para('sy-1', null)]),
  facts: section('facts', [para('f-1', null)]),
  grounds: section('grounds', [para('g-1', null)]),
  prayer: section('prayer', [para('pr-1', null)]),
  affidavit: section('affidavit', [para('a-1', 'personal_knowledge')]),
  ...over,
})
const item = (g: ReturnType<typeof exportGate>, id: ExportGateItemId) => g.items.find((i) => i.id === id)

describe('exportGate', () => {
  it('a clean matter can be exported and every item passes', () => {
    const g = exportGate(input())
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).toEqual([])
    expect([...g.items.map((i) => i.id)].sort()).toEqual([...ORDER].sort())
    for (const i of g.items) expect(i.status).toBe('pass')
  })

  it('citationGate allowed false blocks', () => {
    const g = exportGate(input({ citationGate: { allowed: false, blocking: [{ key: ['p-1', 'auth-1#ps-1', '0'].join(':'), reason: 'missing' }], unlisted: 0 } }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'citations')?.status).toBe('block')
    expect(g.blockedBy).toEqual(['citations'])
  })

  for (const sid of ['affidavit', 'verification', 'stay_affidavit'] as const) {
    it(`a ${sid} paragraph without basis blocks and names the paragraph id`, () => {
      const g = exportGate(input({ matter: matter({ [sid]: section(sid, [para('ok-1', 'records'), para('sworn-9', null)]) }) }))
      expect(g.canExport).toBe(false)
      expect(item(g, 'sworn_basis')?.status).toBe('block')
      expect(item(g, 'sworn_basis')?.detail).toContain('sworn-9')
      expect(item(g, 'sworn_basis')?.detail).not.toContain('ok-1')
      expect(g.blockedBy).toEqual(['sworn_basis'])
    })
  }

  it('paragraphs outside sworn sections and older revisions do not need a basis', () => {
    const g = exportGate(input({ matter: matter({
      facts: section('facts', [para('f-1', null)]), grounds: section('grounds', [para('g-1', null)]),
      affidavit: section('affidavit', [para('a-2', 'legal_advice')], [para('a-old', null)]) }) }))
    expect(item(g, 'sworn_basis')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('a pending import blocks', () => {
    const g = exportGate(input({ importPending: true }))
    expect(item(g, 'import_pending')?.status).toBe('block')
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toEqual(['import_pending'])
  })

  it('a null template is template_invalid and blocks', () => {
    const g = exportGate(input({ template: null }))
    expect(item(g, 'template_invalid')?.status).toBe('block')
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toEqual(['template_invalid'])
  })

  it('annexure gaps, unconfirmed format and defect checks only warn', () => {
    const g = exportGate(input({ annexures: gapReport, unconfirmed: ['margins.topMm', 'paper'], defects: [defect] }))
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).toEqual([])
    expect(item(g, 'annexures')?.status).toBe('warn')
    expect(item(g, 'format_unconfirmed')?.status).toBe('warn')
    expect(item(g, 'format_unconfirmed')?.detail).toEqual(expect.arrayContaining(['margins.topMm', 'paper']))
    expect(item(g, 'registry_defects')?.status).toBe('warn')
    expect(item(g, 'registry_defects')?.detail).toContain('defect-1')
  })

  it('blockedBy lists every block in ExportGateItemId order', () => {
    const g = exportGate(input({ template: null, importPending: true,
      citationGate: { allowed: false, blocking: [], unlisted: 2 },
      matter: matter({ verification: section('verification', [para('v-1', null)]) }), annexures: gapReport }))
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toEqual(['citations', 'sworn_basis', 'import_pending', 'template_invalid'])
  })

  it('detail holds ids or paths only, never matter text or names', () => {
    const g = exportGate(input({ annexures: gapReport, defects: [defect], unconfirmed: ['body.fontSizePt'],
      matter: matter({ affidavit: section('affidavit', [para('a-1', null)]) }) }))
    const all = JSON.stringify(g)
    for (const s of ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar', 'Please attach', 'made-up page']) expect(all).not.toContain(s)
  })

  // The case details a court file prints: named before the download, advised only, and never in the way.
  it('names every empty case detail and never blocks', () => {
    const g = exportGate(input({ matter: { ...matter(), caseDetails: {} } }))
    expect(item(g, 'details_missing')?.status).toBe('warn')
    expect(item(g, 'details_missing')?.detail).toEqual(['court', 'bench', 'case number', 'advocate name',
      'advocate enrolment', 'counsel for', 'deponent', 'place', 'date'])
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).toEqual([])
  })

  it('names only the details still empty', () => {
    const g = exportGate(input({ matter: { ...matter(),
      caseDetails: { court: DETAILS.court, date: '  ', advocateName: DETAILS.advocateName } } }))
    expect(item(g, 'details_missing')?.detail).toEqual(['bench', 'case number', 'advocate enrolment', 'counsel for',
      'deponent', 'place', 'date'])
  })

  it('warns for a missing petitioner or respondent and counts the roles the title does not print', () => {
    const both = exportGate(input({ matter: { ...matter(), parties: [
      { id: 'x-1', role: 'other_person', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'x-2', role: 'deponent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      { id: 'x-3', role: 'other_person', order: 3, name: 'An Invented Third Person', aliases: [], description: '' },
    ] } }))
    expect(item(both, 'details_missing')?.status).toBe('warn')
    const detail = item(both, 'details_missing')?.detail ?? []
    expect(detail).toContain('petitioner')
    expect(detail).toContain('respondent')
    expect(detail).toContain('3 parties whose role is not printed')
    // The count is a number: no party name is in the detail, and the person reading the panel is told no name.
    const all = JSON.stringify(both)
    for (const name of ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar', 'Invented Third']) expect(all).not.toContain(name)

    const oneGone = exportGate(input({ matter: { ...matter(), parties: [SIDES[0]!] } }))
    expect(item(oneGone, 'details_missing')?.detail).toContain('respondent')
    expect(item(oneGone, 'details_missing')?.detail).not.toContain('petitioner')
  })

  it('counts one unprinted role in the singular', () => {
    const g = exportGate(input({ matter: { ...matter(), parties: [...SIDES,
      { id: 'x-1', role: 'other_person', order: 3, name: 'Zorvan Quillfeather', aliases: [], description: '' }] } }))
    expect(item(g, 'details_missing')?.detail).toContain('1 party whose role is not printed')
    expect(item(g, 'details_missing')?.status).toBe('warn')
  })

  it('passes details_missing when every detail and both sides are there', () => {
    const g = exportGate(input())
    expect(item(g, 'details_missing')?.status).toBe('pass')
    expect(item(g, 'details_missing')?.detail).toEqual([])
  })

  // ---- the revision in force: one rule for the screen, the checks and the file --------------------------------
  it('blocks revision_missing when the pointer names no stored revision', () => {
    const broken = { ...section('affidavit', [para('a-1', 'records')], [para('a-old', null)]), currentRev: 7 }
    const g = exportGate(input({ matter: matter(requiredSections({ affidavit: broken })) }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'revision_missing')?.status).toBe('block')
    expect(item(g, 'revision_missing')?.detail).toEqual(['affidavit'])
    expect(g.blockedBy).toEqual(['revision_missing'])
    // The older revision is not the revision in force: it is never judged as if it were going into the file.
    expect(item(g, 'sworn_basis')?.status).toBe('pass')
  })

  it('does not call a draft with no revision at all a missing revision', () => {
    const empty = { sectionId: 'affidavit' as const, status: 'drafted' as const, currentRev: 0, staleBecause: null, revisions: [] }
    const g = exportGate(input({ matter: matter(requiredSections({ affidavit: empty })) }))
    expect(item(g, 'revision_missing')?.status).toBe('pass')
    expect(item(g, 'sections_missing')?.detail).toContain('affidavit')
    expect(g.canExport).toBe(true)
  })

  // ---- what is missing is said before the download, and never blocks -----------------------------------------
  it('warns sections_missing for every required section without text and never blocks', () => {
    const g = exportGate(input({ matter: matter({ facts: section('facts', [para('f-1', null)]) }) }))
    expect(item(g, 'sections_missing')?.status).toBe('warn')
    expect(item(g, 'sections_missing')?.detail).toEqual(['synopsis', 'grounds', 'prayer', 'affidavit'])
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).toEqual([])
  })

  it('names the sections of the document kind being exported, petition by default', () => {
    const petition = exportGate(input({ matter: matter({}) }))
    expect(item(petition, 'sections_missing')?.detail).toEqual(['synopsis', 'facts', 'grounds', 'prayer', 'affidavit'])
    const stay = exportGate(input({ matter: matter({}), documentId: 'stay' }))
    expect(item(stay, 'sections_missing')?.detail).toEqual(['stay_application', 'stay_affidavit'])
    const stayText = exportGate(input({ matter: matter({ stay_application: section('stay_application', [para('s-1', null)]) }),
      documentId: 'stay' }))
    expect(item(stayText, 'sections_missing')?.detail).toEqual(['stay_affidavit'])
  })

  it('counts a section whose only paragraph is blank as having no text', () => {
    const g = exportGate(input({ matter: matter(requiredSections({
      prayer: section('prayer', [{ id: 'pr-blank', text: '   ', factIds: [], basis: null }]) })) }))
    expect(item(g, 'sections_missing')?.detail).toEqual(['prayer'])
  })

  // ---- an unlisted citation in the text being exported blocks, without another screen -------------------------
  const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ')
  it('blocks an unlisted citation in a paragraph in force, whatever the citation screen last said', () => {
    const grounds = section('grounds', [para('g-1', null), { id: 'g-plain', text: `Relied on ${CITE} here.`,
      factIds: [], basis: null }])
    const g = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'citations')?.status).toBe('block')
    expect(item(g, 'citations')?.detail).toEqual(['g-plain'])
    expect(g.blockedBy).toEqual(['citations'])
  })

  it('lets a citation stand when the matter lists it as an earlier proceeding', () => {
    const grounds = section('grounds', [para('g-1', null), { id: 'g-plain', text: `Relied on ${CITE} here.`,
      factIds: [], basis: null }])
    const g = exportGate(input({ matter: { ...matter(requiredSections({ grounds })), earlierProceedingRefs: [CITE] } }))
    expect(item(g, 'citations')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('reads only paragraphs in force, and only those of the document being exported', () => {
    const grounds = section('grounds', [para('g-1', null)], [{ id: 'g-old', text: `Older ${CITE}.`,
      factIds: [], basis: null }])
    const older = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
    expect(item(older, 'citations')?.status).toBe('pass')
    const otherDocument = exportGate(input({ matter: matter(requiredSections({
      stay_application: section('stay_application', [{ id: 's-plain', text: `Stay ground on ${CITE}.`,
        factIds: [], basis: null }]) })) }))
    expect(item(otherDocument, 'citations')?.status).toBe('pass')
  })
})
