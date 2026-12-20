import { describe, expect, it } from 'vitest'
import type { DefectCheck } from './courtFormat'
import {
  activeBuiltInDefects, addOwnCheck, deleteOwnCheck, editOwnCheck, emptyDefectSettings, enabledOwnChecks,
  isOwnDefectTickId, isValidDefectSettings, ownDefectTickId, parseDefectSettings, setBuiltInEnabled,
  setOwnCheckEnabled,
} from './defectSettings'

const check = (over: Partial<DefectCheck> = {}): DefectCheck =>
  ({ id: 'built-in-1', question: 'Is the made-up page signed?', lookAt: 'Last page', severity: 'stop', ...over })

describe('defectSettings', () => {
  it('starts empty with both lists', () => {
    const s = emptyDefectSettings()
    expect(s.own).toEqual([])
    expect(s.disabledBuiltIn).toEqual([])
    expect(isValidDefectSettings(s)).toBe(true)
  })

  it('adds, edits, switches off and deletes an own check without changing the old settings', () => {
    const first = emptyDefectSettings()
    const added = addOwnCheck(first, { id: 'own-1', title: '  Made-up title  ', description: ' Made-up text. ' })
    expect(first.own).toEqual([])
    expect(added.own).toEqual([{ id: 'own-1', title: 'Made-up title', description: 'Made-up text.', enabled: true }])
    const edited = editOwnCheck(added, 'own-1', { title: 'Another made-up title', description: 'Another made-up text.' })
    expect(edited.own[0]).toMatchObject({ title: 'Another made-up title', description: 'Another made-up text.' })
    expect(added.own[0]?.title).toBe('Made-up title')
    const off = setOwnCheckEnabled(edited, 'own-1', false)
    expect(enabledOwnChecks(off)).toEqual([])
    expect(enabledOwnChecks(edited)).toHaveLength(1)
    expect(deleteOwnCheck(off, 'own-1').own).toEqual([])
  })

  it('refuses a blank title, an overlong title or a duplicate id', () => {
    const added = addOwnCheck(emptyDefectSettings(), { id: 'own-1', title: 'Made-up title', description: '' })
    expect(addOwnCheck(added, { id: 'own-2', title: '   ', description: 'text' }).own).toHaveLength(1)
    expect(addOwnCheck(added, { id: 'own-3', title: 'x'.repeat(121), description: '' }).own).toHaveLength(1)
    expect(addOwnCheck(added, { id: 'own-1', title: 'Second title', description: '' }).own).toHaveLength(1)
    expect(editOwnCheck(added, 'own-1', { title: '' }).own[0]?.title).toBe('Made-up title')
  })

  it('switches a built-in off and on, keeping its entry unchanged in the shipped list', () => {
    const builtIn = [check(), check({ id: 'built-in-2', severity: 'fix' })]
    const off = setBuiltInEnabled(emptyDefectSettings(), 'built-in-1', false)
    expect(off.disabledBuiltIn).toEqual(['built-in-1'])
    expect(activeBuiltInDefects(off, builtIn)).toEqual([builtIn[1]])
    const on = setBuiltInEnabled(off, 'built-in-1', true)
    expect(on.disabledBuiltIn).toEqual([])
    expect(activeBuiltInDefects(on, builtIn)).toEqual(builtIn)
    expect(builtIn[0]).toEqual(check())
  })

  it('keeps valid entries and drops damaged ones when reading stored data', () => {
    const parsed = parseDefectSettings({
      kind: 'arzi-defect-checks', version: 1,
      own: [
        { id: 'own-1', title: 'Made-up title', description: 'Made-up text.', enabled: true },
        { id: 'own-1', title: 'Duplicate id', description: '', enabled: true },
        { id: 'own-2', title: '', description: 'blank title', enabled: true },
        { id: 'bad id!', title: 'Bad id', description: '', enabled: true },
        { id: 'own-3', title: 'No flag', description: '', enabled: 'yes' },
        null, 'junk',
      ],
      disabledBuiltIn: ['built-in-1', 'built-in-1', 7, ''],
    })
    expect(parsed.own.map((c) => c.id)).toEqual(['own-1'])
    expect(parsed.disabledBuiltIn).toEqual(['built-in-1'])
  })

  it('reads wrong shape, kind or version as empty and never throws', () => {
    for (const bad of [null, 'text', [], {}, { kind: 'arzi-page-sets', version: 1, own: [], disabledBuiltIn: [] },
      { kind: 'arzi-defect-checks', version: 2, own: [], disabledBuiltIn: [] }]) {
      expect(parseDefectSettings(bad)).toEqual(emptyDefectSettings())
      expect(isValidDefectSettings(bad)).toBe(false)
    }
  })

  it('own tick ids carry their prefix and only well-formed suffixes count', () => {
    const tick = ownDefectTickId('own-1')
    expect(isOwnDefectTickId(tick)).toBe(true)
    expect(isOwnDefectTickId('signed_by_advocate')).toBe(false)
    expect(isOwnDefectTickId('own_defect:')).toBe(false)
    expect(isOwnDefectTickId('own_defect:bad id')).toBe(false)
  })
})
