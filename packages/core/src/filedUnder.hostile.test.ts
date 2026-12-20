// A hostile look at filedUnder.ts: every answer the advocate or a damaged draft could hold, read the same way by the
// builder and the export gate. Every string here is invented. The boundary provisions are self-made examples, not
// quotations from any filing. A fault found here is fixed in the feature's own code, never excused in this file.
import { describe, expect, it } from 'vitest'
import { APPLICATION_DEFINITIONS } from './doctypes/applications'
import { APPEAL_DEFINITIONS } from './doctypes/appeals'
import { NOTICE_DEFINITIONS } from './doctypes/notices'
import { ALL_DEFINITIONS } from './doctypes'
import {
  asksFiledUnder, filedUnderAnswer, FILED_UNDER_DETAIL, FILED_UNDER_KEY,
} from './filedUnder'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { buildPart, BLANK_DETAIL } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter, parseMatterBody } from './matterOps'
import { exportGate } from './exportGate'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { CaseDetails, MatterBodyV1, Paragraph, Question, SectionDraft, SectionId } from './matter'
import type { DocTypeDefinition } from './doctype'
import type { AnnexureReport, PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const LABEL = 'Filed under (section, order or rule, and the Act)'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }

const def = (id: string): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
const filled = (d: DocTypeDefinition, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) {
    sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
  }
  return { ...emptyMatter(), sections, docTypeId: d.id,
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1' }, ...over }
}
const withInterview = (answer: unknown, key = FILED_UNDER_KEY) =>
  [{ key, answer, notApplicable: false, answeredAt: NOW }] as unknown as MatterBodyV1['interview']
const withDetails = (details: unknown): MatterBodyV1 =>
  ({ ...filled(def('first_appeal')), caseDetails: details as CaseDetails })
const detailsWith = (d: DocTypeDefinition, extra: Record<string, unknown>): CaseDetails =>
  ({ ...filled(d).caseDetails, ...extra } as CaseDetails)
const withQuestion = (question: Partial<Question>): MatterBodyV1 => ({
  ...filled(def('first_appeal')),
  questions: [{
    id: 'q-1', origin: 'model', sectionId: null, text: LABEL, factKey: null,
    status: 'answered', answer: 'Section 151 CPC', createdAt: NOW, answeredAt: NOW, ...question,
  }],
})

function build(m: MatterBodyV1, document: string, tpl: CourtTemplateV1 = template()): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const completeAnnexures: AnnexureReport = { items: [], complete: true }
const gateOf = (m: MatterBodyV1, id: string) => exportGate({
  matter: m, documentId: id, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: completeAnnexures,
  importPending: false, defects: [],
})
const gateItem = (g: ReturnType<typeof exportGate>) => g.items.find((item) => item.id === 'filed_under_missing')
const blocksOf = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((section) => section.blocks)
const textOf = (block: DocBlock): string =>
  block.kind === 'table' || block.kind === 'pageBreak' ? '' : block.runs.map((run) => run.text).join('')
const parasOf = (doc: CaseDocument) => blocksOf(doc).filter((b) => b.kind === 'paragraph' || b.kind === 'heading')
const hasLoneSurrogate = (text: string): boolean =>
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text)

// Stands in for whitespace the advocate might type or paste, including the Unicode spaces trim knows.
const BLANK_TEXTS = ['', ' ', '   ', '\t', '\n', '\r\n', '\u00a0', '\u3000', '\u202f', '\ufeff'] as const
// Invented provisions at the edges of the answer's shape: section, order, article, Hindi, mixed case.
const BOUNDARY_ANSWERS = [
  'Section 151 CPC',
  'Order XLI Rule 5',
  'Art. 226',
  'धारा 151',
  'sEcTiOn 151 cpc',
  '  Section 9 of the Invented Act  ',
] as const

describe('asksFiledUnder', () => {
  it('is false for a missing definition and for one that asks something else', () => {
    expect(asksFiledUnder(null)).toBe(false)
    expect(asksFiledUnder(def('petition'))).toBe(false)
    expect(asksFiledUnder({ ...def('first_appeal'), questions: [] })).toBe(false)
    expect(asksFiledUnder({ ...def('first_appeal'),
      questions: [{ key: 'filed_under_other', label: LABEL, interviewKey: null }] })).toBe(false)
  })

  it('is true whenever a question carries the exact key, even with a blank label', () => {
    expect(asksFiledUnder({ ...def('first_appeal'),
      questions: [{ key: FILED_UNDER_KEY, label: '', interviewKey: null }] })).toBe(true)
    for (const d of [...APPLICATION_DEFINITIONS, ...APPEAL_DEFINITIONS, ...NOTICE_DEFINITIONS]) {
      expect(asksFiledUnder(d), d.id).toBe(true)
    }
  })
})

describe('filedUnderAnswer on empty, whitespace and boundary answers', () => {
  it('reads every blank answer in each source as unanswered', () => {
    const d = def('first_appeal')
    for (const blank of BLANK_TEXTS) {
      expect(filedUnderAnswer(filled(d, { interview: withInterview(blank) }), d), JSON.stringify(blank)).toBe('')
      expect(filedUnderAnswer(withDetails({ ...filled(d).caseDetails, filedUnder: blank }), d), JSON.stringify(blank))
        .toBe('')
      expect(filedUnderAnswer(withDetails({ ...filled(d).caseDetails, filed_under: blank }), d), JSON.stringify(blank))
        .toBe('')
      expect(filedUnderAnswer(withQuestion({ answer: blank }), d), JSON.stringify(blank)).toBe('')
    }
  })

  it('returns the boundary provision exactly, trimming only the edges', () => {
    const d = def('first_appeal')
    for (const raw of BOUNDARY_ANSWERS) {
      const expected = raw.trim()
      expect(filedUnderAnswer(filled(d, { interview: withInterview(raw) }), d), raw).toBe(expected)
      expect(filedUnderAnswer(withDetails({ ...filled(d).caseDetails, filedUnder: raw }), d), raw).toBe(expected)
      expect(filedUnderAnswer(withQuestion({ answer: raw }), d), raw).toBe(expected)
    }
  })

  it('keeps Unicode, Hindi and emoji whole and never emits half a surrogate pair', () => {
    const d = def('first_appeal')
    const answer = '  धारा 151 क०प०सी० — Section 151 🦉👩‍⚖️ दिल्ली  '
    const expected = answer.trim()
    for (const m of [
      filled(d, { interview: withInterview(answer) }),
      withDetails({ ...filled(d).caseDetails, filedUnder: answer }),
      withQuestion({ answer }),
    ]) {
      const read = filedUnderAnswer(m, d)
      expect(read).toBe(expected)
      expect(Array.from(read)).toEqual(Array.from(expected))
      expect(hasLoneSurrogate(read)).toBe(false)
    }
    const doc = build(filled(d, { interview: withInterview(answer) }), d.id)
    const found = parasOf(doc).find((p) => textOf(p) === `UNDER ${expected}`)
    expect(found).toBeDefined()
    expect(hasLoneSurrogate(textOf(found!))).toBe(false)
  })

  it('accepts a very long answer whole and builds one centred line for it', () => {
    const d = def('condonation_application')
    const answer = 'Section 151 CPC ' + 'धारा 151 🦉 '.repeat(1200)
    const expected = answer.trim()
    const m = filled(d, { interview: withInterview(answer) })
    expect(filedUnderAnswer(m, d)).toBe(expected)
    expect(Array.from(filedUnderAnswer(m, d)).length).toBe(Array.from(expected).length)
    const g = gateOf(m, d.id)
    expect(gateItem(g)?.status).toBe('pass')
    const doc = build(m, d.id)
    const found = parasOf(doc).filter((p) => textOf(p).startsWith('UNDER '))
    expect(found).toHaveLength(1)
    expect(textOf(found[0]!)).toBe(`UNDER ${expected}`)
    expect((found[0] as { align: string }).align).toBe('center')
  })
})

describe('filedUnderAnswer source priority and damaged sources', () => {
  it('skips an earlier blank or not-applicable interview answer and reads the later filled one', () => {
    const d = def('first_appeal')
    const m = filled(d, {
      interview: [
        { key: FILED_UNDER_KEY, answer: '   ', notApplicable: false, answeredAt: NOW },
        { key: FILED_UNDER_KEY, answer: 'Section 151 CPC', notApplicable: false, answeredAt: NOW },
      ],
    })
    expect(filedUnderAnswer(m, d)).toBe('Section 151 CPC')
    const naFirst = filled(d, {
      interview: [
        { key: FILED_UNDER_KEY, answer: 'Section 9 of the Invented Act', notApplicable: true, answeredAt: NOW },
        { key: FILED_UNDER_KEY, answer: 'Order XLI Rule 5', notApplicable: false, answeredAt: NOW },
      ],
    })
    expect(filedUnderAnswer(naFirst, d)).toBe('Order XLI Rule 5')
  })

  it('prefers a later filled interview answer over a legacy case-details value', () => {
    const d = def('first_appeal')
    const m = filled(d, {
      interview: [
        { key: FILED_UNDER_KEY, answer: '', notApplicable: false, answeredAt: NOW },
        { key: FILED_UNDER_KEY, answer: 'Art. 226', notApplicable: false, answeredAt: NOW },
      ],
      caseDetails: detailsWith(d, { filedUnder: 'Section 9 of the Invented Act' }),
    })
    expect(filedUnderAnswer(m, d)).toBe('Art. 226')
  })

  it('falls through a blank interview answer to the case-details extension, then to an answered question', () => {
    const d = def('first_appeal')
    const base = filled(d, { interview: withInterview('   ') })
    expect(filedUnderAnswer({ ...base, caseDetails: detailsWith(d, { filedUnder: 'Section 151 CPC' }) }, d))
      .toBe('Section 151 CPC')
    expect(filedUnderAnswer({ ...base, caseDetails: detailsWith(d, { filed_under: 'धारा 151' }) }, d))
      .toBe('धारा 151')
    // filedUnder wins over filed_under, and a blank or wrong-typed first extension falls through.
    expect(filedUnderAnswer(withDetails({ ...base.caseDetails, filedUnder: 'Art. 226',
      filed_under: 'Section 151 CPC' }), d)).toBe('Art. 226')
    expect(filedUnderAnswer(withDetails({ ...base.caseDetails, filedUnder: '  ',
      filed_under: 'Order XLI Rule 5' }), d)).toBe('Order XLI Rule 5')
    for (const bad of [42, null, undefined, true, [], { text: 'Section 151 CPC' }]) {
      expect(filedUnderAnswer(withDetails({ ...base.caseDetails, filedUnder: bad }), d),
        JSON.stringify(bad)).toBe('')
      expect(filedUnderAnswer(withDetails({ ...base.caseDetails, filed_under: bad }), d),
        JSON.stringify(bad)).toBe('')
    }
  })

  it('reads only own keys of caseDetails, never a value inherited through its prototype', () => {
    const d = def('first_appeal')
    const inherited = Object.create({ filedUnder: 'Section 151 CPC', filed_under: 'Art. 226' }) as CaseDetails
    expect(filedUnderAnswer(withDetails(inherited), d)).toBe('')
  })

  it('skips an earlier blank answered question by label and reads the later filled one', () => {
    const d = def('first_appeal')
    const base = withQuestion({ answer: '   ' })
    const second: Question = {
      id: 'q-2', origin: 'model', sectionId: null, text: LABEL, factKey: null,
      status: 'answered', answer: 'Section 151 CPC', createdAt: NOW, answeredAt: NOW,
    }
    expect(filedUnderAnswer({ ...base, questions: [...base.questions, second] }, d)).toBe('Section 151 CPC')
  })

  it('does not match a blank question text against a definition with no filed-under label', () => {
    const noLabelDef: DocTypeDefinition = { ...def('first_appeal'),
      questions: [{ key: FILED_UNDER_KEY, label: '', interviewKey: null }] }
    const blankText = withQuestion({ text: '', answer: 'Section 151 CPC' })
    expect(filedUnderAnswer(blankText, noLabelDef)).toBe('')
    const noQuestion: DocTypeDefinition = { ...def('first_appeal'), questions: [] }
    expect(filedUnderAnswer(blankText, noQuestion)).toBe('')
  })

  it('matches an answered question by fact key or by trimmed label, and ignores open or dismissed ones', () => {
    const d = def('first_appeal')
    expect(filedUnderAnswer(withQuestion({ text: 'A different question', factKey: FILED_UNDER_KEY,
      answer: 'Order XLI Rule 5' }), d)).toBe('Order XLI Rule 5')
    expect(filedUnderAnswer(withQuestion({ text: `  ${LABEL}  `, answer: 'Art. 226' }), d)).toBe('Art. 226')
    for (const status of ['open', 'dismissed'] as const) {
      expect(filedUnderAnswer(withQuestion({ status, answer: 'Section 151 CPC' }), d), status).toBe('')
    }
    expect(filedUnderAnswer(withQuestion({ answer: null }), d)).toBe('')
    expect(filedUnderAnswer(withQuestion({ text: 'Other question', factKey: null }), d)).toBe('')
  })

  it('never throws on a damaged answer field and skips it to the next good source', () => {
    const d = def('first_appeal')
    for (const bad of [42, null, undefined, true, ['Section 151 CPC'], { answer: 'Section 151 CPC' }]) {
      const name = JSON.stringify(bad)
      expect(() => filedUnderAnswer(filled(d, { interview: withInterview(bad) }), d), name).not.toThrow()
      expect(filedUnderAnswer(filled(d, { interview: withInterview(bad) }), d), name).toBe('')
      expect(filedUnderAnswer(withQuestion({ answer: bad as unknown as string }), d), name).toBe('')
      expect(filedUnderAnswer(withQuestion({ text: bad as unknown as string }), d), name).toBe('')
      const later = filled(d, {
        interview: [
          { key: FILED_UNDER_KEY, answer: bad as unknown as string, notApplicable: false, answeredAt: NOW },
          { key: FILED_UNDER_KEY, answer: 'Section 151 CPC', notApplicable: false, answeredAt: NOW },
        ],
      })
      expect(filedUnderAnswer(later, d), name).toBe('Section 151 CPC')
    }
    for (const details of [null, [], 'Section 151 CPC', 7]) {
      expect(() => filedUnderAnswer(withDetails(details), d), JSON.stringify(details)).not.toThrow()
      expect(filedUnderAnswer(withDetails(details), d), JSON.stringify(details)).toBe('')
    }
  })
})

describe('the export gate and the builder read a hostile answer the same way', () => {
  it('blocks every whitespace-only source and prints the blank with a warning', () => {
    const d = def('first_appeal')
    for (const blank of BLANK_TEXTS) {
      const byInterview = gateOf(filled(d, { interview: withInterview(blank) }), d.id)
      expect(gateItem(byInterview)?.status, JSON.stringify(blank)).toBe('block')
      expect(byInterview.canExport, JSON.stringify(blank)).toBe(false)
      expect(gateItem(byInterview)?.detail).toEqual([FILED_UNDER_DETAIL])
      const byDetails = gateOf(withDetails({ ...filled(d).caseDetails, filedUnder: blank }), d.id)
      expect(gateItem(byDetails)?.status, JSON.stringify(blank)).toBe('block')
      const byQuestion = gateOf(withQuestion({ answer: blank }), d.id)
      expect(gateItem(byQuestion)?.status, JSON.stringify(blank)).toBe('block')
    }
  })

  it('passes every boundary provision and prints it centred with its case and spacing intact', () => {
    const d = def('condonation_application')
    for (const raw of BOUNDARY_ANSWERS) {
      const expected = raw.trim()
      const m = filled(d, { interview: withInterview(raw) })
      const g = gateOf(m, d.id)
      expect(gateItem(g)?.status, raw).toBe('pass')
      expect(g.blockedBy, raw).not.toContain('filed_under_missing')
      const doc = build(m, d.id)
      const found = parasOf(doc).find((p) => textOf(p) === `UNDER ${expected}`)
      expect(found, raw).toBeDefined()
      expect((found as { align: string }).align, raw).toBe('center')
      expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under'), raw)
        .toBe(false)
    }
  })

  it('blocks not-applicable only, with the same plain detail and without echoing the answer', () => {
    const d = def('first_appeal')
    const m = filled(d, { interview: [{ key: FILED_UNDER_KEY, answer: 'Section 151 CPC',
      notApplicable: true, answeredAt: NOW }] })
    const g = gateOf(m, d.id)
    expect(gateItem(g)).toEqual({ id: 'filed_under_missing', status: 'block',
      detail: [FILED_UNDER_DETAIL] })
    expect(JSON.stringify(g)).not.toContain('Section 151 CPC')
  })

  it('passes a document whose earlier blank interview entry is followed by a filled one', () => {
    const d = def('first_appeal')
    const m = filled(d, {
      interview: [
        { key: FILED_UNDER_KEY, answer: '  ', notApplicable: false, answeredAt: NOW },
        { key: FILED_UNDER_KEY, answer: 'Order XLI Rule 5', notApplicable: false, answeredAt: NOW },
      ],
    })
    const g = gateOf(m, d.id)
    expect(gateItem(g)?.status).toBe('pass')
    const doc = build(m, d.id)
    const texts = parasOf(doc).map(textOf)
    expect(texts).toContain('UNDER Order XLI Rule 5')
    expect(texts).not.toContain(`UNDER ${BLANK_DETAIL}`)
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(false)
  })

  it('never expands a template token held in the provision and prints the blank instead', () => {
    const d = def('condonation_application')
    const answer = 'Section 151 {{court}} CPC'
    const doc = build(filled(d, { interview: withInterview(answer) }), d.id)
    const under = parasOf(doc).find((p) => textOf(p).startsWith('UNDER '))
    expect(under).toBeDefined()
    expect(textOf(under!)).toBe(`UNDER Section 151 ${BLANK_DETAIL} CPC`)
    expect(textOf(under!)).not.toContain('{{')
    expect(textOf(under!)).not.toContain('Invented Court')
  })

  it('keeps the filed_under interview answer through a parse round trip, including Hindi and emoji', () => {
    const answer = 'धारा 151 🦉 Section 151 CPC'
    const raw = filled(def('first_appeal'), { interview: withInterview(answer) })
    const read = parseMatterBody(JSON.parse(JSON.stringify(raw)) as Record<string, unknown>)
    expect(read.ok).toBe(true)
    if (read.ok) {
      expect(read.matter.interview).toEqual([
        { key: FILED_UNDER_KEY, answer, notApplicable: false, answeredAt: NOW },
      ])
    }
    const bad = { ...filled(def('first_appeal')), interview: withInterview(answer, 'not_a_key') }
    expect(parseMatterBody(JSON.parse(JSON.stringify(bad)) as Record<string, unknown>).ok).toBe(false)
  })
})
