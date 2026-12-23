import { describe, expect, it } from 'vitest'
import { annexureNumberWarnings } from './annexureNumberChecks'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const tpl = (): CourtTemplateV1 => {
  const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  t.annexures = { ...t.annexures, labelPattern: 'Zq Exhibit {n}', style: 'zz_style' }
  return t
}
const fmt = (n: number, style: string) => (style === 'zz_style' ? `Q${n}` : `wrong-style-${n}`)
const L = (n: number) => `Zq Exhibit Q${n}`
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const matter = (annexures: Annexure[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
})
const run = (m: MatterBodyV1) => annexureNumberWarnings(m, tpl(), fmt)

describe('annexure number duplicate keys and first taker', () => {
  it('keys a repeat by the first row that took the number, not by the later spelling', () => {
    const found = run(matter([annex('a1', L(1)), annex('a2', 'zq exhibit q 1')]))
    const dup = found.filter((w) => w.id === 'number_duplicate')
    expect(dup).toHaveLength(1)
    expect(dup[0]?.key).toBe('number_duplicate|a2|Zq Exhibit Q1')
  })

  it('names the first row that took the number when a third row repeats it', () => {
    const found = run(matter([annex('a1', L(1)), annex('a2', 'zq exhibit q 1'), annex('a3', L(1))]))
    const third = found.filter((w) => w.id === 'number_duplicate' && w.annexureId === 'a3')
    expect(third).toHaveLength(1)
    expect(third[0]?.params.other).toBe('Zq Exhibit Q1')
    expect(third[0]?.key).toBe('number_duplicate|a3|Zq Exhibit Q1')
  })
})
