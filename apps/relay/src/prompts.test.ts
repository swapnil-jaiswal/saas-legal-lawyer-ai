// Expects ./prompts to export createPromptStore: CreatePromptStore and promptNameFor: PromptNameFor.
import { describe, expect, it, vi } from 'vitest'
import type { ModelRequest } from '@arzi/core/api'
import type { CreatePromptStore, PromptNameFor, PromptRecord } from './signatures'
import { createPromptStore as storeImpl, promptNameFor as nameImpl } from './prompts'

const createPromptStore: CreatePromptStore = storeImpl
const promptNameFor: PromptNameFor = nameImpl

const rec = (text: string, tier: PromptRecord['tier'] = 'drafting'): PromptRecord =>
  ({ version: 'v-' + text.length, text, tier, maxOutputTokens: 1200, toolDescription: 'Emit it.' })

/** Behaves like Workers KV: get(key) or get(key, 'text') gives the string, get(key, 'json') parses and throws on bad JSON. */
function fakeKv(values: Record<string, string>) {
  const get = vi.fn(async (key: string, type?: unknown) => {
    const v = values[key]
    if (v === undefined) return null
    const t = typeof type === 'object' && type !== null ? (type as { type?: string }).type : type
    return t === 'json' ? JSON.parse(v) : v
  })
  const put = vi.fn(async () => undefined)
  return { kv: { get, put, delete: vi.fn(), list: vi.fn(), getWithMetadata: vi.fn() } as unknown as KVNamespace, get, put }
}

describe('createPromptStore', () => {
  it('reads the record under prompt:<name>', async () => {
    const { kv, get } = fakeKv({ 'prompt:extract': JSON.stringify(rec('EXTRACT-PART', 'light')) })
    expect(await createPromptStore(kv).get('extract')).toMatchObject({ text: expect.stringContaining('EXTRACT-PART'), tier: 'light', maxOutputTokens: 1200 })
    expect(get.mock.calls.map((c) => c[0])).toEqual(['prompt:extract'])
  })

  it('reads section prompts by their full name', async () => {
    const { kv } = fakeKv({ 'prompt:section.grounds': JSON.stringify(rec('GROUNDS-PART')) })
    expect((await createPromptStore(kv).get('section.grounds'))?.text).toContain('GROUNDS-PART')
    expect(await createPromptStore(kv).get('section.facts')).toBeNull()
  })

  it('a missing namespace gives null, not an exception', async () => {
    await expect(createPromptStore(undefined).get('system.common')).resolves.toBeNull()
  })

  it('invalid JSON gives null', async () => {
    const { kv } = fakeKv({ 'prompt:revise': '{not json' })
    await expect(createPromptStore(kv).get('revise')).resolves.toBeNull()
  })

  it('a record of the wrong shape gives null', async () => {
    const { kv } = fakeKv({ 'prompt:revise': JSON.stringify({ version: 'v1', tier: 'drafting' }), 'prompt:extract': '"just text"' })
    await expect(createPromptStore(kv).get('revise')).resolves.toBeNull()
    await expect(createPromptStore(kv).get('extract')).resolves.toBeNull()
  })

  it('never writes to KV and never falls back to built-in text', async () => {
    const { kv, put } = fakeKv({})
    await expect(createPromptStore(kv).get('support_check')).resolves.toBeNull()
    expect(put).not.toHaveBeenCalled()
  })

  it('system.common is its own record and does not replace the task text', async () => {
    const { kv } = fakeKv({ 'prompt:system.common': JSON.stringify(rec('COMMON-PART')), 'prompt:revise': JSON.stringify(rec('REVISE-PART')) })
    const store = createPromptStore(kv)
    expect((await store.get('system.common'))?.text).toContain('COMMON-PART')
    expect((await store.get('revise'))?.text).toContain('REVISE-PART')
  })
})

describe('promptNameFor', () => {
  const base = { matterId: '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f', requestId: 'r1' }
  const matter = {} as Extract<ModelRequest, { task: 'draft_section' }>['matter']
  it('names each task', () => {
    expect(promptNameFor({ ...base, task: 'extract', maskedText: 'x' })).toBe('extract')
    expect(promptNameFor({ ...base, task: 'support_check', proposition: 'p', passage: 'q' })).toBe('support_check')
    expect(promptNameFor({ ...base, task: 'draft_section', sectionId: 'grounds', matter, context: [], authorities: [] })).toBe('section.grounds')
    expect(promptNameFor({ ...base, task: 'draft_section', sectionId: 'stay_affidavit', matter, context: [], authorities: [] })).toBe('section.stay_affidavit')
    expect(promptNameFor({ ...base, task: 'revise_section', sectionId: 'facts', matter, context: [], authorities: [],
      current: { sectionId: 'facts', paragraphs: [] }, instruction: 'shorter' })).toBe('revise')
  })
})
