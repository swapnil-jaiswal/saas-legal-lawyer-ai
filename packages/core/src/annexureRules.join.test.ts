// S3A-1-RULES, my own checks: the join in annexureWarnings on its own. The three checks are replaced here, because
// pieces S3A-2/3/4 own them and are still stubs in this clone, so this proves the part this piece owns: the rules
// that are off, the rule the settings do not name, the dismissed keys, the gaps the number_skipped value allows,
// one read of the records, and one order on every run.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = { records: 0, numbers: 0, pages: 0, content: 0 }
let numberWarnings: unknown[] = []
let pageWarnings: unknown[] = []
let contentWarnings: unknown[] = []

vi.mock('./annexureContentChecks', () => ({
  annexureRecordsOf: () => { calls.records += 1; return new Map() },
  withAnnexureRecord: () => { throw new Error('not used') },
  annexureContentWarnings: () => { calls.content += 1; return contentWarnings },
}))
vi.mock('./annexureNumberChecks', () => ({
  annexureNumberWarnings: () => { calls.numbers += 1; return numberWarnings },
}))
vi.mock('./annexurePageChecks', () => ({
  annexurePageWarnings: () => { calls.pages += 1; return pageWarnings },
}))

const { annexureWarnings, warningKey, parseAnnexureRuleLibrary, courtRuleSettings, putCourtRules, clearCourtRules } =
  await import('./annexureRules')
const { ANNEXURE_RULES_KIND, defaultAnnexureRuleSettings } = await import('./annexureRuleFormat')
import type { AnnexureRuleLibrary, AnnexureWarning } from './annexureRuleFormat'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const body = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const tpl = { id: 'made-up-court' } as unknown as CourtTemplateV1
const fmt = (n: number) => `Q${n}`
const warn = (id: AnnexureWarning['id'], annexureId: string | null, detail: string | number | null,
  kind: AnnexureWarning['kind'] = 'warn'): AnnexureWarning => ({
  id, kind, key: warningKey(id, annexureId, detail), wordKey: `annexure_rules.warn.${id}`,
  params: { label: `label ${detail ?? ''}` }, annexureId,
})
const allOn = () => defaultAnnexureRuleSettings()
const snapshot = () => ({
  numbers: numberWarnings, pages: pageWarnings, content: contentWarnings, of: structuredClone(allOn()),
})

beforeEach(() => {
  calls.records = 0; calls.numbers = 0; calls.pages = 0; calls.content = 0
  numberWarnings = []; pageWarnings = []; contentWarnings = []
})

describe('annexureWarnings joins the three checks', () => {
  it('reads the records once and calls each check once', () => {
    numberWarnings = [warn('number_duplicate', 'a2', 'a1')]
    pageWarnings = [warn('pages_missing', 'a1', '')]
    contentWarnings = [warn('translation_missing', 'a1', '')]
    expect(annexureWarnings(body(), tpl, fmt, allOn(), [])).toHaveLength(3)
    expect(calls).toEqual({ records: 1, numbers: 1, pages: 1, content: 1 })
  })

  it('leaves out a rule that is off, and a rule the settings do not name stays on', () => {
    numberWarnings = [warn('number_duplicate', 'a2', 'a1')]
    pageWarnings = [warn('pages_missing', 'a1', '')]
    const off = allOn().map((rule) => (rule.id === 'number_duplicate' ? { ...rule, enabled: false } : rule))
    const named = annexureWarnings(body(), tpl, fmt, off, []).map((w) => w.id)
    expect(named).not.toContain('number_duplicate')
    expect(named).toContain('pages_missing')
    const partial = allOn().filter((rule) => rule.id !== 'pages_missing')
    expect(annexureWarnings(body(), tpl, fmt, partial, []).map((w) => w.id)).toContain('pages_missing')
  })

  it('a damaged setting never turns a rule off and never throws', () => {
    pageWarnings = [warn('pages_missing', 'a1', '')]
    const damaged = [{ id: 'pages_missing', enabled: 'no' }, { id: 'made_up', enabled: false }, null] as never
    expect(annexureWarnings(body(), tpl, fmt, damaged, []).map((w) => w.id)).toEqual(['pages_missing'])
  })

  it('drops the dismissed keys and keeps the others, dismissing nothing when given junk', () => {
    numberWarnings = [warn('number_duplicate', 'a2', 'a1'), warn('number_duplicate', 'a3', 'a1')]
    const all = annexureWarnings(body(), tpl, fmt, allOn(), [])
    const gone = all[0]?.key as string
    expect(annexureWarnings(body(), tpl, fmt, allOn(), [gone]).map((w) => w.key)).toEqual([all[1]?.key])
    expect(annexureWarnings(body(), tpl, fmt, allOn(), ['nonsense', '', 7] as never)).toHaveLength(2)
  })

  it('drops the missing-number warnings together while the gaps are at most the value', () => {
    numberWarnings = [warn('number_skipped', null, 2), warn('number_skipped', null, 3)]
    const value = (n: number) => allOn().map((rule) => (rule.id === 'number_skipped' ? { ...rule, value: n } : rule))
    expect(annexureWarnings(body(), tpl, fmt, value(2), []).map((w) => w.id)).not.toContain('number_skipped')
    expect(annexureWarnings(body(), tpl, fmt, value(1), []).filter((w) => w.id === 'number_skipped')).toHaveLength(2)
  })

  it('a value out of range falls back to the shipped default, so no gap is ever hidden by a damaged store', () => {
    numberWarnings = [warn('number_skipped', null, 2)]
    const damaged = allOn().map((rule) => (rule.id === 'number_skipped' ? { ...rule, value: 99 } : rule))
    expect(annexureWarnings(body(), tpl, fmt, damaged, []).map((w) => w.id)).toEqual(['number_skipped'])
  })

  it('orders by rule then annexure id, and gives the same list on every run', () => {
    numberWarnings = [warn('number_duplicate', 'a9', 'a1'), warn('number_duplicate', 'a2', 'a1')]
    pageWarnings = [warn('pages_overlap', 'a1', 3)]
    contentWarnings = [warn('page_illegible', 'a1', 4)]
    const first = annexureWarnings(body(), tpl, fmt, allOn(), [])
    expect(first.map((w) => `${w.id}|${w.annexureId}`)).toEqual([
      'number_duplicate|a2', 'number_duplicate|a9', 'pages_overlap|a1', 'page_illegible|a1',
    ])
    expect(annexureWarnings(body(), tpl, fmt, allOn(), []).map((w) => w.key)).toEqual(first.map((w) => w.key))
  })

  it('never changes the warnings it is given, nor the settings, and keeps their words and parameters', () => {
    numberWarnings = [warn('number_duplicate', 'a2', 'a1')]
    contentWarnings = [warn('translation_missing', 'a1', '')]
    const before = snapshot()
    const found = annexureWarnings(body(), tpl, fmt, allOn(), [])
    expect(found[0]).toEqual({ ...warn('number_duplicate', 'a2', 'a1') })
    expect(numberWarnings).toEqual(before.numbers)
    expect(contentWarnings).toEqual(before.content)
    expect(allOn()).toEqual(before.of)
  })
})

describe('the library this piece owns', () => {
  const lib = (over: Partial<AnnexureRuleLibrary> = {}): AnnexureRuleLibrary =>
    ({ kind: ANNEXURE_RULES_KIND, version: 1, sets: [], defaults: {}, ...over })

  it('never reads a stored id as a property of the prototype', () => {
    // "__proto__" is only an own key of a stored object when it comes from the store itself: a literal sets the prototype.
    const raw = JSON.parse('{"kind":"arzi-annexure-rules","version":1,"defaults":{"__proto__":"s1","constructor":"s1"},' +
      '"sets":[{"id":"s1","name":"Made-up set","updatedAt":"2030-01-10T10:00:00.000Z","settings":[]}]}')
    const read = parseAnnexureRuleLibrary(raw)
    expect(Object.prototype.hasOwnProperty.call(read.library.defaults, '__proto__')).toBe(true)
    expect(read.library.defaults.constructor).toBe('s1')
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(courtRuleSettings(read.library, 'constructor')).toHaveLength(9)
  })

  it('reads a damaged library without throwing, and keeps the sets it can', () => {
    for (const raw of [null, undefined, [], 'text', 3, { kind: ANNEXURE_RULES_KIND }]) {
      expect(parseAnnexureRuleLibrary(raw).library.sets).toEqual([])
    }
    const read = parseAnnexureRuleLibrary({ kind: ANNEXURE_RULES_KIND, version: 1, defaults: 'junk',
      sets: [{ id: 's1', name: '  Made-up set  ', updatedAt: NOW, settings: 'junk' }] })
    expect(read.library.sets[0]?.name).toBe('Made-up set')
    expect(read.dropped).toBe(2)
  })

  it('keeps the first of two sets of one name whatever the case or the spaces, and never past the maximum', () => {
    const many = Array.from({ length: 24 }, (_, i) => ({ id: `m${i}`, name: `Set ${i}`, updatedAt: NOW, settings: [] }))
    const read = parseAnnexureRuleLibrary({ kind: ANNEXURE_RULES_KIND, version: 1, sets: [
      { id: 'p1', name: 'Made-up set', updatedAt: NOW, settings: [] },
      { id: 'p2', name: ' made-up SET ', updatedAt: NOW, settings: [] },
      { id: 'p3', name: 'x'.repeat(61), updatedAt: NOW, settings: [] },
      ...many,
    ] })
    expect(read.library.sets.map((s) => s.id)).toEqual(['p1', ...many.slice(0, 19).map((s) => s.id)])
    // two stored sets dropped, then the five past MAX_ANNEXURE_RULE_SETS (20)
    expect(read.dropped).toBe(7)
  })

  it('stores a court set, replaces the one of the same name with a new id, and keeps the cap', () => {
    const once = putCourtRules(lib(), 'made-up-court', 'Made-up set', allOn(), 's1', NOW)
    const twice = putCourtRules(once, 'made-up-court', 'made-up SET', allOn(), 's2', NOW)
    expect(twice.sets).toHaveLength(1)
    expect(twice.sets[0]?.id).toBe('s2')
    expect(twice.defaults['made-up-court']).toBe('s2')
    expect(clearCourtRules(twice, 'made-up-court').defaults).toEqual({})
    // a set kept for another court is not lost by re-saving this court's rules
    const twoCourts = putCourtRules(once, 'other-court', 'Other set', allOn(), 's3', NOW)
    expect(courtRuleSettings(twoCourts, 'made-up-court')).toEqual(allOn())
    let grown = twoCourts
    for (let i = 0; i < 30; i += 1) grown = putCourtRules(grown, 'court-x', `Set ${i}`, allOn(), `g${i}`, NOW)
    expect(grown.sets.length).toBeLessThanOrEqual(20)
    expect(grown.defaults['made-up-court']).toBe('s1')
  })

  it('a blank name and an unusable id leave the library readable and untouched by mutation', () => {
    const empty = lib()
    const stored = putCourtRules(empty, 'made-up-court', '   ', allOn(), 's1', NOW)
    expect(empty.sets).toEqual([])
    expect(stored.sets[0]?.name).toBe('made-up-court')
    expect(putCourtRules(empty, '', 'Made-up set', allOn(), 's1', NOW).sets).toEqual([])
    expect(courtRuleSettings(empty, 'made-up-court')).toEqual(defaultAnnexureRuleSettings())
  })
})
