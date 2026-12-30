// Q5 manual citation: a citation to an authority the advocate confirmed by hand is accepted by the export gate
// like a checked one, while unlisted citations still stop the file.
import { describe, expect, it } from 'vitest'
import { exportGate, manualCitationCover } from './exportGate'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { AuthorityEntry } from './citations'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { selfCheckPlace } from './selfCheck'

const AT = '2099-01-01T00:00:00Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3,
  numbering: { grounds: { group: 'grounds', style: 'arabic' } } } as unknown as CourtTemplateV1
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ')
const OTHER = ['(2032)', '9', 'ZQX', '13'].join(' ')
const BLOCKED_KEY = ['g-1:a-1#m-1', '0'].join(':')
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
const manualEntry = (over: Partial<AuthorityEntry['manualConfirmation']> = {}): AuthorityEntry => ({
  source: 'manual', addedAt: AT, identity: 'not_checked', passages: [],
  authority: { id: 'a-1', ikDocId: '', title: 'Zq v. State', citation: CITE, court: 'Zq Court', date: null, fetchedAt: AT },
  manualConfirmation: {
    authorityId: 'a-1', paragraphNumber: '12', sourceUrl: 'https://example.com/judgment/1',
    passageHash: 'a'.repeat(64), affirmed: true, confirmedAt: AT, ...over,
  },
})
const matter = (grounds: Paragraph[], authorities: AuthorityEntry[] = []): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Zq bare facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', age: '40',
      parentage: 'son of Invented Father', address: 'Invented Address One', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: sections(grounds), questions: [],
  earlierProceedingRefs: [], authorities, confirmations: [],
  caseDetails: { court: 'Zq Court', bench: 'Zq Bench', caseNumber: 'Zq No. 42', advocateName: 'Zq Advocate',
    advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Side', deponent: 'Zorvan Quillfeather', place: 'Zq Town', date: 'Zq 1 2030' },
})
const report: AnnexureReport = { items: [], complete: true }
const input = (m: MatterBodyV1, over: Partial<ExportGateInput> = {}): ExportGateInput => ({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: report,
  importPending: false, defects: [], ...over,
})
const citations = (g: ReturnType<typeof exportGate>) => g.items.find((i) => i.id === 'citations')

describe('exportGate with a manually confirmed authority', () => {
  it('accepts a citation to the confirmed judgment like a checked one', () => {
    const m = matter([p('g-1', `Relied on ${CITE} here.`)], [manualEntry()])
    const g = exportGate(input(m))
    expect(citations(g)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 1'] })
    expect(g.canExport).toBe(true)
  })

  it('still blocks a citation not on the list and an unrelated listed citation', () => {
    const m = matter([p('g-1', `Relied on ${CITE} and ${OTHER} here.`)], [manualEntry()])
    const g = exportGate(input(m))
    expect(citations(g)?.status).toBe('block')
    expect(g.canExport).toBe(false)
  })

  it('does not accept a manual record attached to an Indian Kanoon authority', () => {
    const base = manualEntry()
    const ikEntry: AuthorityEntry = { ...base, source: 'search',
      authority: { ...base.authority, ikDocId: '777' } }
    const m = matter([p('g-1', `Relied on ${CITE} here.`)], [ikEntry])
    const g = exportGate(input(m))
    expect(citations(g)?.status).toBe('block')
    expect(g.canExport).toBe(false)
  })

  it('ignores a damaged manual confirmation', () => {
    const m = matter([p('g-1', `Relied on ${CITE} here.`)], [manualEntry({ sourceUrl: 'http://example.com/x' })])
    const g = exportGate(input(m))
    expect(citations(g)?.status).toBe('block')
  })

  it('keeps self-check coverage of another plain citation in a mixed manual paragraph', () => {
    const listed: AuthorityEntry = {
      source: 'search', addedAt: AT, identity: 'found', passages: [],
      authority: { id: 'a-2', ikDocId: '777', title: 'Zq Other', citation: OTHER, court: 'Zq Court', date: null, fetchedAt: AT },
    }
    const m = matter([p('g-1', `Relied on ${CITE} and ${OTHER} here.`)], [manualEntry(), listed])
    const g = exportGate(input(m, { selfCheckedCitations: [selfCheckPlace('grounds', 'g-1', 1)] }))
    expect(citations(g)).toEqual({ id: 'citations', status: 'warn', detail: ['Grounds, paragraph 1'] })
    expect(g.canExport).toBe(true)
  })

  it('a closed citation gate still blocks whatever the list says', () => {
    const m = matter([p('g-1', `Relied on ${CITE} here.`)], [manualEntry()])
    const g = exportGate(input(m, { citationGate: { allowed: false,
      blocking: [{ key: BLOCKED_KEY, reason: 'not_found' }], unlisted: 0 } }))
    expect(citations(g)?.status).toBe('block')
  })
})

// Decision (review Sol #15): a confirmation of a judgment covers each of its parallel citations, in text with other
// words and emoji too, and never one that an Indian Kanoon authority holds.
describe('a manual confirmation of parallel citations', () => {
  const both = `${CITE}; ${OTHER}`
  const parallelEntry = (): AuthorityEntry => {
    const base = manualEntry()
    return { ...base, authority: { ...base.authority, citation: both } }
  }
  it('covers a paragraph that cites only one of them, and one that cites both', () => {
    for (const text of [`Relied on ${OTHER} here.`, `Relied on ${CITE} here.`, `देखें ${CITE} और ${OTHER} 😀`]) {
      const g = exportGate(input(matter([p('g-1', text)], [parallelEntry()])))
      expect(g.canExport).toBe(true)
    }
  })
  it('still blocks an unlisted citation beside them', () => {
    const third = ['(2033)', '1', 'ZQX', '7'].join(' ')
    const g = exportGate(input(matter([p('g-1', `Relied on ${OTHER} and ${third}.`)], [parallelEntry()])))
    expect(citations(g)?.status).toBe('block')
  })
  it('offers one predicate for the Workspace gates', () => {
    const covers = manualCitationCover([parallelEntry()])
    expect(covers(CITE)).toBe(true)
    expect(covers(OTHER)).toBe(true)
    expect(covers(['(2033)', '1', 'ZQX', '7'].join(' '))).toBe(false)
    expect(covers('')).toBe(false)
    expect(manualCitationCover([{ ...parallelEntry(), source: 'search' }])(OTHER)).toBe(false)
    expect(manualCitationCover(undefined as unknown as AuthorityEntry[])(OTHER)).toBe(false)
  })
})

