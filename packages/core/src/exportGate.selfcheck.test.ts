// S2-3: the export gate honours "checked by you, not by the app" for plain citations in paragraphs, and only there.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { selfCheckPlace } from './selfCheck'

const AT = '2099-01-01T00:00:00Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3,
  numbering: { grounds: { group: 'grounds', style: 'arabic' } } } as unknown as CourtTemplateV1
// Assembled from parts, so no citation-shaped text is committed to this public repository.
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ')
const OTHER = ['(2032)', '9', 'ZQX', '13'].join(' ')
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
// A self-check frees a place: Grounds, paragraph `id`, its `n`-th plain citation (selfCheck.ts, selfCheckPlace).
const PLACE = (id: string, n = 0): string => selfCheckPlace('grounds', id, n)

describe('exportGate with self-checked citations', () => {
  const grounds = [p('g-1', 'Zq ground.'), p('g-2', `Relied on ${CITE} here.`)]

  it('without the new field nothing changes: the plain citation blocks', () => {
    const g = exportGate(input(matter(grounds)))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 2'] })
    const empty = exportGate(input(matter(grounds), { selfCheckedCitations: [] }))
    expect(citations(empty)).toEqual(citations(g))
  })

  it('a self-checked citation no longer blocks, and is marked as a warning with its place', () => {
    const g = exportGate(input(matter(grounds), { selfCheckedCitations: [PLACE('g-2')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 2'] })
    expect(g.canExport).toBe(true)
  })

  it('reads the citation in any spelling the citation rules read as one', () => {
    const spaced = CITE.replace(' 4 ', '  4\u00A0')
    const g = exportGate(input(matter([p('g-1', `See ${spaced}.`)]), { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)?.status).toBe('warn')
  })

  it('another citation in the same paragraph still blocks', () => {
    const g = exportGate(input(matter([p('g-1', `See ${CITE} and ${OTHER}.`)]), { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)?.status).toBe('block')
    expect(g.canExport).toBe(false)
  })

  it('warns in the citations row when a confirmed citation has a support check that did not pass', () => {
    const g = exportGate(input(matter([p('g-1', 'Zq ground.')]),
      { citationGate: { allowed: true, blocking: [], unlisted: 0,
        supportGaps: [{ kind: 'does_not_support', count: 1, keys: ['g-1:a1#s1:0'] }] } }))
    expect(citations(g)?.status).toBe('warn')
  })

  it('the citation gate of the hook still decides: a closed gate blocks whatever the list says', () => {
    const g = exportGate(input(matter(grounds), { selfCheckedCitations: [PLACE('g-2')],
      citationGate: { allowed: false, blocking: [{ key: 'g-2:a1#s1:0', reason: 'not_found' }], unlisted: 0 } }))
    expect(citations(g)?.status).toBe('block')
  })

  it('never covers a citation in a cell or a detail the citation check does not read', () => {
    const m = matter([p('g-1', 'Zq ground.')], { chronology: [{ id: 'c-1', date: null, dateText: 'Zq 1 2030',
      event: `Order reported as ${CITE}`, factIds: [], annexureId: null, quote: null, status: 'confirmed' }] })
    const without = exportGate(input(m))
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)).toEqual(citations(without))
  })

  it('a hostile list (not strings, empty strings, huge) changes nothing it should not', () => {
    const hostile = [42, '', '   ', 'x'.repeat(100000)] as unknown as string[]
    const g = exportGate(input(matter(grounds), { selfCheckedCitations: hostile }))
    expect(citations(g)?.status).toBe('block')
  })

  it('with no citation in the text a non-empty list leaves the item at pass', () => {
    const g = exportGate(input(matter([p('g-1', 'Zq ground.')]), { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'pass', detail: [] })
  })
})
