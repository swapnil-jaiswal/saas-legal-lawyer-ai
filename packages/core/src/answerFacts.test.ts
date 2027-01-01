// Answer facts for a bail application and a substitution application: an answer the advocate typed stands as a
// confirmed fact, hidden and masked like any other confirmed fact. Invented words only.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1, PromptMatter } from './matter'
import { definitionFor } from './buildDocument'
import { withDateFacts } from './dateFacts'
import { buildMaskMapFromParties, maskDeep } from './masking'
import { toPromptMatter } from './sections'

const AT = '2026-12-13T10:00:00.000Z'
const NAME = 'Zorvan Quillfeather'
const ANSWER = `${NAME} was at the market when the arrest was made`

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: NAME, aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId: 'criminal_application', paperLayout: 2, ...over,
})

const NAME_CASES = [
  { docTypeId: 'criminal_application', key: 'grounds_for_bail', draftLanguage: 'en',
    label: 'Why should bail be granted?', phrase: ', as the advocate states: ', end: '.' },
  { docTypeId: 'substitution_application', key: 'legal_representatives', draftLanguage: 'en',
    label: 'Legal representatives', phrase: ', as the advocate states: ', end: '.' },
  { docTypeId: 'criminal_application', key: 'grounds_for_bail', draftLanguage: 'hi',
    label: 'ज़मानत क्यों दी जानी चाहिए? (Why should bail be granted?)', phrase: ', अधिवक्ता के अनुसार: ', end: '।' },
  { docTypeId: 'substitution_application', key: 'legal_representatives', draftLanguage: 'hi',
    label: 'विधिक प्रतिनिधि', phrase: ', अधिवक्ता के अनुसार: ', end: '।' },
] as const

describe.each(NAME_CASES)('answer fact name hiding for $docTypeId ($draftLanguage)', (one) => {
  it('hides a party name typed in the answer exactly as a hand-made confirmed fact hides it', () => {
    const def = definitionFor(one.docTypeId)
    if (def === null) throw new Error(`no definition ${one.docTypeId}`)
    const matter = base({ docTypeId: one.docTypeId, draftLanguage: one.draftLanguage,
      docAnswers: { [one.key]: ANSWER } })
    const request = toPromptMatter(withDateFacts(matter, def))
    const map = buildMaskMapFromParties(matter.parties)
    const masked = maskDeep(request, map)
    const got = masked.facts.find((fact) => fact.id === `answer:${one.key}`)?.text
    const expected = `${one.label}${one.phrase}${ANSWER}${one.end}`
    expect(got).toBe(expected.split(NAME).join('[[PARTY_1]]'))
    const hand = base({ docTypeId: one.docTypeId, draftLanguage: one.draftLanguage,
      facts: [{ id: 'hand', text: expected, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }] })
    const handMasked: PromptMatter = maskDeep(toPromptMatter(hand), map)
    expect(got).toBe(handMasked.facts[0]?.text)
    expect(got).not.toContain(NAME)
  })
})
