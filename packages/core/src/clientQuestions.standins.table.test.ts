import { describe, expect, it } from 'vitest'
import { clientQuestionText, clientQuestions, holdsStandIn } from './clientQuestions'
import type { Question } from './matter'

const ask = (text: string): Question => ({ id: 'q', origin: 'model', sectionId: null, text, factKey: null,
  status: 'open', answer: null, createdAt: '2030-01-01T00:00:00.000Z', answeredAt: null })

const HELD = [
  'PARTY_1', 'PARTY_ 1', 'PARTY _1', 'PARTY_A', 'PARTY1', 'PARTY 3', 'PARTY 3.', 'Did PARTY 3 sign?', 'PARTY_3A', 'PARTY_X', 'PARTY_',
  '[PARTY 3]', '[[PARTY]]', '[[PARTY_1A]]', '[[PARTY_12AB]]', '[[PARTY_ONE]]',
  'party_3', 'Party-3', '[[Party_3]]', 'Party3', 'party3',
  '[[Party 3]]', '[Party 3]',
  'PARTY\u200B_1', 'PA\u200DRTY_3', '[[PARTY\u2060_1]]', 'Party\uFEFF3',
  'PARTY 3 days before the hearing', 'PARTY 3 was served with the notice?', 'PARTY 2 paid the fee?',
  'PARTY 3 को नोटिस मिला?',
]

const ORDINARY = [
  'Party 3 days before', 'party 3 days before', 'third party 3', 'opposite party 2', 'third-party-2 insurer',
  'Party 1 or party 2', 'PARTY_WISE',
  'WHICH PARTY PAID THE FEE?', 'THIRD PARTY INSURANCE', 'PARTY WISE', 'PARTY NAME', 'PARTY LIST',
  'third\u200B party 3',
]

describe('clientQuestions stand-in table', () => {
  const rows = [...HELD.map((text) => ({ text, held: true })), ...ORDINARY.map((text) => ({ text, held: false }))]
  it.each(rows)('$text is a stand-in: $held', ({ text, held }) => {
    expect(holdsStandIn(text)).toBe(held)
    const list = clientQuestions([ask(text)])
    expect(list.map((one) => one.suggested)).toEqual([!held])
    expect(clientQuestionText(list, ['q'], 'Please answer:')).toBe(held ? '' : `Please answer:\n\n1. ${text}`)
  })
})
