// Piece N-2-doctype-v1. Version 1 as two definitions whose data reproduces today's catalogue, slots, sworn and
// required sections and numbering exactly. Fails today: V1_DEFINITIONS is empty.
import { describe, expect, it } from 'vitest'
import type { DocSlot, DocTypeDefinition } from '../doctype'
import { SECTION_CATALOGUE } from '../sections'
import { requiredSectionsFor } from '../buildDocument'
import { V1_DEFINITIONS } from './v1'

const byId = (id: string): DocTypeDefinition => {
  const d = V1_DEFINITIONS.find((x) => x.id === id)
  if (!d) throw new Error(`no definition ${id}`)
  return d
}

// The filing order of the version 1 papers, as a petition and a stay application are filed, with `required` moved to the section definitions.
const PETITION_LAYOUT: DocSlot[] = [
  { kind: 'part', part: 'index', sectionId: null, component: 'index' },
  { kind: 'list_of_dates' },
  { kind: 'model', section: 'synopsis' },
  { kind: 'part', part: 'memo_of_parties', sectionId: null, component: 'memoOfParties' },
  { kind: 'part', part: 'cause_title', sectionId: 'cause_title' },
  { kind: 'model', section: 'facts' },
  { kind: 'model', section: 'grounds' },
  { kind: 'earlier_proceedings' },
  { kind: 'alternative_remedy' },
  { kind: 'model', section: 'prayer' },
  { kind: 'model', section: 'affidavit' },
  { kind: 'part', part: 'verification_block', sectionId: 'verification' },
  { kind: 'part', part: 'advocate_block', sectionId: null },
]
const STAY_LAYOUT: DocSlot[] = [
  { kind: 'part', part: 'index', sectionId: null, component: 'index' },
  { kind: 'part', part: 'stay_title', sectionId: null },
  { kind: 'model', section: 'stay_application' },
  { kind: 'model', section: 'stay_affidavit' },
  { kind: 'part', part: 'verification_block', sectionId: null, closes: 'stay_affidavit' },
  { kind: 'part', part: 'advocate_block', sectionId: null },
]

describe('version 1 definitions', () => {
  it('are exactly petition then stay, confirmed, high court, stay filed with the petition', () => {
    expect(V1_DEFINITIONS.map((d) => [d.id, d.kind, d.version, d.family, d.forum, d.confirmed, d.parent])).toEqual([
      ['petition', 'arzi-doctype', 1, 'petition', 'high_court', true, null],
      ['stay', 'arzi-doctype', 1, 'application', 'high_court', true, 'petition'],
    ])
  })

  it('give back SECTION_CATALOGUE row for row', () => {
    const rows = V1_DEFINITIONS.flatMap((d) => d.sections.map((s) => ({ id: s.key, document: d.id, title: s.title,
      source: s.source, requiresFacts: s.requiresFacts, contextFrom: [...s.contextFrom] })))
    expect(rows).toEqual(SECTION_CATALOGUE.map((s) => ({ ...s, contextFrom: [...s.contextFrom] })))
  })

  it('hold the filing order of buildDocument.ts', () => {
    expect(byId('petition').layout).toEqual(PETITION_LAYOUT)
    expect(byId('stay').layout).toEqual(STAY_LAYOUT)
  })

  it('mark as required exactly what requiredSectionsFor names today', () => {
    for (const id of ['petition', 'stay'] as const) {
      const required = byId(id).sections.filter((s) => s.required).map((s) => s.key)
      expect(required).toEqual(requiredSectionsFor(id))
    }
    expect(byId('petition').sections.find((s) => s.key === 'verification')?.required).toBe(false)
  })

  it('mark as sworn exactly verification, affidavit and stay_affidavit', () => {
    const sworn = V1_DEFINITIONS.flatMap((d) => d.sections.filter((s) => s.sworn).map((s) => s.key))
    expect(sworn).toEqual(['affidavit', 'verification', 'stay_affidavit'])
  })

  it('carry the court template numbering as their default numbering', () => {
    expect(byId('petition').numbering).toEqual({
      facts: { group: 'facts', style: 'arabic' }, grounds: { group: 'grounds', style: 'upper_alpha' },
      prayer: { group: 'prayer', style: 'lower_alpha' }, affidavit: { group: 'affidavit', style: 'arabic' } })
    expect(byId('stay').numbering).toEqual({
      stay_application: { group: 'stay', style: 'arabic' }, stay_affidavit: { group: 'stay_affidavit', style: 'arabic' } })
  })

  it('name the sides as the party register does and ask the seven interview questions on the petition', () => {
    const sides = [{ role: 'petitioner', label: 'Petitioner' }, { role: 'respondent', label: 'Respondent' },
      { role: 'proforma_respondent', label: 'Proforma respondent' }]
    expect(byId('petition').parties).toEqual(sides)
    expect(byId('stay').parties).toEqual(sides)
    expect(byId('petition').questions.map((q) => [q.key, q.interviewKey])).toEqual([
      'territorial_jurisdiction', 'maintainability_alternative_remedy', 'delay', 'earlier_proceedings',
      'necessary_parties', 'urgency', 'deponent_authority'].map((k) => [k, k]))
    for (const q of byId('petition').questions) expect(q.label.trim()).not.toBe('')
    // Lawyer's answer (21 Dec): a stay application offers the Filed under field, optional.
    expect(byId('stay').questions).toEqual([
      { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null }])
  })

  it('show no date fields and no limitation notice, as version 1 does', () => {
    for (const d of V1_DEFINITIONS) {
      expect(d.dateFields).toEqual([])
      expect(d.limitationCheck).toBe(false)
    }
  })
})
