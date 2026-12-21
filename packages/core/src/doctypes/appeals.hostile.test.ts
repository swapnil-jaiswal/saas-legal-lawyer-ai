// A hostile look at the appeals module: typed particulars, the appeal_late answer, the court fee gate and the
// impugned-order selection, with the builder and the gate reading the same text. Every string and case here is
// invented (no real party, case, citation or court). A fault found here is fixed in the feature's own code, never
// excused in this file.
import { describe, expect, it } from 'vitest'
import { APPEAL_DEFINITIONS, appealFieldsOf, appealParticularsView, isAppealLate, isImpugnedAnnexure,
  suggestedAnnexuresFor, suggestedApplicationsFor } from './appeals'
import { buildCaseDocument } from '../buildDocument'
import { buildPart } from '../parts'
import { buildIndexPlan, listedAnnexures } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { dateFieldsView } from '../dateFields'
import { emptyMatter, parseMatterBody } from '../matterOps'
import { exportGate } from '../exportGate'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument, DocBlock } from '../document'
import type { Annexure, MatterBodyV1, Question } from '../matter'
import type { AnnexureReport, AnnexureReportItem, PartValues } from '../export'

const NOW = '2031-04-05T09:00:00.000Z'
const LABEL = 'Is the appeal filed after the limitation period?'
const FEE_LABEL = 'Court fee paid on the memo of appeal'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'first_appeal',
  fieldValues: { court_fee: 'Rs 5,000' },
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'No. 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Appellant',
    deponent: 'Invented Person', place: 'Invented Town', date: '1 January 2099' },
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Invented Appellant', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Invented Respondent', aliases: [], description: '' },
  ],
  ...over,
})
const interview = (answers: readonly unknown[]): MatterBodyV1['interview'] =>
  answers.map((answer) => ({ key: 'appeal_late', answer, notApplicable: false,
    answeredAt: NOW })) as unknown as MatterBodyV1['interview']
const question = (over: Partial<Question> = {}): Question => ({
  id: 'q-1', origin: 'model', sectionId: null, text: LABEL, factKey: null, status: 'answered',
  answer: 'Yes', createdAt: NOW, answeredAt: NOW, ...over,
})
const annexure = (id: string, description: string): Annexure =>
  ({ id, label: `Annexure ${id}`, description, date: null, attached: true, scanned: false })

const build = (m: MatterBodyV1, document = 'first_appeal', tpl: CourtTemplateV1 = template()): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented appeal draft', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const builtText = (doc: CaseDocument): string => {
  const runs = (b: DocBlock): string[] => {
    if (b.kind === 'pageBreak') return []
    if (b.kind === 'table') return b.rows.flatMap((row) => row.cells.flatMap((cell) =>
      ('text' in cell.value ? [cell.value.text] : [])))
    return b.runs.map((run) => run.text)
  }
  return doc.sections.flatMap((section) => section.blocks.flatMap(runs)).join('\n')
}
const report = (items: readonly AnnexureReportItem[] = [], complete = true): AnnexureReport =>
  ({ items, complete })
const reportItem = (id: string, status: AnnexureReportItem['status'] = 'attached'): AnnexureReportItem =>
  ({ annexureId: id, label: `Annexure ${id}`, status, referencedIn: [], query: null })
const gateOf = (m: MatterBodyV1, document = 'first_appeal', annexures: AnnexureReport = report(),
  tpl: CourtTemplateV1 = template()) => exportGate({
  matter: m, documentId: document, template: tpl, unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures, importPending: false, defects: [],
})
const gateItem = (g: ReturnType<typeof exportGate>, id: 'appeal_particulars' | 'annexures') =>
  g.items.find((item) => item.id === id)
const hasLoneSurrogate = (text: string): boolean =>
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text)

// Whitespace the advocate might type or paste, including the Unicode spaces trim knows.
const BLANK_TEXTS = ['', ' ', '   ', '\t', '\n', '\r\n', '\u00a0', '\u3000', '\u202f', '\ufeff'] as const
const BAD_VALUES: readonly unknown[] = [42, null, undefined, true, ['text'], { text: 'text' }]

const FEE_AMOUNTS = [
  '0', '0.00', '-1', '-0.01', 'Rs 0', 'Rs -500', '5,000', '1,00,000', 'Rs 5,000.50',
  '₹ 5,000', '₹0', 'शून्य', 'शुल्क ₹ ५,०००', 'Rs 5,000 🦉', '  1,00,000  ',
] as const

describe('appealParticularsView on hostile values', () => {
  it('returns nothing for a document that is not an appeal or an unknown id', () => {
    for (const id of ['petition', 'condonation_application', 'future_appeal', '']) {
      const view = appealParticularsView(id, { court_fee: 'Rs 5,000' })
      expect(view.rows, id).toEqual([])
      expect(view.missingRequired, id).toEqual([])
      expect(view.lines, id).toEqual([])
    }
  })

  it('treats every blank value as missing court fee and prints no line for it', () => {
    for (const blank of BLANK_TEXTS) {
      const variants: readonly (Readonly<Record<string, string>> | undefined)[] =
        [undefined, {}, { court_fee: blank }]
      for (const valuesIn of variants) {
        const view = appealParticularsView('first_appeal', valuesIn)
        expect(view.missingRequired, JSON.stringify(blank)).toEqual(['court_fee'])
        expect(view.lines, JSON.stringify(blank)).toEqual([])
      }
    }
  })

  it('keeps comma, zero, negative, currency, Hindi and emoji amounts exactly, trimming only the edges', () => {
    for (const amount of FEE_AMOUNTS) {
      const view = appealParticularsView('first_appeal', { court_fee: amount })
      expect(view.missingRequired, amount).toEqual([])
      expect(view.lines, amount).toEqual([
        { key: 'court_fee', text: `${FEE_LABEL}: ${amount.trim()}` },
      ])
    }
  })

  it('accepts a very long amount whole and never splits a surrogate pair', () => {
    const long = 'Rs 5,000, ' + 'देर 🦉 '.repeat(1500)
    const view = appealParticularsView('first_appeal', { court_fee: `  ${long}  ` })
    expect(view.missingRequired).toEqual([])
    expect(view.lines[0]?.text).toBe(`${FEE_LABEL}: ${long.trim()}`)
    expect(hasLoneSurrogate(view.lines[0]?.text ?? '')).toBe(false)
    expect(Array.from(view.lines[0]?.text ?? '')).toEqual(Array.from(`${FEE_LABEL}: ${long.trim()}`))
  })

  it('never throws on a malformed value, treats it as blank and keeps reading the other fields', () => {
    for (const bad of BAD_VALUES) {
      expect(() => appealParticularsView('first_appeal',
        { court_fee: bad, valuation: 'Rs 1,00,000' } as unknown as Record<string, string>),
      JSON.stringify(bad)).not.toThrow()
      const view = appealParticularsView('first_appeal',
        { court_fee: bad, valuation: 'Rs 1,00,000' } as unknown as Record<string, string>)
      expect(view.missingRequired, JSON.stringify(bad)).toEqual(['court_fee'])
      expect(view.lines.map((line) => line.key), JSON.stringify(bad)).toEqual(['valuation'])
    }
    for (const bad of [null, [], 'court_fee', 7, true]) {
      expect(() => appealParticularsView('first_appeal', bad as unknown as Record<string, string>),
        JSON.stringify(bad)).not.toThrow()
      expect(appealParticularsView('first_appeal', bad as unknown as Record<string, string>).missingRequired)
        .toEqual(['court_fee'])
    }
  })

  it('reads only own keys and never a value inherited through the prototype', () => {
    const inherited = Object.create({ court_fee: 'Rs 5,000' }) as Record<string, string>
    const view = appealParticularsView('first_appeal', inherited)
    expect(view.missingRequired).toEqual(['court_fee'])
    expect(view.lines).toEqual([])
  })

  it('keeps the three optional particulars optional and ignores unknown keys', () => {
    const view = appealParticularsView('first_appeal', {
      court_fee: 'Rs 5,000', valuation: '   ', other_proceedings: 'None invented',
      maintainability: 'Made-up maintainability', __proto__: 'x', invented: 'ignored',
    } as Record<string, string>)
    expect(view.missingRequired).toEqual([])
    expect(view.lines.map((line) => line.key)).toEqual(['court_fee', 'other_proceedings', 'maintainability'])
    expect(view.lines.some((line) => line.text.includes('ignored'))).toBe(false)
    for (const field of appealFieldsOf('first_appeal')) expect(field.key).not.toBe('invented')
  })
})

describe('isAppealLate and suggestedApplicationsFor on hostile answers', () => {
  it('is false for any document that is not an appeal and suggests nothing', () => {
    for (const id of ['petition', 'condonation_application', 'future_appeal', '']) {
      const m = matter({ interview: interview(['Yes, 40 days late']) })
      expect(isAppealLate(id, m), id).toBe(false)
      expect(suggestedApplicationsFor(id, m), id).toEqual([])
    }
  })

  it('reads every blank answer as unanswered in both the interview and the questions list', () => {
    for (const blank of BLANK_TEXTS) {
      const byInterview = matter({ interview: interview([blank]) })
      expect(isAppealLate('first_appeal', byInterview), JSON.stringify(blank)).toBe(false)
      expect(suggestedApplicationsFor('first_appeal', byInterview), JSON.stringify(blank)).toEqual([])
      const byQuestion = matter({ questions: [question({ answer: blank })] })
      expect(isAppealLate('first_appeal', byQuestion), JSON.stringify(blank)).toBe(false)
      expect(suggestedApplicationsFor('first_appeal', byQuestion), JSON.stringify(blank)).toEqual([])
    }
  })

  it('accepts affirmative boundary answers, mixed case, Hindi and emoji', () => {
    const affirmatives = ['yes', 'Yes', 'YES', 'Yes.', 'Yes, 40 days late', 'Y', 'y', 'true', 'TRUE', '1',
      'haan', 'HAAN', 'ha', 'हाँ', 'हां', 'हाँ, देर से', 'Yes!', '(Yes)', '"Yes"', '-yes', 'yes🔥', 'True.']
    for (const answer of affirmatives) {
      const m = matter({ interview: interview([answer]) })
      expect(isAppealLate('first_appeal', m), answer).toBe(true)
      expect(suggestedApplicationsFor('first_appeal', m), answer).toEqual(['condonation_application'])
    }
  })

  it('rejects negative boundary answers including prefixes that are part of a word or number', () => {
    const negatives = ['no', 'No.', 'not late', 'nope', 'yesterday', 'ya', 'yas', 'ye', 'has', 'haa',
      'yes1', '10', '10 days late', '2', '0', 'false', 'maybe', 'no, 40 days late', 'हाँजी']
    for (const answer of negatives) {
      const m = matter({ interview: interview([answer]) })
      expect(isAppealLate('first_appeal', m), answer).toBe(false)
      expect(suggestedApplicationsFor('first_appeal', m), answer).toEqual([])
    }
  })

  it('keeps a long Hindi and emoji answer whole and reads it as late', () => {
    const answer = 'Yes, ' + 'देर से 🦉 '.repeat(2000)
    const m = matter({ interview: interview([answer]) })
    expect(isAppealLate('first_appeal', m)).toBe(true)
    expect(hasLoneSurrogate(answer)).toBe(false)
  })

  it('skips an earlier blank or not-applicable answer and reads the later filled one', () => {
    const blankFirst = matter({ interview: [
      { key: 'appeal_late', answer: '   ', notApplicable: false, answeredAt: NOW },
      { key: 'appeal_late', answer: 'Yes, 40 days late', notApplicable: false, answeredAt: NOW },
    ] })
    expect(isAppealLate('first_appeal', blankFirst)).toBe(true)
    const naFirst = matter({ interview: [
      { key: 'appeal_late', answer: 'Yes', notApplicable: true, answeredAt: NOW },
      { key: 'appeal_late', answer: 'No', notApplicable: false, answeredAt: NOW },
    ] })
    expect(isAppealLate('first_appeal', naFirst)).toBe(false)
    const naOnly = matter({ interview: [
      { key: 'appeal_late', answer: 'Yes', notApplicable: true, answeredAt: NOW },
    ] })
    expect(isAppealLate('first_appeal', naOnly)).toBe(false)
  })

  it('never throws on a damaged answer field and skips it to the next good source', () => {
    for (const bad of BAD_VALUES) {
      const name = JSON.stringify(bad)
      const onlyBad = matter({ interview: interview([bad]) })
      expect(() => isAppealLate('first_appeal', onlyBad), name).not.toThrow()
      expect(isAppealLate('first_appeal', onlyBad), name).toBe(false)
      const laterGood = matter({ interview: interview([bad, 'Yes']) })
      expect(() => isAppealLate('first_appeal', laterGood), name).not.toThrow()
      expect(isAppealLate('first_appeal', laterGood), name).toBe(true)
      const badQuestion = matter({ questions: [question({ answer: bad as unknown as string })] })
      expect(() => isAppealLate('first_appeal', badQuestion), name).not.toThrow()
      expect(isAppealLate('first_appeal', badQuestion), name).toBe(false)
    }
    for (const bad of [42, null, undefined, true, ['Yes'], { answer: 'Yes' }]) {
      const badEntry = matter({ interview: [
        { key: 'appeal_late', answer: bad as unknown as string, notApplicable: false, answeredAt: NOW },
        { key: 'appeal_late', answer: 'Yes', notApplicable: false, answeredAt: NOW },
      ] })
      expect(() => isAppealLate('first_appeal', badEntry), JSON.stringify(bad)).not.toThrow()
      expect(isAppealLate('first_appeal', badEntry), JSON.stringify(bad)).toBe(true)
    }
  })

  it('reads the answered-question fallback by fact key and by trimmed label, skipping blanks and damaged rows', () => {
    const byKey = matter({ questions: [question({ text: 'A different question', factKey: 'appeal_late',
      answer: 'Yes' })] })
    expect(isAppealLate('second_appeal', byKey)).toBe(true)
    const byLabel = matter({ questions: [question({ text: `  ${LABEL}  `, factKey: null, answer: 'Yes' })] })
    expect(isAppealLate('fafo', byLabel)).toBe(true)
    const blankFirst = matter({ questions: [question({ answer: '   ' }),
      question({ id: 'q-2', answer: 'Yes' })] })
    expect(isAppealLate('special_appeal', blankFirst)).toBe(true)
    for (const status of ['open', 'dismissed'] as const) {
      expect(isAppealLate('first_appeal', matter({ questions: [question({ status, answer: 'Yes' })] })), status)
        .toBe(false)
    }
    expect(isAppealLate('first_appeal', matter({ questions: [question({ answer: null })] }))).toBe(false)
    expect(isAppealLate('first_appeal', matter({ questions: [question({ text: 'Other question', factKey: null,
      answer: 'Yes' })] }))).toBe(false)
    const malformedText = matter({ questions: [question({ text: 42 as unknown as string,
      factKey: 'appeal_late', answer: 'Yes' })] })
    expect(() => isAppealLate('first_appeal', malformedText)).not.toThrow()
    expect(isAppealLate('first_appeal', malformedText)).toBe(true)
    const malformedLabel = matter({ questions: [question({ text: 42 as unknown as string, factKey: null,
      answer: 'Yes' })] })
    expect(() => isAppealLate('first_appeal', malformedLabel)).not.toThrow()
    expect(isAppealLate('first_appeal', malformedLabel)).toBe(false)
  })
})

describe('impugned annexure selection on hostile descriptions', () => {
  it('suggests one annexure only for an appeal and none for anything else', () => {
    expect(suggestedAnnexuresFor('petition')).toEqual([])
    expect(suggestedAnnexuresFor('future_appeal')).toEqual([])
    expect(suggestedAnnexuresFor('first_appeal')).toEqual([{ description: 'Impugned decree' }])
    expect(suggestedAnnexuresFor('fafo')).toEqual([{ description: 'Impugned order' }])
  })

  it('reads mixed case, extra spaces, Unicode spaces, emoji and Hindi descriptions without throwing', () => {
    const positives: readonly [string, string][] = [
      ['first_appeal', 'Impugned decree'],
      ['first_appeal', '  impugned   DECREE dated 1 January 2099  '],
      ['first_appeal', 'IMPUGNED\u00a0DECREE 🦉'],
      ['second_appeal', 'Impugned decree of the learned court'],
      ['fafo', 'Impugned order'],
      ['special_appeal', 'impugned ORDER, pages 1 to 9'],
    ]
    for (const [id, description] of positives) {
      expect(isImpugnedAnnexure(id, { description }), `${id}: ${description}`).toBe(true)
    }
    for (const blank of BLANK_TEXTS) {
      expect(isImpugnedAnnexure('first_appeal', { description: blank }), JSON.stringify(blank)).toBe(false)
    }
    expect(isImpugnedAnnexure('first_appeal', { description: 'Impugned order' })).toBe(false)
    expect(isImpugnedAnnexure('fafo', { description: 'Impugned decree' })).toBe(false)
    expect(isImpugnedAnnexure('petition', { description: 'Impugned decree' })).toBe(false)
    expect(isImpugnedAnnexure('future_appeal', { description: 'Impugned decree' })).toBe(false)
  })

  it('matches the reference typed in the impugned order, in mixed case, Hindi and emoji', () => {
    const cases: readonly [string, string][] = [
      ['MADE-UP-1', 'Copy of MADE-UP-1 dated 1 January 2099'],
      ['  made-up   1 ', 'Annexure, made-up 1'],
      ['आदेश संख्या १', 'आदेश संख्या १ की प्रति'],
      ['🦉-2099', 'Impugned document 🦉-2099'],
      ['MADE-UP-1', 'MADE-UP-1'],
    ]
    for (const [reference, description] of cases) {
      expect(isImpugnedAnnexure('first_appeal', { description }, { reference }), reference).toBe(true)
    }
    for (const reference of BLANK_TEXTS) {
      expect(isImpugnedAnnexure('first_appeal', { description: 'Made-up receipt' }, { reference: reference }),
        JSON.stringify(reference)).toBe(false)
    }
  })

  it('does not let a short reference match inside an unrelated word', () => {
    expect(isImpugnedAnnexure('first_appeal', { description: 'Made-up receipt' }, { reference: 'a' })).toBe(false)
    expect(isImpugnedAnnexure('first_appeal', { description: 'Printed order, invented' },
      { reference: 'in' })).toBe(false)
    expect(isImpugnedAnnexure('first_appeal', { description: 'Annexure B' }, { reference: 'an' })).toBe(false)
    // A whole word or number still matches.
    expect(isImpugnedAnnexure('first_appeal', { description: 'Copy of order 2099' },
      { reference: '2099' })).toBe(true)
  })

  it('never throws on a malformed description or reference and reads only the own reference key', () => {
    for (const bad of BAD_VALUES) {
      expect(() => isImpugnedAnnexure('first_appeal', { description: bad as unknown as string }),
        JSON.stringify(bad)).not.toThrow()
      expect(isImpugnedAnnexure('first_appeal', { description: bad as unknown as string }),
        JSON.stringify(bad)).toBe(false)
      expect(() => isImpugnedAnnexure('first_appeal', { description: 'Made-up receipt' },
        { reference: bad as unknown as string }), JSON.stringify(bad)).not.toThrow()
      expect(isImpugnedAnnexure('first_appeal', { description: 'Made-up receipt' },
        { reference: bad as unknown as string }), JSON.stringify(bad)).toBe(false)
    }
    const inheritedReference = Object.create({ reference: 'MADE-UP-1' }) as { reference: string }
    expect(isImpugnedAnnexure('first_appeal', { description: 'Made-up receipt' }, inheritedReference)).toBe(false)
    expect(isImpugnedAnnexure('first_appeal', { description: 42 as unknown as string }, null)).toBe(false)
  })

  it('lists no annexure when none is impugned, all marked impugned ones in order, and every one for other papers', () => {
    const list = [annexure('a', 'Made-up receipt'), annexure('b', 'Impugned decree'),
      annexure('c', 'Impugned DECREE dated 1 January 2099'), annexure('d', 'Impugned order')]
    expect(listedAnnexures<Annexure>('first_appeal', []).map((a) => a.id)).toEqual([])
    expect(listedAnnexures('first_appeal', list).map((a) => a.id)).toEqual(['b', 'c'])
    expect(listedAnnexures('fafo', list).map((a) => a.id)).toEqual(['d'])
    expect(listedAnnexures('second_appeal', list)).toEqual([list[1], list[2]])
    expect(listedAnnexures('petition', list).map((a) => a.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(listedAnnexures('first_appeal', list, { impugnedOrder: { text: 'x', date: null, authority: '',
      reference: 'a' } }).map((a) => a.id)).toEqual(['b', 'c'])
    expect(listedAnnexures('first_appeal', [...list, annexure('e', 'Copy of exhibit a')],
      { impugnedOrder: { text: 'x', date: null, authority: '', reference: 'a' } }).map((a) => a.id))
      .toEqual(['b', 'c', 'e'])
  })
})

describe('the court fee gate and the printed particulars', () => {
  it('blocks a missing, blank or damaged court fee and never echoes a value in the detail', () => {
    const fieldVariants: (Record<string, string> | undefined)[] = [undefined, {}, { court_fee: '   ' },
      { court_fee: 7 as unknown as string }, { valuation: 'Rs 1,00,000' }]
    for (const fieldValues of fieldVariants) {
      const m = matter({ fieldValues })
      const g = gateOf(m)
      expect(gateItem(g, 'appeal_particulars')?.status, JSON.stringify(fieldValues)).toBe('block')
      expect(gateItem(g, 'appeal_particulars')?.detail, JSON.stringify(fieldValues)).toEqual([FEE_LABEL])
      expect(g.canExport, JSON.stringify(fieldValues)).toBe(false)
      expect(g.blockedBy, JSON.stringify(fieldValues)).toContain('appeal_particulars')
    }
    const inherited = matter({ fieldValues: Object.create({ court_fee: 'Rs 5,000' }) as Record<string, string> })
    expect(gateOf(inherited).blockedBy).toContain('appeal_particulars')
  })

  it('passes every amount, including zero, negative, comma, currency, Hindi and emoji, and prints it exactly', () => {
    for (const amount of FEE_AMOUNTS) {
      const m = matter({ fieldValues: { court_fee: amount } })
      const g = gateOf(m)
      expect(gateItem(g, 'appeal_particulars')?.status, amount).toBe('pass')
      expect(g.blockedBy, amount).not.toContain('appeal_particulars')
      const text = builtText(build(m))
      expect(text, amount).toContain(`${FEE_LABEL}: ${amount.trim()}`)
    }
  })

  it('prints optional particulars only when they hold text, after the memo of parties', () => {
    const m = matter({ fieldValues: { court_fee: 'Rs 5,000', valuation: '   ', other_proceedings: 'None invented',
      maintainability: 'Made-up maintainability' } })
    const text = builtText(build(m))
    expect(text).toContain(`${FEE_LABEL}: Rs 5,000`)
    expect(text).toContain('Declaration about other proceedings: None invented')
    expect(text).toContain('Maintainability of the appeal: Made-up maintainability')
    expect(text).not.toContain('Valuation of the appeal:')
    expect(text.indexOf('Memo of parties')).toBeLessThan(text.indexOf(FEE_LABEL))
    const none = builtText(build(matter({ fieldValues: {} })))
    expect(none).not.toContain(FEE_LABEL)
  })

  it('prints a very long and a hostile amount, and the gate reads the printed text', () => {
    const long = 'Rs 5,000, ' + 'देर 🦉 '.repeat(1200)
    const m = matter({ fieldValues: { court_fee: `  ${long}  ` } })
    expect(gateItem(gateOf(m), 'appeal_particulars')?.status).toBe('pass')
    const text = builtText(build(m))
    expect(text).toContain(`${FEE_LABEL}: ${long.trim()}`)
    expect(hasLoneSurrogate(text)).toBe(false)
    for (const [hostile, gateId, raw] of [
      ['Rs 5,000 {{unsettled marker}}', 'placeholder_left', '{{'],
      ['Rs 5,000 See (2031) 4 ZQX 912 on this.', 'citations', null],
      ['Rs 5,000 [citation removed] and then more words.', 'placeholder_left', null],
      ['Rs 5,000 [[PARTY_987]] wrote this.', 'token_unknown', '[['],
    ] as const) {
      const hostileMatter = matter({ fieldValues: { court_fee: hostile } })
      const printed = builtText(build(hostileMatter))
      // A marker, token or a left placeholder is replaced by the blank on paper, never printed raw.
      if (raw === null) expect(printed, hostile).toContain(hostile)
      else expect(printed, hostile).not.toContain(raw)
      const g = gateOf(hostileMatter)
      expect(g.blockedBy, hostile).toContain(gateId)
      expect(g.canExport, hostile).toBe(false)
    }
  })

  it('reads no appeal particulars when the template leaves out the memo of parties', () => {
    const tpl = template()
    tpl.components.memoOfParties = false
    const amount = 'Rs 5,000 See (2031) 4 ZQX 912 on this.'
    const m = matter({ fieldValues: { court_fee: amount } })
    expect(builtText(build(m, 'first_appeal', tpl))).not.toContain(amount)
    const g = gateOf(m, 'first_appeal', report(), tpl)
    expect(gateItem(g, 'appeal_particulars')?.status).toBe('pass')
    expect(g.blockedBy).not.toContain('citations')
    // The court fee is still required before export even when the line is not printed.
    const missing = gateOf(matter({ fieldValues: {} }), 'first_appeal', report(), tpl)
    expect(gateItem(missing, 'appeal_particulars')?.status).toBe('block')
  })

  it('leaves every other document type without appeal particulars or a court fee block', () => {
    for (const id of ['petition', 'condonation_application', 'notice_tpa_106']) {
      const m = matter({ docTypeId: id as MatterBodyV1['docTypeId'],
        fieldValues: { court_fee: 'Rs 5,000' } })
      const g = gateOf(m, id)
      expect(gateItem(g, 'appeal_particulars')?.status, id).toBe('pass')
      expect(gateItem(g, 'appeal_particulars')?.detail, id).toEqual([])
      expect(builtText(build(m, id)), id).not.toContain(FEE_LABEL)
    }
  })

  it('warns on an extra annexure of an appeal but passes when only the impugned one is listed', () => {
    const withAnnexures = matter({ annexures: [annexure('a', 'Made-up receipt'), annexure('b', 'Impugned decree')] })
    const onlyImpugned = report([reportItem('b')])
    const withExtra = report([reportItem('a'), reportItem('b')])
    const passed = gateOf(withAnnexures, 'first_appeal', onlyImpugned)
    expect(gateItem(passed, 'annexures')?.status).toBe('pass')
    const warned = gateOf(withAnnexures, 'first_appeal', withExtra)
    expect(gateItem(warned, 'annexures')?.status).toBe('warn')
    expect(gateItem(warned, 'annexures')?.detail).toEqual(['a'])
    // A paper that lists every annexure never warns about the same report.
    const petition = gateOf({ ...withAnnexures, docTypeId: 'petition' }, 'petition', withExtra)
    expect(gateItem(petition, 'annexures')?.status).toBe('pass')
  })

  it('reads the particulars through a parse round trip and drops a damaged field record safely', () => {
    const fee = 'शुल्क ₹ 5,000 🦉'
    const stored = JSON.parse(JSON.stringify(matter({ fieldValues: { court_fee: fee } }))) as Record<string, unknown>
    const read = parseMatterBody(stored)
    expect(read.ok).toBe(true)
    if (read.ok) {
      expect(read.matter.fieldValues).toEqual({ court_fee: fee })
      expect(gateItem(gateOf(read.matter), 'appeal_particulars')?.status).toBe('pass')
    }
    for (const bad of ['x', 7, [], { court_fee: 5 }]) {
      const body = { ...stored, fieldValues: bad } as Record<string, unknown>
      const parsed = parseMatterBody(body)
      expect(parsed.ok, JSON.stringify(bad)).toBe(true)
      if (!parsed.ok) continue
      expect(parsed.matter, JSON.stringify(bad)).not.toHaveProperty('fieldValues')
      expect(Object.getPrototypeOf(parsed.matter)).toBe(Object.prototype)
      expect(gateOf(parsed.matter).blockedBy).toContain('appeal_particulars')
    }
    // A guarded key is skipped on its own: the valid court fee beside it is kept.
    const guarded = parseMatterBody({ ...stored, fieldValues: JSON.parse('{"__proto__":"x","court_fee":"Rs 5,000"}') })
    expect(guarded.ok).toBe(true)
    if (guarded.ok) {
      expect(guarded.matter.fieldValues).toEqual({ court_fee: 'Rs 5,000' })
      expect(Object.getPrototypeOf(guarded.matter)).toBe(Object.prototype)
    }
  })
})

describe('the appeal date fields on the limitation boundary', () => {
  const today = '2026-06-01'
  const first = APPEAL_DEFINITIONS.find((d) => d.id === 'first_appeal')
  if (first === undefined) throw new Error('no first appeal')

  it('treats the limitation day itself and the day before as dates, the day after as after today', () => {
    const view = (decreeDate: string) => dateFieldsView(first.dateFields, { decree_date: decreeDate }, today,
      first.limitationCheck)
    const at = view('2026-06-01')
    expect(at.rows.find((r) => r.key === 'decree_date')?.status).toBe('ok')
    expect(at.missingRequired).toEqual([])
    expect(view('2026-06-02').rows.find((r) => r.key === 'decree_date')?.status).toBe('after_today')
    expect(view('2026-06-02').missingRequired).toEqual([])
    expect(view('2026-05-31').rows.find((r) => r.key === 'decree_date')?.status).toBe('ok')
    expect(view(' 2026-06-01 ').rows.find((r) => r.key === 'decree_date')?.status).toBe('ok')
    expect(at.showLimitationNotice).toBe(true)
  })

  it('names an empty, blank, impossible or non-ISO date as missing and never computes a period', () => {
    const view = (decreeDate: string) => dateFieldsView(first.dateFields, { decree_date: decreeDate }, today,
      first.limitationCheck)
    for (const blank of BLANK_TEXTS) {
      const v = view(blank)
      expect(v.rows.find((r) => r.key === 'decree_date')?.status, JSON.stringify(blank)).toBe('empty')
      expect(v.missingRequired, JSON.stringify(blank)).toEqual(['decree_date'])
    }
    for (const bad of ['2026-02-29', '2025-02-29', '2026-13-01', '2026-00-10', '01-06-2026',
      '2026-06-01T00:00:00.000Z', '२०२६-०६-०१', 'yes 🦉']) {
      const v = view(bad)
      expect(v.rows.find((r) => r.key === 'decree_date')?.status, JSON.stringify(bad)).toBe('not_a_date')
      expect(v.missingRequired, JSON.stringify(bad)).toEqual(['decree_date'])
    }
    const leap = view('2024-02-29')
    expect(leap.rows.find((r) => r.key === 'decree_date')?.status).toBe('ok')
    expect(leap.missingRequired).toEqual([])
    // The optional copy dates stay optional on every boundary.
    const onlyCopy = dateFieldsView(first.dateFields, { decree_date: '2026-06-01', copy_applied_date: '   ' },
      today, first.limitationCheck)
    expect(onlyCopy.missingRequired).toEqual([])
    expect(onlyCopy.rows.find((r) => r.key === 'copy_applied_date')?.status).toBe('empty')
    for (const d of APPEAL_DEFINITIONS) {
      const keys = d.dateFields.map((f) => f.key)
      expect(keys.includes('decree_date') || keys.includes('order_date'), d.id).toBe(true)
      expect(d.limitationCheck, d.id).toBe(true)
    }
  })
})
