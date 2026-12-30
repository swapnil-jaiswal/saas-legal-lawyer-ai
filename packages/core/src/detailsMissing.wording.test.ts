// The details_missing sentence must fit every document and both statuses: it names no document type, no party
// register field and no notice address on a paper that does not use them. Invented data only.
import { describe, expect, it } from 'vitest'
import { exportGate, affidavitOpeningBlankPlaces } from './exportGate'
import { messageFor, messageIn } from './messages'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocumentId } from './doctype'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionDraft['sectionId'], text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [para(`${String(sectionId)}-p1`, text)] }],
})
const TEXT = 'काल्पनिक प्राधिकारी ने एक अप्रैल दो हज़ार इकतीस को आक्षेपित आदेश पारित किया।'

const withOpeningText = (documentId: DocumentId): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: documentId,
  parties: [
    { id: 'party-one', role: 'petitioner', order: 1, name: 'ज़ोरवन', aliases: [], description: '',
      address: 'काल्पनिक मार्ग एक, काल्पनिक नगर' },
    { id: 'party-two', role: 'respondent', order: 2, name: 'मिरेल', aliases: [], description: '',
      address: 'काल्पनिक मार्ग दो, काल्पनिक नगर' },
  ],
  sections: Object.fromEntries([
    'affidavit', 'stay_affidavit', 'application_affidavit', 'rejoinder_affidavit', 'rejoinder_para_wise',
    'rejoinder_preliminary', 'deponent_particulars', 'preliminary_submissions', 'para_wise_reply',
  ].map((key) => [key, sec(key as SectionDraft['sectionId'], TEXT)])) as MatterBodyV1['sections'],
})

describe('details_missing wording fits the paper and the status', () => {
  it('a petition warn does not name the affidavit or notice fields', () => {
    const gate = exportGate({
      matter: { ...emptyMatter(), docTypeId: 'petition' }, documentId: 'petition',
      template: tpl(), unconfirmed: [],
      citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [],
    } as never)
    const item = gate.items.find((one) => one.id === 'details_missing')
    expect(item?.status).toBe('warn')
    expect(item?.detail).toContain('court')
    const text = messageFor('details_missing')
    expect(text).not.toMatch(/counter affidavit/i)
    expect(text).not.toMatch(/party register/i)
    expect(text).not.toMatch(/sender and addressee addresses/i)
  })

  it('a blocked affidavit other than the counter affidavit is not told it is the counter affidavit', () => {
    for (const id of ['writ_rejoinder_affidavit', 'evidence_affidavit', 'rejoinder',
      'interim_order_application'] as DocumentId[]) {
      const m = withOpeningText(id)
      expect(affidavitOpeningBlankPlaces(m, id, tpl()).length, id).toBeGreaterThan(0)
      const text = messageFor('details_missing')
      expect(text, id).not.toMatch(/counter affidavit/i)
    }
  })

  it('the Hindi sentence uses no addressee word the screens do not use and names no document', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).not.toContain('ग्राही')
    expect(text).not.toContain('प्रेषक')
    expect(text).not.toContain('शपथपत्र')
    expect(text).not.toContain('नोटिस')
  })
})
