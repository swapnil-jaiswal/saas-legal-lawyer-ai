// Expects ./indianKanoon to export createIkApi: CreateIkApi, parseIkConfig: ParseIkConfig and htmlToText: HtmlToText.
import { describe, expect, it, vi } from 'vitest'
import type { CreateIkApi, HtmlToText, IkConfig, IkUpstream, ParseIkConfig } from '../signatures'
import { createIkApi as apiImpl, htmlToText as htmlImpl, parseIkConfig as parseImpl } from './indianKanoon'

const createIkApi: CreateIkApi = apiImpl
const parseIkConfig: ParseIkConfig = parseImpl
const htmlToText: HtmlToText = htmlImpl

const TOKEN = ['ik', 'tok', '7731', 'Mirel'].join('-')
const LEAK = 'UPSTREAM-' + 'TEXT-Tandakar'
const config: IkConfig = {
  baseUrl: 'https://ik.example', timeoutMs: 2000,
  paths: { search: '/s-x/', meta: '/m-x/{docId}/', doc: '/d-x/{docId}/', fragment: '/f-x/{docId}/' },
  attribution: { text: 'Source: IK', url: 'https://ik.example/' },
  terms: { approved: true, allowModelTransfer: false, allowSessionCache: true },
}

type Handler = (url: string, init: RequestInit) => Promise<Response>
function setup(handler: Handler, timeoutMs = 2000) {
  const fetchImpl = vi.fn((u: RequestInfo | URL, init?: RequestInit) => handler(String(u), init ?? {}))
  const api = createIkApi({ token: TOKEN, config: { ...config, timeoutMs }, fetchImpl: fetchImpl as unknown as typeof fetch })
  return { api, fetchImpl }
}
const ok = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 })
/** formInput / pagenum may travel in the query string or a form body. */
const param = (f: ReturnType<typeof setup>['fetchImpl'], name: string) => {
  const [u, init] = f.mock.calls[0] ?? []
  const fromUrl = new URL(String(u)).searchParams.get(name)
  return fromUrl ?? new URLSearchParams(typeof init?.body === 'string' ? init.body : '').get(name)
}
const clean = (o: IkUpstream<unknown>) => { const s = JSON.stringify(o); expect(s).not.toContain(TOKEN); expect(s).not.toContain(LEAK) }

describe('createIkApi requests', () => {
  it('search posts to the configured path with token auth, formInput and zero-based pagenum', async () => {
    const { api, fetchImpl } = setup(ok({ docs: [] }))
    await api.search('Zorvan tenancy', 0)
    const [u, init] = fetchImpl.mock.calls[0] ?? []
    expect(String(u).startsWith('https://ik.example/s-x/')).toBe(true)
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('authorization')).toBe('Token ' + TOKEN)
    expect(new Headers(init?.headers).get('accept')).toMatch(/application\/json/)
    expect(param(fetchImpl, 'formInput')).toBe('Zorvan tenancy')
    expect(param(fetchImpl, 'pagenum')).toBe('0')
  })

  it('document paths come from config with the docId filled in', async () => {
    const { api, fetchImpl } = setup(ok({ title: 't', doc: '<p>x</p>', docsource: 'c' }))
    await api.doc('4521')
    await api.meta('4521')
    await api.fragment('4521', 'notice')
    const urls = fetchImpl.mock.calls.map((c) => new URL(String(c[0])).pathname)
    expect(urls).toEqual(['/d-x/4521/', '/m-x/4521/', '/f-x/4521/'])
    expect(new URL(String(fetchImpl.mock.calls[2]?.[0])).searchParams.get('formInput') ?? String(fetchImpl.mock.calls[2]?.[1]?.body)).toContain('notice')
  })

  it.each(['abc', '12/../3', '', '1234567890123', '-1'])('rejects docId %j before any fetch', async (id) => {
    const { api, fetchImpl } = setup(ok({}))
    for (const r of [await api.meta(id), await api.doc(id), await api.fragment(id, 'q')]) expect(r).toMatchObject({ kind: 'failed', charged: false })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('createIkApi outcomes', () => {
  it('maps search hits with plain-text title and snippet', async () => {
    const { api } = setup(ok({ docs: [{ tid: 4521, title: '<b>Zorvan</b> Quillfeather v. State', headline: 'the <b>notice</b> was', docsource: 'Allahabad High Court' }] }))
    const r = await api.search('notice', 0)
    if (r.kind !== 'found') throw new Error('expected found')
    expect(r.value).toHaveLength(1)
    expect(r.value[0]).toMatchObject({ docId: '4521', title: 'Zorvan Quillfeather v. State', court: 'Allahabad High Court' })
    expect(r.value[0]?.snippet).toContain('notice')
    expect(r.value[0]?.snippet).not.toContain('<')
  })

  it('an empty result list is a definite miss, never a failure', async () => {
    const r = await setup(ok({ docs: [] })).api.search('nothing', 0)
    expect(r.kind === 'not_found' || (r.kind === 'found' && r.value.length === 0)).toBe(true)
  })

  it('maps a document to meta and plain text paragraphs', async () => {
    const { api } = setup(ok({ tid: 4521, title: 'Mirel Tandakar v. Board', docsource: 'Allahabad High Court', doc: '<p>First para</p><p>Second &amp; last</p>' }))
    const r = await api.doc('4521')
    if (r.kind !== 'found') throw new Error('expected found')
    expect(r.value.meta).toMatchObject({ docId: '4521', title: 'Mirel Tandakar v. Board', court: 'Allahabad High Court' })
    expect(r.value.text).toBe('First para\n\nSecond & last')
  })

  it('maps fragment headlines to plain text', async () => {
    const r = await setup(ok({ tid: 4521, title: 't', headline: ['the <b>notice</b> was served'] })).api.fragment('4521', 'notice')
    expect(r).toEqual({ kind: 'found', value: ['the notice was served'] })
  })

  it.each([400, 401, 403, 404, 429, 500, 503])('HTTP %i is failed http_error, never not_found', async (status) => {
    const r = await setup(async () => new Response(JSON.stringify({ errmsg: LEAK }), { status })).api.meta('4521')
    expect(r).toMatchObject({ kind: 'failed', reason: 'http_error' }); clean(r)
  })

  it('a 5xx is never reported as free', async () => {
    const r = await setup(async () => new Response('x', { status: 502 })).api.doc('4521')
    expect(r.kind === 'failed' && r.charged).not.toBe(false)
  })

  it('non-JSON or an unexpected shape on 200 is bad_response', async () => {
    for (const reply of [async () => new Response('<html>' + LEAK, { status: 200 }), ok({ unexpected: LEAK }), ok({ docs: 'none' })]) {
      const r = await setup(reply).api.search('q', 0)
      expect(r).toMatchObject({ kind: 'failed', reason: 'bad_response' }); clean(r)
    }
    expect(await setup(ok({ title: 't' })).api.doc('4521')).toMatchObject({ kind: 'failed', reason: 'bad_response' })
  })

  it('a thrown fetch is failed network with unknown charge', async () => {
    const r = await setup(async () => { throw new TypeError(LEAK + TOKEN) }).api.doc('4521')
    expect(r).toEqual({ kind: 'failed', reason: 'network', charged: 'unknown' })
  })

  it('a timeout aborts and is failed timeout with unknown charge', async () => {
    const { api } = setup((_u, init) => new Promise<Response>((_r, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }), 20)
    expect(await api.search('q', 0)).toEqual({ kind: 'failed', reason: 'timeout', charged: 'unknown' })
  })
})

describe('parseIkConfig', () => {
  it('parses a complete config', () => { expect(parseIkConfig(JSON.stringify(config))).toEqual(config) })
  it('missing or invalid raw gives null', () => {
    for (const raw of [undefined, '', '{', 'null', '[]']) expect(parseIkConfig(raw)).toBeNull()
  })
  it('needs every field and every path', () => {
    for (const k of ['baseUrl', 'paths', 'timeoutMs', 'attribution', 'terms'] as const) {
      const c: Record<string, unknown> = { ...config }; delete c[k]
      expect(parseIkConfig(JSON.stringify(c))).toBeNull()
    }
    expect(parseIkConfig(JSON.stringify({ ...config, paths: { ...config.paths, fragment: undefined } }))).toBeNull()
    expect(parseIkConfig(JSON.stringify({ ...config, terms: { approved: true } }))).toBeNull()
  })
  it('needs https and {docId} in document paths', () => {
    expect(parseIkConfig(JSON.stringify({ ...config, baseUrl: 'http://ik.example' }))).toBeNull()
    expect(parseIkConfig(JSON.stringify({ ...config, paths: { ...config.paths, doc: '/d-x/' } }))).toBeNull()
  })
})

describe('htmlToText', () => {
  it('splits paragraphs, decodes entities and drops tags and scripts', () => {
    expect(htmlToText('<p>a &lt;b&gt;</p><p>c&nbsp;&quot;d&quot; &#39;e&#39;</p>')).toBe('a <b>\n\nc "d" \'e\'')
    const t = htmlToText('<div><script>var x = "' + LEAK + '"</script><style>p{}</style><b>bold</b> text</div>')
    expect(t).toBe('bold text')
  })
})
