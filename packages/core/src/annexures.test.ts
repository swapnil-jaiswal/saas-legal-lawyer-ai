import { describe, expect, it, vi } from 'vitest'
import { checkAnnexures } from './annexures'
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
const annex = (id: string, n: number, over: Partial<Annexure> = {}): Annexure =>
  ({ id, label: L(n), description: `Invented document ${id}`, date: null, attached: true, scanned: false, ...over })
const rev = (r: number, paras: [string, string][]) => ({ rev: r, createdAt: NOW, instruction: null, model: null, promptVersion: null,
  paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) })
const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null, revisions: [rev(1, paras)] })
const matter = (annexures: Annexure[], sections: MatterBodyV1['sections']): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Zorvan Q'], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const item = (r: ReturnType<typeof checkAnnexures>, label: string) => r.items.find((i) => i.label === label)

describe('checkAnnexures', () => {
  it('is complete with no annexures and no references', () => {
    const r = checkAnnexures(matter([], { facts: sec('facts', [['f1', 'Invented fact.']]) }), tpl(), fmt)
    expect(r).toEqual({ items: [], complete: true })
  })

  it('marks a listed, attached and referenced annexure attached with no query', () => {
    const r = checkAnnexures(matter([annex('a1', 1)], { facts: sec('facts', [['f1', `A copy is ${L(1)}.`]]) }), tpl(), fmt)
    expect(r.items).toEqual([{ annexureId: 'a1', label: L(1), status: 'attached', referencedIn: [{ sectionId: 'facts', paragraphId: 'f1' }], query: null }])
    expect(r.complete).toBe(true)
  })

  it('flags a referenced annexure that is listed but not attached', () => {
    const r = checkAnnexures(matter([annex('a1', 1, { attached: false })], { facts: sec('facts', [['f1', `See ${L(1)}.`]]) }), tpl(), fmt)
    expect(item(r, L(1))?.status).toBe('not_attached')
    expect(item(r, L(1))?.query).toEqual(expect.any(String))
    expect(r.complete).toBe(false)
  })

  it('lists a scanned and attached annexure as scanned_not_read', () => {
    const r = checkAnnexures(matter([annex('a1', 1, { scanned: true })], { facts: sec('facts', [['f1', `See ${L(1)}.`]]) }), tpl(), fmt)
    expect(item(r, L(1))?.status).toBe('scanned_not_read')
    expect(item(r, L(1))?.annexureId).toBe('a1')
  })

  it('reports a label referred to in the text but not on the list', () => {
    const r = checkAnnexures(matter([annex('a1', 1)], { facts: sec('facts', [['f1', `See ${L(1)} and ${L(2)}.`]]) }), tpl(), fmt)
    const it2 = item(r, L(2))
    expect(it2?.status).toBe('referenced_not_listed')
    expect(it2?.annexureId).toBeNull()
    expect(it2?.referencedIn).toEqual([{ sectionId: 'facts', paragraphId: 'f1' }])
    expect(it2?.query).toEqual(expect.any(String))
    expect(r.complete).toBe(false)
  })

  it('reports a listed annexure that no section refers to', () => {
    const r = checkAnnexures(matter([annex('a1', 1), annex('a2', 2)], { facts: sec('facts', [['f1', `See ${L(1)}.`]]) }), tpl(), fmt)
    expect(item(r, L(2))?.status).toBe('listed_not_referenced')
    expect(item(r, L(2))?.query).toEqual(expect.any(String))
    expect(r.complete).toBe(false)
  })

  it('compares by label, not by list position', () => {
    const r = checkAnnexures(matter([annex('second', 2), annex('first', 1)],
      { facts: sec('facts', [['f1', `See ${L(1)}.`], ['f2', `See ${L(2)}.`]]) }), tpl(), fmt)
    expect(item(r, L(1))?.annexureId).toBe('first')
    expect(item(r, L(2))?.annexureId).toBe('second')
    expect(r.items.every((i) => i.status === 'attached')).toBe(true)
    expect(r.complete).toBe(true)
  })

  it('finds references with the template pattern and formatter, never a hard-coded word', () => {
    const format = vi.fn(fmt)
    const r = checkAnnexures(matter([annex('a1', 1)], { facts: sec('facts', [['f1', 'See Annexure 1 and Annexure No. 1 and Annexure P-1.']]) }), tpl(), format)
    expect(item(r, L(1))?.status).toBe('listed_not_referenced')
    expect(r.items.filter((i) => i.status === 'referenced_not_listed')).toEqual([])
    expect(format).toHaveBeenCalled()
    for (const c of format.mock.calls) expect(c[1]).toBe('zz_style')
  })

  it('counts only the current revision of each section', () => {
    const facts: SectionDraft = { sectionId: 'facts', status: 'approved', currentRev: 2, staleBecause: null,
      revisions: [rev(1, [['f1', `See ${L(1)}.`]]), rev(2, [['f1', `See ${L(2)}.`]])] }
    const r = checkAnnexures(matter([annex('a1', 1), annex('a2', 2)], { facts }), tpl(), fmt)
    expect(item(r, L(1))?.status).toBe('listed_not_referenced')
    expect(item(r, L(2))?.status).toBe('attached')
  })

  it('collects every paragraph and section that refers to a label', () => {
    const r = checkAnnexures(matter([annex('a1', 1)], {
      facts: sec('facts', [['f1', `See ${L(1)}.`], ['f2', 'Nothing here.']]),
      grounds: sec('grounds', [['g1', `As ${L(1)} shows.`]]),
    }), tpl(), fmt)
    expect(item(r, L(1))?.referencedIn).toEqual(expect.arrayContaining([{ sectionId: 'facts', paragraphId: 'f1' }, { sectionId: 'grounds', paragraphId: 'g1' }]))
    expect(item(r, L(1))?.referencedIn).toHaveLength(2)
  })

  it('gives one plain-English query per gap and never a party name', () => {
    const r = checkAnnexures(matter([
      annex('a1', 1, { attached: false, description: 'Invented letter of Zorvan Quillfeather' }),
      annex('a3', 3, { description: 'Invented reply of Mirel Tandakar' }),
    ], { facts: sec('facts', [['f1', `Zorvan Quillfeather wrote ${L(1)} and ${L(2)}.`]]) }), tpl(), fmt)
    const gaps = r.items.filter((i) => i.status !== 'attached')
    expect(gaps.length).toBe(3)
    for (const g of gaps) {
      expect(typeof g.query).toBe('string')
      expect(g.query!.length).toBeGreaterThan(0)
      expect(g.query).not.toMatch(/Zorvan|Quillfeather|Mirel|Tandakar/)
    }
    expect(r.items.filter((i) => i.label === L(1))).toHaveLength(1)
  })

  it('does not mutate the matter', () => {
    const m = matter([annex('a1', 1, { attached: false })], { facts: sec('facts', [['f1', `See ${L(1)} ${L(4)}.`]]) })
    const before = JSON.stringify(m)
    checkAnnexures(m, tpl(), fmt)
    expect(JSON.stringify(m)).toBe(before)
  })
})
