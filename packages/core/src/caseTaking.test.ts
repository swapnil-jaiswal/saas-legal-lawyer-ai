// C5a: what can be taken, and the check at the press of Create.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, entryOf, factOf, linkOf, matterOf, orderOf, paperFact, stampOf, versionOf } from './caseFixtures'
import { linkGiven, takeFromRegister, takeRows } from './caseTaking'
import { toPromptMatter } from './sections'

const v = versionOf
const record = caseRecordOf({ entries: [entryOf('ours', v('a')), entryOf('admitted', v('b', { standing: 'admitted', by: { who: 'Mirel Tandakar', where: 'para 4' } })),
  entryOf('says', v('c', { standing: 'other_side_says', by: { who: 'Mirel Tandakar', where: '' } })), entryOf('disputed', v('d', { standing: 'disputed' })),
  entryOf('gone', v('e'), v('e2', { reason: 'withdrawn', after: ['e'] })), entryOf('split', v('s'), v('f', { reason: 'later', after: ['s'], content: factOf('One.') }), v('g', { reason: 'later', after: ['s'], content: factOf('Two.') })),
  entryOf('broken', { odd: 1 }), entryOf('order', v('o', { content: orderOf('The shop shall stay shut.') }))] })
const take = (entryId: string, versionId: string, as: 'fact' | 'date' | 'impugned_order' = 'fact', matter = matterOf(), replaceOrder = false) =>
  takeFromRegister({ matter, record, takes: [{ entryId, versionId, as }], replaceOrder, stamp: stampOf() })

describe('takeRows', () => {
  it('shows every entry and offers a tick only for ours and admitted', () => {
    const rows = Object.fromEntries(takeRows(record, null).map((row) => [row.entryId, [row.way, row.refusal]]))
    expect(rows).toEqual({ ours: ['tick', null], admitted: ['tick', null], says: ['none', 'other_side_says'], disputed: ['none', 'disputed'],
      gone: ['none', 'withdrawn'], split: ['none', 'conflict'], broken: ['none', 'unreadable'], order: ['order', null] })
  })
  // Finding 6: a 'given' link for the same entry and version is already held, never fresh again.
  it('counts a given link for the same entry and version as held', () => {
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [{ ...linkOf('f1', 'ours', v('a')), direction: 'given' }] } })
    expect(takeRows(record, matter).find((row) => row.entryId === 'ours')?.fresh).toBe(false)
  })
  it('puts what is new since the last taking first', () => {
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [linkOf('f1', 'ours', v('a'))] } })
    const rows = takeRows(record, matter)
    expect(rows.find((row) => row.entryId === 'ours')?.fresh).toBe(false)
    expect(rows.findIndex((row) => row.entryId === 'ours')).toBeGreaterThan(rows.findIndex((row) => row.entryId === 'admitted'))
  })
})

describe('takeFromRegister', () => {
  it('confirms what was ticked and nothing else', () => {
    const done = take('ours', 'a')
    expect(done.ok && toPromptMatter(done.matter).facts.map((one) => one.text)).toEqual(['The shop was sealed.'])
  })
  it.each([['says', 'c'], ['disputed', 'd'], ['gone', 'e2'], ['split', 'f'], ['broken', 'x']])('refuses %s', (entryId, versionId) => {
    expect(take(entryId, versionId)).toEqual({ ok: false, reason: 'not_allowed', entryIds: [entryId] })
  })
  it('refuses a tick on words that changed since the list was drawn', () => {
    expect(take('ours', 'older')).toEqual({ ok: false, reason: 'changed', entryIds: ['ours'] })
  })
  it('never replaces an order without the question', () => {
    const matter = matterOf({ impugnedOrder: { text: 'Earlier order.', date: null, authority: '', reference: '' } })
    expect(take('order', 'o', 'impugned_order', matter)).toEqual({ ok: false, reason: 'order_held', entryIds: ['order'] })
    const done = take('order', 'o', 'impugned_order', matter, true)
    expect(done.ok && done.matter.impugnedOrder?.text).toBe('The shop shall stay shut.')
    expect(take('order', 'o', 'fact')).toMatchObject({ ok: false, reason: 'not_allowed' })
  })
  it('links the source item as given', () => {
    const matter = linkGiven(matterOf({ facts: [paperFact('f1', 'The shop was sealed.')] }), { itemKind: 'fact', itemId: 'f1', entryId: 'ours', version: v('a'), at: stampOf().at })
    expect(matter).toMatchObject({ caseRegister: { state: 'in', links: [{ itemId: 'f1', entryId: 'ours', versionId: 'a', direction: 'given' }] } })
  })
})
