// Y3A break pass: tests only, no product change. Each failing test names its input, the result today and the result an
// advocate needs. The passing ones cover an ordinary set of annexures, a dismissal that must return, two courts that
// must not touch each other, and an old draft that must open unchanged: none of these is covered by an existing test.
import { describe, expect, it } from 'vitest'
import { annexureWarnings, courtRuleSettings, putCourtRules } from './annexureRules'
import { annexureRecordsOf, withAnnexureRecord } from './annexureContentChecks'
import { defaultAnnexureRuleSettings } from './annexureRuleFormat'
import type { AnnexureLanguage, AnnexureRuleSetting } from './annexureRuleFormat'
import { annexureReferences } from './annexures'
import { COURT_TEMPLATE_DATA } from './templateData'
import { formatNumber } from './numbering'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1, SectionDraft, SectionId } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (pattern: string, style: string): CourtTemplateV1 => {
  const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  t.annexures = { ...t.annexures, labelPattern: pattern, style }
  return t
}
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const rev = (paras: [string, string][]) => ({ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
  paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) })
const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null, revisions: [rev(paras)] })
const matter = (annexures: Annexure[], sections: MatterBodyV1['sections'] = {}, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
})
const ofRule = <W extends { id: string }>(list: readonly W[], id: string) => list.filter((w) => w.id === id)
const run = (m: MatterBodyV1, t: CourtTemplateV1, settings: readonly AnnexureRuleSetting[] = defaultAnnexureRuleSettings(),
  dismissed: readonly string[] = []) => annexureWarnings(m, t, formatNumber, settings, dismissed)
const record = (m: MatterBodyV1, id: string, language: AnnexureLanguage | null, pages: { from: number; to: number } | null,
  trueCopy: boolean | null = true) => withAnnexureRecord(m, id, { language, pages, trueCopy, illegiblePages: [] })

// -- the ordinary set an advocate files ---------------------------------------------------------------

describe('an ordinary set of annexures raises no warning the advocate has to answer', () => {
  const T = tpl('Annexure A-{n}', 'arabic')
  const rows = [annex('a1', 'Annexure A-1'), annex('a2', 'Annexure A-2'), annex('a3', 'Annexure A-3'), annex('a4', 'Annexure A-4')]
  let m = matter(rows, {
    facts: sec('facts', [['f1', 'The true copies are Annexures A-1 to A-4.']]),
    stay_application: sec('stay_application', [['s1', 'The copies are Annexure A-3 and Annexure A-1.']]),
  })
  m = record(record(record(record(m, 'a1', 'en', { from: 1, to: 2 }), 'a2', 'en', { from: 3, to: 4 }),
    'a3', 'en', { from: 5, to: 6 }), 'a4', 'en', { from: 7, to: 8 })

  it('says nothing on A-1 to A-4 named as a range, and named in another order in the stay application', () => {
    // Input: four annexures A-1..A-4, every detail recorded, the facts name them as the range "A-1 to A-4" in one
    // paragraph, the stay application names A-3 before A-1. Result today: no warning. Expected: no warning either:
    // a range is one place, and a document that names an annexure in another order is not the index order the rule
    // speaks about.
    expect(run(m, T)).toEqual([])
  })

  it('reads two labels named in one paragraph as one place, so their order says nothing', () => {
    // Input: "See Annexure A-2 and also Annexure A-1." in one paragraph, pages recorded. Result today: no order
    // warning. Expected: no order warning: one place is ranked once, so a paragraph naming both orders nothing.
    const one = record(record(matter([annex('a1', 'Annexure A-1'), annex('a2', 'Annexure A-2')],
      { facts: sec('facts', [['f1', 'See Annexure A-2 and also Annexure A-1.']]) }), 'a1', 'en', { from: 1, to: 1 }),
    'a2', 'en', { from: 2, to: 2 })
    expect(ofRule(run(one, T), 'order_of_mention')).toEqual([])
  })
})

// -- a fault the checks do not see today --------------------------------------------------------------

describe('a label whose pattern carries a separator of its own', () => {
  it('reads "Annexure-II" when the template prints "Annexure - II"', () => {
    // Input: a court template whose label pattern is 'Annexure - {n}' in lower roman, two copies typed "Annexure - I"
    // and "Annexure - II", and a fact that writes them the way an advocate writes a sentence: "Annexure-II" and
    // "Annexure-I", with the hyphen and no spaces. Result today: the texts are read as an annexure word with no
    // readable number, so no reference is found at all (annexureReferences gives two empty labels), checkAnnexures
    // says both copies are "listed_not_referenced", and order_of_mention stays silent. Expected: each text names its
    // label, the same labels the template prints, so the order rule can speak and the false "no section refers to it"
    // warning never appears. Cause: annexures.ts builds the label matcher from the pattern's words, and a separator
    // that is a word of its own ("-") demands a gap on both sides, which "Annexure-II" does not have.
    const t = tpl('Annexure - {n}', 'lower_roman')
    const labelOf = (n: number) => t.annexures.labelPattern.split('{n}').join(formatNumber(n, t.annexures.style))
    const m = matter([annex('a1', 'Annexure - I'), annex('a2', 'Annexure - II')],
      { facts: sec('facts', [['f1', 'Copy is Annexure-II.'], ['f2', 'Copy is Annexure-I.']]) })
    expect(annexureReferences(m, labelOf).map((r) => r.label)).toEqual(['Annexure - ii', 'Annexure - i'])
  })
})

// -- a damaged record must not throw the good ones away ------------------------------------------------

describe('one damaged record', () => {
  it('is dropped on its own and the advocate keeps the rest', () => {
    // Input: a records store whose "a2" entry is a string instead of a record, beside a good record for "a1" (English,
    // pages 1 to 2, true copy marked). Result today: annexureRecordsOf returns NO records at all, so the panel claims
    // nothing is recorded for a1 either, the three "not recorded" lines appear on a draft that recorded them, and the
    // page rules warn about nothing. Expected: the damaged entry alone is dropped (annexureRuleFormat.ts decision 2
    // and 7: "a damaged entry is dropped on its own", "a record of the wrong type ... dropped, and the rest is kept"),
    // so a1 reads back exactly as written.
    const m = matter([annex('a1', 'Annexure No. 1'), annex('a2', 'Annexure No. 2')], {}, {
      annexureRecords: { kind: 'arzi-annexure-records', version: 1, byId: {
        a1: { language: 'en', translation: null, trueCopy: true, pages: { from: 1, to: 2 }, illegiblePages: [] },
        a2: 'damaged',
      } },
    } as never)
    const records = annexureRecordsOf(m)
    expect(records.get('a1')).toEqual({ language: 'en', translation: null, trueCopy: true, pages: { from: 1, to: 2 },
      illegiblePages: [] })
  })
})

// -- a dismissal belongs to the facts it was made about ------------------------------------------------

describe('a dismissal', () => {
  const T = tpl('Annexure {n}', 'arabic')
  const two = (b: { from: number; to: number }) => record(record(
    matter([annex('a1', 'Annexure 1'), annex('a2', 'Annexure 2')]), 'a1', 'en', { from: 1, to: 3 }), 'a2', 'en', b)

  it('hides the warning it was made about, and only that one', () => {
    const m = two({ from: 2, to: 5 })
    const overlap = ofRule(run(m, T), 'pages_overlap')
    expect(overlap).toHaveLength(1)
    const key = overlap[0]?.key as string
    expect(run(m, T, defaultAnnexureRuleSettings(), [key])).toEqual([])
  })

  it('comes back when the shared page changes, and stays hidden while the facts do not', () => {
    // Input: two ranges sharing page 2 (dismissed, then hidden), then the second range moved to 3..5 so the shared
    // page becomes 3. Expected: the warning returns with a key of its own, because the page is the fact that makes it
    // that warning (annexureRuleFormat.ts decision 6).
    const before = two({ from: 2, to: 5 })
    const key = ofRule(run(before, T), 'pages_overlap')[0]?.key as string
    expect(run(before, T, defaultAnnexureRuleSettings(), [key])).toEqual([])
    const after = two({ from: 3, to: 5 })
    const again = ofRule(run(after, T, defaultAnnexureRuleSettings(), [key]), 'pages_overlap')
    expect(again).toHaveLength(1)
    expect(again[0]?.key).not.toBe(key)
    expect(again[0]?.params).toMatchObject({ page: 3 })
  })
})

// -- one court's rules never reach another court -------------------------------------------------------

describe("two courts' rule sets", () => {
  it('keeps the off switch of one court out of the other court', () => {
    const off = defaultAnnexureRuleSettings().map((s): AnnexureRuleSetting =>
      (s.id === 'number_skipped' ? { ...s, enabled: false } : s))
    const x = putCourtRules(
      { kind: 'arzi-annexure-rules', version: 1, sets: [], defaults: {} }, 'court-x', 'Court X', off, 'set-x', NOW)
    const y = putCourtRules(x, 'court-y', 'Court Y', defaultAnnexureRuleSettings(), 'set-y', NOW)
    const on = (list: readonly AnnexureRuleSetting[]) => list.find((s) => s.id === 'number_skipped')?.enabled
    expect(on(courtRuleSettings(x, 'court-x'))).toBe(false)
    expect(on(courtRuleSettings(x, 'court-y'))).toBe(true)
    expect(on(courtRuleSettings(y, 'court-x'))).toBe(false)
    expect(on(courtRuleSettings(y, 'court-y'))).toBe(true)
  })
})

// -- an old draft opens as it is ----------------------------------------------------------------------

describe('an old draft', () => {
  it('opens with no new keys, throws nothing and is never changed by the check', () => {
    // Input: a body saved before this feature: no annexureRecords and no annexureDismissed key. Expected: the three
    // "not recorded" lines, one per detail, in rule order, and the body exactly as it came in (nothing added, nothing
    // removed), so an old draft opens unchanged.
    const m = matter([annex('a1', 'Annexure No. 1'), annex('a2', 'Annexure No. 2')])
    const before = JSON.stringify(m)
    const found = run(m, tpl('Annexure No. {n}', 'arabic'))
    expect(found.map((w) => `${w.id}:${w.kind}`)).toEqual([
      'pages_missing:not_recorded', 'translation_missing:not_recorded', 'true_copy_missing:not_recorded',
    ])
    expect(JSON.stringify(m)).toBe(before)
    const keys = Object.keys(m as unknown as Record<string, unknown>)
    expect(keys).not.toContain('annexureRecords')
    expect(keys).not.toContain('annexureDismissed')
  })
})
