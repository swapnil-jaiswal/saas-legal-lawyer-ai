import { withChequeDemandConfirmed } from './chequeSum'
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { ALL_DEFINITIONS } from './doctypes'
import { sectionAsksBasis } from './buildDocument'
import { printedTexts } from './printedTexts'
import { messageFor } from './messages'
import { stripUnlisted } from './citations'
import type { AnnexureReport, ExportGateInput, ExportGateItemId } from './export'
import type { CourtTemplateV1, DefectCheck, IndexColumnKey } from './courtFormat'
import type { Basis, ChronologyEntry, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const ORDER: ExportGateItemId[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures', 'impugned_order_missing', 'appeal_particulars', 'details_missing',
  'filed_under_missing', 'required_answer_missing', 'required_date_missing', 'earlier_petition', 'party_role_missing', 'party_side_missing',
  'sections_missing', 'verification_missing', 'verification_numbers', 'dates_unconfirmed', 'dates_not_printed', 'format_unconfirmed', 'import_pending',
  'registry_defects', 'doctype_unknown', 'template_invalid', 'refs_missing', 'token_unknown', 'placeholder_left']
const AT = '2099-01-01T00:00:00Z'
// A made-up template: the gate only needs a valid one, never its values.
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3,
  numbering: { facts: { group: 'facts', style: 'arabic' }, grounds: { group: 'grounds', style: 'arabic' },
    prayer: { group: 'prayer', style: 'arabic' } } } as unknown as CourtTemplateV1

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
  { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented Address One',
    age: '40', parentage: 'son of Invented Father', aliases: [], description: '' },
  { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', address: 'Invented Address Two',
    aliases: [], description: '' },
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
  facts: section('facts', [para('f-1', 'records')]),
  grounds: section('grounds', [para('g-1', null)]),
  prayer: section('prayer', [para('pr-1', null)]),
  affidavit: section('affidavit', [para('a-1', 'personal_knowledge')]),
  verification: section('verification', [para('v-1', 'personal_knowledge')]),
  ...over,
})
const item = (g: ReturnType<typeof exportGate>, id: ExportGateItemId) => g.items.find((i) => i.id === id)

describe('exportGate', () => {
  it('a clean matter can be exported and every item passes', () => {
    const g = exportGate(input({ matter: { ...matter(requiredSections()), paperLayout: 2 } }))
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).toEqual([])
    expect([...g.items.map((i) => i.id)].sort()).toEqual([...ORDER].sort())
    for (const i of g.items) expect(i.status).toBe('pass')
  })

  it('reports the section 138 amount check only for that notice', () => {
    expect(exportGate(input()).items.map((i) => i.id)).not.toContain('cheque_demand_amount')
    expect(exportGate(input({ documentId: 'notice_ni_138' })).items.map((i) => i.id))
      .toContain('cheque_demand_amount')
  })

  it('citationGate allowed false blocks', () => {
    const g = exportGate(input({ citationGate: { allowed: false, blocking: [{ key: ['p-1', 'auth-1#ps-1', '0'].join(':'), reason: 'missing' }], unlisted: 0 } }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'citations')?.status).toBe('block')
    expect(g.blockedBy).toEqual(['citations'])
  })

  for (const [documentId, sid, title] of [
    ['petition', 'affidavit', 'Affidavit'],
    ['petition', 'verification', 'Verification'],
    ['stay', 'stay_affidavit', 'Affidavit in support of the stay application'],
  ] as const) {
    it(`a ${sid} paragraph without basis blocks and names the section, never the paragraph id`, () => {
      const g = exportGate(input({ documentId, matter: matter({ [sid]: section(sid, [para('ok-1', 'records'), para('sworn-9', null)]) }) }))
      expect(g.canExport).toBe(false)
      expect(item(g, 'sworn_basis')?.status).toBe('block')
      expect(item(g, 'sworn_basis')?.detail).toEqual([title])
      expect(item(g, 'sworn_basis')?.detail).not.toContain('sworn-9')
      expect(g.blockedBy).toEqual(sid === 'verification' ? ['sworn_basis'] : ['sworn_basis', 'verification_missing'])
    })
  }

  it('the grounds and the prayer need no basis: they are argument, not fact', () => {
    const g = exportGate(input({ matter: matter({
      facts: section('facts', [para('f-1', 'records')]), grounds: section('grounds', [para('g-1', null)]),
      prayer: section('prayer', [para('pr-1', null)]),
      affidavit: section('affidavit', [para('a-2', 'legal_advice')], [para('a-old', null)]),
      verification: section('verification', [para('v-1', 'personal_knowledge')]) }) }))
    expect(item(g, 'sworn_basis')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('blocks when the printed verification reads a facts paragraph with no basis in force', () => {
    const g = exportGate(input({ matter: matter(requiredSections({
      facts: section('facts', [para('f-1', null)], [para('f-old', 'records')]),
      verification: section('verification', [para('v-1', 'personal_knowledge')]),
    })) }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'sworn_basis')?.status).toBe('block')
    expect(item(g, 'sworn_basis')?.detail).toEqual(['Facts'])
    expect(g.blockedBy).toEqual(['sworn_basis'])
  })

  it('passes when the facts paragraph in force has a basis, even if an older one does not', () => {
    const g = exportGate(input({ matter: matter(requiredSections({
      facts: section('facts', [para('f-1', 'records')], [para('f-old', null)]),
      verification: section('verification', [para('v-1', 'personal_knowledge')]),
    })) }))
    expect(item(g, 'sworn_basis')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('blocks a petition that prints its affidavit without a verification when a Facts paragraph has no basis', () => {
    const g = exportGate(input({ matter: matter(requiredSections({
      facts: section('facts', [para('f-1', null)]), verification: undefined,
    })) }))
    expect(item(g, 'sworn_basis')?.status).toBe('block')
    expect(item(g, 'sworn_basis')?.detail).toEqual(['Facts'])
    expect(g.canExport).toBe(false)
  })

  it('lets a petition with no sworn text print, and a blank paragraph asks for no basis', () => {
    const blank = section('facts', [{ id: 'f-blank', text: '   ', factIds: [], basis: null }])
    const noAffidavit = exportGate(input({ matter: matter(requiredSections({ facts: blank, affidavit: undefined })) }))
    expect(item(noAffidavit, 'sworn_basis')?.status).toBe('pass')
    expect(noAffidavit.canExport).toBe(true)
    const withAffidavit = exportGate(input({ matter: matter(requiredSections({
      facts: section('facts', [para('f-1', 'records'), { id: 'f-blank', text: '  ', factIds: [], basis: null }]),
      verification: section('verification', [{ id: 'v-1', text: 'I verify.', factIds: [], basis: 'records' },
        { id: 'v-blank', text: '   ', factIds: [], basis: null }]),
    })) }))
    expect(item(withAffidavit, 'sworn_basis')?.status).toBe('pass')
    expect(withAffidavit.canExport).toBe(true)
  })

  it('blocks a stay application whose stay_application paragraph has no basis, and its card asks for one', () => {
    const stay = (basis: 'records' | null) => exportGate(input({ documentId: 'stay', matter: matter({
      stay_application: section('stay_application', [para('s-1', basis)]),
      stay_affidavit: section('stay_affidavit', [para('sa-1', 'records')]),
    }) }))
    expect(item(stay(null), 'sworn_basis')?.detail).toEqual(['Application for stay'])
    expect(item(stay(null), 'sworn_basis')?.status).toBe('block')
    expect(sectionAsksBasis('stay', 'stay_application')).toBe(true)
    expect(item(stay('records'), 'sworn_basis')?.status).toBe('pass')
    const own = exportGate(input({ documentId: 'stay', matter: matter({
      stay_application: section('stay_application', [para('s-1', 'records')]),
      stay_affidavit: section('stay_affidavit', [para('sa-1', null)]),
    }) }))
    expect(item(own, 'sworn_basis')?.detail).toEqual(['Affidavit in support of the stay application'])
  })

  it('never names a section the advocate has no place to put right, for any document type', () => {
    for (const definition of ALL_DEFINITIONS) {
      const filled = Object.fromEntries(definition.sections.map((one) => [one.key, section(one.key, [para(`p-${one.key}`, null)])]))
      const detail = item(exportGate(input({ documentId: definition.id, matter: matter(filled) })), 'sworn_basis')?.detail ?? []
      const hasSworn = definition.sections.some((one) => one.source === 'model' && one.sworn)
      if (!hasSworn) { expect(detail, definition.id).toEqual([]); continue }
      expect(detail.length, definition.id).toBeGreaterThan(0)
      for (const named of detail) {
        const key = definition.sections.find((one) => one.title === named)?.key
        expect(key, `${definition.id}: ${named}`).toBeDefined()
        if (key !== undefined) expect([definition.id, key, sectionAsksBasis(definition.id, key)]).toEqual([definition.id, key, true])
      }
    }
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

  it('a type this build does not know has an item of its own, and the template is left alone', () => {
    const g = exportGate(input({ documentId: 'frobnicate_filing' }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'doctype_unknown')?.status).toBe('block')
    expect(item(g, 'doctype_unknown')?.detail).toEqual(['frobnicate_filing'])
    // No template is at fault: choosing another one cannot help, so that item is not raised.
    expect(item(g, 'template_invalid')?.status).toBe('pass')
    expect(g.blockedBy).toEqual(['doctype_unknown'])
    // The message says what to do about an old app, not what to do about a template.
    expect(messageFor('doctype_unknown'))
      .toBe('This app version does not know this document type. Update the app, then open the draft again.')
    expect(messageFor('doctype_unknown')).not.toBe(messageFor('template_invalid'))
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

  it('passes the earlier petition item when an interview answer is written and no choice was made', () => {
    const g = exportGate(input({ matter: { ...matter(requiredSections()), paperLayout: 2, interview: [{ key: 'earlier_proceedings',
      answer: 'The order has not been challenged in any earlier proceeding.', notApplicable: false, answeredAt: AT }] } }))
    const earlier = g.items.find((one) => (one.id as string) === 'earlier_petition')
    expect(earlier?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('warns (no stop) with a question when a plain no is typed and no choice is stored', () => {
    const g = exportGate(input({ matter: { ...matter(requiredSections()), paperLayout: 2, interview: [{ key: 'earlier_proceedings',
      answer: 'No', notApplicable: false, answeredAt: AT }] } }))
    const earlier = g.items.find((one) => (one.id as string) === 'earlier_petition')
    expect(earlier?.status).toBe('warn')
    expect(earlier?.detail).toEqual(['question'])
    expect(g.canExport).toBe(true)
  })

  it('stops when none_filed is stored against a recorded earlier case, and passes once the case is removed', () => {
    const stopped = exportGate(input({ matter: { ...matter(requiredSections()), paperLayout: 2,
      caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Invented case one'] } }))
    const earlier = stopped.items.find((one) => (one.id as string) === 'earlier_petition')
    expect(earlier?.status).toBe('block')
    expect(earlier?.detail).toEqual(['conflict_none_record'])
    expect(stopped.canExport).toBe(false)
    const released = exportGate(input({ matter: { ...matter(requiredSections()), paperLayout: 2,
      caseDetails: { earlierPetition: 'none_filed' } } }))
    const again = released.items.find((one) => (one.id as string) === 'earlier_petition')
    expect(again?.status).toBe('pass')
    expect(released.blockedBy).not.toContain('earlier_petition')
  })

  it('stops when none_filed is stored against a written answer that names an earlier petition', () => {
    const g = exportGate(input({ matter: { ...matter(requiredSections()), paperLayout: 2,
      caseDetails: { earlierPetition: 'none_filed' },
      interview: [{ key: 'earlier_proceedings', answer: 'Invented W.P. No. 12 of 2020 was dismissed', notApplicable: false, answeredAt: AT }] } }))
    const earlier = g.items.find((one) => (one.id as string) === 'earlier_petition')
    expect(earlier?.status).toBe('block')
    expect(earlier?.detail).toEqual(['conflict_none'])
    expect(g.canExport).toBe(false)
  })

  it.each(['No', 'None', 'नहीं'])('stops when filed is stored and the Brief answer is %s, with or without a recorded case', (typed) => {
    const filed = { ...matter(requiredSections()), paperLayout: 2, caseDetails: { earlierPetition: 'filed' as const },
      interview: [{ key: 'earlier_proceedings' as const, answer: typed, notApplicable: false, answeredAt: AT }] }
    const of = (m: MatterBodyV1) => exportGate(input({ matter: m })).items.find((one) => (one.id as string) === 'earlier_petition')
    expect(of(filed)).toMatchObject({ status: 'block', detail: ['conflict_filed_no'] })
    // Recording the case alone leaves the typed no standing against it: the no would vanish without a word.
    const recorded = { ...filed, earlierProceedingRefs: ['Invented case one'] }
    expect(of(recorded)).toMatchObject({ status: 'block', detail: ['conflict_filed_no'] })
    // Either correction releases it: the answer is cleared or names the case, or the choice becomes none filed.
    expect(of({ ...recorded, interview: [] })?.status).toBe('pass')
    expect(of({ ...recorded, interview: [{ ...filed.interview[0]!, answer: 'Invented case one was dismissed' }] })?.status).toBe('pass')
    expect(of({ ...filed, caseDetails: { earlierPetition: 'none_filed' } })?.status).toBe('pass')
    // An old draft keeps the list of checks it had.
    const { paperLayout: _layout, ...old } = filed
    expect(of(old)).toBeUndefined()
  })

  it('names the Brief answer first when none_filed disagrees with both the answer and a recorded earlier case', () => {
    const g = exportGate(input({ matter: { ...matter(requiredSections()), paperLayout: 2,
      caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Invented case one'],
      interview: [{ key: 'earlier_proceedings', answer: 'Invented W.P. No. 12 of 2020 was dismissed', notApplicable: false, answeredAt: AT }] } }))
    const earlier = g.items.find((one) => (one.id as string) === 'earlier_petition')
    expect(earlier?.status).toBe('block')
    expect(earlier?.detail).toEqual(['conflict_none'])
  })

  it('names the recorded earlier case when none_filed disagrees with the case details alone', () => {
    const g = exportGate(input({ matter: { ...matter(requiredSections()), paperLayout: 2,
      caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Invented case one'] } }))
    const earlier = g.items.find((one) => (one.id as string) === 'earlier_petition')
    expect(earlier?.status).toBe('block')
    expect(earlier?.detail).toEqual(['conflict_none_record'])
  })

  it('warns about an unanswered earlier petition choice when an earlier case is recorded', () => {
    const g = exportGate(input({ matter: { ...matter(requiredSections()), paperLayout: 2, earlierProceedingRefs: ['Invented case one'] } }))
    const earlier = g.items.find((one) => (one.id as string) === 'earlier_petition')
    expect(earlier?.status).toBe('warn')
    expect(earlier?.detail).toEqual(['unset'])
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

  // An old draft keeps the build it was written in: every blank is named and none stops the file.
  it('names every empty case detail of an old draft and blocks nothing', () => {
    const g = exportGate(input({ matter: { ...matter(), caseDetails: {} } }))
    expect(item(g, 'details_missing')?.status).toBe('warn')
    expect(item(g, 'details_missing')?.detail).toEqual(['court', 'bench', 'case number', 'advocate name',
      'advocate enrolment', 'counsel for', 'deponent', 'place', 'date'])
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).toEqual([])
  })

  // A new draft's cause-title heading stops the file when it would print a blank court or bench line; the other
  // blanks are advised only.
  it('names every empty case detail and blocks a blank court heading on a new draft', () => {
    const g = exportGate(input({ matter: { ...matter(), paperLayout: 2, caseDetails: {} } }))
    expect(item(g, 'details_missing')?.status).toBe('block')
    expect(item(g, 'details_missing')?.detail).toEqual(['court', 'bench', 'case number', 'advocate name',
      'advocate enrolment', 'counsel for', 'deponent', 'place', 'date'])
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toEqual(['details_missing', 'sections_missing'])
  })

  // A detail that holds nothing but a mark which prints nothing is a blank line on the page, so it is named too.
  it('names a detail whose only characters print nothing', () => {
    const g = exportGate(input({ matter: { ...matter(), caseDetails: { ...DETAILS, place: '\u200B\u2060', bench: ' ' } } }))
    expect(item(g, 'details_missing')?.detail).toEqual(['bench', 'place'])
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
    // The count is a number: no party name is in the case-details detail, and the person reading the panel is told no name.
    const all = JSON.stringify(item(both, 'details_missing'))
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
    const g = exportGate(input({ matter: printedMatter({ caseDetails: { ...DETAILS, earlierPetition: 'filed' }, 
      earlierProceedingRefs: ['A made-up earlier matter'],
      interview: [{ key: 'earlier_proceedings', answer: `No petition on ${U} was filed.`, notApplicable: false,
        answeredAt: AT }] }) }))
    expect(item(g, 'citations')?.status).toBe('block')
    expect(item(g, 'citations')?.detail).toEqual(['Earlier proceedings, written answer'])
  })

  it('reads the written answer on an earlier petition exactly when the file prints it', () => {
    const answered = (earlierPetition: 'filed' | 'none_filed' | undefined, refs: string[], paperLayout?: 2): ReturnType<typeof exportGate> =>
      exportGate(input({ matter: printedMatter({ earlierProceedingRefs: refs, ...(paperLayout === undefined ? {} : { paperLayout }),
        caseDetails: { ...DETAILS, ...(earlierPetition === undefined ? {} : { earlierPetition }) },
        interview: [{ key: 'earlier_proceedings', answer: `The earlier petition ${U} was withdrawn.`, notApplicable: false,
          answeredAt: AT }] }) }))
    // Printed with no case listed beside it, and printed with one.
    for (const refs of [[], ['A made-up earlier matter']]) {
      expect(item(answered('filed', refs), 'citations')?.detail, String(refs.length)).toEqual(['Earlier proceedings, written answer'])
    }
    // A new draft: with no choice the advocate's answer still prints; none_filed with a sentence answer is a
    // conflict and prints neither line, so nothing is read.
    expect(item(answered(undefined, [], 2), 'citations')?.detail).toEqual(['Earlier proceedings, written answer'])
    expect(item(answered('none_filed', [], 2), 'citations')?.detail).toEqual([])
    // An old draft: no choice, or a choice the record contradicts, prints nothing, so nothing is read.
    for (const choice of [undefined, 'none_filed'] as const) {
      expect(item(answered(choice, []), 'citations')?.detail, String(choice)).toEqual([])
    }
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

  // ---- a reference that will print as a blank line is said before the download; a broken one blocks under refs_missing ----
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

  it('blocks when a reference names a paragraph that is gone', () => {
    const grounds = section('grounds', [para('g-1', null), { id: 'g-ref',
      text: 'As stated in {{para:gone-9}} above.', factIds: [], basis: null }])
    const g = exportGate(input({ template: numbered, matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'refs_missing')?.status).toBe('block')
    expect(item(g, 'refs_missing')?.detail).toEqual(['Grounds: 1 reference'])
    expect(g.canExport).toBe(false)
  })

  it('blocks when a reference names a paragraph that holds no visible text', () => {
    const facts = section('facts', [para('f-1', 'records'),
      { id: 'blank-1', text: '\u00A0', factIds: [], basis: 'records' }])
    const grounds = section('grounds', [para('g-1', null), { id: 'g-ref',
      text: 'As stated in {{para:blank-1}} above.', factIds: [], basis: null }])
    const g = exportGate(input({ template: numbered, matter: matter(requiredSections({ facts, grounds })) }))
    expect(item(g, 'refs_missing')?.status).toBe('block')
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

  // Changed in this round: this test used to say a token the register holds passes, and the file then printed
  // "PARTY_1" where the name belonged. Nothing in the export puts a name back, so the register's knowledge is no help
  // and the token blocks like any other.
  it('blocks a leftover token in a list of dates row, and one the register explains just as firmly', () => {
    const token = ['[[PARTY_', '987', ']]'].join('')
    const broken = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', 'A date.'),
      row('ch-2', `The order names ${token}.`)] }) }))
    expect(item(broken, 'token_unknown')?.detail).toEqual(['List of dates, row 2'])

    const known = exportGate(input({ matter: printedMatter({ chronology: [
      row('ch-1', 'The petitioner [[PARTY_1]] filed, and the respondent [[PARTY_2]] replied.')] }) }))
    expect(item(known, 'token_unknown')?.status).toBe('block')
    expect(item(known, 'token_unknown')?.detail).toEqual(['List of dates, row 1'])
    expect(known.canExport).toBe(false)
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

  it('blocks for a reference in an annexure description, which the index prints', () => {
    const g = exportGate(input({ template: numbered, matter: printedMatter({ annexures: [
      { id: 'an-1', label: 'Made-up 1', description: 'As in {{para:gone-4}}.', date: null, attached: true, scanned: false }] }) }))
    expect(item(g, 'refs_missing')?.status).toBe('block')
    expect(item(g, 'refs_missing')?.detail).toEqual(['Annexure list: 1 reference'])
  })

  it('blocks a bare token without brackets and leaves a pair of brackets that is no token alone', () => {
    const bare = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', 'The name PARTY_9 was left bare.')] }) }))
    expect(item(bare, 'token_unknown')?.status).toBe('block')
    const words = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', 'See [[the note]] for the rest.')] }) }))
    expect(item(words, 'token_unknown')?.status).toBe('pass')
    expect(words.canExport).toBe(true)
  })

  // Changed in this round: the same row used to hold "{{the marker}}" and pass. A marker the export cannot settle
  // prints as a blank line, so it is a placeholder left in the text and it blocks.
  it('blocks a marker the export cannot settle beside a pair of brackets that is no token', () => {
    const other = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', 'See [[the note]] and {{the marker}}.')] }) }))
    expect(item(other, 'token_unknown')?.status).toBe('pass')
    expect(item(other, 'placeholder_left')?.status).toBe('block')
    expect(other.canExport).toBe(false)
  })

  it('blocks a token in a case detail and in a paragraph of the other document', () => {
    const token = ['[[PARTY_', '987', ']]'].join('')
    const detail = exportGate(input({ matter: printedMatter({ caseDetails: { ...DETAILS, advocateName: token } }) }))
    expect(item(detail, 'token_unknown')?.detail).toEqual(['Case details, advocate name'])
    const other = exportGate(input({ documentId: 'stay', matter: printedMatter({ chronology: [row('ch-1', token)] }) }))
    expect(item(other, 'token_unknown')?.status).toBe('pass')
  })
})

// ---- point 1: every check reads the text as the file prints it ---------------------------------------------
// One citation whose parts stand apart by one character. A character of white space prints as a space or a line
// break. A character that prints nothing holds the parts apart on the page just as a space does, and Word prints it
// as nothing at all. Both kinds must be read the way the file prints them, in every place the matter reaches the page.
const SPACE_CHARS: readonly string[] = ['\u0020', '\u0009', '\u000A', '\u000B', '\u000C', '\u000D', '\u0085', '\u00A0',
  '\u1680', '\u2000', '\u2001', '\u2002', '\u2003', '\u2004', '\u2005', '\u2006', '\u2007', '\u2008', '\u2009', '\u200A',
  '\u2028', '\u2029', '\u202F', '\u205F', '\u3000']
const INVISIBLE_CHARS: readonly string[] = ['\u00AD', '\u034F', '\u061C', '\u115F', '\u1160', '\u17B4', '\u17B5', '\u180B',
  '\u180E', '\u200B', '\u200C', '\u200D', '\u200E', '\u200F', '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2060',
  '\u2061', '\u2062', '\u2063', '\u2064', '\u2065', '\u2066', '\u2067', '\u2068', '\u2069', '\u2800', '\u3164', '\uFE00',
  '\uFE0F', '\uFEFF', '\uFFA0', '\u{1BCA0}', '\u{E0100}']
const GAPS: readonly { name: string; char: string }[] = [...SPACE_CHARS, ...INVISIBLE_CHARS].map((char) => ({
  name: `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`, char }))
// Parts assembled from pieces: no citation-shaped text and no token is ever committed to this public repository.
const splitCitation = (gap: string): string => ['(2036)', '4', 'ZQX', '912'].join(gap)
interface Spot { readonly place: string; readonly matter: (text: string) => MatterBodyV1 }
const SPOTS: readonly Spot[] = [
  { place: 'Grounds, paragraph 2', matter: (text) => matter(requiredSections({ grounds: section('grounds', [para('g-1', null),
    { id: 'g-split', text: `Relied on ${text} here.`, factIds: [], basis: null }]) })) },
  { place: 'List of dates, row 2', matter: (text) => printedMatter({ chronology: [row('ch-1', 'A date.'),
    row('ch-2', `The court doubted ${text}.`)] }) },
  { place: 'Annexure list, row 2', matter: (text) => printedMatter({ annexures: [
    { id: 'an-1', label: 'Made-up 1', description: 'A receipt.', date: null, attached: true, scanned: false },
    { id: 'an-2', label: 'Made-up 2', description: `The order in ${text}.`, date: null, attached: true, scanned: false }] }) },
  { place: 'Case details, counsel for', matter: (text) => printedMatter({ caseDetails: { ...DETAILS,
    counselFor: `Zq Invented Side, per ${text}` } }) },
  { place: 'Party register, row 1, name', matter: (text) => printedMatter({ parties: [
    { ...SIDES[0]!, name: `Zorvan Quillfeather ${text}` }, SIDES[1]!] }) },
  { place: 'Earlier proceedings, written answer', matter: (text) => printedMatter({ caseDetails: { ...DETAILS, earlierPetition: 'filed' }, 
      earlierProceedingRefs: ['A made-up earlier matter'],
    interview: [{ key: 'earlier_proceedings', answer: `No petition on ${text} was filed.`, notApplicable: false,
      answeredAt: AT }] }) },
]

describe('exportGate: a citation split by any white space or invisible character', () => {
  for (const spot of SPOTS) {
    it(`blocks one in ${spot.place}`, () => {
      for (const gap of GAPS) {
        const g = exportGate(input({ matter: spot.matter(splitCitation(gap.char)) }))
        const where = `${spot.place} split by ${gap.name}`
        expect(item(g, 'citations')?.status, where).toBe('block')
        expect(item(g, 'citations')?.detail, where).toEqual([spot.place])
        expect(g.canExport, where).toBe(false)
      }
    })
  }

  // The same characters inside a token and inside a reference: the readers of those two must read the page too.
  it('reads a token and a reference held apart by an invisible character', () => {
    const token = ['[[PARTY_', '\u2060', '987', '\u200B', ']]'].join('')
    const tokenGate = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', `The name ${token} stands.`)] }) }))
    expect(item(tokenGate, 'token_unknown')?.detail).toEqual(['List of dates, row 1'])
    const ref = `As stated in {{para:${'\u200B'}gone-9}} above.`
    const refGate = exportGate(input({ template: numbered, matter: matter(requiredSections({ grounds: section('grounds',
      [para('g-1', null), { id: 'g-ref', text: ref, factIds: [], basis: null }]) })) }))
    // The mark breaks the reference, so the export cannot settle it and the page would print a blank line.
    expect(item(refGate, 'placeholder_left')?.detail).toEqual(['Grounds, paragraph 3: a placeholder is still in '
      + 'the text here. Write the words out, or remove it.'])
  })
})

// ---- point 3: a placeholder the app wrote itself stops the download ------------------------------------------
// The app writes "[citation removed]" where it took a citation out, and a marker it cannot settle prints as a blank
// line. Both are placeholders, and neither may reach the filing copy.
describe('exportGate: a placeholder left in the text', () => {
  const takenOut = ['[citation', 'removed]'].join(' ')
  it('blocks a citation the app took out and says where it stands', () => {
    const grounds = section('grounds', [para('g-1', null), { id: 'g-gone', text: `The court doubted ${takenOut} here.`,
      factIds: [], basis: null }])
    const g = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'placeholder_left')?.status).toBe('block')
    expect(item(g, 'placeholder_left')?.detail).toEqual(['Grounds, paragraph 2: a citation was taken out here. '
      + 'Write the sentence without it, or add the judgment.'])
    expect(g.blockedBy).toEqual(['placeholder_left'])
  })

  it('names each other place the same text reaches: a dated event, a case detail and an answer', () => {
    const g = exportGate(input({ matter: printedMatter({
      chronology: [row('ch-1', 'A date.'), row('ch-2', `The order reads ${takenOut}.`)],
      caseDetails: { ...DETAILS, counselFor: `Zq Invented Side ${takenOut}`, earlierPetition: 'filed' },
      earlierProceedingRefs: ['A made-up earlier matter'],
      interview: [{ key: 'earlier_proceedings', answer: `Nothing was filed ${takenOut}.`, notApplicable: false, answeredAt: AT }] }) }))
    // In the order the file prints them: the case details, the row of the list of dates, then the answer.
    expect(item(g, 'placeholder_left')?.detail).toEqual([
      'Case details, counsel for: a citation was taken out here. Write the sentence without it, or add the judgment.',
      'List of dates, row 2: a citation was taken out here. Write the sentence without it, or add the judgment.',
      'Earlier proceedings, written answer: a citation was taken out here. Write the sentence without it, or add the judgment.'])
  })

  it('reads the same words with other capitals and other spaces around them', () => {
    const spaced = `The court doubted ${['[ Citation', ' Removed ]'].join('')} here.`
    const grounds = section('grounds', [{ id: 'g-1', text: spaced, factIds: [], basis: null }])
    const g = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'placeholder_left')?.status).toBe('block')
  })

  it('blocks a marker the export cannot settle, whole or half, and one the draft typed itself', () => {
    for (const text of ['See {{the marker}} here.', 'See {{cite:a1#p here.', 'See {{para:}} here.']) {
      const grounds = section('grounds', [{ id: 'g-1', text, factIds: [], basis: null }])
      const g = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
      expect(item(g, 'placeholder_left')?.status, text).toBe('block')
      expect(item(g, 'placeholder_left')?.detail, text).toEqual(['Grounds, paragraph 1: a placeholder is still in '
        + 'the text here. Write the words out, or remove it.'])
    }
  })

  it('leaves a marker that resolves, and a blank line to fill in by hand, alone', () => {
    const goes = `As stated in {{para:f-1}} above.`
    const blank = `Dated this ${'__________'} at ${'__________'}.`
    const grounds = section('grounds', [{ id: 'g-1', text: goes, factIds: [], basis: null },
      { id: 'g-2', text: blank, factIds: [], basis: null }])
    const g = exportGate(input({ template: numbered, matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'placeholder_left')?.status).toBe('pass')
    expect(item(g, 'placeholder_left')?.detail).toEqual([])
    expect(g.canExport).toBe(true)
  })

  // The neighbours: a placeholder in the document that is not exported is not this file's business.
  it('leaves a placeholder in the other document alone', () => {
    const g = exportGate(input({ documentId: 'stay', matter: printedMatter({
      chronology: [row('ch-1', `The order reads ${takenOut}.`)] }) }))
    expect(item(g, 'placeholder_left')?.status).toBe('pass')
  })
})

// ---- point 4: any party token that would print blocks, known to the register or not ---------------------------
describe('exportGate: a party token that would print', () => {
  const tokenOf = (n: string): string => ['[[PARTY_', n, ']]'].join('')
  it('blocks a token the register does explain, which nothing puts back before the file is written', () => {
    const facts = section('facts', [para('f-1', 'records'), { id: 'f-token',
      text: `The petitioner ${tokenOf('1')} filed it.`, factIds: [], basis: 'records' }])
    const g = exportGate(input({ matter: matter(requiredSections({ facts })) }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'token_unknown')?.status).toBe('block')
    expect(item(g, 'token_unknown')?.detail).toEqual(['Facts, paragraph 2'])
    expect(g.blockedBy).toEqual(['token_unknown'])
  })

  it('blocks a token of another kind and one in another letter case with spaces inside the brackets', () => {
    for (const text of [['[[RESPONDENT_', '2', ']]'].join(''), ['[[ respondent_', '2', ' ]]'].join('')]) {
      const g = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', `The side ${text} replied.`)] }) }))
      expect(item(g, 'token_unknown')?.status, text).toBe('block')
      expect(item(g, 'token_unknown')?.detail, text).toEqual(['List of dates, row 1'])
    }
  })

  it('blocks a party token written with Devanagari digits in a new draft, so it never prints', () => {
    const mark = ['[[PARTY_', '७', ']]'].join('')
    const g = exportGate(input({ matter: printedMatter({ paperLayout: 2,
      chronology: [row('ch-1', `The side ${mark} replied.`)] }) }))
    expect(item(g, 'token_unknown')?.status).toBe('block')
    expect(item(g, 'token_unknown')?.detail).toEqual(['List of dates, row 1'])
  })

  it('rs135: an old draft counts what live main counts, so a Devanagari RESPONDENT mark does not block it', () => {
    const mark = ['[[RESPONDENT_', '१', ']]'].join('')
    const text = `The report exports the field ${mark} when the first row is present.`
    const old = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', text)] }) }))
    expect(item(old, 'token_unknown')?.status).toBe('pass')
    expect(old.canExport).toBe(true)
    const fresh = exportGate(input({ matter: printedMatter({ paperLayout: 2,
      chronology: [row('ch-1', text)] }) }))
    expect(item(fresh, 'token_unknown')?.status).toBe('block')
    expect(item(fresh, 'token_unknown')?.detail).toEqual(['List of dates, row 1'])
  })

  it('leaves double brackets that hold words alone, and names no token in the detail', () => {
    const note = ['[[', 'the note', ']]'].join('')
    const g = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', `See ${note} for the rest.`)] }) }))
    expect(item(g, 'token_unknown')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
    const blocked = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', `The side ${tokenOf('987')} replied.`)] }) }))
    expect(JSON.stringify(blocked)).not.toContain('987')
  })
})

// ---- both directions of the new rules: what must not block, and the neighbours that must --------------------
describe('exportGate: the neighbours of a placeholder and of a token', () => {
  const takenOut = ['[citation', 'removed]'].join(' ')
  it('leaves a settled marker in each place it can stand: a paragraph, a dated event, a case detail and an answer', () => {
    const marker = '{{para:f-1}}'
    const g = exportGate(input({ template: numbered, matter: printedMatter({
      sections: requiredSections({ grounds: section('grounds', [{ id: 'g-1', text: `As in ${marker} above.`,
        factIds: [], basis: null }]) }),
      chronology: [row('ch-1', `The order came after ${marker}.`)],
      caseDetails: { ...DETAILS, counselFor: `Zq Invented Side, per ${marker}`, earlierPetition: 'filed' },
      earlierProceedingRefs: ['A made-up earlier matter'],
      interview: [{ key: 'earlier_proceedings', answer: `Nothing was filed, see ${marker}.`, notApplicable: false,
        answeredAt: AT }] }) }))
    expect(item(g, 'placeholder_left')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('leaves a placeholder and a token in text this file does not print alone', () => {
    const token = ['[[PARTY_', '987', ']]'].join('')
    const g = exportGate(input({ matter: printedMatter({ bareFacts: `Bare facts ${takenOut} and ${token}.`,
      reliefSought: `Relief {{the marker}} and ${token}.`,
      facts: [{ id: 'f-1', text: `${takenOut} ${token}`, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }] }) }))
    expect(item(g, 'placeholder_left')?.status).toBe('pass')
    expect(item(g, 'token_unknown')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('tells a token from a word, a name in brackets and the word party', () => {
    const name = ['[[', 'Zorvan Quillfeather', ']]'].join('')
    for (const text of [`the party met the other side ${name}`, 'PARTY and PARTY NO. 4', 'see [[the note]]']) {
      const g = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', text)] }) }))
      expect(item(g, 'token_unknown')?.status, text).toBe('pass')
      expect(g.canExport, text).toBe(true)
    }
  })

  it('says a place once when the same paragraph holds two placeholders of one kind', () => {
    const g = exportGate(input({ matter: matter(requiredSections({ grounds: section('grounds', [{ id: 'g-1',
      text: `It doubted ${takenOut} and again ${takenOut}.`, factIds: [], basis: null }]) })) }))
    expect(item(g, 'placeholder_left')?.detail).toHaveLength(1)
  })

  it('reads a citation held apart by two invisible marks at once', () => {
    const g = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1',
      `The court doubted ${['(2037)', '3', 'ZQX', '7'].join('\u200B\u2060')}.`)] }) }))
    expect(item(g, 'citations')?.detail).toEqual(['List of dates, row 1'])
  })

  it('names a citation taken out in an annexure description and in a party name too', () => {
    const g = exportGate(input({ matter: printedMatter({
      annexures: [{ id: 'an-1', label: 'Made-up 1', description: `A receipt ${takenOut}.`, date: null, attached: true, scanned: false }],
      parties: [{ ...SIDES[0]!, name: `Zorvan Quillfeather ${takenOut}` }, SIDES[1]!] }) }))
    expect(item(g, 'placeholder_left')?.detail).toEqual([
      'Annexure list, row 1: a citation was taken out here. Write the sentence without it, or add the judgment.',
      'Party register, row 1, name: a citation was taken out here. Write the sentence without it, or add the judgment.'])
  })
})

describe('an invisible character inside a word hides nothing', () => {
  const INSIDE = ['\u00AD', '\u034F', '\u200B', '\u200C', '\u200D', '\u2060', '\uFE0F', '\uFEFF', '\u{E0100}']
  const gateOf = (text: string) => exportGate(input({ matter: matter(requiredSections({
    grounds: section('grounds', [{ ...para('g-1', null), text }]) })) }))
  it.each(INSIDE.map((mark) => [`U+${(mark.codePointAt(0) ?? 0).toString(16).toUpperCase()}`, mark]))('%s', (_name, mark) => {
    expect(item(gateOf(`See (20${mark}31) 4 ZQ${mark}X 91${mark}2 on this.`), 'citations')?.status).toBe('block')
    expect(item(gateOf(`[[PAR${mark}TY_9]] wrote.`), 'token_unknown')?.status).toBe('block')
    expect(item(gateOf(`Held [cita${mark}tion removed] so.`), 'placeholder_left')?.status).toBe('block')
    expect(gateOf(`A plain wo${mark}rd.`).canExport).toBe(true)
  })
})

describe('every text the file prints is read, whatever the template prints', () => {
  const cite = ['(2031)', '4', 'SCC', '777'].join(' ')
  const deponent = { id: 'p-9', role: 'deponent', name: '[[RESPONDENT_2]]', aliases: [], description: '' } as unknown as MatterBodyV1['parties'][number]
  it('the deponent of the register when the detail is there but empty', () => {
    for (const typed of ['', '   ']) {
      const base = matter(requiredSections())
      const g = exportGate(input({ matter: { ...base, parties: [...base.parties, deponent],
        caseDetails: { ...base.caseDetails, deponent: typed } } }))
      expect(item(g, 'token_unknown')?.status).toBe('block')
    }
  })
  it('the date of an annexure', () => {
    const base = matter(requiredSections())
    const annexures = [{ id: 'a-9', label: 'Annexure No. 1', description: 'Order', date: cite, attached: true, scanned: false }]
    expect(item(exportGate(input({ matter: { ...base, annexures } })), 'citations')?.status).toBe('block')
  })
  it('the names of the parties in a stay title that asks for them, and only then', () => {
    const base = matter({ ...requiredSections(), stay_application: section('stay_application', [para('s-1', null)]),
      stay_affidavit: section('stay_affidavit', [para('s-2', 'personal_knowledge')]) })
    const petitioner = { ...deponent, id: 'p-8', role: 'petitioner', name: '[[RESPONDENT_2]]' } as MatterBodyV1['parties'][number]
    const named = { ...base, parties: [petitioner] }
    const title = (line: string): CourtTemplateV1 => ({ ...template,
      parts: { stayTitle: { heading: null, lines: [line], align: 'center' } } } as unknown as CourtTemplateV1)
    const status = (line: string) => item(exportGate(input({ matter: named, documentId: 'stay', template: title(line) })), 'token_unknown')?.status
    expect(status('{{petitioners}}')).toBe('block')
    expect(status('{{court}}')).not.toBe('block')
  })
})

// ---- point 2: a citation marker in a field the citation check does not read -------------------------------------
// The check reads the paragraphs of the sections. A marker in a cell, a detail or an answer is printed through with
// nothing examining it, so the download stops and the place is named. A paragraph reference is not a citation.
describe('exportGate: a citation marker outside the paragraphs the check reads', () => {
  const marker = '{{cite:a-1#ps-1}}'

  it('blocks one in a cell, a detail, an annexure description and an answer, naming each place', () => {
    const g = exportGate(input({ matter: printedMatter({
      chronology: [row('ch-1', `The order was passed ${marker}.`)],
      caseDetails: { ...DETAILS, counselFor: `Zq Invented Side ${marker}`, earlierPetition: 'filed' },
      annexures: [{ id: 'an-1', label: 'Made-up 1', description: `A receipt ${marker}`, date: null, attached: true, scanned: false }],
      earlierProceedingRefs: ['A made-up earlier matter'],
      interview: [{ key: 'earlier_proceedings', answer: `Nothing was filed ${marker}.`, notApplicable: false, answeredAt: AT }] }) }))
    expect(g.canExport).toBe(false)
    expect(item(g, 'citations')?.status).toBe('block')
    // In the order the file prints them.
    expect(item(g, 'citations')?.detail).toEqual(['Annexure list, row 1', 'Case details, counsel for',
      'List of dates, row 1', 'Earlier proceedings, written answer'])
  })

  it('blocks one in a party name and in an annexure date', () => {
    const party = exportGate(input({ matter: printedMatter({ parties: [
      { ...SIDES[0]!, name: `Zorvan Quillfeather ${marker}` }, SIDES[1]!] }) }))
    expect(item(party, 'citations')?.detail).toEqual(['Party register, row 1, name'])
    const dated = exportGate(input({ matter: printedMatter({ annexures: [
      { id: 'an-1', label: 'Made-up 1', description: 'A receipt.', date: marker, attached: true, scanned: false }] }) }))
    expect(item(dated, 'citations')?.detail).toEqual(['Annexure list, row 1'])
  })

  it('leaves a marker standing in a paragraph alone: the check reads every paragraph of the file', () => {
    const grounds = section('grounds', [{ id: 'g-1', text: `The order was passed ${marker}.`, factIds: [], basis: null }])
    const g = exportGate(input({ matter: matter(requiredSections({ grounds })) }))
    expect(item(g, 'citations')?.status).toBe('pass')
    expect(item(g, 'citations')?.detail).toEqual([])
    expect(g.canExport).toBe(true)
  })

  it('never stops on a paragraph reference in the same fields, which prints a number', () => {
    const ref = '{{para:g-1}}'
    const g = exportGate(input({ template: numbered, matter: printedMatter({
      chronology: [row('ch-1', `The order came after ${ref}.`)],
      caseDetails: { ...DETAILS, counselFor: `Zq Invented Side, per ${ref}` } }) }))
    expect(item(g, 'citations')?.status).toBe('pass')
    expect(item(g, 'citations')?.detail).toEqual([])
    expect(g.canExport).toBe(true)
  })

  it('leaves a cite marker in the other document alone when that document is what is exported', () => {
    const stay = section('stay_application', [{ id: 's-1', text: `The order was passed ${marker}.`, factIds: [], basis: null }])
    const g = exportGate(input({ documentId: 'stay', matter: matter(requiredSections({ stay_application: stay })) }))
    expect(item(g, 'citations')?.status).toBe('pass')
  })
})

// ---- point 3: the gate reads exactly the fields the list of dates prints ----------------------------------------
// The writer builds one cell per column the template names. A field no column prints reaches no page, so a citation in
// it stops nothing, and a field a column prints is read as before. Both sides take the fields from one record.
describe('exportGate: the list of dates is read column by column', () => {
  const templateOf = (keys: readonly IndexColumnKey[]): CourtTemplateV1 => ({ ...template,
    components: { index: false, memoOfParties: false, listOfDates: true },
    listOfDates: { title: 'Dates', columns: keys.map((key, at) => ({ key, label: `Column ${String(at)}`,
      widthPct: 100 / keys.length, align: 'left' })) },
  } as unknown as CourtTemplateV1)
  const oneRow = (dateText: string, event: string): MatterBodyV1 => printedMatter({ chronology: [
    { id: 'ch-1', date: null, dateText, event, factIds: [], annexureId: null, quote: null, status: 'confirmed' }] })

  const CASES: readonly { keys: readonly IndexColumnKey[]; date: boolean; event: boolean }[] = [
    { keys: ['date', 'description'], date: true, event: true },
    { keys: ['description'], date: false, event: true },
    { keys: ['date'], date: true, event: false },
    { keys: ['serial', 'annexure'], date: false, event: false },
    { keys: ['page'], date: false, event: false },
  ]
  for (const one of CASES) {
    it(`with the columns ${one.keys.join(', ')}: the date text ${one.date ? 'blocks' : 'is left alone'} and the event `
      + `${one.event ? 'blocks' : 'is left alone'}`, () => {
      const t = templateOf(one.keys)
      const inDate = exportGate(input({ template: t, matter: oneRow(`Dated on ${U}.`, 'A plain event.') }))
      expect(item(inDate, 'citations')?.status).toBe(one.date ? 'block' : 'pass')
      expect(item(inDate, 'citations')?.detail).toEqual(one.date ? ['List of dates, row 1'] : [])
      const inEvent = exportGate(input({ template: t, matter: oneRow('A plain date.', `The court doubted ${U}.`) }))
      expect(item(inEvent, 'citations')?.status).toBe(one.event ? 'block' : 'pass')
      expect(item(inEvent, 'citations')?.detail).toEqual(one.event ? ['List of dates, row 1'] : [])
    })
  }

  it('reads every field of a template that names no columns at all, as a document written before them does', () => {
    const g = exportGate(input({ matter: printedMatter({ chronology: [
      { id: 'ch-1', date: null, dateText: `Dated on ${U}.`, event: 'A plain event.', factIds: [], annexureId: null,
        quote: null, status: 'confirmed' }] }) }))
    expect(item(g, 'citations')?.detail).toEqual(['List of dates, row 1'])
  })

  it('reads the annexure list by the index columns too', () => {
    const indexTemplate = (keys: readonly IndexColumnKey[]): CourtTemplateV1 => ({ ...template,
      components: { index: true, memoOfParties: false, listOfDates: false },
      index: { title: 'Index', pageSource: 'blank', columns: keys.map((key, at) => ({ key, label: `Column ${String(at)}`,
        widthPct: 100 / keys.length, align: 'left' })) },
      listOfDates: { title: 'Dates', columns: [] },
    } as unknown as CourtTemplateV1)
    const annexures = [{ id: 'an-1', label: 'Made-up 1', description: 'A receipt.', date: `Dated ${U}.`,
      attached: true, scanned: false }]
    const withoutDate = exportGate(input({ template: indexTemplate(['description']),
      matter: printedMatter({ annexures }) }))
    expect(item(withoutDate, 'citations')?.status).toBe('pass')
    const withDate = exportGate(input({ template: indexTemplate(['description', 'date']),
      matter: printedMatter({ annexures }) }))
    expect(item(withDate, 'citations')?.detail).toEqual(['Annexure list, row 1'])
  })
})

describe('exportGate: the neighbours of an unchecked marker and of an unprinted column', () => {
  const marker = '{{cite:a-1#ps-1}}'
  it('blocks a marker in the annexure label the register prints, and one beside an earlier proceeding', () => {
    const labelled = exportGate(input({ matter: printedMatter({
      annexures: [{ id: 'an-1', label: marker, description: 'A receipt.', date: null, attached: true, scanned: false }],
      chronology: [{ id: 'ch-1', date: null, dateText: 'A date.', event: 'The order was passed.', factIds: [],
        annexureId: 'an-1', quote: null, status: 'confirmed' }] }) }))
    // One row, one place: the label reaches the page through the index and through the annexure column of the row.
    expect(item(labelled, 'citations')?.detail).toEqual(['Annexure list, row 1', 'List of dates, row 1'])
    const exempt = exportGate(input({ matter: printedMatter({ earlierProceedingRefs: [U],
      chronology: [row('ch-1', `The earlier matter is ${U}, marked ${marker}.`)] }) }))
    // An earlier proceeding excuses a plain citation, never a marker nothing has examined.
    expect(item(exempt, 'citations')?.detail).toEqual(['List of dates, row 1'])
  })

  it('leaves a paragraph reference in a field no column prints alone, exactly as the writer does', () => {
    const t = { ...template, components: { index: false, memoOfParties: false, listOfDates: true },
      listOfDates: { title: 'Dates', columns: [{ key: 'description' as const, label: 'Event', widthPct: 100, align: 'left' as const }] },
    } as unknown as CourtTemplateV1
    const m = printedMatter({ chronology: [{ id: 'ch-1', date: null, dateText: 'As in {{para:gone-9}}.',
      event: 'The order was passed.', factIds: [], annexureId: null, quote: null, status: 'confirmed' }] })
    const g = exportGate(input({ template: t, matter: m }))
    expect(item(g, 'refs_missing')?.status).toBe('pass')
    expect(item(g, 'citations')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('leaves a party token in a field no column prints alone, since no page carries it', () => {
    const token = ['[[PARTY_', '987', ']]'].join('')
    const t = { ...template, components: { index: false, memoOfParties: false, listOfDates: true },
      listOfDates: { title: 'Dates', columns: [{ key: 'description' as const, label: 'Event', widthPct: 100, align: 'left' as const }] },
    } as unknown as CourtTemplateV1
    const m = printedMatter({ chronology: [{ id: 'ch-1', date: null, dateText: `Signed ${token}.`,
      event: 'The order was passed.', factIds: [], annexureId: null, quote: null, status: 'confirmed' }] })
    expect(item(exportGate(input({ template: t, matter: m })), 'token_unknown')?.status).toBe('pass')
    // With the column there, the same text prints and the same token blocks.
    const dated = { ...t, listOfDates: { title: 'Dates', columns: [
      { key: 'date' as const, label: 'Date', widthPct: 40, align: 'left' as const },
      { key: 'description' as const, label: 'Event', widthPct: 60, align: 'left' as const }] } } as unknown as CourtTemplateV1
    expect(item(exportGate(input({ template: dated, matter: m })), 'token_unknown')?.detail).toEqual(['List of dates, row 1'])
  })
})

// ---- point 1: the rows of the list of dates the advocate has not confirmed ---------------------------------------
// The file leaves them out, so the same fact is on the export screen before the download, with the count. It never
// stops the file: which row is meant is the lawyer's question.
describe('exportGate: the dates the advocate has not confirmed', () => {
  // A row the model proposed carries the passage it was read from; a row the advocate typed carries none.
  const PROPOSED = 'Invented passage of the source.'
  const row = (id: string, dateText: string, status: ChronologyEntry['status'],
    quote: string | null = null): ChronologyEntry =>
    ({ id, date: null, dateText, event: `Invented event ${id}.`, factIds: [], annexureId: null, quote, status })

  it('warns with the count, and never blocks the download', () => {
    const m = { ...matter(requiredSections()), chronology: [row('ch-1', '1 January 2099', 'confirmed'),
      row('ch-2', '31 February 2031', 'proposed', PROPOSED)] }
    const g = exportGate(input({ matter: m }))
    expect(item(g, 'dates_unconfirmed')).toEqual({ id: 'dates_unconfirmed', status: 'warn', detail: ['1 date not confirmed'] })
    expect(g.blockedBy).toEqual([])
    expect(g.canExport).toBe(true)
  })

  it('names the plural for more than one row, and does not count a row still being typed', () => {
    const blank: ChronologyEntry = { id: 'ch-9', date: null, dateText: '', event: '', factIds: [], annexureId: null,
      quote: null, status: 'proposed' }
    const m = { ...matter(requiredSections()), chronology: [row('ch-1', '1 January 2099', 'proposed', PROPOSED),
      row('ch-2', '2 January 2099', 'proposed', PROPOSED), blank] }
    expect(item(exportGate(input({ matter: m })), 'dates_unconfirmed')?.detail).toEqual(['2 dates not confirmed'])
  })

  it('passes when every row is confirmed or the advocate typed it, and for a file that prints no list of dates', () => {
    const own = { ...matter(requiredSections()), chronology: [row('ch-1', '1 January 2099', 'confirmed'),
      row('ch-2', '2 January 2099', 'proposed')] }
    expect(item(exportGate(input({ matter: own })), 'dates_unconfirmed')?.status).toBe('pass')
    // The stay application's filing order holds no list of dates, so no row of it reaches that file.
    const stay = { ...own, chronology: [row('ch-1', '1 January 2099', 'proposed', PROPOSED)] }
    expect(item(exportGate(input({ matter: stay, documentId: 'stay' })), 'dates_unconfirmed')?.status).toBe('pass')
  })

  it('warns for a carried row the advocate typed until it is confirmed again', () => {
    const carried: ChronologyEntry = { ...row('ch-1', '1 January 2099', 'proposed'), carriedFrom: 'earlier_paper' }
    const g = exportGate(input({ matter: { ...matter(requiredSections()), chronology: [carried] } }))
    expect(item(g, 'dates_unconfirmed')).toEqual({ id: 'dates_unconfirmed', status: 'warn', detail: ['1 date not confirmed'] })
    // Confirming it in the new paper lets it print and clears the warning.
    const confirmed: ChronologyEntry = { ...carried, status: 'confirmed' }
    expect(item(exportGate(input({ matter: { ...matter(requiredSections()), chronology: [confirmed] } })),
      'dates_unconfirmed')?.status).toBe('pass')
  })
})

// ---- point 4: the dates a document type asks for, and whether the file holds them --------------------------------
// The file side of the missing dates: the advocate hears, before the download, which entered date their printed text
// does not hold in any written form. The labels are the type's own words; no date is computed and none is printed.
describe('exportGate: the dates the document type asks for', () => {
  const notice = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
    paperLayout: 2,
    ...matter({ notice_subject: section('notice_subject', [para('ns-1', null)]),
      notice_body: section('notice_body', [{ ...para('nb-1', null), text: 'You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000, to my client within 15 days of the receipt of this notice.' }]) }),
    docTypeId: 'notice_ni_138',
    docAnswers: { cheque_amount: '1,25,000' },
    // Decision (p2-filed-under): every notice requires the provision it is issued under; the gate blocks without it.
    interview: [{ key: 'filed_under', answer: 'Section 138 of the Negotiable Instruments Act',
      notApplicable: false, answeredAt: AT }],
    ...over,
  })
  const gateFor = (m: MatterBodyV1, documentId: 'notice_ni_138' | 'petition' = 'notice_ni_138') =>
    exportGate(input({ matter: m, documentId }))

  it('names the labels of the entered dates the printed text does not hold, and never blocks', () => {
    // Every required fact date is filled so the only question here is the dates the text does not hold; the notice
    // date prints in the fixed Dated line at the head, so only the cheque and the return memo dates are named.
    const g = gateFor(withChequeDemandConfirmed(notice({ dateValues: { cheque_date: '2026-10-13', return_memo_date: '2026-10-20', notice_date: '2026-12-01' } }), true))
    expect(item(g, 'dates_not_printed')).toEqual({ id: 'dates_not_printed', status: 'warn',
      detail: ['Date on the cheque', "Date of the bank's return memo"] })
    expect(g.blockedBy).toEqual([])
    expect(g.canExport).toBe(true)
  })

  it('names the return memo date as live main did on an old notice', () => {
    const old = notice({ paperLayout: 1, dateValues: { cheque_date: '2026-10-13', return_memo_date: '2026-10-20', notice_date: '2026-12-01' } })
    expect(item(gateFor(old), 'dates_not_printed')).toEqual({ id: 'dates_not_printed', status: 'warn',
      detail: ['Date on the cheque', 'Date of the return memo', 'Date of the notice'] })
  })

  it('passes when the text holds every entered date, in the forms an advocate writes them', () => {
    const m = notice({
      dateValues: { cheque_date: '2026-10-13', notice_date: '2026-12-01' },
      sections: {
        notice_subject: section('notice_subject', [para('ns-1', null)]),
        notice_body: section('notice_body', [{ id: 'nb-1', text: 'The cheque dated 13.10.2026 was returned, and this notice is dated 1st December 2026.',
          factIds: [], basis: null }]),
      },
    })
    expect(item(gateFor(m), 'dates_not_printed')?.detail).toEqual([])
  })

  it('names only the fields the advocate filled in', () => {
    const m = notice({ dateValues: { cheque_date: '2026-10-13', notice_date: '' } })
    expect(item(gateFor(m), 'dates_not_printed')?.detail).toEqual(['Date on the cheque'])
    const m2 = notice({ dateValues: { notice_date: '2026-12-01', presentation_date: '2026-11-02' } })
    expect(item(gateFor(m2), 'dates_not_printed')?.detail).toEqual(['Date the cheque was presented'])
  })

  it('does not look for an entered date in a case detail the document never prints', () => {
    // A notice leaves the sender and reaches the addressee: its filing order holds no cause title, so the court,
    // the bench and the case number reach no page of it. A date standing only in the court field is not in the
    // file, and the cheque date it was entered for is still named.
    const m = notice({ dateValues: { cheque_date: '2026-10-13' },
      caseDetails: { ...DETAILS, court: 'Zq District Court, dated 13 October 2026' } })
    expect(item(gateFor(m), 'dates_not_printed')).toEqual({ id: 'dates_not_printed', status: 'warn',
      detail: ['Date on the cheque'] })
  })

  it('still looks for it in the causes a petition prints, and not in the one it does not', () => {
    // The same dated text in the court field of a petition: the petition opens with its cause title, so the field is
    // a text of that file. The notice's list of printed texts holds neither the court nor the date.
    const petition = { ...matter(requiredSections()), caseDetails: { ...DETAILS, court: 'Zq District Court, dated 13 October 2026' } }
    const texts = (m: MatterBodyV1, document: 'petition' | 'notice_ni_138') =>
      printedTexts(m, document, template).map((one) => one.text)
    expect(texts(petition, 'petition')).toContain('Zq District Court, dated 13 October 2026')
    expect(texts(petition, 'notice_ni_138')).not.toContain('Zq District Court, dated 13 October 2026')
    // A party name is a text of both files, so the reading is a rule about the field, not about the matter.
    expect(texts(petition, 'notice_ni_138')).toContain(DETAILS.advocateName)
  })

  it('says nothing for a document type that asks for no dates', () => {
    const m = notice({ dateValues: { cheque_date: '2026-10-13' } })
    expect(item(gateFor(m, 'petition'), 'dates_not_printed')?.status).toBe('pass')
  })
})

// ---- an incomplete annexure report warns even when every listed row is attached --------------------------------
describe('exportGate: the annexure report', () => {
  it('warns while the report is incomplete even when every row is attached', () => {
    const g = exportGate(input({ annexures: { ...completeReport, complete: false } }))
    expect(item(g, 'annexures')).toEqual({ id: 'annexures', status: 'warn', detail: [] })
  })
})

// ---- point 3: a reference in an annexure description is printed text --------------------------------------------
describe('exportGate: a reference in the index', () => {
  it('reports a reference in an annexure description that will print as a blank line', () => {
    const m = { ...matter(requiredSections()),
      annexures: [{ id: 'an-1', label: 'Made-up 1', description: 'Copy of the order described in {{para:gone-9}}',
        date: null, attached: true, scanned: false }] }
    const g = exportGate(input({ matter: m, annexures: completeReport }))
    expect(item(g, 'refs_missing')).toEqual({ id: 'refs_missing', status: 'block', detail: ['Annexure list: 1 reference'] })
    expect(g.blockedBy).toEqual(['refs_missing'])
  })
})

describe('the check for leftover name codes (gf230)', () => {
  it('lets an ordinary RESPONDENT_1 field name through, bare or single-bracketed', () => {
    for (const text of [
      'The report exports the field RESPONDENT_1 when the first row is present.',
      'The report exports the field [RESPONDENT_1] when the first row is present.',
    ]) {
      const g = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', text)] }) }))
      expect(item(g, 'token_unknown')?.status).toBe('pass')
      expect(g.blockedBy).not.toContain('token_unknown')
    }
  })

  it('blocks a whole double-bracketed mark and keeps what 50aecd18 blocked', () => {
    for (const text of [
      'The field [[RESPONDENT_1]] stands here.',
      'The name [[PARTY_1]] stands here.',
      'The name PARTY_9 was left bare.',
    ]) {
      const g = exportGate(input({ matter: printedMatter({ chronology: [row('ch-1', text)] }) }))
      expect(item(g, 'token_unknown')?.status).toBe('block')
    }
  })
})
