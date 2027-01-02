// K3b part 2b: batch service calls of the comparison against a pretend service (invented host, invented key).
import { describe, expect, it } from 'vitest'
import {
  chooseRecovered,
  customIdFor,
  fetchResults,
  getBatch,
  listBatches,
  postBatch,
  sameHost,
  type FetchLike,
} from './batch'

const HOST = 'provider.example.test'
const KEY = 'compare-test-key-0001'
const URL_ENDED = `https://${HOST}/v1/messages/batches/batch-1`

function scripted(answers: Array<{ status?: number; body?: unknown; text?: string }>) {
  const calls: { url: string; init: Record<string, unknown> | undefined }[] = []
  const f: FetchLike = async (url, init) => {
    calls.push({ url, init: init as Record<string, unknown> | undefined })
    const answer = answers.length > 1 ? answers.shift()! : answers[0]!
    const text = answer.text ?? JSON.stringify(answer.body ?? {})
    return {
      ok: (answer.status ?? 200) < 400,
      status: answer.status ?? 200,
      headers: { get: () => null },
      text: async () => text,
    }
  }
  return { f, calls }
}

describe('custom id', () => {
  it('row 13: a long id or one with other signs gets a fixed short form that stays unique', () => {
    const long = 'case|' + 'a'.repeat(70) + '|left'
    const other = long + 'x'
    const first = customIdFor(long)
    expect(first).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
    expect(first.length).toBeLessThanOrEqual(64)
    expect(customIdFor(long)).toBe(first)
    expect(customIdFor(other)).not.toBe(first)
    expect(customIdFor('plain_id-1')).toBe('plain_id-1')
    expect(customIdFor('has space|and|bars')).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
  })
})

describe('the results address', () => {
  it('row 16a: results_url on another host is refused and the key is never sent there', async () => {
    const { f, calls } = scripted([{ body: { ok: true } }])
    const answer = await fetchResults(f, HOST, KEY, 'https://elsewhere.example.test/v1/messages/batches/batch-1/results')
    expect(answer.ok).toBe(false)
    expect(calls).toHaveLength(0)
    expect(sameHost(URL_ENDED + '/results', HOST)).toBe(true)
    expect(sameHost('http://' + HOST + '/x', HOST)).toBe(false)
  })

  it('row 16b: a redirect on the results is refused and the key is never sent to the new place', async () => {
    const { f, calls } = scripted([{ status: 302, body: {}, text: '' }])
    const answer = await fetchResults(f, HOST, KEY, URL_ENDED + '/results')
    expect(answer.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(URL_ENDED + '/results')
    expect(calls[0]!.init?.redirect).toBe('manual')
    expect(calls.every(call => call.url.startsWith(`https://${HOST}/`))).toBe(true)
  })

  it('row 16: a redirect on the results address from the batch read is refused too', async () => {
    const { f, calls } = scripted([{ status: 307, body: {} }])
    const answer = await fetchResults(f, HOST, KEY, URL_ENDED + '/results')
    expect(answer.ok).toBe(false)
    expect(calls).toHaveLength(1)
  })
})

describe('the key in every message', () => {
  it('row 17a: an HTTP error text that holds the key comes back with the key removed', async () => {
    const { f } = scripted([{ status: 500, text: `upstream failed for key ${KEY} on ${HOST}` }])
    const answer = await postBatch(f, HOST, KEY, [{ id: 'a', params: { x: 1 } }])
    expect(answer.ok).toBe(false)
    if (answer.ok) return
    expect(answer.error).not.toContain(KEY)
    expect(answer.error).toContain('[key]')
  })

  it('row 17b: a thrown error that holds the key comes back with the key removed', async () => {
    const thrower: FetchLike = async () => {
      throw new Error(`network broke while carrying ${KEY}`)
    }
    const answer = await getBatch(thrower, HOST, KEY, 'batch-1')
    expect(answer.ok).toBe(false)
    if (answer.ok) return
    expect(answer.error).not.toContain(KEY)
    expect(answer.error).toContain('[key]')
  })

  it('row 17c: a body that holds the key and is not JSON never shows it', async () => {
    const { f } = scripted([{ status: 200, text: `oops ${KEY}` }])
    const answer = await listBatches(f, HOST, KEY)
    expect(answer.ok).toBe(false)
    if (answer.ok) return
    expect(answer.error).not.toContain(KEY)
  })
})

describe('the service calls', () => {
  it('posts requests with custom ids and reads an ended batch with its results address', async () => {
    const { f, calls } = scripted([
      { body: { id: 'batch-1' } },
      { body: { id: 'batch-1', processing_status: 'ended', results_url: URL_ENDED + '/results' } },
    ])
    const posted = await postBatch(f, HOST, KEY, [{ id: 'item-1', params: { m: 'm-alpha' } }])
    expect(posted).toEqual({ ok: true, value: { batchId: 'batch-1' } })
    const sent = JSON.parse(String(calls[0]!.init?.body))
    expect(sent).toEqual({ requests: [{ custom_id: 'item-1', params: { m: 'm-alpha' } }] })
    const read = await getBatch(f, HOST, KEY, 'batch-1')
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.value.state.ended).toBe(true)
    expect(read.value.resultsUrl).toBe(URL_ENDED + '/results')
  })
})

describe('recover picking', () => {
  const at = '2027-01-02T10:00:00.000Z'
  it('row 11: links only when exactly one batch matches time and number', () => {
    const one = [{ id: 'b1', createdAt: '2027-01-02T10:00:30.000Z', count: 4 }, { id: 'b2', createdAt: '2027-01-02T11:00:00.000Z', count: 4 }]
    expect(chooseRecovered(one, at, 4)?.id).toBe('b1')
    const two = [{ id: 'b1', createdAt: '2027-01-02T10:00:30.000Z', count: 4 }, { id: 'b2', createdAt: '2027-01-02T10:01:00.000Z', count: 4 }]
    expect(chooseRecovered(two, at, 4)).toBeNull()
    expect(chooseRecovered(one, at, 5)).toBeNull()
  })
})
