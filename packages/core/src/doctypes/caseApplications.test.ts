// The impleadment and stay vacation applications: structure, what they ask, and what they print. Invented words only.
import { describe, expect, it } from 'vitest'
import { applicationIdsFor } from '../filingApplications'
import { buildRegistry } from '../doctypeRegistry'
import { translate } from '../i18n'
import type { DocTypeDefinition } from '../doctype'
import { CASE_APPLICATION_DEFINITIONS } from './caseApplications'
import { ALL_DEFINITIONS } from './index'

const byId = (id: string): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const IDS = ['other_party_application', 'interim_order_application'] as const

describe('the two applications', () => {
  it('are unconfirmed High Court applications on trial, with their title printed', () => {
    expect(CASE_APPLICATION_DEFINITIONS.map((d) => [d.id, d.title, d.family, d.forum, d.confirmed, d.parent, d.trial, d.titleHeading])).toEqual([
      ['other_party_application', 'Application for impleadment', 'application', 'high_court', false, null, true, true],
      ['interim_order_application', 'Application to vacate the interim order', 'application', 'high_court', false, null, true, true],
    ])
    expect(buildRegistry(ALL_DEFINITIONS).rejected).toEqual([])
  })
  it.each(IDS)('%s has the application, its prayer and a sworn affidavit, numbered on their own', (id) => {
    const d = byId(id)
    expect(d.sections.map((s) => [s.key, s.title, s.source, s.sworn, s.required, s.requiresFacts, s.contextFrom, s.blocksWhenEmpty])).toEqual([
      ['application', 'Application', 'model', false, true, true, [], true],
      ['application_prayer', 'Prayer', 'model', false, true, true, ['application'], true],
      ['application_affidavit', 'Affidavit in support', 'model', true, true, true, ['application', 'application_prayer'], true],
    ])
    expect(d.layout).toEqual([
      { kind: 'part', part: 'cause_title', sectionId: null },
      { kind: 'model', section: 'application' },
      { kind: 'model', section: 'application_prayer' },
      { kind: 'model', section: 'application_affidavit' },
      { kind: 'part', part: 'verification_block', sectionId: null, closes: 'application_affidavit' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ])
    expect(d.numbering).toEqual({
      application: { group: 'application', style: 'arabic' },
      application_prayer: { group: 'application_prayer', style: 'arabic' },
      application_affidavit: { group: 'application_affidavit', style: 'arabic' },
    })
    expect(d.limitationCheck).toBe(false)
  })
  it('the impleadment application asks who is to be added and why, and names that person in the register', () => {
    const d = byId('other_party_application')
    expect(d.parties).toEqual([{ role: 'petitioner', label: 'Petitioner' }, { role: 'respondent', label: 'Respondent' },
      { role: 'other_person', label: 'Person to be added' }])
    expect(d.questions.map((q) => [q.key, q.label, q.kind ?? 'text', q.required ?? false])).toEqual([
      ['filed_under', 'Filed under (section, order or rule, and the Act)', 'text', false],
      ['main_case', 'In which pending case is this application filed?', 'text', true],
      ['made_by_new_party', 'Is the person to be added making this application?', 'yes_no', false],
      ['added_as', 'Is the person to be added as a petitioner or as a respondent?', 'text', true],
      ['connection', 'How is this person connected with the case?', 'text', false],
      ['why_needed', 'Why can the case not be decided fully without this person?', 'text', false],
    ])
    expect(d.dateFields).toEqual([])
  })
  it('the stay vacation application asks about the order, the copies, the hearing and the grounds', () => {
    const d = byId('interim_order_application')
    expect(d.parties).toEqual([{ role: 'petitioner', label: 'Petitioner' }, { role: 'respondent', label: 'Respondent' }])
    expect(d.questions.map((q) => [q.key, q.label, q.kind ?? 'text', q.required ?? false])).toEqual([
      ['filed_under', 'Filed under (section, order or rule, and the Act)', 'text', false],
      ['main_case', 'In which pending case is this application filed?', 'text', true],
      ['interim_order', 'What does the interim order say?', 'text', true],
      ['copies_received', 'Were copies of the petition and its papers given to you before the order?', 'yes_no', false],
      ['heard_before_order', 'Were you heard before the order was made?', 'yes_no', false],
      ['grounds_to_vacate', 'Why should the order be vacated or changed?', 'text', false],
      ['urgency', 'What harm does the order cause while it stands?', 'text', false],
    ])
    expect(d.questions.find((q) => q.key === 'urgency')?.interviewKey).toBe('urgency')
    expect(d.dateFields).toEqual([
      { key: 'interim_order_date', label: 'Date of the interim order', required: true },
      { key: 'copy_given_date', label: 'Date a copy of this application was given to the other side', required: false },
    ])
  })
  it.each(IDS)('%s holds no period, rule number or case name', (id) => {
    const d = byId(id)
    // The impleadment suggests the lawyer-prescribed provision with the rule number left blank; it is the only
    // provision-shaped text in the two definitions, and the stay vacation suggests none.
    const filedUnder = d.questions.find((q) => q.key === 'filed_under')
    expect(filedUnder?.defaultAnswer).toBe(id === 'other_party_application'
      ? 'Order I Rule __ of the Code of Civil Procedure, 1908' : undefined)
    const withoutDefault = { ...d, questions: d.questions.map((q) => {
      if (q.key !== 'filed_under' || q.defaultAnswer === undefined) return q
      const { defaultAnswer: _omitted, ...rest } = q
      return rest
    }) }
    const text = JSON.stringify(withoutDefault)
    expect(text).not.toMatch(/\b(days?|weeks?|months?|years?)\b/i)
    expect(text).not.toMatch(/\b(Order|Rule|Article|Section) [IVX\d]/)
    expect(text).not.toMatch(/@|\bv\.\s|\bAIR\b|\bSCC\b/)
  })
  it.each(IDS)('%s is not offered as the application of another paper, but its own draft names it', (id) => {
    expect(applicationIdsFor('petition')).not.toContain(id)
    expect(applicationIdsFor('second_appeal')).not.toContain(id)
    expect(applicationIdsFor(id)).toContain(id)
  })
  it.each(IDS)('%s has every word of the screen in English and Hindi', (id) => {
    const d = byId(id)
    const keys = [`doctype.title.${id}`, `doctype.short.${id}`, ...d.dateFields.map((f) => `doctype.date.${f.key}`)]
    for (const key of keys) {
      expect(translate('en', key), key).not.toBe(key)
      expect(translate('hi', key), key).toMatch(/[\u0900-\u097F]/)
    }
    expect(translate('en', `doctype.title.${id}`)).toBe(d.title)
    for (const f of d.dateFields) expect(translate('en', `doctype.date.${f.key}`)).toBe(f.label)
    // A question reads its own words for this type first, then the shared ones.
    for (const q of d.questions) {
      const own = `doctype.question.${id}.${q.key}`
      const shared = `doctype.question.${q.key}`
      const key = translate('en', own) === own ? shared : own
      expect(translate('en', key), key).toBe(q.label)
      expect(translate('hi', key), key).toMatch(/[\u0900-\u097F]/)
    }
  })
})
