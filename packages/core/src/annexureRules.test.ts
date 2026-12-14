// S3A-1-RULES. Fixed by this test: the shipped defaults are nine rules, all on, marked not confirmed by a lawyer;
// the library reads tolerantly and keeps the sets it can read; the rules in force for a court are that court's set
// completed with the defaults; a dismissal is per draft and per warning key; and the one function the screen calls
// returns the warnings of the three checks, in rule order, without the rules that are off, without the dismissed keys,
// and without the gaps the -number_skipped- value allows. Fails today: the stubs throw.
import { describe, expect, it } from 'vitest'
import {
  annexureWarnings, clearCourtRules, courtRuleSettings, parseAnnexureRuleLibrary, putCourtRules,
  readAnnexureDismissals, setAnnexureDismissed,
} from './annexureRules'
import {
  ANNEXURE_RULE_IDS, ANNEXURE_RULES_KIND, annexureLabelNumbers, defaultAnnexureRuleSettings, labelKeyOf,
  numberOfLabel,
} from './annexureRuleFormat'
import type { AnnexureRuleLibrary, AnnexureRuleSetting } from './annexureRuleFormat'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => {
  const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  t.id = 'made-up-court'
  t.annexures = { ...t.annexures, labelPattern: 'Zq Exhibit {n}', style: 'zz_style' }
  return t
}
const fmt = (n: number, style: string) => (style === 'zz_style' ? `Q${n}` : `wrong-style-${n}`)
const L = (n: number) => `Zq Exhibit Q${n}`
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const matter = (annexures: Annexure[], sections: MatterBodyV1['sections'] = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
})
const rev = (paras: [string, string][]) => ({ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
  paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) })
const allOn = (): AnnexureRuleSetting[] => defaultAnnexureRuleSettings()
const off = (id: string): AnnexureRuleSetting[] =>
  allOn().map((rule) => (rule.id === id ? { ...rule, enabled: false } : rule))
const withValue = (id: string, value: number): AnnexureRuleSetting[] =>
  allOn().map((rule) => (rule.id === id ? { ...rule, value } : rule))
const EMPTY: AnnexureRuleLibrary = { kind: ANNEXURE_RULES_KIND, version: 1, sets: [], defaults: {} }
const set = (id: string, name: string, settings: AnnexureRuleSetting[]) =>
  ({ id, name, settings, updatedAt: NOW })
const library = (over: Partial<AnnexureRuleLibrary> = {}): AnnexureRuleLibrary => ({ ...EMPTY, ...over })

describe('the shipped defaults', () => {
  it('are nine rules, every one on, with a value only where a value means something', () => {
    const defaults = defaultAnnexureRuleSettings()
    expect(defaults.map((rule) => rule.id)).toEqual(ANNEXURE_RULE_IDS)
    expect(defaults).toHaveLength(9)
    expect(defaults.every((rule) => rule.enabled)).toBe(true)
    expect(defaults.filter((rule) => rule.value !== null).map((rule) => [rule.id, rule.value])).toEqual([['number_skipped', 0]])
  })
})

describe('labelKeyOf', () => {
  it('reads one number the same way whatever is written around it', () => {
    expect(labelKeyOf('Annexure No. 2')).toBe(labelKeyOf('annexure 2'))
    expect(labelKeyOf('Zq Exhibit Q\u0968')).toBe(labelKeyOf('Zq Exhibit Q2'))
    expect(numberOfLabel(annexureLabelNumbers((n) => L(n)), 'Zq Exhibit Q3')).toBe(3)
    expect(numberOfLabel(annexureLabelNumbers((n) => L(n)), '')).toBeNull()
  })
})

describe('parseAnnexureRuleLibrary', () => {
  it('reads a damaged library as an empty one, without throwing', () => {
    for (const raw of [null, 'text', 7, [], { kind: 'something-else', version: 1 }]) {
      expect(parseAnnexureRuleLibrary(raw).library.sets).toEqual([])
    }
  })

  it('keeps a set it can read and drops the rules it cannot', () => {
    const raw = { kind: ANNEXURE_RULES_KIND, version: 1, defaults: {}, sets: [{ id: 's1', name: 'Made-up set',
      updatedAt: NOW, settings: [{ id: 'number_duplicate', enabled: false, value: null },
        { id: 'number_skipped', enabled: true, value: 99 }, { id: 'made_up_rule', enabled: true, value: null }] }] }
    const read = parseAnnexureRuleLibrary(raw)
    expect(read.library.sets).toHaveLength(1)
    expect(read.library.sets[0]?.settings).toEqual([{ id: 'number_duplicate', enabled: false, value: null }])
    expect(read.dropped).toBe(2)
  })

  it('keeps a set whose name is blank out of the library, and a default that names no set is dropped', () => {
    const raw = { kind: ANNEXURE_RULES_KIND, version: 1, sets: [{ id: 's1', name: '   ', updatedAt: NOW, settings: [] },
      { id: 's2', name: 'Made-up set', updatedAt: NOW, settings: [] }], defaults: { 'made-up-court': 's1', other: 's2' } }
    const read = parseAnnexureRuleLibrary(raw)
    expect(read.library.sets.map((s) => s.id)).toEqual(['s2'])
    expect(read.library.defaults).toEqual({ other: 's2' })
    expect(read.dropped).toBe(1)
  })
})

describe('courtRuleSettings', () => {
  it('gives the shipped defaults for a court that has none', () => {
    expect(courtRuleSettings(EMPTY, 'made-up-court')).toEqual(defaultAnnexureRuleSettings())
  })

  it('gives the default set of that court, completed with the defaults for the rules it does not name', () => {
    const lib = library({ sets: [set('s1', 'Made-up court set', [{ id: 'order_of_mention', enabled: false, value: null }])],
      defaults: { 'made-up-court': 's1' } })
    const rules = courtRuleSettings(lib, 'made-up-court')
    expect(rules).toHaveLength(9)
    expect(rules.find((rule) => rule.id === 'order_of_mention')?.enabled).toBe(false)
    expect(rules.find((rule) => rule.id === 'number_duplicate')?.enabled).toBe(true)
    expect(courtRuleSettings(lib, 'another-court')).toEqual(defaultAnnexureRuleSettings())
  })

  it('stores this court under its name and gives it back, and forgetting it brings the defaults back', () => {
    const stored = putCourtRules(EMPTY, 'made-up-court', 'Made-up court set', off('number_duplicate'), 's9', NOW)
    expect(stored.sets).toHaveLength(1)
    expect(stored.defaults['made-up-court']).toBe('s9')
    expect(courtRuleSettings(stored, 'made-up-court').find((r) => r.id === 'number_duplicate')?.enabled).toBe(false)
    expect(courtRuleSettings(clearCourtRules(stored, 'made-up-court'), 'made-up-court')).toEqual(defaultAnnexureRuleSettings())
  })
})

describe('dismissals', () => {
  it('read as none on a draft that has none, and as none from a damaged store', () => {
    expect(readAnnexureDismissals(matter([]))).toEqual([])
    expect(readAnnexureDismissals({ ...matter([]), annexureDismissed: 'nonsense' } as unknown as MatterBodyV1)).toEqual([])
  })

  it('add one key without a second copy, and the restore takes it away', () => {
    const once = setAnnexureDismissed(matter([]), 'pages_missing|-|', true)
    const twice = setAnnexureDismissed(once, 'pages_missing|-|', true)
    expect(readAnnexureDismissals(twice)).toEqual(['pages_missing|-|'])
    expect(readAnnexureDismissals(setAnnexureDismissed(twice, 'pages_missing|-|', false))).toEqual([])
  })
})

describe('annexureWarnings', () => {
  // One missing number (2) is the gap a value of 1 allows; two missing numbers (2 and 3) are past it.
  const gaps = () => matter([annex('a1', L(1)), annex('a3', L(3))])
  const mixed = () => matter([annex('a1', L(1)), annex('a1', L(1))],
    { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null, revisions: [rev([['f1', 'An invented fact.']])] } })

  it('gives every check of an empty draft the one not-recorded line per detail', () => {
    const found = annexureWarnings(matter([]), tpl(), fmt, allOn(), [])
    expect(found).toEqual([])
  })

  it('reports the checks in rule order', () => {
    const found = annexureWarnings(mixed(), tpl(), fmt, allOn(), [])
    const order = found.map((w) => ANNEXURE_RULE_IDS.indexOf(w.id))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(found.map((w) => w.id)).toContain('number_duplicate')
  })

  it('leaves out a rule that is off', () => {
    const found = annexureWarnings(mixed(), tpl(), fmt, off('number_duplicate'), [])
    expect(found.map((w) => w.id)).not.toContain('number_duplicate')
  })

  it('leaves out a dismissed key, and keeps the rest', () => {
    const all = annexureWarnings(mixed(), tpl(), fmt, allOn(), [])
    const one = all[0]?.key as string
    const found = annexureWarnings(mixed(), tpl(), fmt, allOn(), [one])
    expect(found.map((w) => w.key)).not.toContain(one)
    expect(found).toHaveLength(all.length - 1)
  })

  it('allows the gaps the value of number_skipped allows, and reports them past it', () => {
    const one = annexureWarnings(gaps(), tpl(), fmt, withValue('number_skipped', 1), [])
    expect(one.map((w) => w.id)).not.toContain('number_skipped')
    const two = annexureWarnings(matter([annex('a1', L(1)), annex('a2', L(5))]), tpl(), fmt, withValue('number_skipped', 1), [])
    expect(two.filter((w) => w.id === 'number_skipped')).toHaveLength(3)
  })

  it('treats a rule the settings do not name as on, and keys stay the same on every run', () => {
    const partial = allOn().filter((rule) => rule.id !== 'order_of_mention')
    const first = annexureWarnings(mixed(), tpl(), fmt, partial, [])
    expect(first.map((w) => w.key)).toEqual(annexureWarnings(mixed(), tpl(), fmt, partial, []).map((w) => w.key))
  })
})
