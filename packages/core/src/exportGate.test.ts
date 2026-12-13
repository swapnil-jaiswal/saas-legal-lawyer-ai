import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { stripUnlisted } from './citations'
import type { AnnexureReport, ExportGateInput, ExportGateItemId } from './export'
import type { CourtTemplateV1, DefectCheck } from './courtFormat'
import type { Basis, ChronologyEntry, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const ORDER: ExportGateItemId[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures', 'details_missing',
  'sections_missing', 'format_unconfirmed', 'import_pending', 'registry_defects', 'template_invalid',
  'refs_missing', 'token_unknown']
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
    // The place, in the words the panel shows: never the paragraph id and never the matter text.
    expect(item(g, 'citations')?.detail).toEqual(['Grounds, paragraph 2'])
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

// ---- every text this document really prints ---------------------------------------------------------------
// Two citations assembled from parts, so no citation-shaped text is ever committed to this public repository.
const U = ['(2032)', '9', 'ZQX', '13'].join(' ')
// One citation cut by a line break inside one paragraph: the check joins the two lines, the draft keeps them.
const WRAPPED = ['(2033)', '5', 'SCC'].join(' ') + '\n' + '41'
const row = (id: string, event: string): ChronologyEntry =>
  ({ id, date: null, dateText: 'Zq 1 of Month, 2030', event, factIds: [], annexureId: null, quote: null, status: 'confirmed' })
const printedMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...matter(requiredSections()), ...over })
// The numbering rules of a real template: facts and grounds share one run, nothing else is numbered.
const numbered = { ...template, numbering: {
  facts: { group: 'body', style: 'arabic', prefix: '', suffix: '.' },
  grounds: { group: 'body', style: 'arabic', prefix: '', suffix: '.' },
} } as CourtTemplateV1

describe('exportGate: the texts the file prints', () => {
  it('blocks a citation in a list of dates row and names the row', () => {
    const g = exportGate(input({ matter: printedMatter({ chronology: [
      row('ch-1', 'The order was passed.'), row('ch-2', `The court doubted ${U}.`)] }) }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'citations')?.status).toBe('block')
    expect(item(g, 'citations')?.detail).toEqual(['List of dates, row 2'])
    expect(g.blockedBy).toEqual(['citations'])
  })

  it('blocks a citation in an annexure description and names the annexure', () => {
    const g = exportGate(input({ matter: printedMatter({ annexures: [
      { id: 'an-1', label: 'Made-up 1', description: 'A receipt.', date: null, attached: true, scanned: false },
      { id: 'an-2', label: 'Made-up 2', description: `The order in ${U}.`, date: null, attached: true, scanned: false }] }) }))
    expect(item(g, 'citations')?.status).toBe('block')
    expect(item(g, 'citations')?.detail).toEqual(['Annexure list, row 2'])
  })

  it('blocks a citation in a case detail and in a party field, and names each one', () => {
    const detail = exportGate(input({ matter: printedMatter({
      caseDetails: { ...DETAILS, counselFor: `Zq Invented Side, per ${U}` } }) }))
    expect(item(detail, 'citations')?.detail).toEqual(['Case details, counsel for'])
    const party = exportGate(input({ matter: printedMatter({ parties: [
      { ...SIDES[0]!, name: `Zorvan Quillfeather ${U}` }, SIDES[1]!] }) }))
    expect(item(party, 'citations')?.detail).toEqual(['Party register, row 1, name'])
  })

  it('blocks a citation in the earlier proceedings the advocate wrote out', () => {
    const g = exportGate(input({ matter: printedMatter({ earlierProceedingRefs: ['A made-up earlier matter'],
      interview: [{ key: 'earlier_proceedings', answer: `No petition on ${U} was filed.`, notApplicable: false,
        answeredAt: AT }] }) }))
    expect(item(g, 'citations')?.status).toBe('block')
    expect(item(g, 'citations')?.detail).toEqual(['Earlier proceedings, written answer'])
  })

  it('lets an earlier proceeding reference stand wherever it prints', () => {
    const g = exportGate(input({ matter: printedMatter({ earlierProceedingRefs: [U],
      chronology: [row('ch-1', `The earlier matter is ${U}.`)] }) }))
    expect(item(g, 'citations')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('leaves facts, the bare facts, the impugned order and the relief alone: they are not printed', () => {
    const g = exportGate(input({ matter: printedMatter({ bareFacts: `Bare facts on ${U}.`,
      reliefSought: `Relief on ${U}.`, impugnedOrder: { text: `Order on ${U}.`, date: null, authority: '', reference: '' },
      facts: [{ id: 'f-1', text: `A fact on ${U}.`, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
      questions: [{ id: 'q-1', origin: 'model', sectionId: null, text: `A question on ${U}.`, factKey: null,
        status: 'open', answer: null, createdAt: AT, answeredAt: null }] }) }))
    expect(item(g, 'citations')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('leaves a case number and a filing sentence alone', () => {
    const g = exportGate(input({ matter: printedMatter({
      caseDetails: { ...DETAILS, caseNumber: 'O.S. No. 123/2031' },
      chronology: [row('ch-1', 'The petitioner filed SLP No. 456 of 2031 before the Supreme Court.')] }) }))
    expect(item(g, 'citations')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('reads a citation cut by a line break inside one paragraph, and still leaves the draft alone', () => {
    const grounds = section('grounds', [para('g-1', null), { id: 'g-wrapped', text: `Relied on ${WRAPPED} here.`,
      factIds: [], basis: null }])
    const g = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'citations')?.status).toBe('block')
    expect(item(g, 'citations')?.detail).toEqual(['Grounds, paragraph 2'])
    // The joining is for the check only: stripUnlisted still never removes text across a line break.
    const kept = stripUnlisted(`Relied on ${WRAPPED} here.`, [], [])
    expect(kept.text).toBe(`Relied on ${WRAPPED} here.`)
    expect(kept.blocking).toBe(0)
  })

  it('reads the same break with spaces, a carriage return and a tab around it', () => {
    const spaced = ['(2035)', '7', 'ZQX'].join(' ') + ' \r\n\t' + '19'
    const grounds = section('grounds', [{ id: 'g-1', text: `Relied on ${spaced} here.`, factIds: [], basis: null }])
    const g = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'citations')?.status).toBe('block')
    expect(item(g, 'citations')?.detail).toEqual(['Grounds, paragraph 1'])
  })

  // ---- a reference that will print as a blank line is said before the download, and never blocks ------------------
  it('warns when a reference names a paragraph of the other document', () => {
    const stay = section('stay_application', [{ id: 's-1', text: 'As stated in {{para:g-1}} above.',
      factIds: [], basis: null }])
    const g = exportGate(input({ template: numbered, documentId: 'stay',
      matter: matter(requiredSections({ stay_application: stay })) }))
    expect(item(g, 'refs_missing')?.status).toBe('warn')
    expect(item(g, 'refs_missing')?.detail).toEqual(['Application for stay: 1 reference'])
    expect(g.canExport).toBe(true)
  })

  it('warns when a reference names a paragraph of a section the template does not number', () => {
    const grounds = section('grounds', [para('g-1', null), { id: 'g-ref',
      text: 'As stated in {{para:sy-1}} above.', factIds: [], basis: null }])
    const g = exportGate(input({ template: numbered, matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'refs_missing')?.status).toBe('warn')
    expect(item(g, 'refs_missing')?.detail).toEqual(['Grounds: 1 reference'])
    expect(g.canExport).toBe(true)
  })

  it('warns when a reference names a paragraph that is gone', () => {
    const grounds = section('grounds', [para('g-1', null), { id: 'g-ref',
      text: 'As stated in {{para:gone-9}} above.', factIds: [], basis: null }])
    const g = exportGate(input({ template: numbered, matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'refs_missing')?.detail).toEqual(['Grounds: 1 reference'])
  })

  it('counts the references of each section, and passes when every one resolves', () => {
    const grounds = section('grounds', [para('g-1', null), { id: 'g-ref',
      text: 'As stated in {{para:gone-1}} and {{para:gone-2}} above.', factIds: [], basis: null }])
    const g = exportGate(input({ template: numbered, matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'refs_missing')?.detail).toEqual(['Grounds: 2 references'])

    const sound = section('grounds', [para('g-1', null), { id: 'g-ref',
      text: 'As stated in {{para:f-1}} above.', factIds: [], basis: null }])
    const kept = exportGate(input({ template: numbered, matter: matter(requiredSections({ grounds: sound })) }))
    expect(item(kept, 'refs_missing')?.status).toBe('pass')
    expect(item(kept, 'refs_missing')?.detail).toEqual([])
  })

  // ---- a leftover party token that no party of the register explains blocks --------------------------------------
  it('blocks a party token the register cannot explain and says where it stands', () => {
    const token = ['[[PARTY_', '987', ']]'].join('')
    const grounds = section('grounds', [para('g-1', null), { id: 'g-token',
      text: `The name ${token} was never filled in.`, factIds: [], basis: null }])
    const g = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'token_unknown')?.status).toBe('block')
    expect(item(g, 'token_unknown')?.detail).toEqual(['Grounds, paragraph 2'])
    expect(g.blockedBy).toEqual(['token_unknown'])
  })

  it('blocks a leftover token in a list of dates row and passes one the register explains', () => {
    const token = ['[[PARTY_', '987', ']]'].join('')
    const broken = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', 'A date.'),
      row('ch-2', `The order names ${token}.`)] }) }))
    expect(item(broken, 'token_unknown')?.detail).toEqual(['List of dates, row 2'])

    const known = exportGate(input({ matter: printedMatter({ chronology: [
      row('ch-1', 'The petitioner [[PARTY_1]] filed, and the respondent [[PARTY_2]] replied.')] }) }))
    expect(item(known, 'token_unknown')?.status).toBe('pass')
    expect(known.canExport).toBe(true)
  })

  it('takes no name and no matter text into either new item', () => {
    const token = ['[[PARTY_', '987', ']]'].join('')
    const printed = exportGate(input({ template: numbered, matter: { ...matter(requiredSections({
      grounds: section('grounds', [{ id: 'g-1', text: `A name ${token} and {{para:gone-9}}.`, factIds: [], basis: null }]) })),
      caseDetails: { ...DETAILS, counselFor: `Zq Invented Side ${token}` } } }))
    const text = JSON.stringify(printed.items.filter((i) => i.id === 'token_unknown' || i.id === 'refs_missing'))
    expect(text).toContain('Case details, counsel for')
    for (const s of ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar', 'Zq Invented Side', 'PARTY_987', 'gone-9']) {
      expect(text).not.toContain(s)
    }
  })

  // ---- both directions: what is not printed stays free, and a near miss is still caught ----------------------
  it('leaves a citation in an alias or a description alone, and catches one in an annexure description', () => {
    const aliasOnly = exportGate(input({ matter: printedMatter({ parties: [
      { ...SIDES[0]!, aliases: [U], description: `Known as ${U}` }, SIDES[1]!] }) }))
    expect(item(aliasOnly, 'citations')?.status).toBe('pass')
    const description = exportGate(input({ matter: printedMatter({ annexures: [
      { id: 'an-1', label: 'Made-up 1', description: `The order in ${U}.`, date: null, attached: true, scanned: false }] }) }))
    expect(item(description, 'citations')?.detail).toEqual(['Annexure list, row 1'])
  })

  it('leaves the list of dates and the annexures alone in the stay application, which prints neither', () => {
    const g = exportGate(input({ documentId: 'stay', matter: printedMatter({
      chronology: [row('ch-1', `The court doubted ${U}.`)],
      annexures: [{ id: 'an-1', label: 'Made-up 1', description: `The order in ${U}.`, date: null, attached: true, scanned: false }] }) }))
    expect(item(g, 'citations')?.status).toBe('pass')
  })

  it('does not let one earlier proceeding entry excuse another citation beside it', () => {
    const g = exportGate(input({ matter: printedMatter({ earlierProceedingRefs: [U],
      chronology: [row('ch-1', `The earlier matter is ${U}, and the court doubted ${['(2034)', '6', 'ZQX', '2'].join(' ')}.`)] }) }))
    expect(item(g, 'citations')?.status).toBe('block')
    expect(item(g, 'citations')?.detail).toEqual(['List of dates, row 1'])
  })

  it('leaves a confirmed marker alone and blocks the plain citation printed beside it', () => {
    const marker = `{{cite:a-1#ps-1}}`
    const grounds = section('grounds', [{ id: 'g-1', text: `The marker ${marker} stands, the plain one ${U} does not.`,
      factIds: [], basis: null }])
    const g = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'citations')?.detail).toEqual(['Grounds, paragraph 1'])
  })

  it('counts no reference in a paragraph the file does not print', () => {
    const grounds = section('grounds', [para('g-1', null), { id: 'g-blank', text: '   ', factIds: [], basis: null },
      { id: 'g-ref', text: '', factIds: [], basis: null }])
    const g = exportGate(input({ template: numbered, matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'refs_missing')?.status).toBe('pass')
  })

  it('warns for a reference in an annexure description, which the index prints', () => {
    const g = exportGate(input({ template: numbered, matter: printedMatter({ annexures: [
      { id: 'an-1', label: 'Made-up 1', description: 'As in {{para:gone-4}}.', date: null, attached: true, scanned: false }] }) }))
    expect(item(g, 'refs_missing')?.detail).toEqual(['Annexure list: 1 reference'])
  })

  it('blocks a bare token without brackets and leaves a pair of brackets that is no token alone', () => {
    const bare = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', 'The name PARTY_9 was left bare.')] }) }))
    expect(item(bare, 'token_unknown')?.status).toBe('block')
    const other = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', 'See [[the note]] and {{the marker}}.')] }) }))
    expect(item(other, 'token_unknown')?.status).toBe('pass')
    expect(other.canExport).toBe(true)
  })

  it('blocks a token in a case detail and in a paragraph of the other document', () => {
    const token = ['[[PARTY_', '987', ']]'].join('')
    const detail = exportGate(input({ matter: printedMatter({ caseDetails: { ...DETAILS, advocateName: token } }) }))
    expect(item(detail, 'token_unknown')?.detail).toEqual(['Case details, advocate name'])
    const other = exportGate(input({ documentId: 'stay', matter: printedMatter({ chronology: [row('ch-1', token)] }) }))
    expect(item(other, 'token_unknown')?.status).toBe('pass')
  })
})
