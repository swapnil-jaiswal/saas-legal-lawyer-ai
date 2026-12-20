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

describe('a question kind is checked against the kinds the definition contract names', () => {
  const withKind = (kind: unknown): unknown => {
    const d = base()
    return { ...d, questions: [{ ...d.questions[0], kind }] }
  }

  it('accepts text, yes_no and an omitted kind', () => {
    for (const kind of ['text', 'yes_no', undefined]) expect(errorsOf(withKind(kind))).toEqual([])
    expect(errorsOf(base())).toEqual([])
  })

  it.each(['number', 'boolean', 'YES_NO', 'yes-no', 'yes no', '', '__proto__', 'constructor'])(
    'refuses the kind %j', (kind) => {
      expect(errorsOf(withKind(kind))).toContain('invalid doctype: questions.0.kind (unexpected value)')
    })

  it.each([null, 7, true, false, {}, [], ['yes_no'], { kind: 'yes_no' }])(
    'refuses a kind that is not a string (%j)', (kind) => {
      expect(errorsOf(withKind(kind))).toContain('invalid doctype: questions.0.kind (unexpected value)')
    })

  it('refuses a bad kind on a later question too, naming that question only', () => {
    const d = base()
    const questions = [...d.questions, { key: 'second', label: 'Second?', interviewKey: null, kind: 'number' }]
    expect(errorsOf({ ...d, questions })).toEqual(['invalid doctype: questions.1.kind (unexpected value)'])
  })
})

describe('title variants must name a yes/no question of the same definition and a boolean answer', () => {
  const YES_NO = { key: 'setting_aside_abatement', label: 'Is setting aside of abatement also sought?',
    interviewKey: null, kind: 'yes_no' } as const
  const variant = { question: 'setting_aside_abatement', answer: true, title: 'Application with abatement' }
  const withVariants = (titleVariants: unknown, questions: DocTypeDefinition['questions'] = [YES_NO]): unknown =>
    ({ ...base(), questions, titleVariants })

  it('accepts a variant on a yes/no question of this definition', () => {
    expect(errorsOf(withVariants([variant]))).toEqual([])
    expect(errorsOf(withVariants([{ ...variant, answer: false }]))).toEqual([])
    expect(errorsOf(withVariants([]))).toEqual([])
    expect(errorsOf(base())).toEqual([])
  })

  it.each([null, 'setting_aside_abatement', 7, true, {}, { question: 'setting_aside_abatement' }])(
    'refuses titleVariants that is not a list (%j)', (titleVariants) => {
      expect(errorsOf(withVariants(titleVariants))).toEqual(['invalid doctype: titleVariants (not a list)'])
    })

  it.each([null, 'x', 7, [], [variant]])(
    'refuses a variant that is not an object (%j)', (bad) => {
      expect(errorsOf(withVariants([bad]))).toContain('invalid doctype: titleVariants.0 (not a title variant)')
    })

  it.each(['no_such_question', 'urgency', 'filed_under', 'constructor'])(
    'refuses a variant naming the unknown question %j', (question) => {
      const errors = errorsOf(withVariants([{ ...variant, question }]))
      expect(errors).toContain('invalid doctype: titleVariants.0.question (unknown question)')
    })

  it.each(['__proto__', 'sample-application', 'Setting_Aside', '', '1st', 7, null, undefined, {}, []])(
    'refuses a variant whose question is not a key (%j)', (question) => {
      expect(errorsOf(withVariants([{ ...variant, question }])))
        .toContain('invalid doctype: titleVariants.0.question (not a key)')
    })

  it('refuses a variant on a question that is not yes/no, including a question with no kind', () => {
    const textQuestion = { key: 'why', label: 'Why?', interviewKey: null }
    const errors = errorsOf(withVariants([{ ...variant, question: 'why' }], [textQuestion]))
    expect(errors).toEqual(['invalid doctype: titleVariants.0.question (not a yes/no question)'])
    const explicitText = { ...textQuestion, kind: 'text' as const }
    expect(errorsOf(withVariants([{ ...variant, question: 'why' }], [explicitText])))
      .toEqual(['invalid doctype: titleVariants.0.question (not a yes/no question)'])
  })

  it.each(['true', 'yes', 'no', 1, 0, null, undefined, {}, []])(
    'refuses the answer %j, which is not a boolean', (answer) => {
      expect(errorsOf(withVariants([{ ...variant, answer }])))
        .toContain('invalid doctype: titleVariants.0.answer (not a boolean)')
    })

  it.each([null, 7, true, undefined, {}, []])(
    'refuses the title %j, which is not a string', (title) => {
      expect(errorsOf(withVariants([{ ...variant, title }])))
        .toContain('invalid doctype: titleVariants.0.title (not a string)')
    })

  it('names each bad variant by its own place in the list', () => {
    const bad = { question: 'setting_aside_abatement', answer: 'yes', title: 'A title' }
    const errors = errorsOf(withVariants([variant, bad]))
    expect(errors).toEqual(['invalid doctype: titleVariants.1.answer (not a boolean)'])
  })

  it('refuses a variant that names a prototype key without polluting a prototype', () => {
    const raw = JSON.parse(`{"question":"__proto__","answer":true,"title":"A title","__proto__":{"polluted":true}}`) as unknown
    const errors = errorsOf(withVariants([raw]))
    expect(errors).toContain('invalid doctype: titleVariants.0.question (not a key)')
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
  })

  it('buildRegistry refuses a definition carrying a malformed variant and keeps the good ones', () => {
    const good = base({ id: 'good_type', questions: [YES_NO], titleVariants: [variant] })
    const bad: unknown = { ...base({ id: 'bad_type', questions: [YES_NO] }),
      titleVariants: [{ ...variant, answer: 'yes', title: 'Bad title' }] }
    const r = buildRegistry([good, bad])
    expect(r.definitions.map((d) => d.id)).toEqual(['good_type'])
    expect(r.rejected).toEqual([{ index: 1, errors: ['invalid doctype: titleVariants.0.answer (not a boolean)'] }])
  })
})
