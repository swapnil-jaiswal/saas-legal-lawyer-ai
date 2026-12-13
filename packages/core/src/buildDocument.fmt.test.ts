// FM2 (buildDocument.ts): where each part starts a new page, the declarations inside the petition before the prayer,
// the prayer's opening line, the deponent's lines around the affidavit, no verification without sworn text, the
// advocate's choice on an earlier petition, and the document handed to the index plan. The parts are stubs here, so
// these tests read only the order and the page starts the build decides.
import { describe, expect, it, vi } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { InterviewAnswer, MatterBodyV1, SectionDraft, SectionId, DocumentId } from './matter'
import type { CaseDocument, DocParagraph, DocSection } from './document'
import type { BuildIndexPlanFn, BuildPartFn, ResolveExportRefsFn } from './signatures45'
import type { PartValues } from './export'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) }],
})
const remedy: InterviewAnswer = { key: 'maintainability_alternative_remedy', answer: 'Zq no other remedy.', notApplicable: false, answeredAt: NOW }

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], interview: [remedy], questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  annexures: [],
  chronology: [{ id: 'c1', date: null, dateText: '01.01.2030', event: 'Invented event.', factIds: [], annexureId: null, quote: null, status: 'confirmed' }],
  caseDetails: { earlierPetition: 'none_filed' },
  sections: {
    synopsis: sec('synopsis', [['sy1', 'Invented synopsis.']]),
    facts: sec('facts', [['f1', 'Invented fact.']]),
    grounds: sec('grounds', [['g1', 'Invented ground.']]),
    prayer: sec('prayer', [['pr1', 'Invented relief one.'], ['pr2', 'Invented relief two.']]),
    affidavit: sec('affidavit', [['a1', 'Invented affidavit paragraph.']]),
    verification: sec('verification', [['v1', 'Invented verification.']]),
    stay_application: sec('stay_application', [['s1', 'Invented stay paragraph.'], ['s2', 'Invented closing prayer.']]),
    stay_affidavit: sec('stay_affidavit', [['sa1', 'Invented stay affidavit paragraph.']]),
  },
  ...over,
})

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

function deps() {
  const refs = vi.fn<ResolveExportRefsFn>((text) => ({ text, missingRefs: [], citations: [], damaged: [] }))
  // A part prints one line naming itself, so the order of the file can be read back; the index shell prints a heading.
  const part = vi.fn<BuildPartFn>((id, _ctx, newId) => ({
    blocks: [{ kind: id === 'index' || id === 'verification_block' ? 'heading' : 'paragraph', id: newId(), label: null,
      runs: [{ text: `part:${id}`, use: null, bold: false, italic: false }], align: 'left', keepWithNext: false, bookmark: null } as DocParagraph],
    warnings: [],
  }))
  const indexPlan = vi.fn<BuildIndexPlanFn>(() => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }))
  return { refs, part, indexPlan }
}

function build(o: { m?: MatterBodyV1; t?: CourtTemplateV1; document?: DocumentId; d?: ReturnType<typeof deps> } = {}): CaseDocument {
  let n = 0
  const d = o.d ?? deps()
  return buildCaseDocument({
    matter: o.m ?? matter(), document: o.document ?? 'petition', template: o.t ?? tpl(), usedFallback: false,
    unconfirmed: [], paperSize: 'A4', title: 'Invented petition',
    labels: new Map([['f1', '1'], ['g1', 'A'], ['pr1', 'a'], ['pr2', 'b'], ['a1', '1'], ['s1', '1'], ['sa1', '1']]),
    values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: d.refs, part: d.part, indexPlan: d.indexPlan })
}

const keyOf = (s: DocSection): string => s.sectionId ?? s.part ?? s.id
const textOf = (b: DocSection['blocks'][number]): string => (b.kind === 'pageBreak' || b.kind === 'table' ? `<${b.kind}>` : b.runs.map((r) => r.text).join(''))
const starts = (doc: CaseDocument): [string, boolean][] => doc.sections.map((s) => [keyOf(s), s.startOnNewPage])
const sectionOf = (doc: CaseDocument, key: string): DocSection | undefined => doc.sections.find((s) => keyOf(s) === key)
const codes = (doc: CaseDocument): string[] => doc.warnings.map((w) => w.code)

describe('FM2 point 1: each part starts on a new page, and the file does not open on a blank page', () => {
  it('starts the groups of the template on new pages in the petition', () => {
    expect(starts(build())).toEqual([
      ['index', false],
      ['list_of_dates', true], ['synopsis', false],
      ['memo_of_parties', true],
      ['cause_title', true], ['facts', false], ['grounds', false], ['earlier_proceedings', false],
      ['alternative_remedy', false], ['prayer', false],
      ['affidavit', true],
      ['verification', true], ['advocate_block', false],
    ])
  })

  it('starts a group at its first printed member when the first one is absent', () => {
    expect(starts(build({ m: matter({ chronology: [] }) })).slice(0, 3)).toEqual([['index', false], ['synopsis', true], ['memo_of_parties', true]])
  })

  it('never marks the first section, whichever it is', () => {
    const t = tpl(); t.components.index = false
    expect(build({ t }).sections[0]?.startOnNewPage).toBe(false)
  })

  it('starts the stay papers on new pages', () => {
    expect(starts(build({ document: 'stay' }))).toEqual([
      ['index', false], ['stay_title', true], ['stay_application', false], ['stay_affidavit', true], ['advocate_block', true],
    ])
  })

  it('keeps the old page starts for a template without a layout', () => {
    const t = tpl(); delete t.layout
    const s = starts(build({ t }))
    expect(s[0]).toEqual(['index', true])
    expect(s.slice(1).every(([, onNew]) => !onNew)).toBe(true)
  })
})

describe('FM2 point 5: the alternative-remedy and earlier-petition declarations sit in the petition before the prayer', () => {
  it('prints them after the grounds and before the prayer, never after the verification', () => {
    const order = build().sections.map(keyOf)
    expect(order.indexOf('grounds')).toBeLessThan(order.indexOf('earlier_proceedings'))
    expect(order.indexOf('earlier_proceedings')).toBeLessThan(order.indexOf('alternative_remedy'))
    expect(order.indexOf('alternative_remedy')).toBeLessThan(order.indexOf('prayer'))
    expect(order.indexOf('verification')).toBeGreaterThan(order.indexOf('prayer'))
  })
})

describe('FM2 point 6: the prayer opens with its unnumbered line', () => {
  it('puts the prayer lead between the heading and the lettered reliefs', () => {
    const prayer = sectionOf(build(), 'prayer')
    expect(prayer?.blocks.map(textOf)).toEqual(['PRAYER', 'part:prayer_lead', 'Invented relief one.', 'Invented relief two.'])
  })

  it('prints no lead when the prayer has no text', () => {
    const m = matter(); delete m.sections.prayer
    const d = deps()
    build({ m, d })
    expect(d.part.mock.calls.map((c) => c[0])).not.toContain('prayer_lead')
  })
})

describe('FM2 point 7: the deponent opens and signs the affidavit and the verification', () => {
  it('prints the opening line after the heading and the signature after the paragraphs', () => {
    expect(sectionOf(build(), 'affidavit')?.blocks.map(textOf)).toEqual(
      ['AFFIDAVIT', 'part:affidavit_opening', 'Invented affidavit paragraph.', 'part:deponent_signature'])
    expect(sectionOf(build({ document: 'stay' }), 'stay_affidavit')?.blocks.map(textOf)).toEqual(
      ['AFFIDAVIT', 'part:affidavit_opening', 'Invented stay affidavit paragraph.', 'part:deponent_signature'])
  })

  it('ends the verification with the signature line after its own lines', () => {
    const blocks = sectionOf(build(), 'verification')?.blocks.map(textOf) ?? []
    expect(blocks[blocks.length - 1]).toBe('part:deponent_signature')
    expect(blocks).toContain('Invented verification.')
  })
})

describe('FM2 point 8: no verification heading prints with nothing sworn under it', () => {
  it('leaves the verification out of the stay file and says so', () => {
    const doc = build({ document: 'stay' })
    expect(doc.sections.some((s) => s.part === 'verification_block')).toBe(false)
    expect(codes(doc)).toContain('verification_empty')
  })

  it('leaves it out of the petition when the verification has no text, and prints it when it has', () => {
    const m = matter(); delete m.sections.verification
    const doc = build({ m })
    expect(doc.sections.some((s) => s.part === 'verification_block')).toBe(false)
    expect(codes(doc)).toContain('verification_empty')
    expect(codes(build())).not.toContain('verification_empty')
  })
})

describe('FM2 point 10: the declaration on an earlier petition is the advocate\'s choice', () => {
  const run = (earlierPetition: string | undefined, refs: string[] = [], answer = '') => {
    const interview = answer === '' ? [remedy] : [remedy, { key: 'earlier_proceedings', answer, notApplicable: false, answeredAt: NOW } as InterviewAnswer]
    const doc = build({ m: matter({ caseDetails: earlierPetition === undefined ? {} : { earlierPetition }, earlierProceedingRefs: refs, interview }) })
    return { printed: doc.sections.some((s) => s.part === 'earlier_proceedings'), codes: codes(doc) }
  }
  it.each([
    ['unset, nothing recorded', undefined, [], '', false, 'earlier_petition_unset'],
    ['unset, a case recorded', undefined, ['Zq case'], '', false, 'earlier_petition_unset'],
    ['other text', 'yes', [], '', false, 'earlier_petition_unset'],
    ['none filed, nothing recorded', 'none_filed', [], '', true, null],
    ['none filed, a case recorded', 'none_filed', ['Zq case'], '', false, 'earlier_petition_conflict'],
    ['filed, a case recorded', 'filed', ['Zq case'], '', true, null],
    ['filed, an answer written', 'filed', [], 'Zq earlier answer.', true, null],
    ['filed, nothing recorded', 'filed', [], '', false, 'earlier_petition_conflict'],
  ] as const)('%s', (_name, choice, refs, answer, printed, code) => {
    const out = run(choice, [...refs], answer)
    expect(out.printed).toBe(printed)
    const said = out.codes.filter((c) => c.startsWith('earlier_petition'))
    expect(said).toEqual(code === null ? [] : [code])
  })

  it('says nothing about an earlier petition in the stay file', () => {
    const doc = build({ document: 'stay', m: matter({ caseDetails: {} }) })
    expect(codes(doc).filter((c) => c.startsWith('earlier_petition'))).toEqual([])
  })
})

describe('FM2 point 3: the index plan knows which file it plans', () => {
  it('hands the document to the index plan', () => {
    for (const document of ['petition', 'stay'] as const) {
      const d = deps()
      build({ document, d })
      expect(d.indexPlan.mock.calls[0]?.[3]).toBe(document)
    }
  })
})
