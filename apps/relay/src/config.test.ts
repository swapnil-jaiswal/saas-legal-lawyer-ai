// Expects ./config to export parseModelConfig: ParseModelConfig (no defaults; anything missing or invalid is null).
import { describe, expect, it } from 'vitest'
import type { ModelConfig, ParseModelConfig } from './signatures'
import { parseModelConfig as impl } from './config'

const parseModelConfig: ParseModelConfig = impl

const good: ModelConfig = {
  drafting: 'claude-opus-5-5', light: 'claude-sonnet-5-5', anthropicVersion: '2023-06-01', timeoutMs: 60000,
  messagesUrl: 'https://api.anthropic.example/v1/messages',
  maxInputTokens: { 'claude-opus-5-5': 150000, 'claude-sonnet-5-5': 100000 }, outputMode: 'json_schema',
}
const without = (k: keyof ModelConfig) => { const c: Record<string, unknown> = { ...good }; delete c[k]; return JSON.stringify(c) }
const withField = (k: keyof ModelConfig, v: unknown) => JSON.stringify({ ...good, [k]: v })

describe('parseModelConfig', () => {
  it('parses a complete config', () => {
    expect(parseModelConfig(JSON.stringify(good))).toEqual(good)
    expect(parseModelConfig(JSON.stringify({ ...good, outputMode: 'forced_tool' }))?.outputMode).toBe('forced_tool')
  })

  it('missing or unreadable raw gives null without throwing', () => {
    for (const raw of [undefined, '', '{', 'null', '[]', '"x"', '42']) expect(parseModelConfig(raw)).toBeNull()
  })

  it.each(Object.keys(good) as (keyof ModelConfig)[])('needs %s: no default', (k) => {
    expect(parseModelConfig(without(k))).toBeNull()
  })

  it('rejects empty model ids and versions', () => {
    expect(parseModelConfig(withField('drafting', ''))).toBeNull()
    expect(parseModelConfig(withField('light', 7))).toBeNull()
    expect(parseModelConfig(withField('anthropicVersion', ''))).toBeNull()
  })

  it('rejects a timeout that is not a positive whole number', () => {
    for (const v of [0, -1, 1.5, '60000', null]) expect(parseModelConfig(withField('timeoutMs', v))).toBeNull()
  })

  it('rejects an unknown output mode', () => {
    expect(parseModelConfig(withField('outputMode', 'stream'))).toBeNull()
  })

  it('rejects bad maxInputTokens values', () => {
    expect(parseModelConfig(withField('maxInputTokens', { 'claude-opus-5-5': -5 }))).toBeNull()
    expect(parseModelConfig(withField('maxInputTokens', { 'claude-opus-5-5': 'many' }))).toBeNull()
    expect(parseModelConfig(withField('maxInputTokens', [1]))).toBeNull()
  })

  it('rejects a messagesUrl that is not a URL', () => {
    expect(parseModelConfig(withField('messagesUrl', 'not a url'))).toBeNull()
  })

  // The API key and the draft text go to this address, so it is https only. The rule comes from the core parser
  // (packages/core/src/prices.ts), which refuses plain http: a local fake is injected through fetch, never allowed
  // as a http address here, because the core parser allows no exception for localhost either.
  it.each([
    'http://api.anthropic.example/v1/messages',
    'http://127.0.0.1:8787/v1/messages',
    'http://localhost:8787/v1/messages',
    'ftp://api.anthropic.example/v1/messages',
    'https://',
  ])('rejects a messagesUrl that is not an https address: %s', (url) => {
    expect(parseModelConfig(withField('messagesUrl', url))).toBeNull()
  })
})
