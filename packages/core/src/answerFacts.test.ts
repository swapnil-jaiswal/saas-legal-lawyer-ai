// The answers the advocate gave to the bail paper's questions are statements they made, so each one stands as a
// confirmed fact of its own for one request and one check, exactly as a typed date does. Nothing is stored.
import { describe, expect, it } from 'vitest'
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1 } from './matter'
import { ALL_DEFINITIONS } from './doctypes'
import { definitionFor } from './buildDocument'
import { enforceGrounding } from './grounding'
import { maskDeep } from './masking'
import type { MaskMap } from './masking'
import { appendRevision } from './sections'
import { withDateFacts } from './dateFacts'
import { translate } from './i18n'

const AT = '2026-12-13T10:00:00.000Z'

const bail = (): DocTypeDefinition => {
  const definition = definitionFor('criminal_application')
  if (definition === null) throw new Error('the bail application is missing')
  return definition
}

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The FIR records an invented dispute.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docTypeId: 'criminal_application', ...over,
})

const ctx = (facts: ReadonlyMap<string, string>, requiresFacts = true) => ({ sectionId: 'application', requiresFacts,
  facts, knownTokens: new Set<string>(), existingIds: new Set<string>(), now: AT, newId: () => 'id' })

describe('withDateFacts: the answered questions of a paper that asks for them as facts', () => {
  it('adds one confirmed fact per answer, in question order, with a stable id and the answer word for word', () => {
    const m = matter({ docAnswers: { trial_stage: 'Chargesheet filed', before_arrest: false,
      custody_period: '14 months', warrant_issued: '  ' } })
    const out = withDateFacts(m, bail())
    expect(out.facts.map((f) => f.id)).toEqual(['f1', 'answer:before_arrest', 'answer:custody_period',
      'answer:trial_stage'])
    expect(out.facts.find((f) => f.id === 'answer:custody_period')).toMatchObject({
      text: 'Custody undergone, as the advocate states: 14 months', source: 'advocate', status: 'confirmed' })
    expect(out.facts.find((f) => f.id === 'answer:before_arrest')?.text)
      .toBe('Bail before arrest, as the advocate states: No')
    // The matter itself never changes and stores no such fact.
    expect(m.facts).toHaveLength(1)
  })

  it('gives no fact for an empty or missing answer and adds none for a paper that does not ask for them', () => {
    const empty = matter({ docAnswers: { custody_period: '   ', trial_stage: undefined as never } })
    expect(withDateFacts(empty, bail())).toBe(empty)
    const notice = definitionFor('notice_ni_138')
    if (notice === null) throw new Error('the shipped notice is missing')
    const answered = matter({ docTypeId: 'notice_ni_138', docAnswers: { cheque_no: '1234' } })
    expect(withDateFacts(answered, notice)).toBe(answered)
  })

  it('changes no request of any paper but the bail paper', () => {
    const asking = ALL_DEFINITIONS.filter((definition) => definition.id !== 'criminal_application')
      .flatMap((definition) => definition.questions.filter((question) => question.kind !== 'yes_no'))
    expect(asking.length).toBeGreaterThan(0)
    for (const definition of ALL_DEFINITIONS) {
      if (definition.id === 'criminal_application') continue
      const answers = Object.fromEntries(definition.questions.map((question) =>
        [question.key, question.kind === 'yes_no' ? true : 'Invented answer.']))
      const m = matter({ docTypeId: definition.id, docAnswers: answers })
      const out = withDateFacts(m, definition)
      expect(out.facts.some((fact) => fact.id.startsWith('answer:')), definition.id).toBe(false)
    }
  })

  it('stands behind a paragraph that names the answer fact, for dates and amounts too', () => {
    const withFacts = withDateFacts(matter({ docAnswers: {
      arrest_date: '5 May 2031', custody_period: 'Custody since 5 May 2031; sum involved Rs 2,00,000' } }), bail())
    const facts = new Map(withFacts.facts.filter((f) => f.status === 'confirmed')
      .map((f) => [f.id, f.text] as [string, string]))
    const result = enforceGrounding({ paragraphs: [
      { id: 'p1', text: 'The applicant has been in custody since 5 May 2031 and the sum is Rs 2,00,000.',
        factIds: ['answer:custody_period'] },
      { id: 'p2', text: 'The applicant has been in custody since 9 June 2031.', factIds: ['answer:custody_period'] },
    ], questions: [] }, ctx(facts))
    expect(result.paragraphs.map((p) => p.text))
      .toEqual(['The applicant has been in custody since 5 May 2031 and the sum is Rs 2,00,000.'])
    expect(result.dropped).toEqual([{ paragraphId: 'p2', reason: 'unsupported_date' }])
  })

  it('is masked like any other fact, so a name in an answer never leaves the browser', () => {
    const out = withDateFacts(matter({ docAnswers: { grounds_for_bail: 'Zorvan Quillfeather is the only earner.' } }),
      bail())
    const map: MaskMap = { entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }
    const masked = maskDeep(out.facts.map((f) => f.text), map)
    expect(masked).toContain('Grounds for bail, as the advocate states: [[PARTY_1]] is the only earner.')
    expect(masked.join(' ')).not.toContain('Zorvan Quillfeather')
  })

  it('writes an answer fact in Hindi for a Hindi draft, with the Hindi frame and the Hindi short name', () => {
    const m = matter({ draftLanguage: 'hi', docAnswers: { custody_period: '14 months',
      grounds_for_bail: 'आवेदक निर्दोष है।' } })
    const out = withDateFacts(m, bail())
    expect(out.facts.find((f) => f.id === 'answer:custody_period')?.text)
      .toBe('हिरासत में बिताई गई कुल अवधि, अधिवक्ता के कथनानुसार: 14 months')
    expect(out.facts.find((f) => f.id === 'answer:grounds_for_bail')?.text)
      .toBe('ज़मानत के आधार, अधिवक्ता के कथनानुसार: आवेदक निर्दोष है।')
    const named = withDateFacts(matter({ draftLanguage: 'hi',
      docAnswers: { filed_under: 'धारा 483', witnesses_examined: '3' } }), bail())
    expect(named.facts.find((f) => f.id === 'answer:filed_under')?.text)
      .toBe('किसके अंतर्गत दायर, अधिवक्ता के कथनानुसार: धारा 483')
    expect(named.facts.find((f) => f.id === 'answer:witnesses_examined')?.text)
      .toBe('अभियोजन के परीक्षित गवाह, अधिवक्ता के कथनानुसार: 3')
  })

  it('writes a yes or no answer in Hindi words in a Hindi draft', () => {
    for (const [answer, word] of [[false, 'नहीं'], [true, 'हाँ']] as const) {
      const out = withDateFacts(matter({ draftLanguage: 'hi', docAnswers: { before_arrest: answer } }), bail())
      expect(out.facts.find((f) => f.id === 'answer:before_arrest')?.text)
        .toBe(`गिरफ़्तारी से पहले ज़मानत, अधिवक्ता के कथनानुसार: ${word}`)
    }
  })

  it('has a Hindi short name for every bail question', () => {
    for (const question of bail().questions) {
      const key = `doctype.question_short.criminal_application.${question.key}`
      expect(translate('en', key), key).toBe(question.short ?? question.label)
      expect(translate('hi', key), key).toMatch(/[\u0900-\u097F]/)
    }
  })

  it('keeps a paragraph that cites the answer fact through a new revision', () => {
    const paragraph = { id: 'p1', text: 'The applicant has been in custody for 14 months.',
      factIds: ['answer:custody_period'], basis: null }
    const next = appendRevision(matter(), 'application', [paragraph],
      { instruction: null, model: null, promptVersion: null, at: AT })
    expect(next.sections.application?.revisions.at(-1)?.paragraphs[0]?.factIds).toEqual(['answer:custody_period'])
  })
})
