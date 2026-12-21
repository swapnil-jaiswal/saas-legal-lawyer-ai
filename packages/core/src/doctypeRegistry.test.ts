// Piece N-1-doctype-registry. Fails today: every function is a stub.
import { describe, expect, it } from 'vitest'
import type { DocTypeDefinition } from './doctype'
import {
  buildRegistry, catalogueOf, definitionById, requiredSectionsOf, resolveSlots, standardPartsOf, swornSectionsOf,
  validateDefinition,
} from './doctypeRegistry'

const mini = (over: Partial<DocTypeDefinition> = {}): DocTypeDefinition => ({
  kind: 'arzi-doctype', version: 1, id: 'sample_application', title: 'Sample application', family: 'application',
  forum: 'high_court', confirmed: false, parent: null,
  parties: [{ role: 'petitioner', label: 'Applicant' }, { role: 'respondent', label: 'Opposite party' }],
  sections: [
    { key: 'cause_title', title: 'Cause title', source: 'code', sworn: false, required: false, requiresFacts: false, contextFrom: [] },
    { key: 'application', title: 'Application', source: 'model', sworn: false, required: true, requiresFacts: true, contextFrom: [] },
    { key: 'application_affidavit', title: 'Affidavit', source: 'model', sworn: true, required: true, requiresFacts: true,
      contextFrom: ['application'] },
  ],
  layout: [
    { kind: 'part', part: 'cause_title', sectionId: 'cause_title' },
    { kind: 'model', section: 'application' },
    { kind: 'model', section: 'application_affidavit' },
    { kind: 'part', part: 'verification_block', sectionId: null },
    { kind: 'part', part: 'advocate_block', sectionId: null },
  ],
  questions: [{ key: 'urgency', label: 'Why is it urgent?', interviewKey: 'urgency' }],
  dateFields: [{ key: 'order_date', label: 'Date of the order', required: true }],
  limitationCheck: true,
  numbering: { application: { group: 'application', style: 'arabic' } },
  ...over,
})

const errorsOf = (raw: unknown): string[] => {
  const r = validateDefinition(raw)
  return r.ok ? [] : r.errors
}

describe('validateDefinition', () => {
  it('accepts a well-formed definition and returns a copy, not the input', () => {
    const raw = mini()
    const r = validateDefinition(raw)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.definition).toEqual(raw)
    expect(r.definition).not.toBe(raw)
    expect(r.definition.sections).not.toBe(raw.sections)
  })

  it('never throws on data that is not an object', () => {
    for (const raw of [null, undefined, 7, 'x', []]) expect(errorsOf(raw)).toEqual(['invalid doctype: root (not an object)'])
  })

  it.each([
    ['kind', { kind: 'arzi-template' }, 'invalid doctype: kind (unexpected value)'],
    ['version', { version: 2 }, 'invalid doctype: version (unexpected value)'],
    ['id with a capital', { id: 'Sample' }, 'invalid doctype: id (not a key)'],
    ['id with a dash', { id: 'sample-application' }, 'invalid doctype: id (not a key)'],
    ['id of 41 characters', { id: 'a'.repeat(41) }, 'invalid doctype: id (not a key)'],
    ['family', { family: 'suit' }, 'invalid doctype: family (unexpected value)'],
    ['forum', { forum: 'supreme_court' }, 'invalid doctype: forum (unexpected value)'],
    ['confirmed as text', { confirmed: 'no' }, 'invalid doctype: confirmed (not a boolean)'],
  ] as [string, Partial<DocTypeDefinition>, string][])('refuses a bad %s', (_n, over, error) => {
    expect(errorsOf({ ...mini(), ...over })).toContain(error)
  })

  it('accepts an id of exactly 40 characters', () => {
    expect(errorsOf(mini({ id: 'a'.repeat(40) }))).toEqual([])
  })

  it('refuses a repeated section key, naming the second one', () => {
    const d = mini()
    const sections = [...d.sections, { ...d.sections[1]!, title: 'Again' }]
    expect(errorsOf({ ...d, sections })).toContain('invalid doctype: sections.3.key (repeated key)')
  })

  it('refuses context from a section the definition does not have (no parent)', () => {
    const d = mini()
    const sections = d.sections.map((s, i) => (i === 1 ? { ...s, contextFrom: ['facts'] } : s))
    expect(errorsOf({ ...d, sections })).toContain('invalid doctype: sections.1.contextFrom.0 (unknown section)')
  })

  it('leaves context from an unknown key to the registry when the definition has a parent', () => {
    const d = mini({ parent: 'petition' })
    const sections = d.sections.map((s, i) => (i === 1 ? { ...s, contextFrom: ['facts'] } : s))
    expect(errorsOf({ ...d, sections })).toEqual([])
  })

  it('refuses a layout slot that names an unknown section or part', () => {
    const d = mini()
    const layout = [{ kind: 'part', part: 'cover_page', sectionId: null }, { kind: 'model', section: 'nope' }, ...d.layout]
    const errors = errorsOf({ ...d, layout })
    expect(errors).toContain('invalid doctype: layout.0.part (unexpected value)')
    expect(errors).toContain('invalid doctype: layout.1.section (unknown section)')
  })

  it('refuses a model slot for a section written by code', () => {
    const d = mini()
    const layout = [...d.layout, { kind: 'model', section: 'cause_title' }]
    expect(errorsOf({ ...d, layout })).toContain('invalid doctype: layout.5.section (not a model section)')
  })

  it('refuses two sides with one role, a repeated date field and numbering for no section', () => {
    const d = mini()
    const errors = errorsOf({ ...d,
      parties: [...d.parties, { role: 'petitioner', label: 'Second applicant' }],
      dateFields: [...d.dateFields, { key: 'order_date', label: 'Again', required: false }],
      numbering: { ...d.numbering, nope: { group: 'x', style: 'arabic' } } })
    expect(errors).toContain('invalid doctype: parties.2.role (repeated role)')
    expect(errors).toContain('invalid doctype: dateFields.1.key (repeated key)')
    expect(errors).toContain('invalid doctype: numbering.nope (not a section)')
  })

  it('reports every fault at once, not only the first', () => {
    expect(errorsOf({ ...mini(), kind: 'x', id: 'X' }).length).toBeGreaterThanOrEqual(2)
  })

  it('accepts the two question kinds and refuses any other value', () => {
    const question = (kind: unknown) => ({ ...mini(),
      questions: [{ key: 'urgency', label: 'Why?', interviewKey: null, kind }] })
    expect(errorsOf(question('text'))).toEqual([])
    expect(errorsOf(question('yes_no'))).toEqual([])
    expect(errorsOf(question('yesno'))).toContain('invalid doctype: questions.0.kind (unexpected value)')
    expect(errorsOf(question(7))).toContain('invalid doctype: questions.0.kind (unexpected value)')
  })

  it('accepts a well-formed title variant and refuses malformed ones', () => {
    const base = { ...mini(), questions: [{ key: 'urgency', label: 'Why?', interviewKey: null, kind: 'yes_no' }] }
    expect(errorsOf({ ...base,
      titleVariants: [{ question: 'urgency', answer: true, title: 'Urgent application' }] })).toEqual([])
    expect(errorsOf({ ...base, titleVariants: 'x' }))
      .toContain('invalid doctype: titleVariants (not a list)')
    expect(errorsOf({ ...base, titleVariants: ['x'] }))
      .toContain('invalid doctype: titleVariants.0 (not a title variant)')
    expect(errorsOf({ ...base, titleVariants: [{ question: 'urgency', answer: 'yes', title: 'A title' }] }))
      .toContain('invalid doctype: titleVariants.0.answer (not a boolean)')
    expect(errorsOf({ ...base, titleVariants: [{ question: 'missing', answer: true, title: 'A title' }] }))
      .toContain('invalid doctype: titleVariants.0.question (unknown question)')
    expect(errorsOf({ ...base, titleVariants: [{ answer: true, title: 'A title' }] }))
      .toContain('invalid doctype: titleVariants.0.question (not a key)')
    expect(errorsOf({ ...base, titleVariants: [{ question: 'urgency', answer: true, title: 7 }] }))
      .toContain('invalid doctype: titleVariants.0.title (not a string)')
    expect(errorsOf({ ...base, titleVariants: [{ question: 'urgency', answer: true, title: '  ' }] }))
      .toContain('invalid doctype: titleVariants.0.title (empty)')
  })
})

describe('buildRegistry and definitionById', () => {
  const parent = mini({ id: 'base_petition', family: 'petition', limitationCheck: false })
  const child = mini({ id: 'child_application', parent: 'base_petition',
    sections: [{ key: 'child_part', title: 'Child', source: 'model', sworn: false, required: true, requiresFacts: true,
      contextFrom: ['application', 'child_part'] }],
    layout: [{ kind: 'model', section: 'child_part' }], numbering: {} })

  it('keeps good definitions in order and rejects a repeated id by its index', () => {
    const r = buildRegistry([parent, child, mini({ id: 'base_petition' })])
    expect(r.definitions.map((d) => d.id)).toEqual(['base_petition', 'child_application'])
    expect(r.rejected).toEqual([{ index: 2, errors: ['invalid doctype: id (repeated id)'] }])
    expect(definitionById(r, 'child_application')?.title).toBe('Sample application')
    expect(definitionById(r, 'missing')).toBeNull()
  })

  it('rejects an unknown parent and a child context key found in neither the child nor the parent', () => {
    const orphan = mini({ id: 'orphan', parent: 'nobody' })
    const badChild = { ...child, id: 'bad_child', sections: [{ ...child.sections[0]!, contextFrom: ['facts'] }] }
    const r = buildRegistry([orphan, parent, badChild])
    expect(r.rejected).toEqual([
      { index: 0, errors: ['invalid doctype: parent (unknown parent)'] },
      { index: 2, errors: ['invalid doctype: sections.0.contextFrom.0 (unknown section)'] },
    ])
  })

  it('rejects a child that reuses a section key of its parent', () => {
    const clash = { ...child, id: 'clash', sections: [{ ...child.sections[0]!, key: 'application', contextFrom: [] }],
      layout: [{ kind: 'model', section: 'application' }] }
    expect(buildRegistry([parent, clash]).rejected).toEqual([
      { index: 1, errors: ['invalid doctype: sections.0.key (repeated in parent)'] }])
  })

  it('a parent listed after its child still counts', () => {
    expect(buildRegistry([child, parent]).rejected).toEqual([])
  })

  it('rejects definitions with a malformed question kind or title variant', () => {
    const badKind = { ...mini({ id: 'bad_kind' }),
      questions: [{ key: 'urgency', label: 'Why?', interviewKey: null, kind: 'yesno' }] }
    const badVariant = { ...mini({ id: 'bad_variant' }),
      titleVariants: [{ question: 'urgency', answer: 'yes', title: 'A title' }] }
    const r = buildRegistry([badKind, badVariant])
    expect(r.definitions).toEqual([])
    expect(r.rejected).toEqual([
      { index: 0, errors: ['invalid doctype: questions.0.kind (unexpected value)'] },
      { index: 1, errors: ['invalid doctype: titleVariants.0.question (not a yes/no question)',
        'invalid doctype: titleVariants.0.answer (not a boolean)'] },
    ])
  })
})

describe('readers', () => {
  const d = mini()
  it('catalogueOf gives the v1 SectionSpec shape, document order, copies of contextFrom', () => {
    const rows = catalogueOf([d])
    expect(rows).toEqual([
      { id: 'cause_title', document: 'sample_application', title: 'Cause title', source: 'code', requiresFacts: false, contextFrom: [] },
      { id: 'application', document: 'sample_application', title: 'Application', source: 'model', requiresFacts: true, contextFrom: [] },
      { id: 'application_affidavit', document: 'sample_application', title: 'Affidavit', source: 'model', requiresFacts: true,
        contextFrom: ['application'] },
    ])
    expect(rows[2]!.contextFrom).not.toBe(d.sections[2]!.contextFrom)
  })

  it('resolveSlots adds required from the section and keeps part slots as they are', () => {
    expect(resolveSlots(d)).toEqual([
      { kind: 'part', part: 'cause_title', sectionId: 'cause_title' },
      { kind: 'model', section: 'application', required: true },
      { kind: 'model', section: 'application_affidavit', required: true },
      { kind: 'part', part: 'verification_block', sectionId: null },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ])
    const optional = mini({ sections: d.sections.map((s) => (s.key === 'application' ? { ...s, required: false } : s)) })
    expect(resolveSlots(optional)[1]).toEqual({ kind: 'model', section: 'application', required: false })
  })

  it('requiredSectionsOf lists required model slots in layout order, never a code or part section', () => {
    expect(requiredSectionsOf(d)).toEqual(['application', 'application_affidavit'])
    const codeRequired = mini({ sections: d.sections.map((s) => (s.key === 'cause_title' ? { ...s, required: true } : s)) })
    expect(requiredSectionsOf(codeRequired)).toEqual(['application', 'application_affidavit'])
  })

  it('swornSectionsOf collects sworn keys across definitions once each, in order', () => {
    const other = mini({ id: 'other', sections: [...d.sections,
      { key: 'verification', title: 'Verification', source: 'model', sworn: true, required: false, requiresFacts: false, contextFrom: [] }] })
    expect(swornSectionsOf([d, other])).toEqual(['application_affidavit', 'verification'])
    expect(swornSectionsOf([])).toEqual([])
  })

  it('standardPartsOf lists the parts in layout order without repeats', () => {
    const twice = mini({ layout: [...d.layout, { kind: 'part', part: 'advocate_block', sectionId: null }] })
    expect(standardPartsOf(twice)).toEqual(['cause_title', 'verification_block', 'advocate_block'])
  })
})
