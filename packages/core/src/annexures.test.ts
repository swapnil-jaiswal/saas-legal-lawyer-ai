import { describe, expect, it, vi } from 'vitest'
import { annexureLabelMaker, annexureReferences, annexuresToRead, checkAnnexures, highestNumber, numberAnnexures, renumberInOrder } from './annexures'
import { formatNumber } from './numbering'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, ChronologyEntry, Fact, MatterBodyV1, SectionDraft, SectionId } from './matter'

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
const matter = (annexures: Annexure[], sections: MatterBodyV1['sections'], over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Zorvan Q'], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  ...over,
})
const fact = (id: string, text: string): Fact =>
  ({ id, text, source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW })
const dateRow = (id: string, event: string, annexureId: string | null): ChronologyEntry =>
  ({ id, date: null, dateText: '02.01.2031', event, factIds: [], annexureId, quote: null, status: 'confirmed' })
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
const refsOf = (sections: MatterBodyV1['sections'], over: Partial<MatterBodyV1> = {}): ReturnType<typeof annexureReferences> =>
  annexureReferences(matter([], sections, over), labelOf)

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

  it('keeps every number also while no text is found that refers to one, and offers the order', () => {
    const out = numberAnnexures([annex('b', 2), annex('a', 1)], [], labelOf)
    expect(out.annexures.map((a) => a.label)).toEqual([L(2), L(1)])
    expect(out.labelsInForce).toBe(false)
    expect(out.differs).toBe(true)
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
      { label: L(2), place: 'Facts, paragraph 1', sectionId: 'facts', paragraphId: 'f1' },
      { label: L(1), place: 'Grounds, paragraph 1', sectionId: 'grounds', paragraphId: 'g1' },
      { label: L(2), place: 'Grounds, paragraph 1', sectionId: 'grounds', paragraphId: 'g1' },
    ])
    expect(out.referencedLabels).toEqual([L(2), L(1)])
  })

  it('numbers a list that has no numbers yet in its order', () => {
    const none = (id: string) => ({ id, label: '', description: '', date: null, attached: false, scanned: false })
    expect(numberAnnexures([none('a'), none('b')], [], labelOf).annexures.map((a) => a.label)).toEqual([L(1), L(2)])
  })

  it('builds every label through the maker it is given, never a word written here', () => {
    const made: number[] = []
    const spy = (n: number): string => { made.push(n); return `Made-up {n}`.split('{n}').join(String(n * 2)) }
    const out = numberAnnexures([{ ...annex('a1', 1), label: 'Made-up 2' }, { id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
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
  it('does not count a label that is only in a retired revision, and still keeps the numbers', () => {
    const retired: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 2, staleBecause: null,
      revisions: [rev(1, [['f1', `See ${L(1)}.`]]), rev(2, [['f1', 'Nothing named here.']])] }
    const out = numberAnnexures([annex('b', 2), annex('a', 1)], refsOf({ facts: retired }), labelOf)
    expect(out.labelsInForce).toBe(false)
    expect(out.annexures.map((a) => a.label)).toEqual([L(2), L(1)])
  })

  it('keeps every number through a move up and a move down', () => {
    const sections = { facts: sec('facts', [['f1', `See ${L(1)}, ${L(2)} and ${L(3)}.`]]) }
    const refs = refsOf(sections)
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
    expect(refs).toEqual([{ label: L(1), place: 'Facts, paragraph 1', sectionId: 'facts', paragraphId: 'f1' }])
  })

  it('does not hand a removed number to a new annexure', () => {
    const out = numberAnnexures([annex('a1', 1), annex('a3', 3), { id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
      withText([['f1', `See ${L(1)}.`]]), labelOf)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), L(3), L(4)])
  })

  it('reads no reference from a section whose current revision is not stored', () => {
    const missing: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 7, staleBecause: null,
      revisions: [rev(1, [['f1', `See ${L(1)}.`]])] }
    expect(refsOf({ facts: missing })).toEqual([])
  })
})

describe('annexureReferences: the revision in force', () => {
  it('reads the later of two revisions that carry one number, as every other reader does', () => {
    const labelOf = (n: number): string => `Annexure No. ${String(n)}`
    const text = (id: string, words: string) => ({ id, text: words, factIds: [], citations: [], basis: null })
    const sections = { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [
      { rev: 1, origin: 'model', instruction: null, createdAt: '2031-01-01T00:00:00Z', paragraphs: [text('a', 'See Annexure No. 1.')] },
      { rev: 1, origin: 'model', instruction: null, createdAt: '2031-01-02T00:00:00Z', paragraphs: [text('b', 'See Annexure No. 2.')] },
    ] } } as unknown as MatterBodyV1['sections']
    expect(annexureReferences(matter([], sections), labelOf).map((row) => row.label)).toEqual(['Annexure No. 2'])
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
  it('starts a completed label above the highest stored number, even with the default used', () => {
    expect(annexuresToRead([row('a', 'Annexure No. 3'), row('b', '')], [], labelOf).map((a) => a.label))
      .toEqual(['Annexure No. 3', 'Annexure No. 4'])
    expect(annexuresToRead([row('a', 'Annexure No. 2'), row('b', 'Annexure No. 2')], [], labelOf).map((a) => a.label))
      .toEqual(['Annexure No. 2', 'Annexure No. 3'])
  })
  it('completes a missing label with the number the sentence names, not one past it', () => {
    const real = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
    const maker = annexureLabelMaker(real.annexures.labelPattern, formatNumber, real.annexures.style)
    const a = matter([{ id: 'a1', label: '', description: 'Invented deed 1', date: null, attached: true, scanned: false }],
      { facts: sec('facts', [['f1', 'See Annexure No. 1.']]) })
    const refs = annexureReferences(a, maker)
    expect(refs.map((r) => r.label)).toEqual(['Annexure No. 1'])
    expect(annexuresToRead(a.annexures, refs, maker, 0).map((one) => one.label)).toEqual(['Annexure No. 1'])
    const labelled = { ...a, annexures: annexuresToRead(a.annexures, refs, maker, 0) }
    const check = checkAnnexures(labelled, real, formatNumber)
    expect(check.items.map((i) => [i.label, i.status, i.referencedIn])).toEqual([
      ['Annexure No. 1', 'attached', [{ sectionId: 'facts', paragraphId: 'f1' }]],
    ])
    expect(check.complete).toBe(true)

    const b = matter([
      { id: 'a1', label: '', description: 'Invented deed 1', date: null, attached: true, scanned: false },
      { id: 'a2', label: '', description: 'Invented deed 2', date: null, attached: true, scanned: false },
    ], { facts: sec('facts', [['f1', 'See Annexure No. 2.']]) })
    expect(annexuresToRead(b.annexures, annexureReferences(b, maker), maker, 0).map((one) => one.label))
      .toEqual(['Annexure No. 1', 'Annexure No. 2'])

    const c = matter([
      { id: 'a1', label: 'Annexure No. 1', description: 'Invented deed 1', date: null, attached: true, scanned: false },
      { id: 'a2', label: '', description: 'Invented deed 2', date: null, attached: true, scanned: false },
    ], { facts: sec('facts', [['f1', 'See Annexure No. 2.']]) })
    expect(annexuresToRead(c.annexures, annexureReferences(c, maker), maker, 0).map((one) => one.label))
      .toEqual(['Annexure No. 1', 'Annexure No. 2'])
  })
})

// STOP: making one label of these spellings would renumber a begun draft (a2 1 -> 2, and the sentence would move
// from a2 to a1). So the stored labels stay and the check reads the row as named by its number, in a new draft only.
// Exact input: labelOf(n) = `Annexure No. ${n}`; annexures = [row('a1', 'Annexure 1'), row('a2', 'Annexure No. 1')];
// sections.facts paragraph f1 = 'See Annexure No. 1.'.
it('a begun draft keeps its printed numbers: [Annexure 1, Annexure No. 1] with "See Annexure No. 1."', () => {
  const digits = (n: number): string => `Annexure No. ${String(n)}`
  const row = (id: string, label: string) => ({ id, label, description: id, date: null, attached: true, scanned: false })
  const rows = [row('a1', 'Annexure 1'), row('a2', 'Annexure No. 1')]
  const sections = { facts: sec('facts', [['f1', 'See Annexure No. 1.']]) }
  const begun = matter(rows, sections, { paperLayout: 2 })
  const refs = annexureReferences(begun, digits)
  expect(annexuresToRead(rows, refs, digits).map((one) => one.label)).toEqual(['Annexure 1', 'Annexure No. 1'])
  expect(numberAnnexures(rows, refs, digits).annexures.map((one) => one.label))
    .toEqual(['Annexure 1', 'Annexure No. 1'])
  const real = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  real.annexures = { ...real.annexures, labelPattern: 'Annexure No. {n}', style: 'arabic' }
  const check = checkAnnexures(begun, real, formatNumber)
  expect(check.items.map((one) => [one.label, one.status])).toEqual([
    ['Annexure 1', 'attached'],
    ['Annexure No. 1', 'attached'],
  ])
  expect(check.items[0]?.referencedIn).toEqual([{ sectionId: 'facts', paragraphId: 'f1' }])
  expect(check.complete).toBe(true)
  // An old draft keeps its report at the start commit: the row printed without "No." is not read as named.
  const old = matter(rows, sections)
  expect(checkAnnexures(old, real, formatNumber).items.map((one) => [one.label, one.status])).toEqual([
    ['Annexure 1', 'listed_not_referenced'],
    ['Annexure No. 1', 'attached'],
  ])
})

// A new draft whose rows keep the older spelling only: the sentence naming the number is the row's own sentence, so
// the check reports the row once and no second item as a reference to a name that is not on the list.
it('a begun draft with older-spelling rows reports no reference to a name not on the list', () => {
  const row = (id: string, label: string) => ({ id, label, description: id, date: null, attached: true, scanned: false })
  const real = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  real.annexures = { ...real.annexures, labelPattern: 'Annexure No. {n}', style: 'arabic' }
  const one = matter([row('f1', 'Annexure 1')], { facts: sec('facts', [['f1', 'See Annexure No. 1.']]) }, { paperLayout: 2 })
  const checkOne = checkAnnexures(one, real, formatNumber)
  expect(checkOne.items.map((x) => [x.label, x.status])).toEqual([['Annexure 1', 'attached']])
  expect(checkOne.items[0]?.referencedIn).toEqual([{ sectionId: 'facts', paragraphId: 'f1' }])
  expect(checkOne.complete).toBe(true)
  const two = matter([row('f1', 'Annexure 1'), row('f2', 'Annexure 2')],
    { facts: sec('facts', [['f1', 'See Annexure No. 1 and Annexure No. 2.']]) }, { paperLayout: 2 })
  const checkTwo = checkAnnexures(two, real, formatNumber)
  expect(checkTwo.items.map((x) => [x.label, x.status])).toEqual([['Annexure 1', 'attached'], ['Annexure 2', 'attached']])
  expect(checkTwo.items[1]?.referencedIn).toEqual([{ sectionId: 'facts', paragraphId: 'f1' }])
  expect(checkTwo.complete).toBe(true)
  // A number no row carries is still reported as referenced but not listed.
  const missing = matter([row('f1', 'Annexure 1')],
    { facts: sec('facts', [['f1', 'See Annexure 1 and Annexure No. 2.']]) }, { paperLayout: 2 })
  const checkMissing = checkAnnexures(missing, real, formatNumber)
  expect(checkMissing.items.map((x) => [x.label, x.status])).toEqual([
    ['Annexure 1', 'attached'],
    ['Annexure No. 2', 'referenced_not_listed'],
  ])
  expect(checkMissing.complete).toBe(false)
})

// The reviewers' finding, from both reports: the only text that named a number was a row of the list of dates, so a
// move changed the annexure behind that number and the same row printed one number in its sentence and another in its
// annexure column. Everything below is invented data.
const PL = (n: number): string => `Annexure No. ${String(n)}`
const plain = (over: Partial<MatterBodyV1>): MatterBodyV1 => matter([], {}, over)

describe('annexureReferences: every text a document prints names a number', () => {
  it('counts a label a row of the list of dates names in its own sentence', () => {
    const m = plain({ chronology: [dateRow('d1', `Order passed (${L(1)})`, 'order')] })
    expect(annexureReferences(m, labelOf).map((r) => [r.label, r.place])).toEqual([[L(1), 'List of dates, row 1']])
  })

  it('leaves out the label a row prints in its own column, and the label of an index row', () => {
    // The list of dates prints the label of the annexure its row points at, and an index row prints its own label.
    // Neither is a text that names someone else's number, so neither is a reference.
    const m = matter([annex('a', 1), annex('b', 2)], {}, { chronology: [dateRow('d1', 'Order passed', 'a')] })
    expect(annexureReferences(m, labelOf)).toEqual([])
  })

  it('counts a label named in an annexure description', () => {
    const m = matter([annex('a', 1, { description: `Receipt for ${L(2)}` }), annex('b', 2)], {})
    expect(annexureReferences(m, labelOf).map((r) => [r.label, r.place]))
      .toEqual([[L(2), 'Annexure list, row 1']])
  })

  it('counts the texts the advocate typed that a draft repeats, each with its own plain words', () => {
    const m = plain({
      facts: [fact('f1', `See ${L(1)}.`)],
      bareFacts: `The order is ${L(2)}.`,
      impugnedOrder: { text: `Order marked ${L(3)}.`, date: null, authority: '', reference: '' },
      reliefSought: `Hand over ${L(4)}.`,
      stay: { sought: true, interimRelief: `Stay of ${L(5)}.` },
      interview: [{ key: 'delay', answer: `Explained by ${L(6)}.`, notApplicable: false, answeredAt: NOW }],
      questions: [{ id: 'q1', origin: 'model', sectionId: 'facts', text: 'Is it true?', factKey: null,
        status: 'answered', answer: `It is ${L(7)}.`, createdAt: NOW, answeredAt: NOW }],
    })
    expect(annexureReferences(m, labelOf).map((r) => [r.label, r.place])).toEqual([
      [L(1), 'Facts, row 1'],
      [L(2), 'Bare facts, typed text'],
      [L(3), 'Impugned order, typed text'],
      [L(4), 'Relief sought, typed text'],
      [L(5), 'Interim relief, typed text'],
      [L(6), 'Delay, written answer'],
      [L(7), 'Answered questions, row 1, answer'],
    ])
  })

  it('leaves out a written answer the advocate marked not applicable', () => {
    const m = plain({ interview: [{ key: 'urgency', answer: `See ${L(1)}.`, notApplicable: true, answeredAt: NOW }] })
    expect(annexureReferences(m, labelOf)).toEqual([])
  })

  it('reads white space of any kind, a line break and letter case between the words of a label', () => {
    const m = plain({ facts: [fact('f1', 'See annexure\u00A0no.\u2003 1, ANNEXURE NO. 1 and Annexure\u2028No. 1.')] })
    expect(annexureReferences(m, PL).map((r) => r.label)).toEqual([PL(1)])
  })

  it('never reads number 1 out of number 11, out of 1A or out of 1/2', () => {
    const m = plain({ facts: [fact('f1', 'See Annexure No. 11, Annexure No. 1A, Annexure No. 1/2 and Annexure No. 1.2.')] })
    expect(annexureReferences(m, PL).map((r) => r.label)).toEqual([PL(11)])
  })

  it('names a section paragraph in plain words, never in its ids', () => {
    const m = matter([], { grounds: sec('grounds', [['g1', `As ${L(1)} shows.`]]) })
    expect(annexureReferences(m, labelOf).map((r) => r.place)).toEqual(['Grounds, paragraph 1'])
  })
})

describe('the reviewer\'s move through the list of dates', () => {
  // The order carries number 1 and the receipt number 2; the only text that names a number is the event of a date row.
  const moved = (): MatterBodyV1 => matter([annex('order', 1), annex('receipt', 2)], {},
    { chronology: [dateRow('d1', `Order passed (${L(1)})`, 'order')] })

  it('keeps the number the date row names when the receipt moves above the order', () => {
    const out = numberAnnexures([annex('receipt', 2), annex('order', 1)], annexureReferences(moved(), labelOf), labelOf)
    expect(out.annexures.map((a) => [a.id, a.label])).toEqual([['receipt', L(2)], ['order', L(1)]])
    // The row's sentence and its annexure column print the same number.
    const column = out.annexures.find((a) => a.id === 'order')
    expect(column?.label).toBe(L(1))
  })

  it('keeps that number when the order is removed and a PDF is imported in its place', () => {
    const m = moved()
    const imported = { id: 'pdf', label: '', description: 'Imported copy', date: null, attached: false, scanned: true }
    const out = numberAnnexures([annex('receipt', 2), imported], annexureReferences(m, labelOf), labelOf)
    // Number 1 is named by the row, so the imported copy never takes it.
    expect(out.annexures.map((a) => [a.id, a.label])).toEqual([['receipt', L(2)], ['pdf', L(3)]])
  })

  it('reads that number through a no-break space and a line break in the row', () => {
    const order: Annexure = { id: 'order', label: PL(1), description: 'Order', date: null, attached: true, scanned: false }
    const receipt: Annexure = { id: 'receipt', label: PL(2), description: 'Receipt', date: null, attached: true, scanned: false }
    const m = plain({ chronology: [dateRow('d1', 'Order passed (Annexure\u00A0No.\u2003\n1)', 'order')] })
    const out = numberAnnexures([receipt, order], annexureReferences(m, PL), PL)
    expect(out.annexures.map((a) => [a.id, a.label])).toEqual([['receipt', PL(2)], ['order', PL(1)]])
  })

  it('reports a number a date row names that no annexure carries', () => {
    const m = matter([annex('order', 1)], {}, { chronology: [dateRow('d1', `Receipt (${L(2)})`, null)] })
    const r = checkAnnexures(m, tpl(), fmt)
    expect(item(r, L(2))?.status).toBe('referenced_not_listed')
    expect(r.complete).toBe(false)
  })

  it('counts a row of the list of dates when it checks the list', () => {
    const m = matter([annex('order', 1)], {}, { chronology: [dateRow('d1', `Order passed (${L(1)})`, 'order')] })
    const r = checkAnnexures(m, tpl(), fmt)
    expect(item(r, L(1))?.status).toBe('attached')
    expect(item(r, L(1))?.referencedIn).toEqual([{ sectionId: 'list_of_dates', paragraphId: 'd1' }])
  })

  it('counts a typed fact when it checks the list', () => {
    const m = matter([annex('order', 1)], {}, { facts: [fact('f1', `See ${L(1)}.`)] })
    const r = checkAnnexures(m, tpl(), fmt)
    expect(item(r, L(1))?.status).toBe('attached')
    expect(item(r, L(1))?.referencedIn).toEqual([{ sectionId: 'facts', paragraphId: 'f1' }])
  })
})

// One seeded generator, no dependency. Moves, removals, additions and edits, in both directions: as long as a text
// names a number, the annexure behind it never changes, and a row of the list of dates prints in its column the number
// its sentence names.
const seeded = (seed: number): (() => number) => {
  let state = seed
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('the rule holds through random moves, removals, additions and edits', () => {
  it('never changes the annexure behind a number a text names', () => {
    const next = seeded(20310401)
    const at = (length: number): number => Math.floor(next() * length)
    let list: Annexure[] = [annex('a1', 1), annex('a2', 2), annex('a3', 3)]
    let facts: Fact[] = []
    let chronology: ChronologyEntry[] = [dateRow('d1', `Order passed (${L(2)})`, 'a2')]
    // The rows whose sentence names the number their own annexure carries, and that number.
    const named = new Map<string, { id: string; label: string }>([['d1', { id: 'a2', label: L(2) }]])
    const steps = 300

    for (let step = 0; step < steps; step += 1) {
      const op = at(6)
      if (op === 0 && list.length > 1) {
        const floor = at(list.length - 1)
        const copy = [...list]
        const hold = copy[floor]!
        copy[floor] = copy[floor + 1]!
        copy[floor + 1] = hold
        list = copy
      } else if (op === 1 && list.length > 1) {
        const gone = at(list.length)
        list = list.filter((_row, index) => index !== gone)
      } else if (op === 2) {
        list = [...list, { id: `n${String(step)}`, label: '', description: `Added ${String(step)}`,
          date: null, attached: true, scanned: false }]
      } else if (op === 3) {
        facts = [fact('f1', `Order dated 02.01.2031 (${L(1 + at(12))}).`)]
      } else if (op === 4 && list.length > 0) {
        const target = list[at(list.length)]!
        const label = L(1 + at(12))
        chronology = [dateRow('d1', `Receipt (${label})`, target.id)]
        // Pinned only while the row really names the number its own annexure carries.
        if (target.label === label) named.set('d1', { id: target.id, label })
        else named.delete('d1')
      } else if (op === 5 && list.length > 0 && chronology.length < 5) {
        const target = list[at(list.length)]!
        const id = `d${String(step)}`
        chronology = [...chronology, dateRow(id, `Event (${target.label})`, target.id)]
        if (target.label !== '') named.set(id, { id: target.id, label: target.label })
      }

      const before = new Map(list.filter((row) => row.label !== '').map((row) => [row.label, row.id]))
      const m = matter(list, {}, { facts, chronology })
      const refs = annexureReferences(m, labelOf)
      list = numberAnnexures(list, refs, labelOf).annexures

      // (1) A number a text names stays with the annexure that carried it.
      for (const label of new Set(refs.map((reference) => reference.label))) {
        const was = before.get(label)
        const carrier = list.find((row) => row.label === label)
        if (was === undefined || carrier === undefined) continue
        expect([label, carrier.id]).toEqual([label, was])
      }
      // (2) A row of the list of dates prints in its column the number its sentence names.
      for (const [id, pin] of named) {
        const row = chronology.find((entry) => entry.id === id)
        const carrier = list.find((row2) => row2.id === pin.id)
        if (row === undefined || carrier === undefined || !row.event.includes(pin.label)) {
          named.delete(id)
          continue
        }
        expect([id, carrier.label]).toEqual([id, pin.label])
      }
    }

    expect(list.length).toBeGreaterThan(0)
    expect(named.size).toBeGreaterThan(0)
    // Every annexure carries a label, and no two carry the same one.
    expect(new Set(list.map((row) => row.label)).size).toBe(list.length)
    // Three hundred full readings: a few seconds on its own, longer beside other work.
  }, 30_000)
})

// The neighbours of the finding, one step further in each direction: the other document, a name at the end of a
// sentence, the number after number 9, and the two columns of a row of the list of dates that disagree.
describe('annexureReferences: the neighbours of the finding', () => {
  it('reads a label named in a section of the stay application', () => {
    const m = matter([], { stay_application: sec('stay_application', [['s1', `Stay of ${L(1)}.`]]) })
    expect(annexureReferences(m, labelOf).map((r) => [r.label, r.place]))
      .toEqual([[L(1), 'Application for stay, paragraph 1']])
  })

  it('reads a label in a row of the earlier proceedings, which the file also prints', () => {
    const m = plain({ earlierProceedingRefs: [`Invented suit about ${L(3)}`], caseDetails: { earlierPetition: 'filed' } })
    expect(annexureReferences(m, labelOf).map((r) => [r.label, r.place]))
      .toEqual([[L(3), 'Earlier proceedings, row 1']])
  })

  it('reads a label at the end of a sentence, in brackets and after a comma', () => {
    const m = plain({ facts: [fact('f1', `See (${L(1)}), then ${L(2)}, and finally ${L(3)}.`)] })
    expect(annexureReferences(m, labelOf).map((r) => r.label)).toEqual([L(1), L(2), L(3)])
  })

  it('never reads number 1 out of number 10', () => {
    const m = plain({ facts: [fact('f1', 'See Zq Exhibit Q10 and Zq Exhibit Q100.')] })
    expect(annexureReferences(m, labelOf).map((r) => r.label)).toEqual([L(10), L(100)])
  })

  it('names only the number its event holds when the column prints another', () => {
    const m = matter([annex('order', 1), annex('receipt', 2)], {},
      { chronology: [dateRow('d1', `Receipt for ${L(2)}`, 'order')] })
    expect(annexureReferences(m, labelOf).map((r) => [r.label, r.place]))
      .toEqual([[L(2), 'List of dates, row 1']])
  })

  it('reads nothing from a row whose event is blank and whose column prints its own label', () => {
    const m = matter([annex('a', 1)], {}, { chronology: [dateRow('d1', '', 'a')] })
    expect(annexureReferences(m, labelOf)).toEqual([])
  })

  it('keeps the number a typed fact names when the rows move under it', () => {
    const m = plain({ facts: [fact('f1', `See ${L(2)}.`)] })
    const out = numberAnnexures([annex('receipt', 2), annex('order', 1)], annexureReferences(m, labelOf), labelOf)
    expect(out.annexures.map((a) => [a.id, a.label])).toEqual([['receipt', L(2)], ['order', L(1)]])
  })

  it('keeps the numbers once the last text that named one is gone: only the second press changes them', () => {
    const m = plain({ facts: [fact('f1', 'Nothing named here.')] })
    const out = numberAnnexures([annex('receipt', 2), annex('order', 1)], annexureReferences(m, labelOf), labelOf)
    expect(out.labelsInForce).toBe(false)
    expect(out.annexures.map((a) => a.label)).toEqual([L(2), L(1)])
    expect(renumberInOrder(out.annexures, labelOf).annexures.map((a) => a.label)).toEqual([L(1), L(2)])
  })

  it('names no label for a number the template does not build, and says that an annexure is mentioned there', () => {
    const m = plain({ facts: [fact('f1', 'See Annexure No. 4 and Schedule A.')] })
    expect(annexureReferences(m, labelOf)).toEqual([{ label: '', place: 'Facts, row 1', sectionId: 'facts', paragraphId: 'f1' }])
  })
})

// Two more neighbours: a repeated label, and a label whose own words hold characters a regular expression would read.
describe('annexureReferences and numberAnnexures: the same fault one step further', () => {
  it('never hands a repeated label to a new annexure while a date row names it', () => {
    const twice = [annex('a', 1), annex('b', 1)]
    const m = matter(twice, {}, { chronology: [dateRow('d1', `Order passed (${L(1)})`, 'a')] })
    const out = numberAnnexures([...twice, { id: 'n', label: '', description: '', date: null, attached: false, scanned: false }],
      annexureReferences(m, labelOf), labelOf)
    // Number 1 belongs to the annexure the row names, so the second row takes 2 and the new one 3.
    expect(out.annexures.map((a) => [a.id, a.label])).toEqual([['a', L(1)], ['b', L(2)], ['n', L(3)]])
  })

  it('reads a label whose own words hold characters a regular expression would read', () => {
    const odd = (n: number): string => `Exhibit ${String(n)} (marked) [q]`
    const m = plain({ facts: [fact('f1', 'See Exhibit 2 (marked) [q].')] })
    expect(annexureReferences(m, odd).map((r) => r.label)).toEqual([odd(2)])
  })

  it('reads a date row that points at no annexure', () => {
    const m = matter([annex('a', 1)], {}, { chronology: [dateRow('d1', `Order passed (${L(1)})`, null)] })
    expect(annexureReferences(m, labelOf).map((r) => [r.label, r.place])).toEqual([[L(1), 'List of dates, row 1']])
  })

  it('counts one place once, however many times the text names the same number', () => {
    const m = matter([annex('a', 1)], {}, { chronology: [dateRow('d1', `${L(1)} and ${L(1)} again`, 'a')] })
    expect(annexureReferences(m, labelOf)).toHaveLength(1)
  })
})

describe('several annexures named at once', () => {
  const numbers = (pattern: string, text: string): number[] => {
    const labelOf = (n: number): string => pattern.replace('{n}', String(n))
    const m = { kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: text, reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
      sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [] } as unknown as MatterBodyV1
    const labels = annexureReferences(m, labelOf).map((row) => row.label)
    return Array.from({ length: 30 }, (_, at) => at + 1).filter((n) => labels.includes(labelOf(n)))
  }
  it.each([
    ['Annexure P-{n}', 'See Annexures P-1 and P-2.', [1, 2]],
    ['Annexure P-{n}', 'See Annexure P-1, P-3 & P-4 (copies).', [1, 3, 4]],
    ['Annexure P-{n}', 'ANNEXURES P-2 to P-4 are filed.', [2, 3, 4]],
    ['Annexure P-{n}', 'Annexures P-1 to 3 are filed.', [1, 2, 3]],
    ['Annexure P-{n}', 'Annexure P-1 and 2 others were there.', [1]],
    ['Annexure No. {n}', 'See Annexure Nos. 1, 2 and 4.', [1, 2, 4]],
    ['Annexure No. {n}', 'See Annexure No. 1 and No. 3.', [1, 3]],
    ['Annexure {n}', 'See Annexures 1-3.', [1, 2, 3]],
    ['Annexure {n}', 'See Annexures 2 \u2013 4, as filed.', [2, 3, 4]],
    ['Annexure {n}', 'See annexure 11, not the first.', [11]],
    ['Annexure {n}', 'The annexures are 3 in number.', []],
    ['Annexure {n}', 'Annexure 1 and the order of 2 March.', [1]],
  ] as const)('%s: %s', (pattern, text, wanted) => {
    expect(numbers(pattern, text)).toEqual([...wanted])
  })
})

describe('an annexure number is read however advocates write it', () => {
  const numbers = (pattern: string, text: string): number[] => {
    const labelOf = (n: number): string => pattern.replace('{n}', String(n))
    const m = { kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: text, reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
      sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [] } as unknown as MatterBodyV1
    const labels = annexureReferences(m, labelOf).map((row) => row.label)
    return Array.from({ length: 30 }, (_, at) => at + 1).filter((n) => labels.includes(labelOf(n)))
  }
  it.each([
    ['Annexure No. {n}', 'the order (Annexure No.1).', [1]],
    ['Annexure No. {n}', 'the order (ANNEXURE NO.12).', [12]],
    ['Annexure No. {n}', 'See Annexure Nos.1 and 3.', [1, 3]],
    ['Annexure No. {n}', 'See Annexure No.1 and No.3.', [1, 3]],
    ['Annexure No. {n}', 'See Annexure No 2.', [2]],
    ['Annexure No. {n}', 'See Annexure 2.', [2]],
    ['Annexure No. {n}', 'Annexures 1, 2 and 4 are filed.', [1, 2, 4]],
    ['Annexure No. {n}', 'Annexures 1 to 3 are filed.', [1, 2, 3]],
    ['Annexure No. {n}', 'The annexures are 3 in number.', []],
    ['Annexure No. {n}', 'See Annexure No.1A and Annexure No.1.2.', []],
    ['Annexure {n}', 'See Annexure No.2.', [2]],
    ['Annexure P-{n}', 'See Annexure P1.', [1]],
    ['Annexure P-{n}', 'See Annexure P\u20111 and P\u20113.', [1, 3]],
    ['Annexure P-{n}', 'See Annexure No. P-2.', [2]],
  ] as const)('%s: %s', (pattern, text, wanted) => {
    expect(numbers(pattern, text)).toEqual([...wanted])
  })
  it('a letter style is not read out of the plural word', () => {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    const labelOf = (n: number): string => `Annexure ${letters[(n - 1) % 26] ?? ''}${n > 26 ? String(n) : ''}`
    const m = { kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'The annexures follow. See Annexure B.',
      reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
      sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [] } as unknown as MatterBodyV1
    expect(annexureReferences(m, labelOf).map((row) => row.label)).toEqual(['Annexure B'])
  })
})

describe('whatever stands between the word and the number, the number is read', () => {
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V']
  const STYLES: readonly { name: string; pattern: string; of: (n: number) => string; written: (n: number) => string[] }[] = [
    { name: 'No. {n}', pattern: 'Annexure No. {n}', of: String, written: (n) => [String(n)] },
    { name: '{n}', pattern: 'Annexure {n}', of: String, written: (n) => [String(n)] },
    { name: 'P-{n}', pattern: 'Annexure P-{n}', of: String, written: (n) => [`P-${n}`, `P${n}`, `P ${n}`, `P\u2011${n}`, `P\u2013${n}`] },
    { name: 'letters', pattern: 'Annexure {n}', of: (n) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[(n - 1) % 26] + (n > 26 ? String(n) : ''),
      written: (n) => ['ABCDE'[n - 1] ?? ''] },
    { name: 'roman', pattern: 'Annexure {n}', of: (n) => ROMAN[n] ?? `X${n}`, written: (n) => [ROMAN[n] ?? ''] },
  ]
  const GAPS = [" '", ' "', ' \u2018', ' \u201C', '-\'', ' (', '/', ' ', '  ', '\u00A0', '\n', '-', ' - ', '- ', '\u2013', ' \u2013 ', '\u2014', '\u2011', ': ', ' : ', ' No. ', ' No.', '-No. ', ' No.-', ' No: ']
  const read = (style: (typeof STYLES)[number], text: string): string[] => {
    const labelOf = (n: number): string => style.pattern.replace('{n}', style.of(n))
    const m = { kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: text, reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
      sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [] } as unknown as MatterBodyV1
    return annexureReferences(m, labelOf).map((row) => row.label).filter((label) => label !== '')
  }
  it.each(STYLES)('$name', (style) => {
    const missed: string[] = []
    for (const gap of GAPS) for (const word of ['Annexure', 'ANNEXURE', 'annexure']) for (const n of [1, 2, 3]) {
      for (const written of style.written(n)) {
        // "No:" before a letter is too close to the plain word "no", so only the form with a full stop counts there.
        if (gap === ' No: ' && !/\d/.test(written)) continue
        const text = `the order (${word}${gap}${written}) was served.`
        const got = read(style, text)
        if (got.length !== 1 || got[0] !== style.pattern.replace('{n}', style.of(n))) missed.push(`${JSON.stringify(text)} -> ${got.join('|')}`)
      }
    }
    expect(missed).toEqual([])
    // Hundreds of texts, each read from the start: slow on a busy machine, so it has a limit of its own.
  }, 60_000)
  it.each(['Annexures-1 to 3 are filed.', 'Annexures: 1, 2 and 3.', 'Annexure-1, Annexure-2 and Annexure-3', 'Annexure Nos.-1-3', 'Annexures - 1\u20133'])(
    'a list: %s', (text) => {
      expect(read(STYLES[0]!, text).sort()).toEqual(['Annexure No. 1', 'Annexure No. 2', 'Annexure No. 3'])
    })
  it.each(['The annexures are 3 in number.', 'annexure - the 2 orders', 'Annexure-1A', 'Annexure-1.2', 'Annexure-1/2', 'three annexures. 2 orders follow',
    'the annexures: copies of 2 orders'])('names none: %s', (text) => {
    expect(read(STYLES[0]!, text)).toEqual([])
  })
  it.each(['Annexure P-1 to P-3', 'Annexure P-1 to 3', 'Annexures P1-P3', 'Annexure-P1, P2 and P3', 'Annexure P-1-P-3', 'Annexures P 1, P 2 & P 3', 'Annexures P\u20111 \u2013 P\u20113'])(
    'a lettered list: %s', (text) => {
      expect(read(STYLES[2]!, text).sort()).toEqual(['Annexure P-1', 'Annexure P-2', 'Annexure P-3'])
    })
  it('a bare number under a lettered prefix is that annexure', () => {
    expect(read(STYLES[2]!, 'See Annexure 2.')).toEqual(['Annexure P-2'])
    expect(read(STYLES[2]!, 'Annexure P-1 and 2 others were there.')).toEqual(['Annexure P-1'])
  })
})

describe('no text, and no spelling in it, ever lets a move change a number', () => {
  const row = (id: string, label: string) => ({ id, label, description: 'Paper', date: null, attached: true, scanned: false })
  const labelOf = (n: number): string => `Annexure ${'ABCDE'[n - 1] ?? `X${n}`}`
  const withText = (bareFacts: string) => ({ kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts,
    reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
    sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [] } as unknown as MatterBodyV1)
  const moved = (text: string): string[] =>
    numberAnnexures([row('b', 'Annexure B'), row('a', 'Annexure A')], annexureReferences(withText(text), labelOf), labelOf)
      .annexures.map((annexure) => `${annexure.id}=${annexure.label}`)
  it.each(["is annexed and marked as Annexure 'B'.", 'marked as Annexure \u201CB\u201D', 'as Annexure *B*', 'as Annexure numbered B', 'ANNEXURE =B',
    'the annexures show it', 'Annx. B', 'Annex B', 'See Annexure\u00ADB'])('%s', (text) => {
    expect(moved(text)).toEqual(['b=Annexure B', 'a=Annexure A'])
  })
  it.each(['marked as Exhibit B', 'filed as document B', 'the second paper, B', ''])('a word the reader does not know: %s', (text) => {
    expect(moved(text)).toEqual(['b=Annexure B', 'a=Annexure A'])
    expect(annexureReferences(withText(text), labelOf)).toEqual([])
  })
  it.each(['as Annexture No. 2', 'as Anexure 2', 'as Ann. No. 2', 'as Ann. 2', 'as Annexur 2', 'अनुलग्नक 2 देखें', 'संलग्नक 2 देखें', 'संलग्नकों में से दूसरा', 'अनुलग्नकों 1 और 2'])('shows the place of a misspelling: %s', (text) => {
    expect(moved(text)).toEqual(['b=Annexure B', 'a=Annexure A'])
    expect(annexureReferences(withText(text), labelOf).map((r) => r.label)).toEqual([''])
  })
  it.each(['The annexation of the land.', 'The order is annexed.', 'Ann was present.', 'प्रति संलग्न है।'])('shows no place for another word: %s', (text) => {
    expect(annexureReferences(withText(text), labelOf)).toEqual([])
  })
  it('a possessive is no letter', () => {
    expect(annexureReferences(withText("The annexure's first page is torn."), labelOf).map((r) => r.label)).toEqual([''])
  })
  it('lists in quotation marks are read in full', () => {
    expect(annexureReferences(withText("Annexures 'A' to 'C' are filed."), labelOf).map((r) => r.label))
      .toEqual(['Annexure A', 'Annexure B', 'Annexure C'])
    const digits = (n: number): string => `Annexure No. ${n}`
    expect(annexureReferences(withText('Annexure No. 1 to Annexure No. 3 are filed.'), digits).map((r) => r.label).sort())
      .toEqual(['Annexure No. 1', 'Annexure No. 2', 'Annexure No. 3'])
  })
})

describe('a number that was used once is never given to another paper', () => {
  const none = (id: string) => ({ id, label: '', description: '', date: null, attached: false, scanned: false })
  it('numbers a new annexure past a removed one, also when no text was read', () => {
    const out = numberAnnexures([annex('a1', 1), annex('a2', 2), none('n')], [], labelOf, 3)
    expect(out.annexures.map((a) => a.label)).toEqual([L(1), L(2), L(4)])
    expect(out.nextNumber).toBe(5)
    expect(numberAnnexures([none('n')], [], labelOf, 3).annexures[0]!.label).toBe(L(4))
  })
  it('knows the highest number of a list', () => {
    expect(highestNumber([annex('a7', 7), annex('a2', 2), none('n')], labelOf)).toBe(7)
    expect(highestNumber([], labelOf)).toBe(0)
  })
  it.each(['Annexure Nos. (1), (2) and (3)', 'Annexure Nos. "1", "2" and "3"', 'Annexure Nos. [1] to [3]', 'Annexure (No. 1), (No. 2), (No. 3)'])(
    'reads a list in brackets or quotation marks in full: %s', (text) => {
      const digits = (n: number): string => `Annexure No. ${n}`
      const m = { kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: `See ${text}.`, reliefSought: '',
        stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
        sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [] } as unknown as MatterBodyV1
      expect(annexureReferences(m, digits).map((r) => r.label).sort()).toEqual([1, 2, 3].map(digits))
    })
})

// A stored label is read back as the number it was written with, however the template writes it now: a new row never
// takes a number the list already holds, and no stored label changes.
describe('numberAnnexures counts a stored label the template writes differently', () => {
  const empty = (id: string, label = ''): Annexure => ({ id, label, description: 'Invented document', date: null,
    attached: true, scanned: false })
  const digits = (n: number): string => `Annexure No. ${n}`
  const alpha = (n: number): string => {
    let left = n
    let out = ''
    while (left > 0) {
      const rest = (left - 1) % 26
      out = String.fromCharCode(65 + rest) + out
      left = Math.floor((left - 1) / 26)
    }
    return out
  }
  const letters = (n: number): string => `Annexure No. ${alpha(n)}`
  const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x']
  const roman = (n: number): string => `Annexure No. ${ROMAN[n - 1] ?? `X${String(n)}`}`

  it('counts "Annexure 2" beside a template that writes "Annexure No. {n}"', () => {
    const out = numberAnnexures([empty('a', 'Annexure 2'), empty('new')], [], digits)
    expect(out.annexures.map((a) => a.label)).toEqual(['Annexure 2', 'Annexure No. 3'])
    expect(out.nextNumber).toBe(4)
  })

  it('counts a stored label in letters', () => {
    const out = numberAnnexures([empty('a', 'Annexure C'), empty('new')], [], letters)
    expect(out.annexures.map((a) => a.label)).toEqual(['Annexure C', 'Annexure No. D'])
  })

  it('counts a stored label in small roman numbers', () => {
    const out = numberAnnexures([empty('a', 'Annexure iv'), empty('new')], [], roman)
    expect(out.annexures.map((a) => a.label)).toEqual(['Annexure iv', 'Annexure No. v'])
  })

  it.each([[digits], [letters], [roman]])('gives no repeated number to 501 stored rows, and changes none', (labelOf) => {
    const rows = Array.from({ length: 501 }, (_, i) => empty(`a${String(i + 1)}`, labelOf(i + 1)))
    const out = numberAnnexures([...rows, empty('new')], [], labelOf)
    const labels = out.annexures.map((a) => a.label)
    expect(labels).toHaveLength(502)
    expect(new Set(labels).size).toBe(502)
    expect(labels.slice(0, 501)).toEqual(rows.map((a) => a.label))
    expect(labels[501]).toBe(labelOf(502))
  })

  it('reads the highest number ever used from a label in another style, so a removed one never comes back', () => {
    expect(highestNumber([empty('a', 'Annexure 5')], digits)).toBe(5)
  })
})

// Part B finding 4: a number written in Devanagari digits names the same annexure as the template's own digits. The
// comparison reads it as a Latin digit; the text and every stored label keep the digits they were written with. All
// names, numbers and documents below are invented.
describe('a number written in Devanagari digits is the number the template writes', () => {
  const digits = (n: number): string => `Annexure No. ${String(n)}`
  const arabic = (n: number, style: string): string => (style === 'arabic' ? String(n) : `wrong-style-${String(n)}`)
  const template = (): CourtTemplateV1 => {
    const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
    t.annexures = { ...t.annexures, labelPattern: 'Annexure No. {n}', style: 'arabic' }
    return t
  }
  const row = (id: string, n: number, over: Partial<Annexure> = {}): Annexure =>
    ({ id, label: digits(n), description: `Invented document ${id}`, date: null, attached: true, scanned: false, ...over })
  const stored = (id: string, label: string): Annexure =>
    ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
  const blank = (id: string): Annexure =>
    ({ id, label: '', description: '', date: null, attached: false, scanned: false })
  const typed = (text: string): MatterBodyV1 => plain({ bareFacts: text })

  it('reports a missing annexure that the text names in Devanagari digits', () => {
    const m = matter([row('a1', 1)], { facts: sec('facts', [['f1', 'See Annexure No. 1 and Annexure No. २.']]) })
    const before = JSON.stringify(m)
    const r = checkAnnexures(m, template(), arabic)
    expect(item(r, digits(2))?.status).toBe('referenced_not_listed')
    expect(item(r, digits(2))?.annexureId).toBeNull()
    expect(item(r, digits(2))?.referencedIn).toEqual([{ sectionId: 'facts', paragraphId: 'f1' }])
    expect(item(r, digits(1))?.status).toBe('attached')
    expect(r.complete).toBe(false)
    // The text keeps its own digits: the comparison never changes what the file prints.
    expect(JSON.stringify(m)).toBe(before)
  })

  it('matches a stored label written in Devanagari digits to a reference written in Latin digits', () => {
    const m = matter([stored('a2', 'Annexure No. २')], { facts: sec('facts', [['f1', 'See Annexure No. 2.']]) })
    const r = checkAnnexures(m, template(), arabic)
    expect(r.items.map((i) => [i.label, i.status])).toEqual([['Annexure No. २', 'attached']])
    expect(r.complete).toBe(true)
  })

  it('reads the number in either spelling and counts one place once', () => {
    expect(annexureReferences(typed('See Annexure No. २.'), digits).map((ref) => ref.label)).toEqual([digits(2)])
    expect(annexureReferences(typed('See Annexure No. २ and Annexure No. 2.'), digits).map((ref) => ref.label))
      .toEqual([digits(2)])
    expect(annexureReferences(typed('See Annexure No. २ and Annexure No. 4.'), digits).map((ref) => ref.label))
      .toEqual([digits(2), digits(4)])
  })

  it('never reads number 1 out of number 11 written in Devanagari digits', () => {
    expect(annexureReferences(typed('See Annexure No. ११, Annexure No. १२ and Annexure No. १.'), digits)
      .map((ref) => ref.label)).toEqual([digits(11), digits(12), digits(1)])
  })

  it('reads a list of numbers written in Devanagari digits', () => {
    const pattern = (n: number): string => `Annexure ${String(n)}`
    expect(annexureReferences(typed('See Annexures १, २ and ४ are filed.'), pattern).map((ref) => ref.label))
      .toEqual([pattern(1), pattern(2), pattern(4)])
  })

  it('counts a number written in Devanagari digits as used, so a new annexure goes past it', () => {
    const out = numberAnnexures([row('a1', 1), blank('n')],
      annexureReferences(typed('See Annexure No. २ and Annexure No. ४.'), digits), digits)
    expect(out.annexures.map((a) => a.label)).toEqual([digits(1), digits(5)])
    expect(out.nextNumber).toBe(6)
  })

  it('reads a stored label written in Devanagari digits as its own number, in the list and in its order', () => {
    expect(highestNumber([stored('a5', 'Annexure No. ५')], digits)).toBe(5)
    const out = numberAnnexures([row('a1', 1), stored('a2', 'Annexure No. २'), blank('n')], [], digits)
    // Number 2 is taken, so the new row goes to 3, and the list is already in order.
    expect(out.annexures.map((a) => [a.id, a.label]))
      .toEqual([['a1', digits(1)], ['a2', 'Annexure No. २'], ['n', digits(3)]])
    expect(out.differs).toBe(false)
    expect(out.nextNumber).toBe(4)
  })

  it('treats two spellings of one number as one number, so no second row takes it', () => {
    const out = numberAnnexures([row('a1', 1), stored('a1b', 'Annexure No. १')], [], digits)
    expect(out.annexures.map((a) => [a.id, a.label])).toEqual([['a1', digits(1)], ['a1b', digits(2)]])
  })

  it('renumbers a list whose stored labels are written in Devanagari digits, and names each number as the template writes it', () => {
    const out = renumberInOrder([stored('b', 'Annexure No. २'), row('a', 1)], digits)
    expect(out.annexures.map((a) => [a.id, a.label])).toEqual([['b', digits(1)], ['a', digits(2)]])
    expect(out.changed).toEqual([{ label: digits(1), wasId: 'a', nowId: 'b' },
      { label: digits(2), wasId: 'b', nowId: 'a' }])
  })

  it('leaves a complete list of Devanagari digits alone on the screen and in the file', () => {
    const list = [stored('b', 'Annexure No. २'), stored('a', 'Annexure No. १')]
    expect(annexuresToRead(list, [], digits)).toBe(list)
  })
})

describe('a list, a Hindi mark and another paper\'s annexure in the check', () => {
  const realTpl = COURT_TEMPLATE_DATA[0] as CourtTemplateV1
  const checked = (text: string, docTypeId?: string): string[] => checkAnnexures(
    matter([], {}, { bareFacts: text, ...(docTypeId === undefined ? {} : { docTypeId }) }), realTpl, formatNumber,
  ).items.map((one) => one.label)
  it.each([
    ['Annexure Nos. 4 and 5', ['Annexure No. 4', 'Annexure No. 5']],
    ['Annexures 4 & 5', ['Annexure No. 4', 'Annexure No. 5']],
    ['Annexure No. 4 to 6', ['Annexure No. 4', 'Annexure No. 5', 'Annexure No. 6']],
    ['अनुलग्नक 2', ['Annexure No. 2']],
    ['अनुलग्नक संख्या २', ['Annexure No. 2']],
  ] as const)('reads every number in %j', (text, labels) => {
    expect(checked(text).sort()).toEqual([...labels].sort())
  })
  it.each([
    'Annexure 7 of the written statement',
    'Annexure Nos. 4 and 5 of the written statement',
  ])('gives no report for another paper\'s annexure: %j', (text) => {
    expect(checked(text)).toEqual([])
  })
})

describe('"the reply" can be the paper being drafted', () => {
  const realTpl = COURT_TEMPLATE_DATA[0] as CourtTemplateV1
  const labels = (m: MatterBodyV1): string[] =>
    checkAnnexures(m, realTpl, formatNumber).items.map((one) => one.label)
  it.each([
    ['replication', 'Annexure 7 of the reply is filed herewith.'],
    ['replication', 'Annexure 7 to the reply'],
    ['rejoinder', 'Annexure 7 to the reply'],
    ['counter_affidavit', 'A true copy of the order is filed as Annexure 7 to the reply.'],
    ['misc_application', 'Annexure 7 to the reply affidavit'],
    ['counter_affidavit', 'A true copy is filed as Annexure 7 to the written statement.'],
    ['petition', 'Annexure 7 of the reply'],
  ])('reads Annexure No. 7 as this paper\'s own in a %s: %j', (docTypeId, text) => {
    expect(labels(matter([], {}, { bareFacts: text, docTypeId }))).toEqual(['Annexure No. 7'])
  })
  it('keeps a listed Annexure 7 attached when a replication\'s text names the reply', () => {
    const annexure: Annexure = { id: 'a7', label: 'Annexure No. 7', description: 'Invented document', date: null,
      attached: true, scanned: false }
    const result = checkAnnexures(
      matter([annexure], {}, { bareFacts: 'A copy of Annexure 7 of the reply is filed.', docTypeId: 'replication' }),
      realTpl, formatNumber,
    )
    expect(result.items.map((one) => one.status)).toEqual(['attached'])
  })
})

describe('another paper\'s annexure in range or plural wording', () => {
  const realTpl = COURT_TEMPLATE_DATA[0] as CourtTemplateV1
  const checked = (text: string): string[] => checkAnnexures(
    matter([], {}, { bareFacts: text }), realTpl, formatNumber,
  ).items.map((one) => one.label)
  it.each([
    'Annexure 4 to 6 of the written statement',
    'Annexure Nos. 4 to 6 of the written statement',
    'Annexure 7 to the written statements',
  ])('gives no report: %j', (text) => {
    expect(checked(text)).toEqual([])
  })
})

describe('an ordinary word after the word Annexure is not read as an annexure number', () => {
  const upper = annexureLabelMaker('Annexure {n}', formatNumber, 'upper_alpha')
  const prefixed = annexureLabelMaker('Annexure P-{n}', formatNumber, 'upper_alpha')
  const row = (id: string, label: string): Annexure =>
    ({ id, label, description: 'Invented paper', date: null, attached: true, scanned: false })
  const withText = (annexures: Annexure[], text: string): MatterBodyV1 =>
    matter(annexures, { facts: sec('facts', [['f1', text]]) })
  const template = (labelPattern: string, style: string): CourtTemplateV1 => {
    const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
    t.annexures = { ...t.annexures, labelPattern, style }
    return t
  }
  it('a sentence with no number leaves the next label at AA', () => {
    const rows = Array.from({ length: 26 }, (_, i) => row(`a${i + 1}`, upper(i + 1)))
    const m = withText(rows, 'The Annexure is filed with this petition.')
    const refs = annexureReferences(m, upper)
    expect(refs.map((r) => r.label).filter((label) => label !== '')).toEqual([])
    expect(numberAnnexures([...rows, row('a27', '')], refs, upper, 26).annexures[26]?.label).toBe('Annexure AA')
    const check = checkAnnexures(m, template('Annexure {n}', 'upper_alpha'), formatNumber)
    expect(check.items.filter((i) => i.label === 'Annexure IS' || i.status === 'referenced_not_listed')).toEqual([])
  })
  it('prefixed letter labels are not read from the word is', () => {
    const m = withText([row('a1', 'Annexure P-A')], 'The Annexure is filed.')
    expect(annexureReferences(m, prefixed).map((r) => r.label).filter((label) => label !== '')).toEqual([])
    const check = checkAnnexures(m, template('Annexure P-{n}', 'upper_alpha'), formatNumber)
    expect(check.items.map((i) => [i.label, i.status])).toEqual([['Annexure P-A', 'listed_not_referenced']])
  })
  it('a single letter annexure is not read from the word is', () => {
    const m = withText([row('a1', 'Annexure A')], 'The Annexure is filed.')
    expect(annexureReferences(m, upper).map((r) => r.label).filter((label) => label !== '')).toEqual([])
    const check = checkAnnexures(m, template('Annexure {n}', 'upper_alpha'), formatNumber)
    expect(check.items.map((i) => [i.label, i.status])).toEqual([['Annexure A', 'listed_not_referenced']])
  })
})

describe('a stored annexure label is read back as its number however it is spaced or punctuated', () => {
  const row = (id: string, label: string): Annexure =>
    ({ id, label, description: 'Invented paper', date: null, attached: true, scanned: false })
  it('Annexure No.1 is number 1 and the next row takes number 2', () => {
    const labelOf = (n: number) => `Annexure No. ${n}`
    const rows = [row('a1', 'Annexure No.1'), row('a2', '')]
    expect(highestNumber(rows, labelOf)).toBe(1)
    expect(annexuresToRead(rows, [], labelOf, 0).map((r) => r.label)).toEqual(['Annexure No.1', 'Annexure No. 2'])
    expect(numberAnnexures(rows, [], labelOf, 0).annexures.map((r) => r.label)).toEqual(['Annexure No.1', 'Annexure No. 2'])
  })
  it('Annexure P-1. is number 1 and the next row takes number 2', () => {
    const labelOf = (n: number) => `Annexure P-${n}`
    const rows = [row('a1', 'Annexure P-1.'), row('a2', '')]
    expect(numberAnnexures(rows, [], labelOf, 0).annexures.map((r) => r.label)).toEqual(['Annexure P-1.', 'Annexure P-2'])
    expect(highestNumber([row('a1', 'Annexure P 1')], labelOf)).toBe(1)
    expect(highestNumber([row('a1', 'Annexure No. 1.')], (n) => `Annexure No. ${n}`)).toBe(1)
  })
})
