// A hostile look at the stored defect-check settings and the backup that carries them. Every string here is
// invented. The stored value is untrusted text: it may be malformed JSON, carry wrong types, duplicate ids, huge
// lists, very long text, Hindi or emoji, HTML or script text, or prototype keys. Nothing may throw, nothing may
// pollute a prototype, script text stays literal plain text, and a backup with malformed defect settings still
// restores every draft and every other field.
import { describe, expect, it } from 'vitest'
import type { DefectCheck } from './courtFormat'
import {
  MAX_OWN_DEFECT_CHECKS, MAX_OWN_DESCRIPTION, MAX_OWN_TITLE, activeBuiltInDefects, addOwnCheck,
  emptyDefectSettings, isBuiltInEnabled, isValidDefectSettings, parseDefectSettings, serializeDefectSettings,
  setBuiltInEnabled,
} from './defectSettings'
import { decryptBackup, encryptBackup } from './backup'
import type { BackupPayload } from './types'

const AT = '2099-01-01T10:00:00.000Z'
const PASSWORD = 'made-up pass phrase 123'

const check = (over: Partial<DefectCheck> = {}): DefectCheck =>
  ({ id: 'built-in-1', question: 'Is the made-up page signed?', lookAt: 'Last page', severity: 'stop', ...over })

const rawSettings = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: 'arzi-defect-checks', version: 1, own: [], disabledBuiltIn: [], ...over,
})

const ownEntry = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'own-1', title: 'Made-up title', description: 'Made-up plain text.', enabled: true, ...over,
})

const draft = (): Record<string, unknown> => ({
  schemaVersion: 1,
  meta: {
    id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { 'device-test-1': 1 }, revision: 1,
    deleted: false, docType: 'petition', court: 'Made-up Court',
  },
  body: { kind: 'matter', version: 1 },
})

const payload = (over: Record<string, unknown> = {}): BackupPayload =>
  ({ schemaVersion: 1, exportedAt: AT, drafts: [draft()], ...over } as unknown as BackupPayload)

describe('hostile stored defect settings', () => {
  it('reads malformed JSON text and wrong top-level types as empty and never throws', () => {
    for (const bad of [
      '{not json', '{"kind":"arzi-defect-checks","version":1,"own":[{"id":"own-1",}]}',
      '{"kind":"arzi-defect-checks","version":1,"own":[],"disabledBuiltIn":[]}',
      '', 'null', 'true', '7', null, undefined, 7, true, [], [rawSettings()], {},
      rawSettings({ kind: 'arzi-page-sets' }), rawSettings({ version: 2 }), rawSettings({ version: '1' }),
      rawSettings({ own: 'none' }), rawSettings({ own: { id: 'own-1' } }), rawSettings({ disabledBuiltIn: 'none' }),
      rawSettings({ disabledBuiltIn: { 'built-in-1': true } }),
    ]) {
      expect(() => parseDefectSettings(bad)).not.toThrow()
      expect(parseDefectSettings(bad)).toEqual(emptyDefectSettings())
      expect(isValidDefectSettings(bad)).toBe(false)
    }
    expect(emptyDefectSettings()).toEqual({ kind: 'arzi-defect-checks', version: 1, own: [], disabledBuiltIn: [] })
  })

  it('keeps the sound own check and drops wrong field types, non-objects and bad ids', () => {
    const parsed = parseDefectSettings(rawSettings({
      own: [
        ownEntry(),
        ownEntry({ id: 7 }), ownEntry({ id: '' }), ownEntry({ id: 'has space' }), ownEntry({ id: 'x'.repeat(65) }),
        ownEntry({ id: 'own-2', title: 7 }), ownEntry({ id: 'own-3', title: null }),
        ownEntry({ id: 'own-4', description: 7 }), ownEntry({ id: 'own-5', enabled: 'yes' }),
        ownEntry({ id: 'own-6', enabled: 1 }), null, 'junk', 7, [], { title: 'No id', description: '', enabled: true },
      ],
      disabledBuiltIn: ['built-in-1', 7, null, '', '   ', { id: 'x' }],
    }))
    expect(parsed.own).toEqual([{ id: 'own-1', title: 'Made-up title', description: 'Made-up plain text.', enabled: true }])
    expect(parsed.disabledBuiltIn).toEqual(['built-in-1'])
    expect(isValidDefectSettings(rawSettings({ own: [ownEntry({ enabled: 'yes' })] }))).toBe(false)
    expect(isValidDefectSettings(rawSettings({ disabledBuiltIn: [7] }))).toBe(false)
  })

  it('keeps only the first own check of a repeated id and refuses the list as settings', () => {
    const raw = rawSettings({
      own: [
        ownEntry({ id: 'own-1', title: 'First made-up title' }),
        ownEntry({ id: 'own-1', title: 'Second made-up title' }),
        ownEntry({ id: 'own-2', title: 'Other made-up title' }),
      ],
    })
    const parsed = parseDefectSettings(raw)
    expect(parsed.own.map((entry) => entry.title)).toEqual(['First made-up title', 'Other made-up title'])
    expect(isValidDefectSettings(raw)).toBe(false)
  })

  it('caps a huge own list and a huge switched-off list without freezing', () => {
    const hugeOwn = Array.from({ length: MAX_OWN_DEFECT_CHECKS * 20 }, (_at, at) =>
      ownEntry({ id: `own-${String(at + 1)}`, title: `Made-up title ${String(at + 1)}` }))
    const ownRaw = rawSettings({ own: hugeOwn })
    const parsedOwn = parseDefectSettings(ownRaw)
    expect(parsedOwn.own).toHaveLength(MAX_OWN_DEFECT_CHECKS)
    expect(parsedOwn.own[0]?.id).toBe('own-1')
    expect(parsedOwn.own[parsedOwn.own.length - 1]?.id).toBe(`own-${String(MAX_OWN_DEFECT_CHECKS)}`)
    expect(isValidDefectSettings(ownRaw)).toBe(false)

    // A huge list of unknown switched-off ids must not be kept whole in storage or a backup.
    const hugeOff = Array.from({ length: 5000 }, (_at, at) => `future-built-in-${String(at + 1)}`)
    const offRaw = rawSettings({ disabledBuiltIn: hugeOff })
    const parsedOff = parseDefectSettings(offRaw)
    expect(parsedOff.disabledBuiltIn.length).toBeGreaterThan(0)
    expect(parsedOff.disabledBuiltIn.length).toBeLessThan(hugeOff.length)
    expect(isValidDefectSettings(offRaw)).toBe(false)
  })

  it('drops overlong titles and descriptions and keeps the longest allowed', () => {
    const longestTitle = 'x'.repeat(MAX_OWN_TITLE)
    const longestDescription = 'y'.repeat(MAX_OWN_DESCRIPTION)
    const parsed = parseDefectSettings(rawSettings({
      own: [
        ownEntry({ id: 'own-ok', title: longestTitle, description: longestDescription }),
        ownEntry({ id: 'own-long-title', title: 'x'.repeat(MAX_OWN_TITLE + 1) }),
        ownEntry({ id: 'own-long-desc', description: 'y'.repeat(MAX_OWN_DESCRIPTION + 1) }),
      ],
    }))
    expect(parsed.own.map((entry) => entry.id)).toEqual(['own-ok'])
    expect(parsed.own[0]?.title.length).toBe(MAX_OWN_TITLE)
    expect(parsed.own[0]?.description.length).toBe(MAX_OWN_DESCRIPTION)
    expect(isValidDefectSettings(rawSettings({ own: [ownEntry({ title: 'x'.repeat(MAX_OWN_TITLE + 1) })] }))).toBe(false)
    expect(isValidDefectSettings(rawSettings({
      own: [ownEntry({ description: 'y'.repeat(MAX_OWN_DESCRIPTION + 1) })],
    }))).toBe(false)
    // The add door refuses the same overlong values and leaves the old settings untouched.
    const start = emptyDefectSettings()
    expect(addOwnCheck(start, { id: 'own-1', title: 'x'.repeat(MAX_OWN_TITLE + 1), description: '' }).own).toEqual([])
    expect(addOwnCheck(start, { id: 'own-1', title: 'Made-up', description: 'y'.repeat(MAX_OWN_DESCRIPTION + 1) }).own)
      .toEqual([])
  })

  it('keeps Hindi and emoji whole, dropping control characters one code point at a time', () => {
    const title = '😀 नकली जाँच 🚀'
    const description = 'पहली पंक्ति 😀\nदूसरी पंक्ति 🚀'
    const parsed = parseDefectSettings(rawSettings({
      own: [ownEntry({
        id: 'own-hi',
        title: `\u0000${'😀'} नकली\u0007 जाँच 🚀\u007f`,
        description: `\u0000${description}\u0007`,
      })],
    }))
    expect(parsed.own).toHaveLength(1)
    const kept = parsed.own[0]
    expect(kept?.title).toBe(title)
    expect(kept?.description).toBe(description)
    expect([...(kept?.title ?? '')]).toContain('😀')
    expect([...(kept?.description ?? '')].filter((ch) => ch === '😀')).toHaveLength(1)
    // No half of a surrogate pair is left alone after cleaning or serialising.
    for (const ch of kept?.title ?? '') expect(ch.codePointAt(0)).toBeGreaterThanOrEqual(0x20)
    expect(parseDefectSettings(JSON.parse(serializeDefectSettings(parsed)) as unknown)).toEqual(parsed)
  })

  it('keeps HTML and script text exactly as plain literal text', () => {
    const htmlTitle = '<script>alert("made-up")</script>'
    const htmlDescription = '<img src=x onerror="made-up()"> <b>not bold</b> &amp;'
    const parsed = parseDefectSettings(rawSettings({
      own: [ownEntry({ id: 'own-html', title: htmlTitle, description: htmlDescription })],
    }))
    expect(parsed.own[0]?.title).toBe(htmlTitle)
    expect(parsed.own[0]?.description).toBe(htmlDescription)
    const round = parseDefectSettings(JSON.parse(serializeDefectSettings(parsed)) as unknown)
    expect(round.own[0]?.title).toBe(htmlTitle)
    expect(round.own[0]?.description).toBe(htmlDescription)
    // No entity escaping, tag stripping or unescaping on the way through storage.
    expect(round.own[0]?.title).toContain('<script>')
    expect(round.own[0]?.description).toContain('&amp;')
  })

  it('ignores __proto__ and constructor keys without polluting any prototype', () => {
    const raw = JSON.parse(`{
      "kind":"arzi-defect-checks","version":1,
      "__proto__":{"polluted":"yes","kind":"other"},
      "constructor":{"prototype":{"alsoPolluted":"yes"}},
      "own":[{"id":"own-1","title":"India made-up","description":"Safe text.","enabled":true,
        "__proto__":{"polluted":"entry"},"constructor":{"prototype":{"polluted":"entry"}},"extra":"dropped"}],
      "disabledBuiltIn":["built-in-1","__proto__","constructor"]
    }`) as unknown
    expect(isValidDefectSettings(raw)).toBe(true)
    const parsed = parseDefectSettings(raw)
    expect(parsed.own).toEqual([{ id: 'own-1', title: 'India made-up', description: 'Safe text.', enabled: true }])
    expect(Object.keys(parsed.own[0] ?? {})).toEqual(['id', 'title', 'description', 'enabled'])
    expect(parsed.disabledBuiltIn).toEqual(['built-in-1', '__proto__', 'constructor'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(({} as Record<string, unknown>).alsoPolluted).toBeUndefined()
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false)
    expect('polluted' in {}).toBe(false)
    const copied = addOwnCheck(parsed, { id: 'own-2', title: 'Second', description: '' })
    expect(copied.own.map((entry) => entry.id)).toEqual(['own-1', 'own-2'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('treats unknown built-in ids switched off as harmless and never hides a known check', () => {
    const builtIn = [check(), check({ id: 'built-in-2', severity: 'fix' })]
    const parsed = parseDefectSettings(rawSettings({
      disabledBuiltIn: ['future-built-in', 'built-in-2', 'constructor', '__proto__', '  built-in-2  ', ''],
    }))
    expect(parsed.disabledBuiltIn).toEqual(['future-built-in', 'built-in-2', 'constructor', '__proto__'])
    expect(isBuiltInEnabled(parsed, 'built-in-1')).toBe(true)
    expect(isBuiltInEnabled(parsed, 'built-in-2')).toBe(false)
    expect(isBuiltInEnabled(parsed, 'future-built-in')).toBe(false)
    expect(activeBuiltInDefects(parsed, builtIn)).toEqual([builtIn[0]])
    // Switching an unknown id off and on again leaves the known checks alone.
    const off = setBuiltInEnabled(parsed, ' unknown-id ', false)
    expect(off.disabledBuiltIn).toContain('unknown-id')
    const on = setBuiltInEnabled(off, 'unknown-id', true)
    expect(on.disabledBuiltIn).not.toContain('unknown-id')
    expect(activeBuiltInDefects(on, builtIn)).toEqual([builtIn[0]])
  })
})

describe('backup with hostile defect settings', () => {
  const malformed: readonly { name: string; value: unknown }[] = [
    { name: 'malformed JSON text', value: '{not json' },
    { name: 'null', value: null },
    { name: 'an array', value: [] },
    { name: 'wrong kind', value: rawSettings({ kind: 'other' }) },
    { name: 'wrong own type', value: rawSettings({ own: 'none' }) },
    { name: 'duplicate ids', value: rawSettings({ own: [ownEntry(), ownEntry({ title: 'Again' })] }) },
    { name: 'an overlong title', value: rawSettings({ own: [ownEntry({ title: 'x'.repeat(MAX_OWN_TITLE + 1) })] }) },
    { name: 'an overlong description', value: rawSettings({
      own: [ownEntry({ description: 'y'.repeat(MAX_OWN_DESCRIPTION + 1) })],
    }) },
    { name: 'a huge own list', value: rawSettings({
      own: Array.from({ length: MAX_OWN_DEFECT_CHECKS + 5 }, (_at, at) => ownEntry({ id: `own-${String(at + 1)}` })),
    }) },
    { name: 'a wrong disabled type', value: rawSettings({ disabledBuiltIn: [7] }) },
  ]

  it.each(malformed.map((one) => [one.name, one.value] as const))(
    'restores every draft and other field when defectChecks is %s', async (_name, bad) => {
      const sent = payload({ defectChecks: bad, laterField: 'saved by a later build' })
      const file = await encryptBackup(sent, PASSWORD, { iterations: 1000 })
      const back = await decryptBackup(file, PASSWORD)
      expect(back.schemaVersion).toBe(1)
      expect(back.exportedAt).toBe(AT)
      expect(back.drafts).toEqual(sent.drafts)
      expect(back.defectChecks).toBeUndefined()
      expect((back as unknown as Record<string, unknown>).laterField).toBe('saved by a later build')
    })

  it('still carries sound Hindi, emoji and text settings through the backup unchanged', async () => {
    const defectChecks = parseDefectSettings(rawSettings({
      own: [ownEntry({
        id: 'own-hi', title: '😀 नकली जाँच', description: '<script>made-up()</script> पाठ 🚀',
      })],
      disabledBuiltIn: ['built-in-1'],
    }))
    const sent = payload({ defectChecks })
    const file = await encryptBackup(sent, PASSWORD, { iterations: 1000 })
    const back = await decryptBackup(file, PASSWORD)
    expect(back.defectChecks).toEqual(defectChecks)
    expect(back).toEqual(sent)
  })
})
