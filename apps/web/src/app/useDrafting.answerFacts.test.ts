// The bail paper's answered questions travel as confirmed facts in its requests, not as question and answer lines;
// every other paper's request is byte for byte what it was.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1 } from '@arzi/core/matter'
import type { ModelRequest } from '@arzi/core/api'
import type { MaskMap } from '@arzi/core/masking'
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index'
import { definitionFor } from '@arzi/core/buildDocument'
import { docAnswerLines } from '@arzi/core/docAnswers'
import { withDateFacts } from '@arzi/core/dateFacts'
import { toPromptMatter } from '@arzi/core/sections'
import { buildDocRequest } from './useDrafting'
import { withSectionAnswer } from '../drafting/answerDelta'
import { buildOutgoing } from '../drafting/outgoing'

const AT = '2026-12-13T10:00:00.000Z'
const BAIL = 'criminal_application'

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The FIR records an invented dispute.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docTypeId: BAIL, ...over,
})

const request = (m: MatterBodyV1, docType = BAIL, sectionId = 'application') =>
  buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId, instruction: null, requestId: 'r-1',
    passageText: () => null })

const MAP: MaskMap = { entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }
const json = (req: ReturnType<typeof request>): string => {
  const built = buildOutgoing('model', req as unknown as ModelRequest, MAP)
  if (!built.ok) throw new Error(`refused: ${built.code}`)
  return built.body.json
}

describe('the bail answers as facts in the request', () => {
  it('sends each answer as one confirmed fact and not also as a question and answer line', () => {
    const m = matter({ docAnswers: { custody_period: '14 months', before_arrest: false } })
    const req = request(m)
    expect(req.matter.facts.map((f) => f.id)).toEqual(['f1', 'answer:before_arrest', 'answer:custody_period'])
    expect(req.matter.facts.find((f) => f.id === 'answer:custody_period')?.text)
      .toBe('Custody undergone, as the advocate states: 14 months')
    expect(req.matter.answers).toEqual([])
    expect(json(req)).toContain('Custody undergone, as the advocate states: 14 months')
  })

  it('masks a name inside an answer fact on the way out, like every other fact', () => {
    const m = matter({ docAnswers: { grounds_for_bail: 'Zorvan Quillfeather is the only earner.' } })
    const sent = json(request(m))
    expect(sent).not.toContain('Zorvan Quillfeather')
    expect(sent).toContain('Grounds for bail, as the advocate states: [[PARTY_1]] is the only earner.')
  })

  it('leaves every other paper request byte for byte as it was', () => {
    for (const definition of ALL_DEFINITIONS) {
      if (definition.id === BAIL) continue
      const section = definition.sections.find((one) => one.source === 'model')
      if (section === undefined) continue
      const answers = Object.fromEntries(definition.questions.map((question) =>
        [question.key, question.kind === 'yes_no' ? true : 'Invented answer.']))
      const m = matter({ docTypeId: definition.id, docAnswers: answers })
      const req = request(m, definition.id, section.key)
      const prompt = toPromptMatter(withDateFacts(m, definitionFor(definition.id)))
      const expected = { ...req, matter: { ...prompt, answers: [...prompt.answers,
        ...docAnswerLines(definition, m.docAnswers)] } }
      expect(JSON.stringify(req), definition.id).toBe(JSON.stringify(expected))
    }
  })

  it('marks a bail section stale when an answer it was drafted from changed, and not when nothing moved', () => {
    const sent = matter({ docAnswers: { custody_period: '14 months' } })
    const answer: MatterBodyV1 = { ...sent, sections: { application: { sectionId: 'application', status: 'drafted',
      currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null,
        promptVersion: null, paragraphs: [{ id: 'p1', text: 'The applicant has been in custody for 14 months.',
          factIds: ['answer:custody_period'], basis: null }] }] } } }
    const landed = (current: MatterBodyV1) => withSectionAnswer(current, sent, answer, 'application' as never,
      'an answer moved', BAIL)
    expect(landed(sent)?.sections.application?.status).toBe('drafted')
    expect(landed(matter({ docAnswers: { custody_period: '16 months' } }))?.sections.application?.status).toBe('stale')
    expect(landed(matter({ docAnswers: {} }))?.sections.application?.status).toBe('stale')
  })
})
