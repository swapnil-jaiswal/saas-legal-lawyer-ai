// The warnings of one rule follow the order of the annexure list, not the order of the ids as text.
import { describe, expect, it } from 'vitest'
import { annexureWarnings } from './annexureRules'
import { withAnnexureRecord } from './annexureContentChecks'
import { defaultAnnexureRuleSettings } from './annexureRuleFormat'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const fmt = (n: number, style: string) => (style === 'zz_style' ? `Q${n}` : `wrong-style-${n}`)
const tpl = (): CourtTemplateV1 => {
  const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  t.id = 'made-up-court'
  t.annexures = { ...t.annexures, labelPattern: 'Zq Exhibit {n}', style: 'zz_style' }
  return t
}
const annex = (id: string, n: number): Annexure =>
  ({ id, label: `Zq Exhibit Q${n}`, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const matter = (annexures: Annexure[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures, interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const record = (m: MatterBodyV1, id: string, pages: { from: number; to: number }): MatterBodyV1 =>
  withAnnexureRecord(m, id, { language: 'en', pages, trueCopy: true, illegiblePages: [] })

describe('annexureWarnings keeps the list order of the annexures', () => {
  it('reports the overlapping rows in list order z, m, a and not id order a, m, z', () => {
    const base = matter([annex('z', 1), annex('m', 2), annex('a', 3)])
    const m = record(record(record(base, 'z', { from: 1, to: 2 }), 'm', { from: 1, to: 2 }), 'a', { from: 1, to: 2 })
    const overlaps = annexureWarnings(m, tpl(), fmt, defaultAnnexureRuleSettings(), [])
      .filter((w) => w.id === 'pages_overlap')
    expect(overlaps.map((w) => w.annexureId)).toEqual(['m', 'a'])
  })
})
