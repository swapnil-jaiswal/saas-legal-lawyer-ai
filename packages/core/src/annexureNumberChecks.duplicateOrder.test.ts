// S3A-2-NUMBERS: a row that repeats a number an earlier row already carries is one warning, number_duplicate's, and
// it is not blamed a second time for the order of a number it does not hold on its own. The first taker of the number
// is the row the order rule speaks about. Invented data only.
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
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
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

describe('order_of_mention with a repeated number on the list', () => {
  it('warns the first row that carries the number, never the row that repeats it', () => {
    // List: a1 and a2 both print Q1, a3 prints Q2. The text names Q2 first, then Q1. Only a1 holds number 1, so only
    // a1 is named for the order; a2 is named once, by number_duplicate.
    const m = matter([annex('a1', L(1)), annex('a2', L(1)), annex('a3', L(2))],
      { facts: sec('facts', [['f1', `First ${L(2)}.`], ['f2', `Then ${L(1)}.`]]) })
    const found = annexureNumberWarnings(m, tpl(), fmt)
    expect(found.filter((w) => w.id === 'number_duplicate').map((w) => w.annexureId)).toEqual(['a2'])
    expect(found.filter((w) => w.id === 'order_of_mention').map((w) => w.annexureId)).toEqual(['a1'])
  })

  it('still names the first row that carries a number the text names before an earlier number', () => {
    // List: a1 prints Q1, a2 and a3 both print Q2. The text names Q2 first. a2 is the first taker of 2, so a1 warns
    // about a2 and a3 adds no second order line.
    const m = matter([annex('a1', L(1)), annex('a2', L(2)), annex('a3', L(2))],
      { facts: sec('facts', [['f1', `First ${L(2)}.`], ['f2', `Then ${L(1)}.`]]) })
    const found = annexureNumberWarnings(m, tpl(), fmt)
    expect(found.filter((w) => w.id === 'order_of_mention').map((w) => [w.annexureId, w.params.other])).toEqual([['a1', L(2)]])
  })
})
