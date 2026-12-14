/// <reference types="@cloudflare/workers-types" />
// The bench's relay: the REAL router, routes, ledger Durable Object, configuration and adapters, with only the
// three edges replaced — sign-in, the prompts and the two outside services. It is a separate entry: the live entry
// apps/relay/src/index.ts never imports it, and scripts/testbench/no-bench-word.test.ts proves that neither the live
// entry nor the built site holds the word this file is named after.
//
// Run it with `wrangler dev --local --config scripts/testbench/wrangler.toml`, never deploy it. See README.md.
import { handleRequest } from '../../apps/relay/src/router'
import { createDoLedger } from '../../apps/relay/src/ledgerDo'
import { IK_PROVIDER_HOST, MODEL_PROVIDER_HOST } from '../../apps/relay/src/upstream/providerAddress'
import type { Env } from '../../apps/relay/src/env'
import type { AllowList, PromptRecord, RouterDeps, VerifyGoogleIdToken } from '../../apps/relay/src/signatures'

export { UsageLedgerDO } from '../../apps/relay/src/ledgerDo'

/** A test environment carries one extra plain variable: the address of the stand-in services. */
type BenchEnv = Env & { UPSTREAM_URL?: string }

// ---------------------------------------------------------------------------------------------------------------
// Sign-in. Three made-up people, chosen by the token the site sends. Two are approved; the stranger is signed in
// and then refused by the allow-list, so the refusal comes from the real authorize step and not from this file.

const PEOPLE: ReadonlyMap<string, string> = new Map([
  ['testbench-a', 'advocate@example.com'],
  ['testbench-b', 'advocate@example.com'],
  ['testbench-stranger', 'advocate@example.com'],
])

/** The account id in a token: the token itself when it is one of the three, else the `sub` of its JWT payload. */
const subOf = (token: string): string | null => {
  if (PEOPLE.has(token)) return token
  const part = token.split('.')[1]
  if (part === undefined) return null
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const payload = JSON.parse(atob(padded)) as { sub?: unknown }
    return typeof payload.sub === 'string' ? payload.sub : null
  } catch {
    return null
  }
}

const verify: VerifyGoogleIdToken = async (token) => {
  if (token === null || token === '') return { ok: false, reason: 'missing' }
  const sub = subOf(token)
  if (sub === null) return { ok: false, reason: 'malformed' }
  const email = PEOPLE.get(sub)
  if (email === undefined) return { ok: false, reason: 'malformed' }
  return { ok: true, identity: { email, sub } }
}

/** The approved list: the two colleagues. The stranger reaches this step and is refused here. */
const allowList: AllowList = {
  async isAllowed(_email, sub) {
    return sub === 'testbench-a' || sub === 'testbench-b'
  },
}

// ---------------------------------------------------------------------------------------------------------------
// Prompts. The real drafting prompts never leave the relay, so the bench keeps placeholders that say what is
// wanted. Every record has the shape the prompt store reads, and the text never names a real model.

const PROMPT_VERSION = 'bench-v1'

/** The four reading prompt names the relay asks for, held here as made-up placeholders. */
const READING_PROMPT_NAMES: ReadonlySet<string> = new Set([
  'reading.summary', 'reading.review', 'reading.followup', 'reading.join',
])

const promptRecord = (name: string): PromptRecord => {
  if (READING_PROMPT_NAMES.has(name)) {
    return {
      version: PROMPT_VERSION,
      text: `Placeholder for the ${name} prompt. Answer with the points the schema asks for, each with the task's `
        + 'heading, a page or paragraph number from the request, and a quotation copied word for word from that page '
        + 'or paragraph.',
      tier: 'light',
      maxOutputTokens: 900,
      toolDescription: `Placeholder description of the ${name} answer.`,
    }
  }
  return {
    version: PROMPT_VERSION,
    text: `Placeholder for the ${name} prompt. Answer the message with the JSON the schema asks for, using only the `
      + 'facts, authorities and paragraphs it carries, and ask a question rather than invent a detail.',
    tier: name === 'system.common' || name === 'system.language.hi' ? 'light'
      : name.startsWith('section.') || name.startsWith('doc.') || name === 'revise' ? 'drafting' : 'light',
    maxOutputTokens: 700,
    toolDescription: `Placeholder description of the ${name} answer.`,
  }
}

/** A KV-shaped store that answers any prompt name, as the private namespace would. */
const prompts = {
  async get(key: string): Promise<string> {
    const name = key.startsWith('prompt:') ? key.slice('prompt:'.length) : key
    return JSON.stringify(promptRecord(name))
  },
}

// ---------------------------------------------------------------------------------------------------------------
// The outside services. The relay refuses any address but the two provider hosts and Google's token host, so global
// fetch is replaced for those hosts only: each call keeps its real path and is sent to the local stand-in. That way
// the real one-sign-in routes run in the bench and nothing leaves this machine. Everything else is fetched by the
// saved reference, called plainly — Cloudflare's fetch refuses to run as a method of another object.

const GOOGLE_OAUTH_HOSTS: ReadonlySet<string> = new Set(['oauth2.googleapis.com'])
const PROVIDER_HOSTS: ReadonlySet<string> = new Set([MODEL_PROVIDER_HOST, IK_PROVIDER_HOST])

const realFetch = globalThis.fetch
let upstreamBase: string | null = null

const addressOf = (input: RequestInfo | URL): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url

const benchFetch = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const base = upstreamBase
  if (base !== null) {
    try {
      const url = new URL(addressOf(input))
      if (PROVIDER_HOSTS.has(url.host) || GOOGLE_OAUTH_HOSTS.has(url.host)) {
        return realFetch(base + url.pathname + url.search, init)
      }
    } catch {
      // Not an address: the saved reference answers it and says what is wrong, as it would live.
    }
  }
  return realFetch(input, init)
}) as typeof fetch

;(globalThis as unknown as { fetch: typeof fetch }).fetch = benchFetch

// ---------------------------------------------------------------------------------------------------------------

const worker: ExportedHandler<BenchEnv> = {
  fetch(req, env, ctx) {
    const base = typeof env.UPSTREAM_URL === 'string' ? env.UPSTREAM_URL.replace(/\/+$/, '') : ''
    upstreamBase = base === '' ? null : base
    const deps: RouterDeps & { waitUntil(promise: Promise<unknown>): void } = {
      verify,
      // Nothing here is checked against Google, so no key set is ever fetched; the router never asks for one when
      // verify answers.
      fetchJwks: async () => {
        throw new Error('the bench has no Google key set')
      },
      allowList,
      ledger: env.USAGE_LEDGER === undefined ? null : createDoLedger(env.USAGE_LEDGER),
      now: () => new Date(),
      waitUntil: (promise) => ctx.waitUntil(promise),
    }
    const benchEnv = { ...env, ARZI_PROMPTS: prompts as unknown as KVNamespace }
    return handleRequest(req, benchEnv, deps)
  },
}

export default worker
