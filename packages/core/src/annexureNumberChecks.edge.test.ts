// S3A-2-NUMBERS, my own tests: the hard cases of the brief, and the ways a check that "passes" could still be wrong.
// A list of one annexure numbered 7; 1, 2, 2, 3; an empty label between two numbered rows; 60 rows; a reference inside
// the list of dates and one inside the annexure list; "Annexure 11" in a draft whose list ends at 10; the same label
// named four times in one paragraph; a stored label that differs in case and spacing; damaged rows; the keys.
import { describe, expect, it } from 'vitest'
import { annexureNumberWarnings } from './annexureNumberChecks'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, ChronologyEntry, MatterBodyV1, SectionDraft, SectionId } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => {
  const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  t.annexures = { ...t.annexures, labelPattern: 'Zq Exhibit {n}', style: 'zz_style' }
  return t
}
const fmt = (n: number, style: string) => (style === 'zz_style' ? `Q${n}` : `wrong-style-${n}`)
const L = (n: number) => `Zq Exhibit Q${n}`
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const rev = (paras: [string, string][]) => ({ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
  paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) })
const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null, revisions: [rev(paras)] })
const row = (id: string, annexureId: string | null): ChronologyEntry =>
  ({ id, date: null, dateText: '1 January 2030', event: 'An invented event.', factIds: [], annexureId, quote: null,
    status: 'confirmed' })
const matter = (annexures: Annexure[], sections: MatterBodyV1['sections'] = {},
  chronology: ChronologyEntry[] = []): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology, annexures, interview: [], sections, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
})
const run = (m: MatterBodyV1) => annexureNumberWarnings(m, tpl(), fmt)
const ofRule = <W extends { id: string }>(list: readonly W[], id: string) => list.filter((w) => w.id === id)
const numbered = (count: number, first = 1): Annexure[] =>
  Array.from({ length: count }, (_, at) => annex('a' + String(first + at), L(first + at)))

describe('annexureNumberWarnings, hard cases', () => {
  it('warns for every number below a lone high one, and for nothing else', () => {
    const found = run(matter([annex('a1', L(7))]))
    expect(found.map((w) => w.id)).toEqual(['number_skipped', 'number_skipped', 'number_skipped', 'number_skipped',
      'number_skipped', 'number_skipped'])
    expect(found.map((w) => w.params.label)).toEqual([L(1), L(2), L(3), L(4), L(5), L(6)])
    expect(new Set(found.map((w) => w.key)).size).toBe(6)
    expect(found.every((w) => w.annexureId === null && w.kind === 'warn')).toBe(true)
  })

  it('reports 1, 2, 2, 3 as one repeat against the third row and no gap', () => {
    const found = run(matter([annex('a1', L(1)), annex('a2', L(2)), annex('a3', L(2)), annex('a4', L(3))]))
    expect(ofRule(found, 'number_skipped')).toEqual([])
    const dup = ofRule(found, 'number_duplicate')
    expect(dup).toHaveLength(1)
    expect(dup[0]?.annexureId).toBe('a3')
    expect(dup[0]?.params).toEqual({ label: L(2), other: L(2) })
  })

  it('warns once for each row that repeats a number already taken, always against the first taker', () => {
    const dup = ofRule(run(matter([annex('a1', L(1)), annex('a2', L(1)), annex('a3', L(1))])), 'number_duplicate')
    expect(dup.map((w) => w.annexureId)).toEqual(['a2', 'a3'])
    expect(dup.map((w) => w.params.other)).toEqual([L(1), L(1)])
    expect(new Set(dup.map((w) => w.key)).size).toBe(2)
  })

  it('leaves an empty label between two numbered rows alone, and still reports no gap', () => {
    const found = run(matter([annex('a1', L(1)), annex('a2', ''), annex('a3', L(2))]))
    expect(ofRule(found, 'number_duplicate')).toEqual([])
    expect(ofRule(found, 'number_skipped')).toEqual([])
    expect(found).toEqual([])
  })

  it('says nothing about sixty rows numbered in order, and one thing about the last one repeated', () => {
    expect(run(matter(numbered(60)))).toEqual([])
    const broken = [...numbered(59), annex('a60', L(59))]
    const found = run(matter(broken))
    expect(ofRule(found, 'number_duplicate')).toHaveLength(1)
    expect(ofRule(found, 'number_skipped')).toEqual([])
    expect(ofRule(found, 'order_of_mention')).toEqual([])
  })

  it('does not read the annexure column of the list of dates as a mention of another number', () => {
    // The row prints L(2) in its own column. If that column counted, L(2) would be named before L(1) and a1 would warn.
    const found = run(matter([annex('a1', L(1)), annex('a2', L(2))],
      { facts: sec('facts', [['f1', `A copy is ${L(1)}.`]]) }, [row('c1', 'a2')]))
    expect(ofRule(found, 'order_of_mention')).toEqual([])
  })

  it('counts a place in the list of dates like any other place', () => {
    // The event names L(2) in the first row of the list of dates, a paragraph names L(1): an inversion, against a1.
    const found = run(matter([annex('a1', L(1)), annex('a2', L(2))],
      { facts: sec('facts', [['f1', `A copy is ${L(1)}.`]]) },
      [{ ...row('c1', null), event: `The order was filed as ${L(2)}.` }]))
    const order = ofRule(found, 'order_of_mention')
    expect(order).toHaveLength(1)
    expect(order[0]?.annexureId).toBe('a1')
    expect(order[0]?.params).toEqual({ label: L(1), other: L(2) })
  })

  it('reads nothing into a number the list does not carry', () => {
    const listEndingAtTen = numbered(10)
    const found = run(matter(listEndingAtTen,
      { facts: sec('facts', [['f1', `A copy is ${L(11)}.`], ['f2', `Another copy is ${L(1)}.`]]) }))
    expect(ofRule(found, 'order_of_mention')).toEqual([])
    expect(ofRule(found, 'number_duplicate')).toEqual([])
    expect(ofRule(found, 'number_skipped')).toEqual([])
  })

  it('counts four mentions in one paragraph as one place, so one warning', () => {
    const found = run(matter([annex('a1', L(1)), annex('a2', L(2))],
      { facts: sec('facts', [['f1', `${L(2)}, ${L(2)}, ${L(2)} and again ${L(2)}.`], ['f2', `A copy is ${L(1)}.`]]) }))
    const order = ofRule(found, 'order_of_mention')
    expect(order).toHaveLength(1)
    expect(order[0]?.annexureId).toBe('a1')
  })

  it('does not call the order wrong when one paragraph names both numbers', () => {
    // One place names both: the text establishes no order between them, so no row is blamed for it.
    const found = run(matter([annex('a1', L(1)), annex('a2', L(2))],
      { facts: sec('facts', [['f1', `${L(2)} and ${L(1)} were filed together.`]]) }))
    expect(ofRule(found, 'order_of_mention')).toEqual([])
  })

  it('says nothing about order while only one label is named', () => {
    const found = run(matter(numbered(3), { facts: sec('facts', [['f1', `A copy is ${L(3)}.`]]) }))
    expect(ofRule(found, 'order_of_mention')).toEqual([])
  })

  it('names the label it was named after once per earlier row, not once per later label', () => {
    // L(3) named first, then L(1): a1 warns about L(3); L(2) was named nowhere, so a2 says nothing.
    const found = run(matter(numbered(3),
      { facts: sec('facts', [['f1', `A copy is ${L(3)}.`], ['f2', `Another copy is ${L(1)}.`]]) }))
    const order = ofRule(found, 'order_of_mention')
    expect(order).toHaveLength(1)
    expect(order[0]?.annexureId).toBe('a1')
    expect(order[0]?.params).toEqual({ label: L(1), other: L(3) })
  })

  it('reads a stored label that differs in case and spacing as the same number', () => {
    const dup = ofRule(run(matter([annex('a1', L(1)), annex('a2', 'zq exhibit q 1')])), 'number_duplicate')
    expect(dup).toHaveLength(1)
    expect(dup[0]?.annexureId).toBe('a2')
    expect(dup[0]?.params.other).toBe(L(1))
  })

  it('hold a hole in the list against number_skipped, not against the order of mention', () => {
    // 4 is missing, so number_skipped says so once. The order of 5 and 1 is not held against a1: the list is not
    // complete between them, so the order of two rows across the hole says nothing certain about the draft.
    const found = run(matter([annex('a1', L(1)), annex('a2', L(2)), annex('a3', L(3)), annex('a4', L(5))],
      { facts: sec('facts', [['f1', `A copy is ${L(5)}.`], ['f2', `Another copy is ${L(1)}.`]]) }))
    expect(ofRule(found, 'order_of_mention')).toEqual([])
    expect(ofRule(found, 'number_skipped').map((w) => w.params.label)).toEqual([L(4)])
  })

  it('keeps the documented key shape rule|id|detail', () => {
    const found = run(matter([annex('a1', L(1)), annex('a2', L(1)), annex('a3', L(4))]))
    expect(found.map((w) => w.key)).toEqual([
      'number_duplicate|a2|Zq Exhibit Q1',
      'number_skipped|-|2',
      'number_skipped|-|3',
    ])
  })

  it('never throws on a damaged list, and never blocks', () => {
    const damaged = [annex('a1', L(1)), { ...annex('a2', L(2)), label: 42 as unknown as string }, annex('a3', L(3))]
    const found = run(matter(damaged))
    expect(Array.isArray(found)).toBe(true)
    expect(found.every((w) => w.kind === 'warn')).toBe(true)
    const noList = { ...matter(numbered(3)), annexures: undefined as unknown as Annexure[] }
    expect(run(noList)).toEqual([])
  })

  it('reads a null row in a damaged annexure list without throwing, and still runs the other rules', () => {
    const onlyNull = { ...matter([]), annexures: [null] as unknown as Annexure[] }
    expect(() => run(onlyNull)).not.toThrow()
    expect(run(onlyNull)).toEqual([])
    const withRows = [null, annex('a1', L(2)), annex('a2', L(2))] as unknown as Annexure[]
    const found = run(matter(withRows))
    expect(ofRule(found, 'number_duplicate')).toHaveLength(1)
    expect(ofRule(found, 'number_duplicate')[0]?.annexureId).toBe('a2')
    expect(ofRule(found, 'number_skipped').map((w) => w.params.label)).toEqual([L(1)])
  })

  it('leaves the list unread and unchanged: no label, no id and no text of the draft is touched', () => {
    const list = [annex('a1', L(2)), annex('a2', L(2)), annex('a3', '')]
    const before = structuredClone(list)
    const m = matter(list)
    run(m)
    expect(list).toEqual(before)
    expect(m.annexures).toEqual(before)
  })
})
