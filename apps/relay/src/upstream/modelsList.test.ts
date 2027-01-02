import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseModelsPage, readModelsList, versionNews } from './modelsList'

// M3a table, row by row. Every name, key and date here is invented.
const API_KEY = 'invented-key-575'
const VERSION = 'invented-version-1'
const NOW = '2027-01-20T00:00:00Z'

/** One model as the provider's answer holds it. */
const apiModel = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'model-a-1',
  display_name: 'Model A 1',
  line: 'alpha',
  lifecycle: 'active',
  created_at: '2026-01-01T00:00:00Z',
  deprecated_at: null,
  retires_at: null,
  max_input_tokens: 1000,
  capabilities: {
    structured_outputs: { supported: true },
    effort: { low: { supported: true }, medium: { supported: true }, high: { supported: false } },
  },
  ...over,
})

/** One page as the provider's answer holds it. */
const apiPage = (models: unknown[], over: Record<string, unknown> = {}): Record<string, unknown> => ({
  data: models,
  has_more: false,
  first_id: models.length > 0 ? (models[0] as { id: string }).id : null,
  last_id: models.length > 0 ? (models[models.length - 1] as { id: string }).id : null,
  ...over,
})

const modelList = (models: unknown[]) => {
  const parsed = parseModelsPage(apiPage(models))
  if (!parsed.ok) throw new Error('invented page did not parse')
  return parsed.models
}

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

afterEach(() => {
  vi.useRealTimers()
})

describe('versionNews: the table, one row per test', () => {
  it('row 1: a newer model of the same line that supports structured outputs is offered with name and date', () => {
    const list = modelList([
      apiModel(),
      apiModel({ id: 'model-a-2', display_name: 'Model A 2', created_at: '2027-01-15T00:00:00Z' }),
    ])
    expect(versionNews(list, [{ model: 'model-a-1', line: 'alpha' }], NOW)).toEqual({
      offered: [{ id: 'model-a-2', displayName: 'Model A 2', line: 'alpha', createdAt: '2027-01-15T00:00:00Z' }],
      warnings: [],
    })
  })

  it('row 2: a newer model without structured outputs is not offered', () => {
    const list = modelList([
      apiModel(),
      apiModel({ id: 'model-a-2', display_name: 'Model A 2', created_at: '2027-01-15T00:00:00Z', capabilities: null }),
      apiModel({
        id: 'model-a-3',
        display_name: 'Model A 3',
        created_at: '2027-01-16T00:00:00Z',
        capabilities: { structured_outputs: { supported: false }, effort: null },
      }),
    ])
    expect(versionNews(list, [{ model: 'model-a-1', line: 'alpha' }], NOW).offered).toEqual([])
  })

  it('row 3: a newer model of another line, or one whose line cannot be placed, is not offered', () => {
    const list = modelList([
      apiModel(),
      apiModel({ id: 'model-b-2', display_name: 'Model B 2', line: 'beta', created_at: '2027-01-15T00:00:00Z' }),
      apiModel({ id: 'model-x-9', display_name: 'Model X 9', created_at: '2027-01-15T00:00:00Z', line: undefined }),
    ])
    expect(versionNews(list, [{ model: 'model-a-1', line: 'alpha' }], NOW).offered).toEqual([])
  })

  it('row 4: a model in use with a retirement date warns that it stops on that date, in Indian form', () => {
    const list = modelList([
      apiModel({ lifecycle: 'deprecated', deprecated_at: '2026-12-01T00:00:00Z', retires_at: '2027-02-01T00:00:00Z' }),
    ])
    expect(versionNews(list, [{ model: 'model-a-1', line: 'alpha' }], NOW)).toEqual({
      offered: [],
      warnings: [{ model: 'model-a-1', kind: 'stops_on', date: '1 Feb 2027' }],
    })
  })

  it('row 5: a model in use with lifecycle retired warns that it has stopped', () => {
    const list = modelList([
      apiModel({ lifecycle: 'retired', deprecated_at: '2026-12-01T00:00:00Z', retires_at: '2027-01-10T00:00:00Z' }),
    ])
    expect(versionNews(list, [{ model: 'model-a-1', line: 'alpha' }], NOW)).toEqual({
      offered: [],
      warnings: [{ model: 'model-a-1', kind: 'stopped', date: '10 Jan 2027' }],
    })
  })

  it('row 6: a retirement date in the past with lifecycle still deprecated warns that the date has passed', () => {
    const list = modelList([
      apiModel({ lifecycle: 'deprecated', deprecated_at: '2026-12-01T00:00:00Z', retires_at: '2027-01-10T00:00:00Z' }),
    ])
    expect(versionNews(list, [{ model: 'model-a-1', line: 'alpha' }], NOW)).toEqual({
      offered: [],
      warnings: [{ model: 'model-a-1', kind: 'date_passed', date: '10 Jan 2027' }],
    })
  })

  it('row 7: a deprecated or retired model is never offered', () => {
    const list = modelList([
      apiModel(),
      apiModel({ id: 'model-a-2', display_name: 'Model A 2', created_at: '2027-01-15T00:00:00Z', lifecycle: 'deprecated' }),
      apiModel({ id: 'model-a-3', display_name: 'Model A 3', created_at: '2027-01-16T00:00:00Z', lifecycle: 'retired' }),
    ])
    expect(versionNews(list, [{ model: 'model-a-1', line: 'alpha' }], NOW).offered).toEqual([])
  })

  it('row 8: a model in use that is not in the answer at all is warned as not listed', () => {
    const list = modelList([
      apiModel({ id: 'model-a-2', display_name: 'Model A 2', created_at: '2027-01-15T00:00:00Z' }),
    ])
    expect(versionNews(list, [{ model: 'model-a-1', line: 'alpha' }], NOW)).toEqual({
      offered: [],
      warnings: [{ model: 'model-a-1', kind: 'not_listed', date: null }],
    })
  })

  it('row 9: a created_at of 1 January 1970 is an unknown date, so nothing is offered', () => {
    const unknownCandidate = modelList([
      apiModel(),
      apiModel({ id: 'model-a-2', display_name: 'Model A 2', created_at: '1970-01-01T00:00:00Z' }),
    ])
    expect(versionNews(unknownCandidate, [{ model: 'model-a-1', line: 'alpha' }], NOW).offered).toEqual([])
    const unknownInUse = modelList([
      apiModel({ created_at: '1970-01-01T00:00:00Z' }),
      apiModel({ id: 'model-a-2', display_name: 'Model A 2', created_at: '2027-01-15T00:00:00Z' }),
    ])
    expect(versionNews(unknownInUse, [{ model: 'model-a-1', line: 'alpha' }], NOW).offered).toEqual([])
  })

  it('row 10: a null line is not offered and the line is never guessed from the name', () => {
    const list = modelList([
      apiModel(),
      apiModel({
        id: 'model-a-2',
        display_name: 'Alpha Model A 2',
        line: null,
        created_at: '2027-01-15T00:00:00Z',
      }),
    ])
    expect(versionNews(list, [{ model: 'model-a-1', line: 'alpha' }], NOW).offered).toEqual([])
  })

  it('row 12: an empty list, an HTTP error, a slow reply, a non-JSON body or more than ten pages fails the check; all pages are read', async () => {
    const base = { apiKey: API_KEY, version: VERSION, timeoutMs: 10_000 }
    // empty list
    expect(await readModelsList({ ...base, fetchImpl: vi.fn(async () => jsonResponse(apiPage([]))) })).toEqual({ ok: false })
    // HTTP error
    expect(await readModelsList({ ...base, fetchImpl: vi.fn(async () => jsonResponse({ error: 'invented' }, 500)) }))
      .toEqual({ ok: false })
    // not JSON
    expect(await readModelsList({ ...base, fetchImpl: vi.fn(async () => new Response('<html>invented</html>', { status: 200 })) }))
      .toEqual({ ok: false })
    // slow (10 s)
    vi.useFakeTimers()
    const slow = readModelsList({ ...base, fetchImpl: vi.fn(() => new Promise<Response>(() => {})) })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await slow).toEqual({ ok: false })
    vi.useRealTimers()
    // more than ten pages counts as failed, and only ten pages are asked for
    let n = 0
    const endless = vi.fn(async () => {
      n += 1
      return jsonResponse(apiPage([apiModel({ id: `model-x-${n}` })], { has_more: true, last_id: `cursor-${n}` }))
    })
    expect(await readModelsList({ ...base, fetchImpl: endless })).toEqual({ ok: false })
    expect(n).toBe(10)
    // more than one page: every page is read, the next one with after_id of the last id
    const urls: string[] = []
    const pages = vi.fn(async (url: string) => {
      urls.push(url)
      return urls.length === 1
        ? jsonResponse(apiPage([apiModel()], { has_more: true, last_id: 'model-a-1' }))
        : jsonResponse(apiPage([apiModel({ id: 'model-b-1', display_name: 'Model B 1', line: 'beta' })]))
    })
    const both = await readModelsList({ ...base, fetchImpl: pages })
    expect(both.ok).toBe(true)
    if (!both.ok) return
    expect(both.models.map((one) => one.id)).toEqual(['model-a-1', 'model-b-1'])
    expect(urls).toHaveLength(2)
    expect(urls[1]).toContain('after_id=model-a-1')
  })

  it('the reader is a free GET with no body, carries key and version headers, and never returns or logs the key', async () => {
    const consoleSpy = vi.spyOn(console, 'log')
    const seen: { url: string; init: RequestInit }[] = []
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      seen.push({ url, init })
      return jsonResponse(apiPage([apiModel()]))
    })
    const result = await readModelsList({ fetchImpl, apiKey: API_KEY, version: VERSION, timeoutMs: 10_000 })
    expect(result.ok).toBe(true)
    expect(result).toEqual({ ok: true, models: modelList([apiModel()]) })
    expect(seen).toHaveLength(1)
    const first = seen[0]
    if (first === undefined) return
    expect(first.init.method).toBe('GET')
    expect(first.init.body).toBeUndefined()
    expect(first.init.redirect).toBe('manual')
    expect(first.init.headers).toEqual({ 'x-api-key': API_KEY, 'anthropic-version': VERSION })
    expect(first.url).toContain('/v1/models?')
    expect(first.url).toContain('limit=1000')
    expect(first.url).toContain('lifecycle[]=active')
    expect(first.url).toContain('lifecycle[]=deprecated')
    expect(first.url).toContain('lifecycle[]=retired')
    expect(JSON.stringify(result)).not.toContain(API_KEY)
    expect(consoleSpy).not.toHaveBeenCalled()
    consoleSpy.mockRestore()
  })
})
