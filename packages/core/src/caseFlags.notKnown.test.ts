// C6a: a paper's impugned order does not say whether it is final or in force, so the flag shows neither.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, entryOf, linkOf, matterOf, orderOf, versionOf } from './caseFixtures'
import { flagsOf } from './caseFlags'

const orderV1 = versionOf('ov1', { content: orderOf('The shop shall stay shut.') })
const paperOrder = (text = 'The shop shall stay shut.') => matterOf({
  impugnedOrder: { text, date: '2031-01-05', authority: 'Invented Tribunal', reference: 'R-1' },
  caseRegister: { version: 1, state: 'in', links: [linkOf('order', 'oe', orderV1)] } })
const orderRecord = (versions: ReturnType<typeof versionOf>[] = []) => caseRecordOf({ entries: [entryOf('oe', orderV1, ...versions)] })

describe('flagsOf: the paper’s impugned order holds neither finality nor state', () => {
  it('shows not_known for both when the paper’s own order words changed', () => {
    const flag = flagsOf(paperOrder('Edited order.'), orderRecord(), false)[0]!
    expect(flag).toMatchObject({ reason: 'own_words', paperWords: { kind: 'order', text: 'Edited order.',
      finality: 'not_known', state: 'not_known' } })
  })
  it('shows not_known for both when the register varied the order', () => {
    const varied = orderRecord([versionOf('ov2', { content: orderOf('New order.'), reason: 'varied_by_order', after: ['ov1'] })])
    const flag = flagsOf(paperOrder(), varied, false)[0]!
    expect(flag).toMatchObject({ reason: 'varied_by_order', paperWords: { kind: 'order', text: 'The shop shall stay shut.',
      finality: 'not_known', state: 'not_known' } })
  })
  it('is quiet when the taken order differs only in finality and state', () => {
    expect(flagsOf(paperOrder(), orderRecord(), false)).toEqual([])
  })
})
