// FM3 (indexPlan.ts, courtTemplate.ts, template.ts, sections.ts): the stay index lists no annexure of the writ, a
// part without a heading of its own gets no index row, a matter that names no template uses the default without a
// warning, and the closing prayer of the stay application takes no number.
import { describe, expect, it } from 'vitest'
import { buildIndexPlan } from './indexPlan'
import { loadCatalogue, resolveTemplate } from './courtTemplate'
import { DEFAULT_TEMPLATE } from './template'
import { numberingInput } from './sections'
import { numberGroups } from './numbering'
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1, SectionDraft, SectionId } from './matter'
import type { DocBlock, DocSection } from './document'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const annexure = (n: number): Annexure => ({ id: `a${String(n)}`, label: `Annexure No. ${String(n)}`, description: `Invented copy ${String(n)}`,
  date: null, attached: true, scanned: false })
const sec = (sectionId: SectionId, ids: string[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: ids.map((id) => ({ id, text: `Invented ${id}.`, factIds: [], basis: null })) }],
})
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [annexure(1), annexure(2)],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})
const para = (text: string, bookmark: string, kind: 'heading' | 'paragraph' = 'paragraph'): DocBlock =>
  ({ kind, id: `id-${bookmark}`, label: null, runs: [{ text, use: null, bold: false, italic: false }], align: 'left', keepWithNext: false, bookmark })
const section = (key: string, part: string | null, blocks: DocBlock[]): DocSection =>
  ({ id: `s-${key}`, sectionId: part === null ? key as SectionId : null, part, startOnNewPage: false, blocks })

describe('FM3 point 3: only the petition file lists the annexures', () => {
  const body = [section('stay_application', null, [para('APPLICATION FOR INTERIM RELIEF', 'bm_stay', 'heading')])]
  it('lists no annexure in the stay index', () => {
    const plan = buildIndexPlan(body, matter(), tpl(), 'stay')
    expect(plan.rows.map((r) => r.description)).toEqual(['APPLICATION FOR INTERIM RELIEF'])
  })
  it('lists them in the petition index, and when no document is named', () => {
    expect(buildIndexPlan(body, matter(), tpl(), 'petition').rows.map((r) => r.annexureLabel)).toEqual([null, 'Annexure No. 1', 'Annexure No. 2'])
    expect(buildIndexPlan(body, matter(), tpl()).rows).toHaveLength(3)
  })
  it('numbers the rows without a gap where the annexures were', () => {
    const plan = buildIndexPlan([...body, section('stay_affidavit', null, [para('AFFIDAVIT', 'bm_aff', 'heading')])], matter(), tpl(), 'stay')
    expect(plan.rows.map((r) => r.serial)).toEqual([1, 2])
  })
})

describe('FM3 point 5: a part without a heading of its own gets no index row', () => {
  it('gives the alternative remedy and the earlier-petition statement no row, and keeps the rows around them', () => {
    const body = [
      section('grounds', null, [para('GROUNDS', 'bm_g', 'heading'), para('Invented ground.', 'bm_g1')]),
      section('earlier', 'earlier_proceedings', [para('Invented statement.', 'bm_e')]),
      section('remedy', 'alternative_remedy', [para('Zq the whole long answer on the remedy.', 'bm_r')]),
      section('prayer', null, [para('PRAYER', 'bm_p', 'heading')]),
    ]
    const rows = buildIndexPlan(body, matter({ annexures: [] }), tpl(), 'petition').rows
    expect(rows.map((r) => r.description)).toEqual(['GROUNDS', 'PRAYER'])
    expect(rows.map((r) => r.serial)).toEqual([1, 2])
  })
  it('keeps a row for a part that prints a heading', () => {
    const body = [section('verification', 'verification_block', [para('VERIFICATION', 'bm_v', 'heading'), para('Place: x', 'bm_v2')])]
    body[0] = { ...body[0] as DocSection, sectionId: 'verification' }
    expect(buildIndexPlan(body, matter({ annexures: [] }), tpl(), 'petition').rows.map((r) => r.description)).toEqual(['VERIFICATION'])
  })
})

describe('FM3 point 9: a matter that names no template uses the default without a warning', () => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA)
  it('does not call the default a fallback when no id is set', () => {
    expect(resolveTemplate(undefined, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.usedFallback).toBe(false)
  })
  it('still calls it a fallback when the named template is missing, or the name is blank', () => {
    expect(resolveTemplate('zq-missing', catalogue, DEFAULT_COURT_TEMPLATE_ID)?.usedFallback).toBe(true)
    expect(resolveTemplate('', catalogue, DEFAULT_COURT_TEMPLATE_ID)?.usedFallback).toBe(true)
  })
  it('names the default when it is asked for by its id', () => {
    expect(resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.usedFallback).toBe(false)
  })
})

describe('FM3 point 6: the closing prayer of the stay application takes no number', () => {
  const m = matter({ sections: {
    stay_application: sec('stay_application', ['s1', 's2', 's3']),
    stay_affidavit: sec('stay_affidavit', ['sa1', 'sa2']),
    prayer: sec('prayer', ['pr1', 'pr2']),
  } })
  const labels = (doc: 'petition' | 'stay') => new Map(numberGroups(numberingInput(m, doc, DEFAULT_TEMPLATE)).map((e) => [e.id, e.label]))

  it('carries lastUnnumbered from the data into the stage-2 template', () => {
    expect(DEFAULT_TEMPLATE.numbering.stay_application?.lastUnnumbered).toBe(true)
    expect(DEFAULT_TEMPLATE.numbering.prayer?.lastUnnumbered).toBeUndefined()
  })
  it('numbers every paragraph of the stay application but the last, and the affidavit in full', () => {
    const l = labels('stay')
    expect([l.get('s1'), l.get('s2'), l.get('s3')]).toEqual(['1', '2', undefined])
    expect([l.get('sa1'), l.get('sa2')]).toEqual(['1', '2'])
  })
  it('leaves the lettered reliefs of the writ as they are', () => {
    const l = labels('petition')
    expect([l.get('pr1'), l.get('pr2')]).toEqual(['a', 'b'])
  })
  it('numbers a one-paragraph stay application not at all, and an empty one without failing', () => {
    const one = matter({ sections: { stay_application: sec('stay_application', ['only']) } })
    expect(new Map(numberGroups(numberingInput(one, 'stay', DEFAULT_TEMPLATE)).map((e) => [e.id, e.label])).get('only')).toBeUndefined()
    const none = matter({ sections: { stay_application: sec('stay_application', []) } })
    expect(() => numberGroups(numberingInput(none, 'stay', DEFAULT_TEMPLATE))).not.toThrow()
  })
})
