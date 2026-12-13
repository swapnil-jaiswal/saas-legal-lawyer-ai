// FM3 (indexPlan.ts, courtTemplate.ts, template.ts, sections.ts): the stay index lists no annexure of the writ, a
// part without a heading of its own gets no index row, a matter that names no template uses the default without a
// warning, and the closing prayer of the stay application takes no number.
import { describe, expect, it } from 'vitest'
import { buildIndexPlan } from './indexPlan'
import { loadCatalogue, resolveTemplate } from './courtTemplate'
import { DEFAULT_TEMPLATE, type CourtTemplate } from './template'
import { numberingInput } from './sections'
import { numberGroups, resolveCrossRefLabels } from './numbering'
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

// What the fix must leave alone, and what it must still do at the edges: the same four points, read the other way.
describe('FM3 point 3: the stay index keeps its own rows and no gaps', () => {
  const body = [
    section('stay_application', null, [para('APPLICATION FOR INTERIM RELIEF', 'bm_stay', 'heading'), para('Invented 1.', 'bm_s1'),
      para('Invented 2.', 'bm_s2')]),
    section('stay_affidavit', null, [para('AFFIDAVIT', 'bm_aff', 'heading')]),
  ]

  it('numbers the stay rows 1..n and points each at the bookmark the file places', () => {
    const plan = buildIndexPlan(body, matter(), tpl(), 'stay')
    expect(plan.rows.map((r) => r.serial)).toEqual([1, 2])
    expect(plan.rows.map((r) => r.targetBookmark)).toEqual(['bm_stay', 'bm_aff'])
    expect(plan.rows.every((r) => r.annexureLabel === null && r.description !== '')).toBe(true)
  })

  it('leaves the page source and the note to the template in both files', () => {
    expect(buildIndexPlan(body, matter(), tpl(), 'stay').noteKey).toBe(buildIndexPlan(body, matter(), tpl(), 'petition').noteKey)
  })

  it('lists every annexure in the petition index after the sections, one row each', () => {
    const m = matter({ annexures: [annexure(1), annexure(2), annexure(3)] })
    const plan = buildIndexPlan(body, m, tpl(), 'petition')
    expect(plan.rows.map((r) => r.serial)).toEqual([1, 2, 3, 4, 5])
    expect(plan.rows.map((r) => r.annexureLabel)).toEqual([null, null, 'Annexure No. 1', 'Annexure No. 2', 'Annexure No. 3'])
  })

  it('prints no annexure of a matter that holds none, in either file', () => {
    const m = matter({ annexures: [] })
    expect(buildIndexPlan(body, m, tpl(), 'stay').rows).toHaveLength(2)
    expect(buildIndexPlan(body, m, tpl(), 'petition').rows).toHaveLength(2)
  })
})

describe('FM3 point 5: a part is listed by the heading it prints, wherever that heading sits', () => {
  it('keeps the row of a part whose heading is not its first block', () => {
    const body = [section('memo', 'memo_of_parties', [para('Invented line.', 'bm_m1'), para('MEMO OF PARTIES', 'bm_m2', 'heading')])]
    const rows = buildIndexPlan(body, matter({ annexures: [] }), tpl(), 'petition').rows
    expect(rows.map((r) => r.description)).toEqual(['MEMO OF PARTIES'])
    expect(rows.map((r) => r.targetBookmark)).toEqual(['bm_m1'])
  })

  it('takes no bookmark for a part it does not list, so the next section keeps its own', () => {
    const body = [
      section('earlier', 'earlier_proceedings', [para('Invented statement on earlier proceedings.', 'bm_shared')]),
      section('grounds', null, [para('GROUNDS', 'bm_g', 'heading'), para('Invented ground.', 'bm_shared')]),
    ]
    const rows = buildIndexPlan(body, matter({ annexures: [] }), tpl(), 'petition').rows
    expect(rows.map((r) => r.description)).toEqual(['GROUNDS'])
    expect(rows.map((r) => r.targetBookmark)).toEqual(['bm_g'])
  })

  it('still leaves out the heads of the file, the index and the advocate block, heading or not', () => {
    const body = [
      section('stay_title', 'stay_title', [para('In re: an invented cause', 'bm_t', 'heading')]),
      section('index', 'index', [para('INDEX', 'bm_i', 'heading')]),
      section('advocate', 'advocate_block', [para('Invented Advocate', 'bm_a', 'heading')]),
      section('advocate2', 'advocate_block', [para('Invented Advocate', 'bm_a2')]),
      section('cause', 'cause_title', [para('IN THE HIGH COURT', 'bm_c', 'heading')]),
    ]
    expect(buildIndexPlan(body, matter({ annexures: [] }), tpl(), 'petition').rows).toEqual([])
  })

  it('keeps listing a drafted section that belongs to no part, heading or not', () => {
    const body = [section('facts', null, [para('Invented fact.', 'bm_f')])]
    expect(buildIndexPlan(body, matter({ annexures: [] }), tpl(), 'petition').rows.map((r) => r.description)).toEqual(['FACTS'])
  })
})

describe('FM3 point 9: what the resolver must still refuse and still return', () => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA)

  it('gives null when no default is held and no id is set', () => {
    expect(resolveTemplate(undefined, catalogue, 'zq-no-default')).toBeNull()
    expect(resolveTemplate('zq-missing', catalogue, 'zq-no-default')).toBeNull()
  })

  it('never reads a blank or spaced name as no name', () => {
    expect(resolveTemplate('', catalogue, DEFAULT_COURT_TEMPLATE_ID)?.usedFallback).toBe(true)
    expect(resolveTemplate(' ', catalogue, DEFAULT_COURT_TEMPLATE_ID)?.usedFallback).toBe(true)
    expect(resolveTemplate('', catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template.id).toBe(DEFAULT_COURT_TEMPLATE_ID)
  })

  it('answers with the very template the catalogue holds, not a copy', () => {
    const held = catalogue.templates.find((t) => t.id === DEFAULT_COURT_TEMPLATE_ID)
    expect(resolveTemplate(undefined, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template).toBe(held)
  })

  it('falls back, with the warning, for an id it does not hold in a catalogue of one', () => {
    const one = loadCatalogue([COURT_TEMPLATE_DATA[0]])
    expect(resolveTemplate('zq-missing', one, DEFAULT_COURT_TEMPLATE_ID)?.usedFallback).toBe(true)
    expect(resolveTemplate(undefined, one, DEFAULT_COURT_TEMPLATE_ID)?.usedFallback).toBe(false)
  })
})

describe('FM3 point 6: the flag reaches the map of one section only', () => {
  const labelsOf = (m: MatterBodyV1, doc: 'petition' | 'stay', template: CourtTemplate = DEFAULT_TEMPLATE): Map<string, string> =>
    new Map(numberGroups(numberingInput(m, doc, template)).map((e) => [e.id, e.label]))
  const shared: CourtTemplate = { ...DEFAULT_TEMPLATE, numbering: {
    stay_application: { group: 'stay', style: 'arabic', lastUnnumbered: true },
    stay_affidavit: { group: 'stay', style: 'arabic' },
  } }

  it('marks the stay application alone as carrying an unnumbered close', () => {
    const marked = Object.entries(DEFAULT_TEMPLATE.numbering).filter(([, rule]) => rule?.lastUnnumbered === true).map(([id]) => id)
    expect(marked).toEqual(['stay_application'])
    for (const [id, rule] of Object.entries(DEFAULT_TEMPLATE.numbering)) {
      if (id !== 'stay_application') expect(rule?.lastUnnumbered, id).toBeUndefined()
    }
  })

  it('keeps the numbering of a shared group continuous over the paragraph it leaves out', () => {
    const m = matter({ sections: { stay_application: sec('stay_application', ['s1', 's2', 's3']),
      stay_affidavit: sec('stay_affidavit', ['sa1', 'sa2']) } })
    const l = labelsOf(m, 'stay', shared)
    expect([l.get('s1'), l.get('s2'), l.get('s3'), l.get('sa1'), l.get('sa2')]).toEqual(['1', '2', undefined, '3', '4'])
  })

  it('leaves a section alone when its rule names the flag as false', () => {
    const off: CourtTemplate = { ...DEFAULT_TEMPLATE, numbering: {
      stay_application: { group: 'stay', style: 'arabic', lastUnnumbered: false } } }
    const m = matter({ sections: { stay_application: sec('stay_application', ['s1', 's2']) } })
    expect([...labelsOf(m, 'stay', off).values()]).toEqual(['1', '2'])
  })

  it('takes the last paragraph that prints text, not a blank one left under it', () => {
    const m = matter({ sections: { stay_application: { sectionId: 'stay_application', status: 'approved', currentRev: 1,
      staleBecause: null, revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'Invented 1.', factIds: [], basis: null }, { id: 'p2', text: 'Invented close.', factIds: [], basis: null },
          { id: 'p3', text: '   ', factIds: [], basis: null }] }] } } })
    const l = labelsOf(m, 'stay')
    expect(l.get('p1')).toBe('1')
    expect(l.get('p2')).toBeUndefined()
  })

  it('numbers nothing and never throws for a stay application of blank paragraphs only', () => {
    const m = matter({ sections: { stay_application: { sectionId: 'stay_application', status: 'approved', currentRev: 1,
      staleBecause: null, revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'b1', text: '', factIds: [], basis: null }, { id: 'b2', text: '  ', factIds: [], basis: null }] }] } } })
    expect(() => numberingInput(m, 'stay', DEFAULT_TEMPLATE)).not.toThrow()
  })

  it('reports a reference to the unnumbered close as missing, as it did before', () => {
    const m = matter({ sections: { stay_application: sec('stay_application', ['s1', 's2']) } })
    const out = resolveCrossRefLabels('see paragraph {{para:s2}}', labelsOf(m, 'stay'))
    expect(out.text).toBe('see paragraph [?]')
    expect(out.missing).toEqual(['s2'])
    expect(resolveCrossRefLabels('see paragraph {{para:s1}}', labelsOf(m, 'stay')).text).toBe('see paragraph 1')
  })

  it('leaves the lettered reliefs of the writ numbered when the stay rule is the only one marked', () => {
    const m = matter({ sections: { prayer: sec('prayer', ['pr1', 'pr2', 'pr3']) } })
    expect([...labelsOf(m, 'petition').values()]).toEqual(['a', 'b', 'c'])
  })
})
