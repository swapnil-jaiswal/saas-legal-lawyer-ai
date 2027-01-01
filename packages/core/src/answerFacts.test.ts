// Answer facts for a bail application and a substitution application: an answer the advocate typed stands as a
// confirmed fact, hidden and masked like any other confirmed fact. Invented words only.
import { describe, expect, it } from 'vitest'
import type { Fact, MatterBodyV1, PromptMatter } from './matter'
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

const defOf = (id: string) => {
  const def = definitionFor(id)
  if (def === null) throw new Error(`no definition ${id}`)
  return def
}

const fact = (id: string, text: string): Fact =>
  ({ id, text, source: 'advocate', status: 'confirmed', quote: null, createdAt: '' })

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
    const def = defOf(one.docTypeId)
    const matter = base({ docTypeId: one.docTypeId, draftLanguage: one.draftLanguage,
      docAnswers: { [one.key]: ANSWER } })
    const request = toPromptMatter(withDateFacts(matter, def))
    const map = buildMaskMapFromParties(matter.parties)
    const masked = maskDeep(request, map)
    const got = masked.facts.find((row) => row.id === `answer:${one.key}`)?.text
    const expected = `${one.label}${one.phrase}${ANSWER}${one.end}`
    expect(got).toBe(expected.split(NAME).join('[[PARTY_1]]'))
    const hand = base({ docTypeId: one.docTypeId, draftLanguage: one.draftLanguage,
      facts: [{ id: 'hand', text: expected, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }] })
    const handMasked: PromptMatter = maskDeep(toPromptMatter(hand), map)
    expect(got).toBe(handMasked.facts[0]?.text)
    expect(got).not.toContain(NAME)
  })
})

const TYPES = [
  {
    id: 'criminal_application', textKey: 'custody_period',
    label: 'Total period of custody undergone', labelHi: 'हिरासत में बिताई गई कुल अवधि',
    noRowKey: 'filed_under', noRowLabel: 'Filed under (section, order or rule, and the Act)',
    noRowLabelHi: 'किस धारा, आदेश या नियम और अधिनियम के अंतर्गत दायर',
    yesNoKey: 'before_arrest',
    yesNoLabel: 'Is this an application for bail before arrest (anticipatory bail)?',
    yesNoLabelHi: 'क्या यह गिरफ़्तारी से पहले ज़मानत (अग्रिम ज़मानत) का आवेदन है? (Is this an application for bail before arrest (anticipatory bail)?)',
  },
  {
    id: 'substitution_application', textKey: 'legal_representatives',
    label: 'Legal representatives', labelHi: 'विधिक प्रतिनिधि',
    noRowKey: 'filed_under', noRowLabel: 'Filed under (section, order or rule, and the Act)',
    noRowLabelHi: 'किस धारा, आदेश या नियम और अधिनियम के अंतर्गत दायर',
    yesNoKey: 'setting_aside_abatement', yesNoLabel: 'Setting aside abatement', yesNoLabelHi: 'अभिहिति अपास्त करना',
  },
] as const

describe.each(TYPES)('answer facts for $id', (type) => {
  it('English: an answer with text gives one confirmed fact with its row label', () => {
    const def = defOf(type.id)
    const m = base({ docTypeId: type.id, docAnswers: { [type.textKey]: 'Fourteen months' } })
    const out = withDateFacts(m, def)
    expect(out.facts).toEqual([fact(`answer:${type.textKey}`,
      `${type.label}, as the advocate states: Fourteen months.`)])
  })

  it('Hindi: an answer with text uses the row labelHi and keeps digits as typed', () => {
    const def = defOf(type.id)
    const m = base({ docTypeId: type.id, draftLanguage: 'hi', docAnswers: { [type.textKey]: '14 months' } })
    const out = withDateFacts(m, def)
    expect(out.facts).toEqual([fact(`answer:${type.textKey}`,
      `${type.labelHi}, अधिवक्ता के अनुसार: 14 months।`)])
  })

  it('English: yes and no are the words Yes and No', () => {
    const def = defOf(type.id)
    const yes = withDateFacts(base({ docTypeId: type.id, docAnswers: { [type.yesNoKey]: true } }), def)
    expect(yes.facts).toEqual([fact(`answer:${type.yesNoKey}`, `${type.yesNoLabel}, as the advocate states: Yes.`)])
    const no = withDateFacts(base({ docTypeId: type.id, docAnswers: { [type.yesNoKey]: false } }), def)
    expect(no.facts).toEqual([fact(`answer:${type.yesNoKey}`, `${type.yesNoLabel}, as the advocate states: No.`)])
  })

  it('Hindi: yes and no use the Hindi words the answers table prints', () => {
    const def = defOf(type.id)
    const yes = withDateFacts(base({ docTypeId: type.id, draftLanguage: 'hi',
      docAnswers: { [type.yesNoKey]: true } }), def)
    expect(yes.facts).toEqual([fact(`answer:${type.yesNoKey}`, `${type.yesNoLabelHi}, अधिवक्ता के अनुसार: हाँ।`)])
    const no = withDateFacts(base({ docTypeId: type.id, draftLanguage: 'hi',
      docAnswers: { [type.yesNoKey]: false } }), def)
    expect(no.facts).toEqual([fact(`answer:${type.yesNoKey}`, `${type.yesNoLabelHi}, अधिवक्ता के अनुसार: नहीं।`)])
  })

  it('empty or only spaces gives no fact, removes a stored row with that id, and changes nothing else', () => {
    const def = defOf(type.id)
    const fresh = base({ docTypeId: type.id, docAnswers: { [type.textKey]: '   ' } })
    expect(withDateFacts(fresh, def)).toBe(fresh)
    for (const blank of ['', '   ']) {
      const stored = fact(`answer:${type.textKey}`, `${type.label}, as the advocate states: Old words.`)
      const m = base({ docTypeId: type.id, docAnswers: { [type.textKey]: blank }, facts: [stored] })
      expect(withDateFacts(m, def).facts).toEqual([])
    }
  })

  it('changing the answer changes the one fact and never keeps two rows with one id', () => {
    const def = defOf(type.id)
    const old = fact(`answer:${type.textKey}`, `${type.label}, as the advocate states: Old words.`)
    const m = base({ docTypeId: type.id, docAnswers: { [type.textKey]: 'New words' },
      facts: [old, { ...old }] })
    const out = withDateFacts(m, def)
    expect(out.facts.filter((row) => row.id === `answer:${type.textKey}`))
      .toEqual([fact(`answer:${type.textKey}`, `${type.label}, as the advocate states: New words.`)])
  })

  it('English: a key with no answers-table row uses the question own label', () => {
    const def = defOf(type.id)
    const m = base({ docTypeId: type.id, docAnswers: { [type.noRowKey]: 'Section 7 of an invented Act' } })
    expect(withDateFacts(m, def).facts).toEqual([fact(`answer:${type.noRowKey}`,
      `${type.noRowLabel}, as the advocate states: Section 7 of an invented Act.`)])
  })

  it('Hindi: a key with no answers-table row uses the question Hindi catalogue word', () => {
    const def = defOf(type.id)
    const m = base({ docTypeId: type.id, draftLanguage: 'hi', docAnswers: { [type.noRowKey]: 'धारा 7' } })
    expect(withDateFacts(m, def).facts).toEqual([fact(`answer:${type.noRowKey}`,
      `${type.noRowLabelHi}, अधिवक्ता के अनुसार: धारा 7।`)])
  })

  it('English: an answer already ending in a full stop gets no second one', () => {
    const def = defOf(type.id)
    const m = base({ docTypeId: type.id, docAnswers: { [type.textKey]: 'Work done.' } })
    expect(withDateFacts(m, def).facts[0]?.text).toBe(`${type.label}, as the advocate states: Work done.`)
  })

  it('Hindi: an answer ending in a danda or a full stop gets no second full stop', () => {
    const def = defOf(type.id)
    for (const [answer, suffix] of [['काम पूरा।', ''], ['Work done.', '']] as const) {
      const m = base({ docTypeId: type.id, draftLanguage: 'hi', docAnswers: { [type.textKey]: answer } })
      expect(withDateFacts(m, def).facts[0]?.text)
        .toBe(`${type.labelHi}, अधिवक्ता के अनुसार: ${answer}${suffix}`)
    }
  })

  it('English: an answer is trimmed at the ends only, and a blank provision token is no answer', () => {
    const def = defOf(type.id)
    const m = base({ docTypeId: type.id, docAnswers: { [type.textKey]: '  Two  words  kept  ' } })
    expect(withDateFacts(m, def).facts[0]?.text)
      .toBe(`${type.label}, as the advocate states: Two  words  kept.`)
    const blank = base({ docTypeId: type.id, docAnswers: { [type.noRowKey]: 'Order ___ Rule 3' } })
    expect(withDateFacts(blank, def).facts).toEqual([])
  })

  it('Hindi: an answer is trimmed at the ends only, and a blank provision token is no answer', () => {
    const def = defOf(type.id)
    const m = base({ docTypeId: type.id, draftLanguage: 'hi', docAnswers: { [type.textKey]: '  दो  शब्द  ' } })
    expect(withDateFacts(m, def).facts[0]?.text)
      .toBe(`${type.labelHi}, अधिवक्ता के अनुसार: दो  शब्द।`)
    const blank = base({ docTypeId: type.id, draftLanguage: 'hi', docAnswers: { [type.noRowKey]: 'Order ___ Rule 3' } })
    expect(withDateFacts(blank, def).facts).toEqual([])
  })
})

describe('substitution answer facts that depend on another question', () => {
  it('gives no fact for a question hidden by its showWhen and removes a stored row', () => {
    const def = defOf('substitution_application')
    const m = base({ docTypeId: 'substitution_application',
      docAnswers: { setting_aside_abatement: false, abatement_reason: 'The heirs knew later.' } })
    expect(withDateFacts(m, def).facts.filter((row) => row.id === 'answer:abatement_reason')).toEqual([])
    const stored = fact('answer:abatement_reason', 'Reason for the delay, as the advocate states: Old reason.')
    const withStored = base({ docTypeId: 'substitution_application',
      docAnswers: { setting_aside_abatement: false, abatement_reason: 'The heirs knew later.' }, facts: [stored] })
    expect(withDateFacts(withStored, def).facts.map((row) => row.id)).toEqual(['answer:setting_aside_abatement'])
    const shown = base({ docTypeId: 'substitution_application',
      docAnswers: { setting_aside_abatement: true, abatement_reason: 'The heirs knew later.' } })
    expect(withDateFacts(shown, def).facts.map((row) => row.id))
      .toEqual(['answer:setting_aside_abatement', 'answer:abatement_reason'])
  })
})

describe('old drafts, other papers and the cheque notice keep their facts', () => {
  it('an old bail draft gets no answer fact and the same matter back', () => {
    const def = defOf('criminal_application')
    const m = base({ docTypeId: 'criminal_application', paperLayout: 1,
      docAnswers: { custody_period: 'Fourteen months' } })
    expect(withDateFacts(m, def)).toBe(m)
  })

  it('an old substitution draft gets no answer fact and keeps its date facts as before', () => {
    const def = defOf('substitution_application')
    const noDates = base({ docTypeId: 'substitution_application', paperLayout: 1,
      docAnswers: { legal_representatives: 'Rani Kapoor, widow' } })
    expect(withDateFacts(noDates, def)).toBe(noDates)
    const withDates = base({ docTypeId: 'substitution_application', paperLayout: 1,
      docAnswers: { legal_representatives: 'Rani Kapoor, widow' }, dateValues: { death_date: '2026-03-03' } })
    const out = withDateFacts(withDates, def)
    expect(out.facts).toEqual([fact('date:death_date', 'Date of death: 3 March 2026.')])
  })

  it('a petition with answers gets the same matter back', () => {
    const def = defOf('petition')
    const m = base({ docTypeId: 'petition', paperLayout: 2,
      docAnswers: { filed_under: 'Section 7 of an invented Act' } })
    expect(withDateFacts(m, def)).toBe(m)
  })

  it('the cheque notice answer facts are byte for byte as before in English', () => {
    const def = defOf('notice_ni_138')
    const m = base({ docTypeId: 'notice_ni_138',
      docAnswers: { cheque_particulars: 'Invented particulars', cheque_amount: '1,25,000',
        demand_amount: '1,30,000' } })
    expect(withDateFacts(m, def).facts).toEqual([
      fact('answer:cheque_particulars', 'The particulars of the cheque: Invented particulars.'),
      fact('answer:cheque_amount', 'The amount of the cheque: 1,25,000.'),
      fact('answer:demand_amount', 'The amount demanded in the notice: 1,30,000.'),
    ])
  })

  it('the cheque notice answer facts are byte for byte as before in Hindi', () => {
    const def = defOf('notice_ni_138')
    const m = base({ docTypeId: 'notice_ni_138', draftLanguage: 'hi',
      docAnswers: { cheque_particulars: 'Invented particulars', cheque_amount: '1,25,000',
        demand_amount: '1,30,000' } })
    expect(withDateFacts(m, def).facts).toEqual([
      fact('answer:cheque_particulars', 'चेक का विवरण (The particulars of the cheque): Invented particulars।'),
      fact('answer:cheque_amount', 'चेक की राशि: 1,25,000।'),
      fact('answer:demand_amount', 'नोटिस में माँगी गई राशि: 1,30,000।'),
    ])
  })

  it('the cheque notice with nothing to add gives the same matter back', () => {
    const def = defOf('notice_ni_138')
    const m = base({ docTypeId: 'notice_ni_138', docAnswers: {} })
    expect(withDateFacts(m, def)).toBe(m)
  })
})
