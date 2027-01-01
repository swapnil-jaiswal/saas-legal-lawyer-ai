// The notice sender's label (piece notice-sender-label): one optional editable question per notice, defaulting to
// Sender, saved in docAnswers, and used for the notice's sending side without adding any printed line. Made-up facts.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, definitionFor } from '../buildDocument'
import { docAnswerLines, docAnswerOf } from '../docAnswers'
import { NOTICE_DEFINITIONS, SENDER_LABEL_DEFAULT, SENDER_LABEL_KEY, noticeSenderLabel } from './notices'
import { emptyMatter, parseMatterBody } from '../matterOps'
import { buildIndexPlan } from '../indexPlan'
import { exportGate } from '../exportGate'
import { buildPart } from '../parts'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { MatterBodyV1 } from '../matter'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const matterFor = (docTypeId: string, docAnswers?: Record<string, string | boolean>): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId,
  docAnswers,
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: 'Invented notice subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p2', text: 'Invented notice body.', factIds: [], basis: null }] }] },
  } as never,
})

const printed = (m: MatterBodyV1, document: string): string => {
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented notice', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return JSON.stringify(doc.sections)
}

describe('the notice sender label question', () => {
  it('is asked on both notices with Sender prefilled and no required flag', () => {
    for (const definition of NOTICE_DEFINITIONS) {
      const question = definition.questions.find((one) => one.key === SENDER_LABEL_KEY)
      expect(question, definition.id).toBeDefined()
      expect(question?.defaultAnswer).toBe(SENDER_LABEL_DEFAULT)
      expect(question?.required).toBeUndefined()
      expect(question?.interviewKey).toBeNull()
      expect(question?.label).toBe("The sender's label")
    }
  })

  it('falls back to Sender when untouched, cleared or blank, and trims an edited label', () => {
    expect(noticeSenderLabel(undefined)).toBe('Sender')
    expect(noticeSenderLabel({})).toBe('Sender')
    expect(noticeSenderLabel({ [SENDER_LABEL_KEY]: '' })).toBe('Sender')
    expect(noticeSenderLabel({ [SENDER_LABEL_KEY]: '   ' })).toBe('Sender')
    expect(noticeSenderLabel({ [SENDER_LABEL_KEY]: 'Landlord' })).toBe('Landlord')
    expect(noticeSenderLabel({ [SENDER_LABEL_KEY]: '  Holder in due course  ' })).toBe('Holder in due course')
  })

  it('sends Sender by default, the edited label as typed, and omits a cleared answer', () => {
    for (const definition of NOTICE_DEFINITIONS) {
      expect(docAnswerLines(definition, undefined)).toContainEqual({ question: "The sender's label", answer: 'Sender' })
      expect(docAnswerLines(definition, { [SENDER_LABEL_KEY]: 'Lessor' }))
        .toContainEqual({ question: "The sender's label", answer: 'Lessor' })
      expect(docAnswerLines(definition, { [SENDER_LABEL_KEY]: '' })
        .some((line) => line.question === "The sender's label")).toBe(false)
    }
  })

  it('keeps the typed label through a saved body and a reload', () => {
    for (const id of ['notice_tpa_106', 'notice_ni_138']) {
      const body = { ...matterFor(id, { [SENDER_LABEL_KEY]: 'Payee' }), docAnswers: { [SENDER_LABEL_KEY]: 'Payee' } }
      const parsed = parseMatterBody(JSON.parse(JSON.stringify(body)) as Record<string, unknown>)
      expect(parsed.ok, id).toBe(true)
      if (!parsed.ok) continue
      expect(docAnswerOf(parsed.matter.docAnswers, SENDER_LABEL_KEY)).toBe('Payee')
      expect(noticeSenderLabel(parsed.matter.docAnswers)).toBe('Payee')
    }
  })

  it('prints the typed sender label beside the sender on both notices', () => {
    for (const id of ['notice_tpa_106', 'notice_ni_138']) {
      const withSender = (answers?: Record<string, string | boolean>): MatterBodyV1 => ({
        ...matterFor(id, answers), paperLayout: 2,
        parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
      } as unknown as MatterBodyV1)
      expect(printed(withSender({ [SENDER_LABEL_KEY]: 'Landlord' }), id), id).toContain('Landlord: Zorvan Quillfeather')
      expect(printed(withSender({ [SENDER_LABEL_KEY]: 'Payee' }), id), id).toContain('Payee: Zorvan Quillfeather')
      expect(printed(withSender({ [SENDER_LABEL_KEY]: '' }), id), id).toContain('Sender: Zorvan Quillfeather')
      // A cleared answer prints exactly as an untouched one.
      expect(printed(withSender({ [SENDER_LABEL_KEY]: '' }), id), id).toBe(printed(withSender(), id))
    }
  })

  it('never blocks the download when the sender label is empty or cleared', () => {
    for (const id of ['notice_tpa_106', 'notice_ni_138']) {
      const gate = exportGate({
        matter: { ...matterFor(id, { [SENDER_LABEL_KEY]: '', filed_under: 'Invented provision' }),
          docAnswers: { [SENDER_LABEL_KEY]: '', filed_under: 'Invented provision' } },
        template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
        annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: id,
      });
      const item = gate.items.find((one) => one.id === 'required_answer_missing');
      expect(item?.status, id).toBe('pass');
      expect(gate.blockedBy, id).not.toContain('required_answer_missing');
      expect(JSON.stringify(item), id).not.toContain('sender_label');
    }
  })

  it('prints the typed sender label on a Hindi draft and the Hindi word for the default Sender', () => {
    for (const id of ['notice_tpa_106', 'notice_ni_138']) {
      const withSender = (answers?: Record<string, string | boolean>): MatterBodyV1 => ({
        ...matterFor(id, answers), paperLayout: 2,
        parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
      } as unknown as MatterBodyV1)
      const hindi = (answers?: Record<string, string | boolean>): string =>
        printed({ ...withSender(answers), draftLanguage: 'hi' } as MatterBodyV1, id)
      expect(hindi({ [SENDER_LABEL_KEY]: 'Landlord' }), id).toContain('Landlord: Zorvan Quillfeather')
      expect(hindi({ [SENDER_LABEL_KEY]: '' }), id).toContain('प्रेषक: Zorvan Quillfeather')
      expect(hindi(), id).toBe(hindi({ [SENDER_LABEL_KEY]: '' }))
    }
  })

  it('prints the dates the advocate entered for the notice, and the gate no longer warns they are left out', () => {
    const m: MatterBodyV1 = { ...matterFor('notice_tpa_106', { filed_under: 'Section 106 of the Invented Act' }),
      paperLayout: 2, dateValues: { tenancy_start_date: '2024-01-15', notice_date: '2026-12-20' } }
    const text = printed(m, 'notice_tpa_106')
    expect(text).toContain('Date of the notice: 20 December 2026')
    expect(text).toContain('Date the tenancy began: 15 January 2024')
    const gate = exportGate({
      matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: 'notice_tpa_106',
    })
    expect(gate.items.find((one) => one.id === 'dates_not_printed')?.status).toBe('pass')
  })

  it('prints the notice dates in Hindi words on a Hindi draft', () => {
    const m: MatterBodyV1 = { ...matterFor('notice_tpa_106',
      { filed_under: 'Section 106 of the Invented Act' }), paperLayout: 2, draftLanguage: 'hi',
      dateValues: { notice_date: '2026-12-20' } }
    const text = printed(m, 'notice_tpa_106')
    expect(text).toContain('दिसंबर')
    expect(text).toContain('नोटिस की तिथि (Date of the notice): 20 दिसंबर 2026')
  })

  it('prints the Hindi date label and Devanagari numerals for each entered date on a Hindi draft', () => {
    const m: MatterBodyV1 = { ...matterFor('notice_tpa_106',
      { filed_under: 'Section 106 of the Invented Act' }), paperLayout: 2, draftLanguage: 'hi', draftNumerals: 'devanagari',
      dateValues: { tenancy_start_date: '2024-01-15', notice_date: '2026-12-20' } }
    const text = printed(m, 'notice_tpa_106')
    expect(text).toContain('नोटिस की तिथि (Date of the notice): २० दिसंबर २०२६')
    expect(text).not.toContain('Date the tenancy began:')
  })

  it('prints the addressee and the address the notice goes to', () => {
    const m = { ...matterFor('notice_tpa_106', { notice_address: '12 Invented Lane, Example Town' }), paperLayout: 2,
      parties: [
        { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      ] } as unknown as MatterBodyV1
    const text = printed(m, 'notice_tpa_106')
    expect(text).toContain('To,')
    expect(text).toContain('Mirel Tandakar')
    expect(text).toContain('12 Invented Lane, Example Town')
    expect(text).not.toContain('To: Zorvan Quillfeather')
  })

  it('keeps the fixed definition parties as Sender and Addressee', () => {
    for (const definition of NOTICE_DEFINITIONS) {
      expect(definitionFor(definition.id)?.parties).toEqual(definition.parties)
      expect(definition.parties).toEqual([{ role: 'petitioner', label: 'Sender' }, { role: 'respondent', label: 'Addressee' }])
    }
  })
})
