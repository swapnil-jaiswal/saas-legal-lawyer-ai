import { describe, expect, it } from 'vitest'
import { clientQuestions, clientQuestionText } from './clientQuestions'
import type { Question } from './matter'

const ask = (id: string, text: string, over: Partial<Question> = {}): Question => ({ id, origin: 'model', sectionId: null, text, factKey: null,
  status: 'open', answer: null, createdAt: '2030-01-01T00:00:00.000Z', answeredAt: null, ...over })

describe('clientQuestions', () => {
  it('lists the open questions in the order asked, each wording once', () => {
    const list = clientQuestions([ask('a', 'When was the shop sealed?'), ask('b', 'Who served the notice?', { status: 'answered' }),
      ask('c', 'when was  the shop sealed'), ask('d', 'Was a receipt given?'), ask('e', 'Old one?', { status: 'dismissed' })])
    expect(list).toEqual([{ id: 'a', text: 'When was the shop sealed?', suggested: true }, { id: 'd', text: 'Was a receipt given?', suggested: true }])
  })
  it('keeps two questions apart that differ in one word or one Hindi sign', () => {
    expect(clientQuestions([ask('a', 'Was this order served?'), ask('b', 'Was that order served?')])).toHaveLength(2)
    expect(clientQuestions([ask('a', 'आदेश कब मिला?'), ask('b', 'आदेश कब मिले?')])).toHaveLength(2)
  })
  it('suggests only questions of fact: one about a citation, a contradiction or a left-out paragraph is for the advocate', () => {
    const list = clientQuestions([ask('a', 'A?'), ask('b', 'B?', { origin: 'extraction' }), ask('c', 'C?', { origin: 'citation' }),
      ask('d', 'D?', { origin: 'contradiction' }), ask('e', 'E?', { origin: 'grounding', leftOutReason: 'no_fact' }), ask('f', 'F?', { leftOutReason: 'unknown_token' })])
    expect(list.map((one) => one.suggested)).toEqual([true, true, false, false, false, false])
  })
  it('suggests a question when any place that asked it asked about a fact', () => {
    expect(clientQuestions([ask('a', 'A?', { origin: 'grounding', leftOutReason: 'no_fact' }), ask('b', 'a')])).toEqual([{ id: 'a', text: 'A?', suggested: true }])
  })
  it('puts a question of several lines on one line and drops one without words', () => {
    expect(clientQuestions([ask('a', ' When was\n the shop\tsealed? '), ask('b', ' \u200b ')]).map((one) => one.text)).toEqual(['When was the shop sealed?'])
  })
  it('keeps short bracketed capitals as fact questions, and flags only the PARTY token and its damaged forms', () => {
    const facts = ['Was the [FIR] registered before the notice?', 'Did [IO] record the statement?', 'Did [A] sign the receipt?', 'Did [CBI] take the file?']
    expect(clientQuestions(facts.map((text, i) => ask(`f${i}`, text))).map((one) => one.suggested)).toEqual([true, true, true, true])
    const named = ['When did [[PARTY_9]] get the notice?', 'When did [PARTY_2] get the notice?', 'When did [[PARTY_3 get the notice?', 'When did PARTY_4 get the notice?']
    expect(clientQuestions(named.map((text, i) => ask(`n${i}`, text))).map((one) => one.suggested)).toEqual([false, false, false, false])
    expect(clientQuestionText(clientQuestions([ask('b', 'Was a receipt given?'), ...facts.map((text, i) => ask(`f${i}`, text))]), ['b', 'f0', 'f1'], 'Please answer:').length).toBeGreaterThan(0)
    const ok = clientQuestions([ask('f0', 'Was the [FIR] registered before the notice?'), ask('b', 'Was a receipt given?')])
    expect(clientQuestionText(ok, ['f0', 'b'], 'Please answer:')).toBe('Please answer:\n\n1. Was the [FIR] registered before the notice?\n2. Was a receipt given?')
  })
  it('flags a damaged PARTY stand-in without a number, and leaves PARTY_ inside a longer word ordinary', () => {
    const damaged = ['Did [[PARTY_]] sign?', 'Did [[PARTY_X]] sign?']
    expect(clientQuestions(damaged.map((text, i) => ask(`d${i}`, text))).map((one) => one.suggested)).toEqual([false, false])
    const ordinary = ['Is THIRDPARTY_2 a party?', 'Has the THIRDPARTY_2 record been sealed?']
    expect(clientQuestions(ordinary.map((text, i) => ask(`o${i}`, text))).map((one) => one.suggested)).toEqual([true, true])
  })
  it('treats only PARTY stand-ins as a missing name, and keeps a bare PARTY_3 out of the message', () => {
    const list = clientQuestions([
      ask('a', 'Was the [A] signed?'),
      ask('b', 'Was the [FIR] registered before the notice?'),
      ask('c', 'Did PARTY_3 sign?'),
    ])
    expect(list.map((one) => one.suggested)).toEqual([true, true, false])
    expect(clientQuestionText(list, ['a', 'b', 'c'], 'Please answer:'))
      .toBe('Please answer:\n\n1. Was the [A] signed?\n2. Was the [FIR] registered before the notice?')
  })
  it('stops a numbered stand-in in any spelling and leaves party words ordinary', () => {
    const ordinary = ['Is PARTY_WISE a party?', 'Is party wise a party?', 'Is partywise a party?']
    for (const text of ordinary) {
      const list = clientQuestions([ask('o', text)])
      expect(list.map((one) => one.suggested)).toEqual([true])
      expect(clientQuestionText(list, ['o'], 'Please answer:')).toBe(`Please answer:\n\n1. ${text}`)
    }
    const standIns = ['Did PARTY_3 sign?', 'Did Party_3 sign?', 'Did PARTY 3 sign?', 'Did [[PARTY 3]] sign?',
      'Did party-3 sign?', 'Did [[Party_3]] sign?']
    for (const text of standIns) {
      const list = clientQuestions([ask('s', text)])
      expect(list.map((one) => one.suggested)).toEqual([false])
      expect(clientQuestionText(list, ['s'], 'Please answer:')).toBe('')
    }
  })
  it('holds back a bare PARTY_ and a bracketed PARTY_A', () => {
    const list = clientQuestions([ask('a', 'Put the PARTY_ code in the form.'), ask('b', 'Was [PARTY_A] signed?')])
    expect(list.map((one) => one.suggested)).toEqual([false, false])
    expect(clientQuestionText(list, ['a', 'b'], 'Please answer:')).toBe('')
  })
  it('holds back a stand-in that opens a question before a small word, in English and Hindi', () => {
    const held = ['PARTY 3 was served with the notice?', 'PARTY 2 paid the fee?', 'PARTY 3 को नोटिस मिला?']
    for (const text of held) {
      const list = clientQuestions([ask('h', text)])
      expect(list.map((one) => one.suggested)).toEqual([false])
      expect(clientQuestionText(list, ['h'], 'Please answer:')).toBe('')
    }
  })
  it('treats ordinary words about a party as ordinary and still stops the stand-in spellings', () => {
    const ordinary = ['Has party 3 filed its reply?', 'party 3 days before', 'Party 3 days before']
    for (const text of ordinary) {
      const list = clientQuestions([ask('o', text)])
      expect(list.map((one) => one.suggested)).toEqual([true])
      expect(clientQuestionText(list, ['o'], 'Please answer:')).toBe(`Please answer:\n\n1. ${text}`)
    }
    const standIns = ['Did [[PARTY_1A]] sign?', 'Did [[PARTY 3]] sign?', 'Did [[Party_3]] sign?', 'Did PARTY_3 sign?']
    for (const text of standIns) {
      const list = clientQuestions([ask('s', text)])
      expect(list.map((one) => one.suggested)).toEqual([false])
      expect(clientQuestionText(list, ['s'], 'Please answer:')).toBe('')
    }
    const wise = 'Is PARTY_WISE a party?'
    const list = clientQuestions([ask('w', wise)])
    expect(list.map((one) => one.suggested)).toEqual([true])
    expect(clientQuestionText(list, ['w'], 'Please answer:')).toBe(`Please answer:\n\n1. ${wise}`)
  })
  it('stops glued stand-ins and a bracketed letter-digit form, and leaves a spaced mixed-case party ordinary', () => {
    const standIns = ['Did Party3 sign?', 'Did PARTY3 sign?', 'Did party3 sign?', 'Did [[PARTY_A1]] sign?']
    for (const text of standIns) {
      const list = clientQuestions([ask('s', text)])
      expect(list.map((one) => one.suggested)).toEqual([false])
      expect(clientQuestionText(list, ['s'], 'Please answer:')).toBe('')
    }
    const ordinary = 'Did Party 3 sign?'
    const list = clientQuestions([ask('o', ordinary)])
    expect(list.map((one) => one.suggested)).toEqual([true])
    expect(clientQuestionText(list, ['o'], 'Please answer:')).toBe(`Please answer:\n\n1. ${ordinary}`)
  })
  it('never ticks or offers a repeated question that holds a stand-in', () => {
    const list = clientQuestions([ask('a', 'Did PARTY_1 sign the deed?'), ask('b', 'Did PARTY_1 sign the deed?')])
    expect(list).toEqual([{ id: 'a', text: 'Did PARTY_1 sign the deed?', suggested: false }])
    expect(clientQuestionText(list, ['a', 'b'], 'Please answer:')).toBe('')
    const varied = clientQuestions([ask('a', 'Did PARTY_A sign the deed?'), ask('b', 'did party_a sign the deed?')])
    expect(varied).toEqual([{ id: 'a', text: 'Did PARTY_A sign the deed?', suggested: false }])
    expect(clientQuestionText(varied, ['a', 'b'], 'Please answer:')).toBe('')
  })
  it('does not offer an open question whose same wording is answered in the draft', () => {
    expect(clientQuestions([
      ask('a', 'When was the shop sealed?', { status: 'answered', answer: 'On 5 May.' }),
      ask('b', 'when was  the shop sealed'),
      ask('c', 'Was a receipt given?'),
    ])).toEqual([{ id: 'c', text: 'Was a receipt given?', suggested: true }]);
    // Another wording keeps its own place, answered or not.
    expect(clientQuestions([ask('a', 'Was this order served?', { status: 'answered' }), ask('b', 'Was that order served?')]))
      .toHaveLength(1);
  })
  it('never throws on a damaged list', () => {
    expect(clientQuestions([null, { id: 'x' }, ask('a', 'A?')] as unknown as Question[]).map((one) => one.id)).toEqual(['a'])
    expect(clientQuestions(undefined as unknown as Question[])).toEqual([])
  })
})

describe('clientQuestionText', () => {
  const list = [{ id: 'a', text: 'A?', suggested: true }, { id: 'b', text: 'B?', suggested: false }, { id: 'c', text: 'C?', suggested: true }]
  it('numbers the chosen questions from 1 in the order of the list', () => {
    expect(clientQuestionText(list, ['c', 'a', 'gone'], ' Please answer these: ')).toBe('Please answer these:\n\n1. A?\n2. C?')
  })
  it('leaves the opening out when it is blank, and holds nothing when none is chosen', () => {
    expect(clientQuestionText(list, ['b'], '  ')).toBe('1. B?')
    expect(clientQuestionText(list, [], 'Please answer these:')).toBe('')
  })
  it('leaves out a question that still holds a stand-in for a name', () => {
    const held = [{ id: 'a', text: 'When did [[PARTY_9]] get the notice?', suggested: false }, { id: 'b', text: 'B?', suggested: true }]
    expect(clientQuestionText(held, ['a', 'b'], 'Please answer:')).toBe('Please answer:\n\n1. B?')
    expect(clientQuestionText(held, ['a'], 'Please answer:')).toBe('')
  })
})

describe('clientQuestions: a RESPONDENT mark for a hidden name', () => {
  it('holds a RESPONDENT mark in the shapes the app reads, and leaves ordinary respondent words for the client', () => {
    const marks = ['[[RESPONDENT_2]]', '[RESPONDENT_2]', 'RESPONDENT_2', '[[RESPONDENT 2]]', '[[Respondent_2]]']
    for (const mark of marks) {
      const list = clientQuestions([ask('q', `Did ${mark} get the notice?`)])
      expect(list, mark).toEqual([{ id: 'q', text: `Did ${mark} get the notice?`, suggested: false }])
      expect(clientQuestionText(list, ['q'], 'Please answer:'), mark).toBe('')
    }
    for (const ordinary of ['Was the respondent 2 days late?', 'Is respondent 2 served?', '[Respondent 3]']) {
      const list = clientQuestions([ask('q', ordinary)])
      expect(list, ordinary).toEqual([{ id: 'q', text: ordinary, suggested: true }])
      expect(clientQuestionText(list, ['q'], 'Please answer:'), ordinary).toBe(`Please answer:\n\n1. ${ordinary}`)
    }
  })
  it('holds every RESPONDENT mark shape markText reads: spaces, Devanagari and fullwidth digits, fullwidth underscore, braille blank and CGJ', () => {
    const marks = ['[[RESPONDENT 2 ]]', '[[ RESPONDENT 2]]', '[[RESPONDENT २]]', '[[RESPONDENT２]]',
      '[[RESPONDENT＿1]]', 'RESPONDENT＿1', '[[RESPONDENT\u2800_1]]', '[[RESPONDENT\u034F_1]]']
    for (const mark of marks) {
      const list = clientQuestions([ask('q', `Did ${mark} get the notice?`)])
      expect(list, mark).toEqual([{ id: 'q', text: `Did ${mark} get the notice?`, suggested: false }])
      expect(clientQuestionText(list, ['q'], 'Please answer:'), mark).toBe('')
    }
    const hindi = 'क्या [[RESPONDENT २]] को नोटिस मिला?'
    const list = clientQuestions([ask('h', hindi)])
    expect(list).toEqual([{ id: 'h', text: hindi, suggested: false }])
    expect(clientQuestionText(list, ['h'], 'कृपया उत्तर दें:')).toBe('')
  })
  it('holds a bare RESPONDENT mark whose word is split by an invisible sign, in English and Hindi', () => {
    const marks = ['RES\u2800PONDENT_1', 'RES\u034FPONDENT_1', 'RES\u200bPONDENT_1', 'RES\u200dPONDENT_1',
      '[[RES\u200bPONDENT_1]]', '[RES\u200bPONDENT_1]']
    for (const mark of marks) {
      const english = `Did ${mark} get the notice?`
      const list = clientQuestions([ask('q', english)])
      expect(list, mark).toEqual([{ id: 'q', text: english, suggested: false }])
      expect(clientQuestionText(list, ['q'], 'Please answer:'), mark).toBe('')
    }
    const hindi = 'क्या RES\u2800PONDENT_1 को नोटिस मिला?'
    const list = clientQuestions([ask('h', hindi)])
    expect(list).toEqual([{ id: 'h', text: hindi, suggested: false }])
    expect(clientQuestionText(list, ['h'], 'कृपया उत्तर दें:')).toBe('')
  })
  it('leaves ordinary respondent words and identifiers for the client when they are not a mark', () => {
    const ordinary = ['Fill the RESPONDENT_NAME field?', 'RESPONDENT_', 'RESPONDENT_A', '[Respondent_A]',
      'RESPONDENT_ABC', 'respondent_abc', '[[RESPONDENT2A]]', 'MY_RESPONDENT_1', 'क्या RESPONDENT_NAME भरा है?']
    for (const text of ordinary) {
      const list = clientQuestions([ask('o', text)])
      expect(list, text).toEqual([{ id: 'o', text, suggested: true }])
      expect(clientQuestionText(list, ['o'], 'Please answer:'), text).toBe(`Please answer:\n\n1. ${text}`)
    }
  })
})
