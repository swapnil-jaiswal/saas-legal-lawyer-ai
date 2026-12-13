import { describe, expect, it, vi } from 'vitest'
import { annexureReferences, annexuresToRead, checkAnnexures, numberAnnexures, renumberInOrder } from './annexures'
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

// One rule for every place that labels an annexure. The labels a text refers to stay with their annexure; only while no
// text refers to any label is the list numbered in its order.
const labelOf = (n: number): string => L(n)
const withText = (paras: [string, string][]) => refsOf({ facts: sec('facts', paras) })
const refsOf = (sections: MatterBodyV1['sections']) => annexureReferences(sections, labelOf)

describe('numberAnnexures', () => {
  it('keeps the number the text refers to when a row moves', () => {
    const sections = { facts: sec('facts', [['f1', `See ${L(1)} and ${L(2)}.`]]) }
    // The receipt is moved above the order, as the reviewer did in Chromium.
    const moved = [annex('receipt', 2), annex('order', 1)]
    const out = numberAnnexures(moved, refsOf(sections), labelOf)
    expect(out.annexures.map((a) => [a.id, a.label])).toEqual([['receipt', L(2)], ['order', L(1)]])
    expect(out.labelsInForce).toBe(true)
    expect(out.differs).toBe(true)
    expect(out.nextNumber).toBe(3)
  })

  it('numbers in list order while no text refers to a label', () => {
    const out = numberAnnexures([annex('b', 2), annex('a', 1)], [], labelOf)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), L(2)])
    expect(out.labelsInForce).toBe(false)
    expect(out.differs).toBe(false)
  })

  it('gives a new annexure the next number never used in the list or in a text', () => {
    // The text refers to a number no annexure carries yet, so that number is used and the new one goes past it.
    const out = numberAnnexures([annex('a1', 1), annex('a2', 2), { id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
      withText([['f1', `See ${L(1)}.`]]), labelOf)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), L(2), L(3)])
    const gapped = numberAnnexures([annex('a1', 1), annex('a7', 7), { id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
      withText([['f1', `See ${L(1)}.`]]), labelOf)
    expect(gapped.annexures.map((a) => a.label)).toEqual([L(1), L(7), L(8)])
  })

  it('takes the next number from a text that refers to a number no row carries', () => {
    const out = numberAnnexures([annex('a1', 1), { id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
      withText([['f1', `See ${L(1)} and ${L(5)}.`]]), labelOf)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), L(6)])
  })

  it('leaves a gap when an annexure is removed', () => {
    const out = numberAnnexures([annex('a1', 1), annex('a3', 3)], withText([['f1', `See ${L(1)}.`]]), labelOf)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), L(3)])
    expect(out.differs).toBe(true)
  })

  it('gives a repeated label a number of its own', () => {
    const out = numberAnnexures([annex('a1', 1), annex('a1b', 1)], withText([['f1', `See ${L(1)}.`]]), labelOf)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), L(2)])
  })

  it('lists the places that refer to an annexure, in text order', () => {
    const out = numberAnnexures([annex('a1', 1), annex('a2', 2)], refsOf({
      facts: sec('facts', [['f1', `See ${L(2)}.`]]), grounds: sec('grounds', [['g1', `See ${L(1)} and ${L(2)}.`]]),
    }), labelOf)
    expect(out.references).toEqual([
      { label: L(2), sectionId: 'facts', paragraphId: 'f1' },
      { label: L(1), sectionId: 'grounds', paragraphId: 'g1' },
      { label: L(2), sectionId: 'grounds', paragraphId: 'g1' },
    ])
    expect(out.referencedLabels).toEqual([L(2), L(1)])
  })

  it('builds every label through the maker it is given, never a word written here', () => {
    const made: number[] = []
    const spy = (n: number): string => { made.push(n); return `Made-up {n}`.split('{n}').join(String(n * 2)) }
    const out = numberAnnexures([annex('a1', 1), { id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
      withText([['f1', 'See Made-up 2.']]), spy)
    expect(out.annexures.map((a) => a.label)).toEqual(['Made-up 2', 'Made-up 4'])
    expect(made.length).toBeGreaterThan(0)
  })

  it('does not mutate the list it is given', () => {
    const list = [annex('a1', 1), annex('a2', 2)]
    const before = JSON.stringify(list)
    numberAnnexures(list, withText([['f1', `See ${L(1)}.`]]), labelOf)
    expect(JSON.stringify(list)).toBe(before)
  })
})

describe('renumberInOrder', () => {
  it('numbers in the list order and names each number whose annexure changes', () => {
    const out = renumberInOrder([annex('receipt', 2), annex('order', 1)], labelOf)
    expect(out.annexures.map((a) => [a.id, a.label])).toEqual([['receipt', L(1)], ['order', L(2)]])
    expect(out.changed).toEqual([{ label: L(1), wasId: 'order', nowId: 'receipt' }, { label: L(2), wasId: 'receipt', nowId: 'order' }])
  })

  it('names nothing when the order already matches the labels', () => {
    const out = renumberInOrder([annex('a1', 1), annex('a2', 2)], labelOf)
    expect(out.changed).toEqual([])
  })
})

// Adversarial inputs for the one rule, in both directions: a move up and down, a number the text names that no row
// carries, a label the template does not build, a retired revision and the 1/11 boundary.
describe('numberAnnexures, hard cases', () => {
  it('numbers in list order when a label is only in a retired revision', () => {
    const retired: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 2, staleBecause: null,
      revisions: [rev(1, [['f1', `See ${L(1)}.`]]), rev(2, [['f1', 'Nothing named here.']])] }
    const out = numberAnnexures([annex('b', 2), annex('a', 1)], annexureReferences({ facts: retired }, labelOf), labelOf)
    expect(out.labelsInForce).toBe(false)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), L(2)])
  })

  it('keeps every number through a move up and a move down', () => {
    const sections = { facts: sec('facts', [['f1', `See ${L(1)}, ${L(2)} and ${L(3)}.`]]) }
    const refs = annexureReferences(sections, labelOf)
    const three = [annex('a1', 1), annex('a2', 2), annex('a3', 3)]
    const down = [three[1]!, three[2]!, three[0]!]
    const up = [three[2]!, three[0]!, three[1]!]
    expect(numberAnnexures(down, refs, labelOf).annexures.map((a) => [a.id, a.label]))
      .toEqual([['a2', L(2)], ['a3', L(3)], ['a1', L(1)]])
    expect(numberAnnexures(up, refs, labelOf).annexures.map((a) => [a.id, a.label]))
      .toEqual([['a3', L(3)], ['a1', L(1)], ['a2', L(2)]])
  })

  it('never reads label 1 out of label 11', () => {
    const refs = withText([['f1', `See ${L(11)}.`]])
    expect(refs.map((r) => r.label)).toEqual([L(11)])
    const out = numberAnnexures([annex('a1', 1)], refs, labelOf)
    // The text names number 11, so a new annexure goes past it and number 11 is not handed out.
    expect(out.annexures.map((a) => a.label)).toEqual([L(1)])
    expect(out.nextNumber).toBe(12)
  })

  it('gives the first annexure a number past a text that names one on an empty list', () => {
    const out = numberAnnexures([], withText([['f1', `See ${L(4)}.`]]), labelOf)
    expect(out.annexures).toEqual([])
    expect(out.nextNumber).toBe(5)
    const added = numberAnnexures([{ id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
      withText([['f1', `See ${L(4)}.`]]), labelOf)
    expect(added.annexures.map((a) => a.label)).toEqual([L(5)])
  })

  it('keeps a stored label this template does not build, and numbers a new one past the labels it does build', () => {
    const stray: Annexure = { id: 's', label: 'Annexure No. 9', description: 'From another court', date: null, attached: true, scanned: false }
    const out = numberAnnexures([annex('a1', 1), stray, { id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
      withText([['f1', `See ${L(1)}.`]]), labelOf)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), 'Annexure No. 9', L(2)])
  })

  it('counts one place once when a paragraph names the same label twice', () => {
    const refs = withText([['f1', `See ${L(1)} and again ${L(1)}.`]])
    expect(refs).toEqual([{ label: L(1), sectionId: 'facts', paragraphId: 'f1' }])
  })

  it('does not hand a removed number to a new annexure', () => {
    const out = numberAnnexures([annex('a1', 1), annex('a3', 3), { id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
      withText([['f1', `See ${L(1)}.`]]), labelOf)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), L(3), L(4)])
  })

  it('reads no reference from a section whose current revision is not stored', () => {
    const missing: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 7, staleBecause: null,
      revisions: [rev(1, [['f1', `See ${L(1)}.`]])] }
    expect(annexureReferences({ facts: missing }, labelOf)).toEqual([])
  })
})

describe('annexureReferences: the revision in force', () => {
  it('reads the later of two revisions that carry one number, as every other reader does', () => {
    const labelOf = (n: number): string => `Annexure No. ${String(n)}`
    const text = (id: string, words: string) => ({ id, text: words, factIds: [], citations: [], basis: null })
    const sections = { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [
      { rev: 1, origin: 'model', instruction: null, createdAt: '2031-01-01T00:00:00Z', paragraphs: [text('a', 'See Annexure No. 1.')] },
      { rev: 1, origin: 'model', instruction: null, createdAt: '2031-01-02T00:00:00Z', paragraphs: [text('b', 'See Annexure No. 2.')] },
    ] } } as unknown as Parameters<typeof annexureReferences>[0]
    expect(annexureReferences(sections, labelOf).map((row) => row.label)).toEqual(['Annexure No. 2'])
  })
})

describe('annexuresToRead: the screen and the file show the stored numbers', () => {
  const labelOf = (n: number): string => `Annexure No. ${String(n)}`
  const row = (id: string, label: string) =>
    ({ id, label, description: id, date: null, attached: true, scanned: false })
  it('leaves complete labels alone, also when no text refers to them any more', () => {
    const list = [row('b', 'Annexure No. 2'), row('a', 'Annexure No. 1')]
    expect(annexuresToRead(list, [], labelOf)).toBe(list)
  })
  it('fills labels in when one is missing or stands twice', () => {
    expect(annexuresToRead([row('a', ''), row('b', '')], [], labelOf).map((a) => a.label))
      .toEqual(['Annexure No. 1', 'Annexure No. 2'])
    expect(annexuresToRead([row('a', 'Annexure No. 1'), row('b', 'Annexure No. 1')], [], labelOf).map((a) => a.label))
      .toEqual(['Annexure No. 1', 'Annexure No. 2'])
  })
})
