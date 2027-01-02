// K3b part 2b: the batch service calls of the comparison (laptop only; never part of the site or the relay bundle).
// fetch is always given by the caller. Every message shown or returned has the key removed.
import { readBatchStatus, type BatchState } from '@arzi/core/compare/collect'
import { safeError, withoutKey } from '@arzi/core/compare/keyFile'

export interface FetchResponse {
  ok: boolean
  status: number
  headers?: { get(name: string): string | null }
  text(): Promise<string>
}
export type FetchInit = { method?: string; headers?: Record<string, string>; body?: string; redirect?: 'manual' | 'follow' }
export type FetchLike = (url: string, init?: FetchInit) => Promise<FetchResponse>
export type Call<T> = { ok: true; value: T } | { ok: false; error: string }

/** The one line shown when a POST may have reached the service without an answer. */
export const MAY_HAVE_SENT = 'A batch may have been sent. Run recover.'

const CUSTOM_ID = /^[A-Za-z0-9_-]{1,64}$/
const API_VERSION = '2023-06-01'

function hex8(value: number): string {
  return (value >>> 0).toString(16).padStart(8, '0')
}

function fnv(text: string, seed: number): number {
  let hash = seed >>> 0
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}

/**
 * The custom id sent for an item: the full id when it already fits (1 to 64 letters, digits, _ or -), else a fixed
 * short form of the same full id (25 characters). The full id always stays in the run file.
 */
export function customIdFor(fullId: string): string {
  if (CUSTOM_ID.test(fullId)) return fullId
  return 'h' + hex8(fnv(fullId, 0x811c9dc5)) + hex8(fnv(fullId, 0x9e3779b9)) + hex8(fnv(fullId, 0x85ebca6b) ^ (fullId.length >>> 0))
}

/** The same host, https only, no name or password in the address. */
export function sameHost(url: string, host: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  return parsed.protocol === 'https:' && parsed.hostname === host && parsed.username === '' && parsed.password === ''
}

export function apiBase(host: string): string {
  return `https://${host}/v1/messages/batches`
}

function headers(key: string): Record<string, string> {
  return { 'x-api-key': key, 'content-type': 'application/json', 'anthropic-version': API_VERSION }
}

async function readBody(fetch: FetchLike, key: string, url: string, init: FetchInit): Promise<{ ok: true; text: string; response: FetchResponse } | { ok: false; error: string }> {
  let response: FetchResponse
  try {
    response = await fetch(url, init)
  } catch (error) {
    return { ok: false, error: safeError(error, key) }
  }
  if (response.status >= 300 && response.status < 400) return { ok: false, error: `refused redirect (${response.status})` }
  let text: string
  try {
    text = await response.text()
  } catch (error) {
    return { ok: false, error: safeError(error, key) }
  }
  const clean = withoutKey(text, key)
  if (!response.ok) return { ok: false, error: `HTTP ${response.status}: ${clean.slice(0, 200)}` }
  return { ok: true, text: clean, response }
}

async function call<T>(fetch: FetchLike, key: string, url: string, init: FetchInit, read: (parsed: unknown, text: string) => T | string): Promise<Call<T>> {
  const body = await readBody(fetch, key, url, init)
  if (!body.ok) return body
  let parsed: unknown
  try {
    parsed = JSON.parse(body.text)
  } catch {
    return { ok: false, error: 'answer is not JSON' }
  }
  try {
    const value = read(parsed, body.text)
    return typeof value === 'string' ? { ok: false, error: value } : { ok: true, value }
  } catch (error) {
    return { ok: false, error: safeError(error, key) }
  }
}

export interface BatchRequest {
  id: string
  params: Record<string, unknown>
}

/** POST /v1/messages/batches with {"requests":[{"custom_id","params"}]}. */
export async function postBatch(fetch: FetchLike, host: string, key: string, requests: readonly BatchRequest[]): Promise<Call<{ batchId: string }>> {
  const body = JSON.stringify({ requests: requests.map(one => ({ custom_id: customIdFor(one.id), params: one.params })) })
  return call(fetch, key, apiBase(host), { method: 'POST', headers: headers(key), body }, (parsed) => {
    const id = (parsed as { id?: unknown } | null)?.id
    return typeof id === 'string' && id !== '' ? { batchId: id } : 'answer has no batch id'
  })
}

export interface BatchView {
  id: string
  state: BatchState
  resultsUrl: string | null
}

/** GET /v1/messages/batches/<id>: processing_status and, when ended, results_url. */
export async function getBatch(fetch: FetchLike, host: string, key: string, batchId: string): Promise<Call<BatchView>> {
  const url = `${apiBase(host)}/${encodeURIComponent(batchId)}`
  return call(fetch, key, url, { method: 'GET', headers: headers(key), redirect: 'manual' }, (parsed) => {
    const state = readBatchStatus(parsed)
    const raw = parsed as { results_url?: unknown } | null
    const resultsUrl = state.ended && typeof raw?.results_url === 'string' && raw.results_url !== '' ? raw.results_url : null
    return { id: state.batchId !== '' ? state.batchId : batchId, state, resultsUrl }
  })
}

export interface BatchSummary {
  id: string
  createdAt: string
  count: number
}

function countOf(raw: { total?: unknown; processing?: unknown; succeeded?: unknown; errored?: unknown; canceled?: unknown; expired?: unknown }): number {
  if (typeof raw.total === 'number' && Number.isInteger(raw.total) && raw.total >= 0) return raw.total
  let sum = 0
  for (const part of [raw.processing, raw.succeeded, raw.errored, raw.canceled, raw.expired]) {
    if (typeof part === 'number' && Number.isInteger(part) && part >= 0) sum += part
  }
  return sum
}

/** GET /v1/messages/batches: each batch's id, its time and its number of requests. */
export async function listBatches(fetch: FetchLike, host: string, key: string): Promise<Call<BatchSummary[]>> {
  return call(fetch, key, `${apiBase(host)}?limit=100`, { method: 'GET', headers: headers(key), redirect: 'manual' }, (parsed) => {
    const data = (parsed as { data?: unknown } | null)?.data
    if (!Array.isArray(data)) return 'answer has no list'
    return data.flatMap(raw => {
      const one = raw as { id?: unknown; created_at?: unknown; request_counts?: Record<string, unknown> } | null
      if (one === null || typeof one.id !== 'string' || one.id === '') return []
      const counts = one.request_counts !== null && typeof one.request_counts === 'object' ? one.request_counts : {}
      return [{ id: one.id, createdAt: typeof one.created_at === 'string' ? one.created_at : '', count: countOf(counts) }]
    })
  })
}

const TIME_WINDOW_MS = 5 * 60 * 1000

/** One batch only when exactly one matches the time (within five minutes) and the number of requests. */
export function chooseRecovered(list: readonly BatchSummary[], at: string, count: number): BatchSummary | null {
  const when = Date.parse(at)
  if (!Number.isFinite(when)) return null
  const matches = list.filter(one => {
    const created = Date.parse(one.createdAt)
    return Number.isFinite(created) && Math.abs(created - when) <= TIME_WINDOW_MS && one.count === count
  })
  return matches.length === 1 ? matches[0]! : null
}

/** GET the results address: same host only, no redirect; one parsed line per request. */
export async function fetchResults(fetch: FetchLike, host: string, key: string, resultsUrl: string): Promise<Call<string[]>> {
  if (!sameHost(resultsUrl, host)) return { ok: false, error: 'results_url refused: not the provider host' }
  const body = await readBody(fetch, key, resultsUrl, { method: 'GET', headers: headers(key), redirect: 'manual' })
  if (!body.ok) return body
  return { ok: true, value: body.text.split('\n').map(line => line.trim()).filter(line => line !== '') }
}
