// S2-3 edge cases: what a self-check covers, what it must never cover, and what a hostile list can and cannot do.
// Citations are assembled from parts, so no citation-shaped text is committed to this public repository.
//
// A self-check frees a PLACE, never a citation text: the section a paragraph prints in, the paragraph, and the number of
// the plain citation in that paragraph's own text (selfCheck.ts, selfCheckPlace). The workspace hands a place over only
// when the fingerprint of that very text is current, so these tests hand over places directly.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import type { AnnexureReport, ExportGateInput } from './export'
import type { AuthorityEntry } from './citations'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { selfCheckPlace } from './selfCheck'

const AT = '2099-01-01T00:00:00Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3,
  numbering: { grounds: { group: 'grounds', style: 'arabic' }, prayer: { group: 'prayer', style: 'arabic' } } } as unknown as CourtTemplateV1
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ')
const OTHER = ['(2032)', '9', 'ZQX', '13'].join(' ')
// A report the citation rules know, written in Latin and in Hindi: the two spellings are one citation to every reader
// of the draft. The year is one that cannot be reported yet, so nothing here names a real decision.
const SC = ['(2041)', '4', 'SCC', '912'].join(' ')
const SC_HINDI = ['(2041)', '4', 'एस.सी.सी.', '912'].join(' ')
const AIR = ['AIR', '2041', 'SC', '912'].join(' ')
const AIR_DOTTED = ['A.I.R.', '2041', 'SC', '912'].join(' ')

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
/** The one place a record taken in Grounds, paragraph `id`, on its `n`-th plain citation frees. */
const PLACE = (id: string, n = 0, sectionId = 'grounds'): string => selfCheckPlace(sectionId, id, n)
const listed = (citation: string): AuthorityEntry => ({
  authority: { id: 'au-1', ikDocId: 'made-up-doc', title: 'Zq Made-up decision', citation, court: 'Zq Court',
    date: null, fetchedAt: AT },
  source: 'link', addedAt: AT, identity: 'found', passages: [],
})
const row = (id: string, event: string) =>
  ({ id, date: null, dateText: 'Zq 1 of Month, 2030', event, factIds: [], annexureId: null, quote: null,
    status: 'confirmed' as const })

describe('exportGate: a self-checked citation, read at the place it was checked', () => {
  it('lifts the occurrence that was checked and leaves the next one in the same paragraph blocking', () => {
    const m = matter([p('g-1', `See ${CITE} again at ${CITE}.`)])
    // The second occurrence was never hashed by any record: one place frees one of the two citations.
    const one = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1', 0)] }))
    expect(citations(one)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
    expect(one.canExport).toBe(false)
    // Both places checked: the paragraph no longer holds the file, and it is named as covered.
    const both = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1', 0), PLACE('g-1', 1)] }))
    expect(citations(both)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 1'] })
    expect(both.canExport).toBe(true)
  })

  it('lifts a citation cut by a line break inside a paragraph, and names the paragraph once', () => {
    const wrapped = ['(2031)', '4', 'ZQX'].join(' ') + '\n' + '912'
    const g = exportGate(input(matter([p('g-1', `Relied on ${wrapped} here.`)]), { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 1'] })
    expect(g.canExport).toBe(true)
  })

  it('finds the place whichever way the report is dotted or spaced', () => {
    for (const written of [AIR, AIR_DOTTED]) {
      const g = exportGate(input(matter([p('g-1', `Followed in ${written}.`)]), { selfCheckedCitations: [PLACE('g-1')] }))
      expect(citations(g)?.status, written).toBe('warn')
    }
    // A spelling the citation rules do not read holds no citation at all, so there is nothing for a self-check to free.
    expect(citations(exportGate(input(matter([p('g-1', `Followed in ${AIR.toLowerCase()}.`)]),
      { selfCheckedCitations: [PLACE('g-1')] })))?.status).toBe('pass')
  })

  it('lifts a citation held together by a character that prints nothing', () => {
    const hidden = ['(2031)', '4', 'ZQX\u200B', '912'].join(' ')
    const g = exportGate(input(matter([p('g-1', `See ${hidden}.`)]), { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 1'] })
  })

  it('finds the place in a Hindi spelling of the citation and in a Latin one', () => {
    // The fixtures really hold a citation, so a warn below is the self-check at work and not an empty text.
    expect(citations(exportGate(input(matter([p('g-1', `Followed in ${SC_HINDI}.`)]))))?.status).toBe('block')
    expect(citations(exportGate(input(matter([p('g-1', `Followed in ${SC}.`)]))))?.status).toBe('block')
    const hindiText = exportGate(input(matter([p('g-1', `Followed in ${SC_HINDI}.`)]), { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(hindiText)?.status).toBe('warn')
    const latinText = exportGate(input(matter([p('g-1', `Followed in ${SC}.`)]), { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(latinText)?.status).toBe('warn')
  })

  it('lifts a listed authority left as plain text, which is a plain citation too', () => {
    const m = matter([p('g-1', `Relied on ${CITE} here.`)], { authorities: [listed(CITE)] })
    expect(citations(exportGate(input(m)))?.status).toBe('block')
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 1'] })
    expect(g.canExport).toBe(true)
  })

  it('names every place a self-check covered, in document order and once each', () => {
    const m = matter([p('g-1', `See ${CITE}.`), p('g-2', 'Zq ground.'), p('g-3', `See ${CITE} too.`)])
    expect(citations(exportGate(input(m, { selfCheckedCitations: [PLACE('g-1'), PLACE('g-3')] })))?.detail)
      .toEqual(['Grounds, paragraph 1', 'Grounds, paragraph 3'])
  })
})

// Point 4: the gate frees the places whose own fingerprint is current, never a citation text everywhere it is written.
describe('exportGate: a self-check frees one place, not a citation', () => {
  it('stops a second paragraph that carries the same id but another sentence', () => {
    // The same paragraph id stands in the Grounds and in the Prayer with a different sentence around the same
    // citation: one id, two texts. The advocate checked the Grounds copy only, so the Prayer copy keeps its block.
    const grounds = p('g-1', `Relied on ${CITE} for the first point.`)
    const prayer = p('g-1', `${CITE} was distinguished, and the appeal succeeded on that ground.`)
    const m = matter([grounds], { sections: { grounds: section('grounds', [grounds]),
      prayer: section('prayer', [prayer]) } })
    // Without a self-check both copies block.
    expect(citations(exportGate(input(m)))).toEqual({ id: 'citations', status: 'block',
      detail: ['Grounds, paragraph 1', 'Prayer, paragraph 1'] })
    // The Grounds copy is freed; the Prayer copy, which no record hashed, is the one place left blocking.
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1', 0, 'grounds')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Prayer, paragraph 1'] })
    expect(g.canExport).toBe(false)
    // And the other way round: only the Prayer copy checked leaves the Grounds copy blocking.
    const onlySecond = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1', 0, 'prayer')] }))
    expect(citations(onlySecond)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
    // Both copies have their own current record: the file is no longer held, and both places are named.
    const both = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1', 0, 'grounds'), PLACE('g-1', 0, 'prayer')] }))
    expect(citations(both)).toEqual({ id: 'citations', status: 'warn',
      detail: ['Grounds, paragraph 1', 'Prayer, paragraph 1'] })
    expect(both.canExport).toBe(true)
  })

  it('frees nothing for a bare citation text, however often it stands in the file', () => {
    const m = matter([p('g-1', `See ${CITE}.`), p('g-2', `See ${CITE} again.`)])
    const g = exportGate(input(m, { selfCheckedCitations: [CITE, `  ${CITE}  `] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block',
      detail: ['Grounds, paragraph 1', 'Grounds, paragraph 2'] })
  })

  it('frees nothing for a place of a section this document does not print', () => {
    const m = matter([p('g-1', `See ${CITE}.`)])
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1', 0, 'stay_application')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
  })
})

describe('exportGate: what a self-check must never cover', () => {
  it('leaves another citation in the same paragraph blocking, and says where', () => {
    const g = exportGate(input(matter([p('g-1', `See ${CITE} and ${OTHER}.`)]), { selfCheckedCitations: [PLACE('g-1', 0)] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
    expect(g.canExport).toBe(false)
  })

  it('leaves a row of the list of dates blocking, even when the same citation is covered in a paragraph', () => {
    const m = matter([p('g-1', `See ${CITE}.`)], { chronology: [row('c-1', `The order doubted ${CITE}.`)] })
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['List of dates, row 1'] })
    expect(g.canExport).toBe(false)
  })

  it('does not name a covered place as blocking when another place still blocks', () => {
    const m = matter([p('g-1', `See ${CITE}.`)], { chronology: [row('c-1', `The order doubted ${OTHER}.`)] })
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['List of dates, row 1'] })
  })

  it('still blocks when the citation stands only in a row, and nowhere a paragraph holds it', () => {
    const m = matter([p('g-1', 'Zq ground.')], { chronology: [row('c-1', `The order doubted ${CITE}.`)] })
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['List of dates, row 1'] })
    expect(g.canExport).toBe(false)
  })

  it('leaves a citation confirmed by a marker at pass: nothing was blocked, so nothing is warned about', () => {
    const marker = '{{cite:au-1#ps-1}}'
    const m = matter([p('g-1', `Relied on the order ${marker}.`)], { authorities: [listed(CITE)] })
    expect(citations(exportGate(input(m)))?.status).toBe('pass')
    expect(citations(exportGate(input(m, { selfCheckedCitations: [PLACE('g-1')] })))).toEqual(
      { id: 'citations', status: 'pass', detail: [] })
  })

  it('never covers a citation marker standing in a cell the citation check does not read', () => {
    const marker = '{{cite:au-1#ps-1}}'
    const m = matter([p('g-1', 'Zq ground.')], { authorities: [listed(CITE)],
      chronology: [row('c-1', `The order was doubted ${marker}.`)] })
    const without = exportGate(input(m))
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1'), marker, 'c-1' + '\u001f' + '0'] }))
    expect(citations(g)).toEqual(citations(without))
    expect(citations(g)?.status).toBe('block')
  })

  it('covers nothing when the citation gate of the hook is closed', () => {
    const g = exportGate(input(matter([p('g-1', `See ${CITE}.`)]), { selfCheckedCitations: [PLACE('g-1')],
      citationGate: { allowed: false, blocking: [{ key: 'g-1:a1#s1:0', reason: 'not_found' }], unlisted: 0 } }))
    expect(citations(g)?.status).toBe('block')
    expect(g.canExport).toBe(false)
  })
})

describe('exportGate: the self-check list itself', () => {
  it('ignores entries that name no place and keeps reading the good ones', () => {
    const hostile = [42, null, {}, CITE, '', '   ', 'x'.repeat(100000), PLACE('g-1')] as unknown as string[]
    const g = exportGate(input(matter([p('g-1', `See ${CITE}.`)]), { selfCheckedCitations: hostile }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 1'] })
  })

  it('ignores a huge entry on its own: it exempts no place the draft holds', () => {
    const huge = 'x'.repeat(100000)
    const g = exportGate(input(matter([p('g-1', `See ${CITE}.`)]), { selfCheckedCitations: [huge] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
  })

  it('ignores a place whose number is not a number, or whose fields are broken', () => {
    const broken = ['grounds\u001fg-1', 'grounds\u001fg-1\u001f', 'grounds\u001fg-1\u001f-1',
      'grounds\u001fg-1\u001f1.5', 'grounds\u001fg-1\u001f0\u001fx', '\u001fg-1\u001f0', 'grounds\u001f\u001f0']
    const g = exportGate(input(matter([p('g-1', `See ${CITE}.`)]), { selfCheckedCitations: broken }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
  })

  it('says nothing about a citation an earlier proceeding reference already let stand', () => {
    const m = matter([p('g-1', `Earlier ${CITE} was filed.`)], { earlierProceedingRefs: [CITE] })
    expect(citations(exportGate(input(m)))?.status).toBe('pass')
    const g = exportGate(input(m, { selfCheckedCitations: [PLACE('g-1')] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'pass', detail: [] })
  })

  it('ignores a field that is not a list at all, as an old or damaged draft may hold', () => {
    const notAList = CITE as unknown as string[]
    const g = exportGate(input(matter([p('g-1', `See ${CITE}.`)]), { selfCheckedCitations: notAList }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'block', detail: ['Grounds, paragraph 1'] })
  })

  it('leaves a document with no citation at pass, an empty list and a full one alike', () => {
    const m = matter([p('g-1', 'Zq ground.')])
    expect(citations(exportGate(input(m, { selfCheckedCitations: [] })))?.status).toBe('pass')
    expect(citations(exportGate(input(m, { selfCheckedCitations: [PLACE('g-1')] })))?.status).toBe('pass')
  })
})
