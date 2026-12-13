import { describe, expect, it } from 'vitest'
import { parseDefectChecklist } from './defects'

const check = (over: Record<string, unknown> = {}) =>
  ({ id: 'made-up-1', question: 'Is the made-up page signed by Zorvan Quillfeather?', lookAt: 'Last page', severity: 'stop', ...over })
const list = (checks: unknown[], over: Record<string, unknown> = {}) =>
  ({ kind: 'registry-defects', version: 1, templateId: 'made-up', revision: 2, checks, provenance: null, ...over })
const fails = (raw: unknown): string => {
  try { parseDefectChecklist(raw) } catch (e) { return (e as Error).message }
  throw new Error('expected a throw')
}

describe('parseDefectChecklist', () => {
  it('an empty checks list is valid', () => {
    const d = parseDefectChecklist(list([]))
    expect(d.checks).toEqual([])
    expect(d.templateId).toBe('made-up')
    expect(d.revision).toBe(2)
  })

  it('keeps valid entries in order with both severities', () => {
    const d = parseDefectChecklist(list([check(), check({ id: 'made-up-2', severity: 'fix' })]))
    expect(d.checks.map((c) => [c.id, c.severity])).toEqual([['made-up-1', 'stop'], ['made-up-2', 'fix']])
    expect(d.checks[0]?.lookAt).toBe('Last page')
  })

  it('accepts a provenance entry', () => {
    const provenance = { origin: 'lawyer', source: null, checkedOn: null, confirmed: false, note: null }
    expect(parseDefectChecklist(list([], { provenance })).provenance).toEqual(provenance)
  })

  it('a bad entry throws invalid checklist with its path, not its value', () => {
    const m = fails(list([check(), check({ id: 'made-up-2', severity: 'urgent-ish' })]))
    expect(m).toMatch(/^invalid checklist: /)
    expect(m).toContain('checks')
    expect(m).not.toContain('urgent-ish')
    expect(m).not.toContain('Quillfeather')
  })

  it('missing or empty fields in an entry are rejected', () => {
    for (const bad of [check({ question: undefined }), check({ id: '' }), check({ lookAt: 7 }), 'not an entry', null]) {
      expect(fails(list([bad]))).toMatch(/^invalid checklist: /)
    }
  })

  it('duplicate ids are rejected', () => {
    expect(fails(list([check(), check({ question: 'Another made-up question?' })]))).toMatch(/^invalid checklist: /)
  })

  it('wrong kind, version or shape is rejected', () => {
    for (const bad of [null, 'x', [], {}, list([], { kind: 'court-template' }), list([], { version: 2 }),
      list([], { checks: undefined }), list([], { checks: 'none' })]) {
      expect(fails(bad)).toMatch(/^invalid checklist: /)
    }
  })
})
