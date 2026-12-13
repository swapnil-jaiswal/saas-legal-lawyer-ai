// Piece N-1-doctype-registry: the hard edges beyond the given test. Fixtures are invented.
import { describe, expect, it } from 'vitest'
import type { DocSectionDef, DocSlot, DocTypeDefinition } from './doctype'
import { buildRegistry, resolveSlots, validateDefinition } from './doctypeRegistry'

const base = (over: Partial<DocTypeDefinition> = {}): DocTypeDefinition => ({
  kind: 'arzi-doctype', version: 1, id: 'sample_application', title: 'Sample application', family: 'application',
  forum: 'high_court', confirmed: false, parent: null,
  parties: [{ role: 'petitioner', label: 'Applicant' }, { role: 'respondent', label: 'Opposite party' }],
  sections: [
    { key: 'cause_title', title: 'Cause title', source: 'code', sworn: false, required: false, requiresFacts: false, contextFrom: [] },
    { key: 'sample_body', title: 'Body', source: 'model', sworn: false, required: true, requiresFacts: true, contextFrom: [] },
    { key: 'sample_affidavit', title: 'Affidavit', source: 'model', sworn: true, required: true, requiresFacts: true,
      contextFrom: ['sample_body'] },
  ],
  layout: [
    { kind: 'part', part: 'cause_title', sectionId: 'cause_title' },
    { kind: 'model', section: 'sample_body' },
    { kind: 'model', section: 'sample_affidavit' },
    { kind: 'part', part: 'verification_block', sectionId: null },
  ],
  questions: [{ key: 'urgency', label: 'Why is it urgent?', interviewKey: 'urgency' }],
  dateFields: [{ key: 'order_date', label: 'Date of the order', required: true }],
  limitationCheck: true,
  numbering: { sample_body: { group: 'sample_body', style: 'arabic' } },
  ...over,
})

const errorsOf = (raw: unknown): string[] => {
  const r = validateDefinition(raw)
  return r.ok ? [] : r.errors
}

describe('data of the wrong shape is refused, never thrown on', () => {
  it('refuses an array, a number, a string and null at the root', () => {
    for (const raw of [[], [base()], 0, '', null, undefined]) {
      expect(errorsOf(raw)).toEqual(['invalid doctype: root (not an object)'])
    }
  })

  it('refuses sections given as an object', () => {
    const d = base()
    const errors = errorsOf({ ...d, sections: { cause_title: d.sections[0] } })
    expect(errors).toContain('invalid doctype: sections (not a list)')
  })

  it('refuses a section whose contextFrom is a string', () => {
    const d = base()
    const sections = d.sections.map((s) => (s.key === 'sample_affidavit' ? { ...s, contextFrom: 'sample_body' } : s))
    expect(errorsOf({ ...d, sections })).toContain('invalid doctype: sections.2.contextFrom (not a list)')
  })

  it('refuses a section that is not an object and a layout slot that is not an object', () => {
    const d = base()
    const sections = [...d.sections, 'sample_extra']
    const layout = [...d.layout, 7]
    const errors = errorsOf({ ...d, sections, layout })
    expect(errors).toContain('invalid doctype: sections.3 (not a section)')
    expect(errors).toContain('invalid doctype: layout.4 (not a slot)')
  })

  it('refuses a layout slot of an unknown kind and a component it does not know', () => {
    const d = base()
    const layout = [...d.layout, { kind: 'cover_page' }, { kind: 'part', part: 'index', sectionId: null, component: 'cover' }]
    const errors = errorsOf({ ...d, layout })
    expect(errors).toContain('invalid doctype: layout.4.kind (unexpected value)')
    expect(errors).toContain('invalid doctype: layout.5.component (unexpected value)')
  })
})

describe('a parent settles what a child may not', () => {
  it('rejects a child whose parent was itself refused', () => {
    const badParent = base({ id: 'bad_parent', family: 'suit' as never })
    const child = base({ id: 'sample_child', parent: 'bad_parent', sections: [], layout: [], numbering: {} })
    const r = buildRegistry([badParent, child])
    expect(r.definitions).toEqual([])
    expect(r.rejected).toEqual([
      { index: 0, errors: ['invalid doctype: family (unexpected value)'] },
      { index: 1, errors: ['invalid doctype: parent (unknown parent)'] },
    ])
  })

  it('rejects both halves of a cycle instead of looping for ever', () => {
    const a = base({ id: 'cycle_a', parent: 'cycle_b', sections: [], layout: [], numbering: {} })
    const b = base({ id: 'cycle_b', parent: 'cycle_a', sections: [], layout: [], numbering: {} })
    const r = buildRegistry([a, b])
    expect(r.definitions).toEqual([])
    expect(r.rejected).toEqual([
      { index: 0, errors: ['invalid doctype: parent (unknown parent)'] },
      { index: 1, errors: ['invalid doctype: parent (unknown parent)'] },
    ])
  })

  it('rejects a child of a parent that failed its cross-check', () => {
    const parent = base({ id: 'good_parent' })
    const broken = base({ id: 'broken_child', parent: 'good_parent',
      sections: [{ key: 'broken_part', title: 'Body', source: 'model', sworn: false, required: true, requiresFacts: true,
        contextFrom: ['nowhere'] }], layout: [], numbering: {} })
    const grandchild = base({ id: 'sample_grandchild', parent: 'broken_child', sections: [], layout: [], numbering: {} })
    const r = buildRegistry([parent, broken, grandchild])
    expect(r.definitions.map((d) => d.id)).toEqual(['good_parent'])
    expect(r.rejected).toEqual([
      { index: 1, errors: ['invalid doctype: sections.0.contextFrom.0 (unknown section)'] },
      { index: 2, errors: ['invalid doctype: parent (unknown parent)'] },
    ])
  })
})

describe('the result is a copy of the data', () => {
  it('gives back a definition a caller may edit without touching the input', () => {
    const raw = base()
    const r = validateDefinition(raw)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const copy = r.definition as unknown as { sections: DocSectionDef[]; title: string }
    copy.title = 'Changed'
    copy.sections[0]!.title = 'Changed heading'
    copy.sections.push({ key: 'extra_heading', title: 'Extra', source: 'code', sworn: false, required: false,
      requiresFacts: false, contextFrom: [] })
    expect(raw.title).toBe('Sample application')
    expect(raw.sections).toHaveLength(3)
    expect(raw.sections[0]!.title).toBe('Cause title')
  })

  it('gives back copies of the layout slots', () => {
    const definition = base()
    const slots = resolveSlots(definition)
    ;(slots[1] as { required: boolean }).required = false
    ;(slots[0] as DocSlot & { part: string }).part = 'index'
    expect(definition.layout[1]).toEqual({ kind: 'model', section: 'sample_body' })
    expect(definition.layout[0]).toEqual({ kind: 'part', part: 'cause_title', sectionId: 'cause_title' })
  })
})

describe('prototype keys in numbering', () => {
  it('refuses __proto__ and constructor as not a section, without polluting a prototype', () => {
    const numbering = JSON.parse('{"__proto__": {"group": "x", "style": "arabic"}, "constructor": {"group": "y", "style": "arabic"}}') as unknown
    const errors = errorsOf({ ...base(), numbering })
    expect(errors).toContain('invalid doctype: numbering.__proto__ (not a section)')
    expect(errors).toContain('invalid doctype: numbering.constructor (not a section)')
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.getPrototypeOf({})).toBe(Object.prototype)
    expect(Object.keys(Object.prototype)).toEqual([])
  })

  it('refuses a numbering rule that is not an object', () => {
    expect(errorsOf({ ...base(), numbering: { sample_body: 'arabic' } }))
      .toContain('invalid doctype: numbering.sample_body (not a numbering rule)')
  })
})

describe('a numbering style is checked against the styles the formatter has', () => {
  it('accepts each style numbering.ts formats', () => {
    for (const style of ['arabic', 'upper_alpha', 'lower_alpha', 'lower_roman']) {
      expect(errorsOf({ ...base(), numbering: { sample_body: { group: 'sample_body', style } } })).toEqual([])
    }
  })

  it.each(['roman_upper', 'ARABIC', 'arabic ', '', 7, null])('refuses the style %j', (style) => {
    expect(errorsOf({ ...base(), numbering: { sample_body: { group: 'sample_body', style } } }))
      .toContain('invalid doctype: numbering.sample_body.style (unexpected value)')
  })

  it('still refuses a group that is not a string', () => {
    expect(errorsOf({ ...base(), numbering: { sample_body: { group: 7, style: 'arabic' } } }))
      .toContain('invalid doctype: numbering.sample_body.group (not a string)')
  })
})

describe('resolveSlots leaves component off a part that has none', () => {
  it('keeps component only where the definition has one', () => {
    const definition = base({
      layout: [
        { kind: 'part', part: 'index', sectionId: null, component: 'index' },
        { kind: 'part', part: 'cause_title', sectionId: 'cause_title' },
      ],
    })
    expect(resolveSlots(definition)).toEqual([
      { kind: 'part', part: 'index', sectionId: null, component: 'index' },
      { kind: 'part', part: 'cause_title', sectionId: 'cause_title' },
    ])
    const second = resolveSlots(definition)[1]!
    expect(Object.prototype.hasOwnProperty.call(second, 'component')).toBe(false)
  })
})
