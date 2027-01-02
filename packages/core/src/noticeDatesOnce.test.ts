// A notice prints each date the advocate entered once. The notice date stands in the head Dated line, so no
// second date line repeats it; the other entered dates print under their own labels in the draft's language and
// numeral script. Both notices, English and Hindi. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { buildPart } from './parts'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const matterFor = (docTypeId: string, dateValues: Record<string, string>, extra?: Partial<MatterBodyV1>): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId,
  paperLayout: 2,
  docAnswers: {
    filed_under: docTypeId === 'notice_tpa_106' ? 'Section 106 of the Invented Act' : 'Section 138 of the Invented Act',
    sender_label: docTypeId === 'notice_tpa_106' ? 'Landlord' : 'Payee',
  },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  dateValues,
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1-s', text: 'Invented notice subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p2-b', text: 'Invented notice body.', factIds: [], basis: null }] }] },
  } as never,
  ...extra,
})

const printed = (m: MatterBodyV1, document: string): string => {
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented notice', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return JSON.stringify(doc.sections)
}

const count = (text: string, part: string): number => text.split(part).length - 1

const NOTICE_106 = { tenancy_start_date: '2024-01-15', notice_date: '2026-12-20' }
const NOTICE_138 = {
  cheque_date: '2026-10-13', presentation_date: '2026-11-02',
  return_memo_date: '2026-10-20', notice_date: '2026-12-01',
}

describe('each entered date of a notice prints once', () => {
  it('prints the notice date of notice_tpa_106 only in the head Dated line in English', () => {
    const text = printed(matterFor('notice_tpa_106', NOTICE_106), 'notice_tpa_106')
    expect(count(text, '20 December 2026')).toBe(1)
    expect(text).not.toContain('Date of the notice')
  })

  it('prints the notice date of notice_tpa_106 only in the head Dated line in Hindi with Devanagari numerals', () => {
    const m = matterFor('notice_tpa_106', NOTICE_106, { draftLanguage: 'hi', draftNumerals: 'devanagari' })
    const text = printed(m, 'notice_tpa_106')
    expect(count(text, '२० दिसंबर २०२६')).toBe(1)
    expect(text).not.toContain('नोटिस की तिथि')
  })

  it('prints the notice date of notice_ni_138 once with all four dates entered in English', () => {
    const text = printed(matterFor('notice_ni_138', NOTICE_138), 'notice_ni_138')
    expect(count(text, '1 December 2026')).toBe(1)
    expect(text).not.toContain('Date of the notice')
    for (const line of ["Date on the cheque: 13 October 2026", 'Date the cheque was presented: 2 November 2026',
      "Date of the bank's return memo: 20 October 2026"]) {
      expect(count(text, line), line).toBeLessThanOrEqual(1)
    }
  })

  it('prints the notice date of notice_ni_138 once in Hindi and gives each entered date its Hindi label and numerals', () => {
    const m = matterFor('notice_ni_138', NOTICE_138, { draftLanguage: 'hi', draftNumerals: 'devanagari' })
    const text = printed(m, 'notice_ni_138')
    expect(count(text, '१ दिसंबर २०२६')).toBe(1)
    expect(text).not.toContain('नोटिस की तिथि')
    for (const line of [
      'चेक की तिथि (Date on the cheque): १३ अक्टूबर २०२६',
      'चेक प्रस्तुत करने की तिथि (Date the cheque was presented): २ नवंबर २०२६',
      'बैंक के वापसी मेमो की तिथि (Date of the bank’s return memo): २० अक्टूबर २०२६',
    ]) {
      expect(count(text, line), line).toBeLessThanOrEqual(1)
    }
  })
})
