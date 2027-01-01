// The provision typed in the Filed under answer of a condonation application names a statute, never a party: it is
// sent in clear and offers no word for the party register. Invented words only.
import { describe, expect, it } from 'vitest'
import { definitionFor } from '@arzi/core/buildDocument'
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking'
import { docAnswerFreeTexts } from '@arzi/core/docAnswers'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { outgoingNamesNotInRegister, withOutgoingHidden } from './docAnswerNames'

const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }]
const ANSWER = 'Invented section 5 of the Invented Limitation Act'
const matterOf = (answers: Record<string, string>): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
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
})
