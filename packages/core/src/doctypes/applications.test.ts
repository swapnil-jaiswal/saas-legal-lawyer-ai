// Piece N-3-doctype-applications. Fails today: APPLICATION_DEFINITIONS is empty.
import { describe, expect, it } from 'vitest'
import type { DocTypeDefinition } from '../doctype'
import { translate } from '../i18n'
import { APPLICATION_DEFINITIONS } from './applications'
import { paragraphLabels } from '../paragraphLabels'
import { emptyMatter } from '../matterOps'

const KEY = /^[a-z][a-z0-9_]{0,39}$/
// The structural rules every definition keeps, checked here without the registry so this file stands alone.
const assertWellFormed = (d: DocTypeDefinition): void => {
  expect(d.kind).toBe('arzi-doctype')
  expect(d.version).toBe(1)
  expect(d.id).toMatch(KEY)
  expect(d.confirmed).toBe(false)
  expect(d.parent).toBeNull()
  const keys = d.sections.map((s) => s.key)
  expect(new Set(keys).size).toBe(keys.length)
  for (const k of keys) expect(k).toMatch(KEY)
  for (const s of d.sections) for (const c of s.contextFrom) expect(keys).toContain(c)
  for (const slot of d.layout) {
    if (slot.kind === 'model') {
      expect(keys).toContain(slot.section)
      expect(d.sections.find((s) => s.key === slot.section)?.source).toBe('model')
    }
    if (slot.kind === 'part' && slot.sectionId !== null) expect(keys).toContain(slot.sectionId)
  }
  // Every model section is printed somewhere.
  for (const s of d.sections.filter((x) => x.source === 'model')) {
    expect(d.layout.some((slot) => (slot.kind === 'model' && slot.section === s.key)
      || (slot.kind === 'part' && slot.sectionId === s.key))).toBe(true)
  }
  const roles = d.parties.map((p) => p.role)
  expect(new Set(roles).size).toBe(roles.length)
  const dates = d.dateFields.map((f) => f.key)
  expect(new Set(dates).size).toBe(dates.length)
  for (const k of Object.keys(d.numbering)) expect(keys).toContain(k)
  // Neutral placeholders: no period, no section of a statute as a number of days, no citation, no address.
  const text = JSON.stringify(d)
  expect(text).not.toMatch(/\bdays?\b/i)
  expect(text).not.toMatch(/\b(months?|years?)\b/i)
  expect(text).not.toMatch(/@|\bv\.\s|\bvs\.?\s|\bAIR\b|\bSCC\b/)
}
const sworn = (d: DocTypeDefinition): string[] => d.sections.filter((s) => s.sworn).map((s) => s.key)
const parts = (d: DocTypeDefinition): string[] => d.layout.flatMap((s) => (s.kind === 'part' ? [s.part] : []))

const byId = (id: string): DocTypeDefinition => {
  const d = APPLICATION_DEFINITIONS.find((x) => x.id === id)
  if (!d) throw new Error(`no definition ${id}`)
  return d
}

describe('application definitions', () => {
  it('are the seven applications, in this order', () => {
    expect(APPLICATION_DEFINITIONS.map((d) => d.id)).toEqual(['misc_application', 'condonation_application',
      'early_hearing_application', 'amendment_application', 'substitution_application',
      'interim_relief_application', 'injunction_application'])
  })

  it('mark the Filed under question as required on every application', () => {
    for (const d of APPLICATION_DEFINITIONS) {
      const question = d.questions.find((one) => one.key === 'filed_under')
      expect(question?.required, d.id).toBe(true)
    }
  })

  it('are well formed, unconfirmed neutral placeholders in a court', () => {
    for (const d of APPLICATION_DEFINITIONS) {
      assertWellFormed(d)
      expect(d.family).toBe('application')
      expect(d.forum).not.toBe('no_forum')
    }
  })

  it('each carries a sworn, required affidavit printed after the application, and the standard closing parts', () => {
    for (const d of APPLICATION_DEFINITIONS) {
      expect(sworn(d)).toHaveLength(1)
      const affidavit = d.sections.find((s) => s.sworn)!
      expect(affidavit.source).toBe('model')
      expect(affidavit.required).toBe(true)
      expect(parts(d)[0]).toBe('cause_title')
      expect(parts(d).slice(-2)).toEqual(['verification_block', 'advocate_block'])
      const order = d.layout.flatMap((s) => (s.kind === 'model' ? [s.section] : []))
      expect(order[order.length - 1]).toBe(affidavit.key)
      expect(order.length).toBeGreaterThanOrEqual(2)
      expect(parts(d)).not.toContain('stay_title')
      expect(parts(d)).not.toContain('index')
    }
  })

  it('sides are applicant and opposite party, except the injunction application in a suit', () => {
    for (const d of APPLICATION_DEFINITIONS) {
      // Decision (injunction-app-2): an injunction is sought in a suit, so it names plaintiff and defendant.
      expect(d.parties, d.id).toEqual(d.id === 'injunction_application'
        ? [{ role: 'petitioner', label: 'Plaintiff' }, { role: 'respondent', label: 'Defendant' }]
        : [{ role: 'petitioner', label: 'Applicant' }, { role: 'respondent', label: 'Opposite party' }])
    }
  })

  it('condonation of delay shows dates and the limitation notice, and computes nothing', () => {
    const d = byId('condonation_application')
    expect(d.limitationCheck).toBe(true)
    expect(d.dateFields.map((f) => [f.key, f.required])).toEqual([
      ['order_date', true], ['knowledge_date', false], ['filing_date', false]])
    expect(d.questions.map((q) => q.key)).toContain('delay')
    expect(d.questions.find((q) => q.key === 'delay')?.interviewKey).toBe('delay')
  })

  it('substitution asks for the date of death and shows the limitation notice', () => {
    const d = byId('substitution_application')
    expect(d.limitationCheck).toBe(true)
    expect(d.dateFields.map((f) => f.key)).toEqual(['death_date', 'knowledge_date'])
    // Decision (p2-filed-under): every application asks the provision it is filed under first.
    expect(d.questions.map((q) => q.key)).toEqual(['filed_under', 'deceased_party', 'deceased_side',
      'legal_representatives', 'setting_aside_abatement', 'right_to_sue_survives', 'abatement_reason'])
    for (const q of d.questions) expect(q.interviewKey).toBeNull()
  })

  it('substitution asks a yes/no question about setting aside abatement and changes its title when yes', () => {
    const d = byId('substitution_application')
    const q = d.questions.find((x) => x.key === 'setting_aside_abatement')
    expect(q?.label).toBe('Is setting aside of abatement also sought?')
    expect(q?.kind).toBe('yes_no')
    expect(d.titleVariants).toEqual([{
      question: 'setting_aside_abatement',
      answer: true,
      title: 'Application for substitution and for setting aside abatement',
    }])
  })

  it('numbers the interim relief prayer 1, 2, 3 rather than the petition prayer rule', () => {
    const d = byId('interim_relief_application')
    const prayer = d.sections.find((s) => s.title === 'Prayer')!
    const matter = {
      ...emptyMatter(),
      sections: {
        [prayer.key]: {
          sectionId: prayer.key, status: 'approved' as const, currentRev: 1, staleBecause: null,
          revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null,
            promptVersion: null, paragraphs: [
              { id: 'ip1', text: 'Invented first prayer.', factIds: [], basis: 'records' as const },
              { id: 'ip2', text: 'Invented second prayer.', factIds: [], basis: 'records' as const },
            ] }],
        },
      },
    }
    const labels = paragraphLabels(matter, 'interim_relief_application', {
      prayer: { group: 'prayer', style: 'lower_alpha' },
    })
    expect([...labels.entries()]).toEqual([['ip1', '1'], ['ip2', '2']])
  })

  it('interim relief applies in a pending case and prays in a numbered paragraph', () => {
    const d = byId('interim_relief_application')
    expect(d.title).toBe('Interim relief application')
    expect(d.limitationCheck).toBe(false)
    expect(d.dateFields).toEqual([])
    // Decision (p2-filed-under): every application asks the provision it is filed under first.
    expect(d.questions).toEqual([
      { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null, required: true, notAName: true },
      { key: 'main_case', label: 'In which pending case is this application filed?', interviewKey: null },
      { key: 'interim_relief', label: 'What interim relief is sought?', interviewKey: null },
      { key: 'urgency', label: 'Why is the interim relief urgent?', interviewKey: 'urgency' },
    ])
    expect(d.sections.map((s) => s.key)).toEqual(['application', 'interim_prayer', 'application_affidavit'])
    const prayer = d.sections.find((s) => s.key === 'interim_prayer')!
    expect(prayer.source).toBe('model')
    expect(prayer.sworn).toBe(false)
    expect(prayer.required).toBe(true)
    expect(d.layout.flatMap((slot) => (slot.kind === 'model' ? [slot.section] : [])))
      .toEqual(['application', 'interim_prayer', 'application_affidavit'])
    expect(d.numbering.interim_prayer).toEqual({ group: 'interim_prayer', style: 'arabic' })
  })

  it('interim relief asks for the pending case, the relief and its urgency in English and in Hindi', () => {
    const d = byId('interim_relief_application')
    for (const q of d.questions) {
      const generic = `doctype.question.${q.key}`
      const typed = `doctype.question.${d.id}.${q.key}`
      const key = translate('en', typed) !== typed ? typed : generic
      expect(translate('en', key), q.key).toBe(q.label)
      expect(translate('hi', key), q.key).toMatch(/[\u0900-\u097F]/)
      expect(translate('hi', key), q.key).not.toBe(q.label)
    }
  })

  it('amendment asks for the proposed amendment; early hearing asks why it is urgent', () => {
    expect(byId('amendment_application').questions.map((q) => q.key)).toEqual(['filed_under', 'proposed_amendment'])
    expect(byId('early_hearing_application').questions.map((q) => [q.key, q.interviewKey])).toEqual([['filed_under', null], ['urgency', 'urgency']])
  })

  it('only condonation and substitution show the limitation notice', () => {
    expect(APPLICATION_DEFINITIONS.filter((d) => d.limitationCheck).map((d) => d.id))
      .toEqual(['condonation_application', 'substitution_application'])
  })

  it('number every model section that is not sworn in arabic numerals, in a group of its own', () => {
    const SHARED_INJUNCTION = ['brief_facts', 'prima_facie_case', 'balance_of_convenience', 'irreparable_injury',
      'urgency_and_ex_parte_relief']
    for (const d of APPLICATION_DEFINITIONS) {
      for (const s of d.sections.filter((x) => x.source === 'model')) {
        if (d.id === 'injunction_application') {
          expect(d.numbering[s.key]).toEqual({ group: SHARED_INJUNCTION.includes(s.key) ? 'application' : s.key,
            style: 'arabic', prefix: '', suffix: '.' })
        } else {
          expect(d.numbering[s.key]).toEqual({ group: s.key, style: 'arabic' })
        }
      }
    }
  })
})
