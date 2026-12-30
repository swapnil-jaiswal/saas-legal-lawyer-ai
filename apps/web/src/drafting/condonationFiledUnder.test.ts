// The provision typed in the Filed under answer of a condonation application names a statute, never a party: it is
// sent in clear and offers no word for the party register. Invented words only.
import { describe, expect, it } from 'vitest'
import { definitionFor } from '@arzi/core/buildDocument'
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking'
import { docAnswerFreeTexts } from '@arzi/core/docAnswers'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { outgoingNamesNotInRegister, withOutgoingHidden, withRequestHidden } from './docAnswerNames'

const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }]
const ANSWER = 'Invented section 5 of the Invented Limitation Act'
const matterOf = (answers: Record<string, string>, interview: { key: string; answer: string }[] = []): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: interview.map((entry) => ({ ...entry, notApplicable: false, answeredAt: '2026-12-21T10:00:00.000Z' })) as MatterBodyV1['interview'],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docAnswers: answers,
})

describe('the Filed under answer of a condonation application', () => {
  it('is not scanned as a person name, masked or offered for the register', () => {
    const definition = definitionFor('condonation_application')
    if (definition === null) throw new Error('missing condonation definition')
    const answers = { filed_under: ANSWER }
    expect(docAnswerFreeTexts(definition, answers)).toEqual([])
    expect(outgoingNamesNotInRegister(definition, matterOf(answers), ['Zorvan Quillfeather'])).toEqual([])
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), definition, matterOf(answers))
    expect((maskDeep({ text: ANSWER }, map) as { text: string }).text).toBe(ANSWER)
  })

  it('is sent in clear in the built request, with no entry added for the statute', () => {
    const definition = definitionFor('condonation_application')
    if (definition === null) throw new Error('missing condonation definition')
    const request = {
      task: 'section', docType: 'condonation_application', docAnswers: { filed_under: ANSWER },
      questions: [{ question: 'Filed under (section, order or rule, and the Act)', answer: ANSWER }],
    }
    const map = withRequestHidden(buildMaskMapFromParties(PARTIES), definition, matterOf({ filed_under: ANSWER }), request)
    expect((maskDeep({ text: ANSWER }, map) as { text: string }).text).toBe(ANSWER)
    expect(map.entries.some((entry) => entry.original.includes('Limitation'))).toBe(false)
  })

  it('keeps an older draft filed under answer in the interview out of the name offer and mask', () => {
    const definition = definitionFor('condonation_application')
    if (definition === null) throw new Error('missing condonation definition')
    const matter = matterOf({}, [{ key: 'filed_under', answer: ANSWER }])
    expect(outgoingNamesNotInRegister(definition, matter, ['Zorvan Quillfeather'])).toEqual([])
    const request = { task: 'section', docType: 'condonation_application',
      matter: { interview: [{ key: 'filed_under', answer: ANSWER }] } }
    const map = withRequestHidden(buildMaskMapFromParties(PARTIES), definition, matter, request)
    expect((maskDeep({ text: ANSWER }, map) as { text: string }).text).toBe(ANSWER)
  })
})
