// The word 'failed' must cross the boundary of the Durable Object: without it a failed reading keeps its unit.
import { expect, it } from 'vitest'
import { createDocLedger } from './ledgerDo'

it('the document ledger client passes the failed mark on, and leaves it out of a success', async () => {
  const sent: string[] = []
  const stub = { fetch: async (_url: string, init: { body: string }) => { sent.push(init.body); return new Response('{"result":null}') } }
  const ns = { idFromName: () => 'x', get: () => stub } as never
  const ledger = createDocLedger(ns)
  const reservation = { id: 'r', account: 'a', month: '2026-12', docId: 'd' } as never
  await ledger.settleDoc(reservation, 5, 'failed')
  await ledger.settleDoc(reservation, 5)
  expect(JSON.parse(sent[0] ?? '{}').failed).toBe('failed')
  expect('failed' in JSON.parse(sent[1] ?? '{}')).toBe(false)
})
