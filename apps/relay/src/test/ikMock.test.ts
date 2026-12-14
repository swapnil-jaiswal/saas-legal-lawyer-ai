// S2-1: the mock Indian Kanoon server itself, driven through the relay's real adapter.
import { describe, expect, it } from 'vitest'
import { createIkApi } from '../upstream/indianKanoon'
import { MOCK_DOCS, MOCK_IK_CONFIG, MOCK_IK_TOKEN, createMockIk } from './ikMock'
import type { MockIkScenario } from './ikMock'

const api = (mock: ReturnType<typeof createMockIk>, token = MOCK_IK_TOKEN) =>
  createIkApi({ token, config: MOCK_IK_CONFIG, fetchImpl: mock.fetch })

describe('mock Indian Kanoon: documented shapes', () => {
  it('search finds invented hits with every documented field', async () => {
    const mock = createMockIk()
    const r = await api(mock).search('Quillmere tenancy', 0)
    expect(r.kind).toBe('found')
    if (r.kind !== 'found') return
    expect(r.value.length).toBeGreaterThan(0)
    for (const hit of r.value) {
      expect(hit.docId).toMatch(/^[0-9]{1,12}$/)
      expect(hit.title).not.toBe('')
      expect(hit.court).not.toBe('')
    }
    expect(mock.calls).toEqual([{ method: 'POST', path: '/search/', authorised: true }])
  })
  it('meta, doc and fragment answer for a known document', async () => {
    const mock = createMockIk()
    const ik = api(mock)
    expect((await ik.meta(MOCK_DOCS.plain)).kind).toBe('found')
    const doc = await ik.doc(MOCK_DOCS.plain)
    expect(doc.kind).toBe('found')
    if (doc.kind === 'found') expect(doc.value.text).toBe(mock.textOf(MOCK_DOCS.plain))
    const frag = await ik.fragment(MOCK_DOCS.plain, 'notice')
    expect(frag.kind).toBe('found')
  })
  it('an empty search is a definite miss, not a failure', async () => {
    const mock = createMockIk()
    mock.set('empty_search')
    expect(await api(mock).search('nothing at all', 0)).toEqual({ kind: 'found', value: [] })
  })
  it('a wrong token is refused with 401 and the adapter calls it a failure', async () => {
    const mock = createMockIk()
    const r = await api(mock, 'wrong').search('x', 0)
    expect(r).toEqual({ kind: 'failed', reason: 'http_error', charged: 'unknown' })
    expect(mock.calls[0]?.authorised).toBe(false)
  })
})

describe('mock Indian Kanoon: hard cases', () => {
  it.each<[MockIkScenario, string]>([
    ['status_401', 'http_error'], ['status_403', 'http_error'], ['status_404', 'http_error'], ['status_429', 'http_error'],
    ['status_500', 'http_error'], ['wrong_json', 'bad_response'], ['not_json', 'bad_response'], ['cut_off', 'bad_response'],
  ])('%s fails as %s', async (scenario, reason) => {
    const mock = createMockIk()
    mock.set(scenario)
    const r = await api(mock).doc(MOCK_DOCS.plain)
    expect(r.kind).toBe('failed')
    if (r.kind === 'failed') expect(r.reason).toBe(reason)
  })
  it('slow answers time out at the configured wait', async () => {
    const mock = createMockIk({ slowMs: 2000 })
    mock.set('slow')
    const started = Date.now()
    const r = await api(mock).search('x', 0)
    expect(r).toEqual({ kind: 'failed', reason: 'timeout', charged: 'unknown' })
    expect(Date.now() - started).toBeLessThan(1500)
  })
  it('a scenario can be set for one path only', async () => {
    const mock = createMockIk()
    mock.set('status_500', '/doc/')
    const ik = api(mock)
    expect((await ik.search('x', 0)).kind).toBe('found')
    expect((await ik.doc(MOCK_DOCS.plain)).kind).toBe('failed')
  })
  it('HTML with scripts reaches the relay as plain text with no script, style or handler left', async () => {
    const mock = createMockIk()
    const r = await api(mock).doc(MOCK_DOCS.scripted)
    expect(r.kind).toBe('found')
    if (r.kind !== 'found') return
    expect(r.value.text).not.toMatch(/<script|alert\(|onerror|javascript:|<style|color:/i)
    expect(r.value.text.length).toBeGreaterThan(0)
  })
  it('a judgment with no paragraph numbers, a very long one and a Hindi one are read whole', async () => {
    const mock = createMockIk()
    const ik = api(mock)
    const unnumbered = await ik.doc(MOCK_DOCS.unnumbered)
    expect(unnumbered.kind === 'found' && !/^\s*1\./m.test(unnumbered.value.text)).toBe(true)
    const long = await ik.doc(MOCK_DOCS.long)
    expect(long.kind === 'found' && long.value.text.length > 400000).toBe(true)
    const hindi = await ik.doc(MOCK_DOCS.hindi)
    expect(hindi.kind === 'found' && /\p{Script=Devanagari}/u.test(hindi.value.text)).toBe(true)
  })
  it('an unknown document answers as the service does for one, never as found', async () => {
    const mock = createMockIk()
    expect((await api(mock).doc('999999')).kind).toBe('failed')
  })
  it('holds no real looking address or email', () => {
    const mock = createMockIk()
    const all = Object.values(MOCK_DOCS).map((id) => mock.textOf(id)).join('\n')
    expect(all).not.toMatch(/@(?!example\.com)[a-z]+\.[a-z]/i)
  })
})
