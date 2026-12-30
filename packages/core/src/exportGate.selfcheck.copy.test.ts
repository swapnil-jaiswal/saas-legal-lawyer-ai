// FX4, MAJOR 1 of briefs/W2-reviews.txt: a place names the COPY of a paragraph, not only its id.
//
// Two paragraphs with one id in ONE section print two texts. A self-check record is current against one of them, so
// the workspace hands over a place for that copy alone; the gate must free that copy and no other. Before this test
// the place was section + paragraph id + citation number, so the gate could not tell the copies apart and freed a text
// no record had hashed.
//
// The place is written by selfCheck.ts (selfCheckPlace) and read by the gate, with the same separator. Citations are
// assembled from parts, so no citation-shaped text is committed to this public repository.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { selfCheckPlace } from './selfCheck'

const AT = '2099-01-01T00:00:00Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3,
  numbering: { grounds: { group: 'grounds', style: 'arabic' }, prayer: { group: 'prayer', style: 'arabic' } } } as unknown as CourtTemplateV1
const OTHER = ['(2032)', '9', 'ZQX', '13'].join(' ')
// The two sentences the reviewer's probe uses: one citation, one id, two texts in one section.
const FIRST_TEXT = `Relied on ${OTHER} for the first point.`
const SECOND_TEXT = `${OTHER} was distinguished, and the appeal succeeded on that ground.`

const p = (id: string, text: string, basis: Paragraph['basis'] = null): Paragraph => ({ id, text, factIds: [], basis })
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const sections = (grounds: Paragraph[]): MatterBodyV1['sections'] => ({
  synopsis: section('synopsis', [p('sy-1', 'Zq synopsis.')]),
  facts: section('facts', [p('f-1', 'Zq facts.', 'records')]),
  grounds: section('grounds', grounds),
  prayer: section('prayer', [p('pr-1', 'Zq prayer.')]),
  affidavit: section('affidavit', [p('a-1', 'Zq sworn.', 'personal_knowledge')]),
  verification: section('verification', [p('v-1', 'Zq sworn.', 'personal_knowledge')]),
})
const matter = (grounds: Paragraph[], over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Zq bare facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', age: '40',
      parentage: 'son of Invented Father', address: 'Invented Address One', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: sections(grounds), questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { court: 'Zq Court', bench: 'Zq Bench', caseNumber: 'Zq No. 42', advocateName: 'Zq Advocate',
    advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Side', deponent: 'Zorvan Quillfeather', place: 'Zq Town', date: 'Zq 1 2030' },
  ...over,
})
const report: AnnexureReport = { items: [], complete: true }
const input = (m: MatterBodyV1, over: Partial<ExportGateInput> = {}): ExportGateInput => ({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: report,
  importPending: false, defects: [], ...over,
})
const citations = (g: ReturnType<typeof exportGate>) => g.items.find((i) => i.id === 'citations')
/** The place of one copy: Grounds (or `sectionId`), paragraph `id`, its `n`-th plain citation, copy `copy`. */
const PLACE = (id: string, n = 0, copy = 0, sectionId = 'grounds'): string => selfCheckPlace(sectionId, id, n, copy)
/** A place written before the copy was part of it: three fields, no copy. */
const OLD_PLACE = (id: string, n = 0, sectionId = 'grounds'): string => [sectionId, id, String(n)].join('\u001f')

describe('exportGate: the place names the copy of a paragraph, not only its id', () => {
  const copies = (): MatterBodyV1 => matter([p('g-9', FIRST_TEXT), p('g-9', SECOND_TEXT)])

  it('frees only the copy whose own text the record hashed (the reviewer probe)', () => {
    const m = copies()
    // Without a self-check both copies of the one id stop the file.
    expect(citations(exportGate(input(m)))).toEqual({ id: 'citations', status: 'block',
      detail: ['Grounds, paragraph 1', 'Grounds, paragraph 2'] })
    // The record hashed the first text, so only its copy is handed over. The second copy, which no record hashed,
    // keeps its block: before the fix the gate applied the place to both texts and let the download open.
    const first = exportGate(input(m, { selfCheckedCitations: [PLACE('g-9', 0, 0)] }))
    expect(citations(first)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 2'] })
    expect(first.canExport).toBe(false)
    // And the other way round: the place of the second copy frees the second copy alone.
    const second = exportGate(input(m, { selfCheckedCitations: [PLACE('g-9', 0, 1)] }))
    expect(citations(second)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
    expect(second.canExport).toBe(false)
    // With a current record for each copy, neither is held and both places are named.
    const both = exportGate(input(m, { selfCheckedCitations: [PLACE('g-9', 0, 0), PLACE('g-9', 0, 1)] }))
    expect(citations(both)).toEqual({ id: 'citations', status: 'warn',
      detail: ['Grounds, paragraph 1', 'Grounds, paragraph 2'] })
    expect(both.canExport).toBe(true)
  })

  it('lets an old place free one paragraph, and nothing where the id stands twice', () => {
    // A place written before the copy existed still frees the only paragraph with that id.
    const one = exportGate(input(matter([p('g-9', FIRST_TEXT)]), { selfCheckedCitations: [OLD_PLACE('g-9')] }))
    expect(citations(one)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 1'] })
    expect(one.canExport).toBe(true)
    // An old place names no copy, so where the id stands twice the gate cannot tell which copy the record hashed:
    // it frees nothing and both texts keep their block.
    const two = exportGate(input(copies(), { selfCheckedCitations: [OLD_PLACE('g-9')] }))
    expect(citations(two)).toEqual({ id: 'citations', status: 'block',
      detail: ['Grounds, paragraph 1', 'Grounds, paragraph 2'] })
    expect(two.canExport).toBe(false)
  })

  it('counts a copy by what the section prints: a paragraph with no text takes no place', () => {
    // A paragraph holding nothing prints nothing, so the citation stands in the first printed copy of that id.
    const m = matter([p('g-9', ''), p('g-9', `See ${OTHER}.`)])
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-9', 0, 0)] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 1'] })
    expect(g.canExport).toBe(true)
  })

  it('frees a second copy that spells the same text as the first only through its own place', () => {
    // Two copies, one sentence: the record that hashed that sentence makes both copies current, so the workspace
    // hands over both places. One place alone frees one copy, and the other still stops the file.
    const m = matter([p('g-9', FIRST_TEXT), p('g-9', FIRST_TEXT)])
    const one = exportGate(input(m, { selfCheckedCitations: [PLACE('g-9', 0, 0)] }))
    expect(citations(one)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 2'] })
    const both = exportGate(input(m, { selfCheckedCitations: [PLACE('g-9', 0, 0), PLACE('g-9', 0, 1)] }))
    expect(citations(both)).toEqual({ id: 'citations', status: 'warn',
      detail: ['Grounds, paragraph 1', 'Grounds, paragraph 2'] })
  })

  it('frees nothing for a copy the section does not print', () => {
    const g = exportGate(input(matter([p('g-9', FIRST_TEXT)]), { selfCheckedCitations: [PLACE('g-9', 0, 1)] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
    expect(g.canExport).toBe(false)
  })

  it('drops a place whose copy is not a number, or that holds more fields than a place has', () => {
    const broken = [PLACE('g-9', 0, 0) + '\u001f0', 'grounds\u001fg-9\u001f0\u001fx',
      'grounds\u001fg-9\u001f0\u001f-1', 'grounds\u001fg-9\u001f0\u001f1.5', 'grounds\u001fg-9\u001f0\u001f',
      'grounds\u001fg-9\u001f\u001f0']
    const g = exportGate(input(matter([p('g-9', FIRST_TEXT)]), { selfCheckedCitations: broken }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
  })

  it('keeps the copies of one id in two sections apart, as it did before the copy was named', () => {
    const grounds = p('g-9', FIRST_TEXT)
    const prayer = p('g-9', SECOND_TEXT)
    const m = matter([grounds], { sections: { grounds: section('grounds', [grounds]),
      prayer: section('prayer', [prayer]) } })
    // Each section prints its own first copy of the id: one place frees one section's copy.
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-9', 0, 0, 'grounds')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Prayer, paragraph 1'] })
    const both = exportGate(input(m, { selfCheckedCitations: [PLACE('g-9', 0, 0, 'grounds'), PLACE('g-9', 0, 0, 'prayer')] }))
    expect(citations(both)).toEqual({ id: 'citations', status: 'warn',
      detail: ['Grounds, paragraph 1', 'Prayer, paragraph 1'] })
    expect(both.canExport).toBe(true)
  })
})
