// S3A-2-NUMBERS. Fixed by this test: a duplicate number is one warning against the second row, naming both labels;
// a gap is one warning naming the missing label, with no row behind it; the order of first mention is compared with
// the list order once per label and only when a text names an annexure at all. Labels are the template's own, made by
// the label maker the test passes in. Nothing here stops a download. Fails today: the stub throws.
import { describe, expect, it } from 'vitest'
import { annexureNumberWarnings } from './annexureNumberChecks'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1, SectionDraft, SectionId } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => {
  const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  t.annexures = { ...t.annexures, labelPattern: 'Zq Exhibit {n}', style: 'zz_style' }
  return t
}
const fmt = (n: number, style: string) => (style === 'zz_style' ? `Q${n}` : `wrong-style-${n}`)
const L = (n: number) => `Zq Exhibit Q${n}`
const annex = (id: string, label: string, over: Partial<Annexure> = {}): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false, ...over })
const rev = (paras: [string, string][]) => ({ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
  paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) })
const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null, revisions: [rev(paras)] })
const matter = (annexures: Annexure[], sections: MatterBodyV1['sections'] = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
})
const run = (m: MatterBodyV1) => annexureNumberWarnings(m, tpl(), fmt)
const ofRule = <W extends { id: string }>(list: readonly W[], id: string) => list.filter((w) => w.id === id)

describe('annexureNumberWarnings', () => {
  it('is silent on an empty list and on a list numbered in order', () => {
    expect(run(matter([]))).toEqual([])
    expect(run(matter([annex('a1', L(1)), annex('a2', L(2))]))).toEqual([])
  })

  it('reports a number used twice once, against the second row, naming both labels', () => {
    const found = ofRule(run(matter([annex('a1', L(1)), annex('a2', L(1)), annex('a3', L(2))])), 'number_duplicate')
    expect(found).toHaveLength(1)
    expect(found[0]?.kind).toBe('warn')
    expect(found[0]?.annexureId).toBe('a2')
    expect(found[0]?.wordKey).toBe('annexure_rules.warn.number_duplicate')
    expect(found[0]?.params).toEqual({ label: L(1), other: L(1) })
    expect(found[0]?.key).toContain('a2')
  })

  it('reads a Devanagari digit as the number it names, so two spellings are one number', () => {
    const found = ofRule(run(matter([annex('a1', L(1)), annex('a2', 'Zq Exhibit Q\u0967')])), 'number_duplicate')
    expect(found).toHaveLength(1)
    expect(found[0]?.annexureId).toBe('a2')
  })

  it('leaves an empty label to the numbering rule, and never calls it a duplicate', () => {
    const found = run(matter([annex('a1', ''), annex('a2', '')]))
    expect(ofRule(found, 'number_duplicate')).toEqual([])
  })

  it('reports each missing number once, with no row behind it', () => {
    const found = ofRule(run(matter([annex('a1', L(1)), annex('a2', L(4))])), 'number_skipped')
    expect(found.map((w) => w.params.label)).toEqual([L(2), L(3)])
    expect(found.every((w) => w.annexureId === null && w.kind === 'warn')).toBe(true)
    expect(found[0]?.wordKey).toBe('annexure_rules.warn.number_skipped')
  })

  it('compares the order of first mention with the order of the list', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2))],
      { facts: sec('facts', [['f1', `A copy is ${L(2)}.`], ['f2', `Another copy is ${L(1)}.`]]) })
    const found = ofRule(run(m), 'order_of_mention')
    expect(found).toHaveLength(1)
    expect(found[0]?.annexureId).toBe('a1')
    expect(found[0]?.params).toEqual({ label: L(1), other: L(2) })
    expect(found[0]?.wordKey).toBe('annexure_rules.warn.order_of_mention')
  })

  it('says nothing about order when no text names an annexure', () => {
    expect(ofRule(run(matter([annex('a1', L(1)), annex('a2', L(2))],
      { facts: sec('facts', [['f1', 'An invented fact with no reference.']]) })), 'order_of_mention')).toEqual([])
  })

  it('does not read a number out of a longer number', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(11))],
      { facts: sec('facts', [['f1', `A copy is ${L(11)}.`], ['f2', `Another copy is ${L(1)}.`]]) })
    expect(ofRule(run(m), 'order_of_mention')).toEqual([])
  })

  it('warns and never blocks: the result is a plain list of warnings', () => {
    const found = run(matter([annex('a1', L(2))]))
    expect(Array.isArray(found)).toBe(true)
    expect(found.every((w) => w.kind === 'warn' || w.kind === 'not_recorded')).toBe(true)
  })
})
