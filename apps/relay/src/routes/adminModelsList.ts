// M3b: POST /v1/admin/models-list. Body {"check": false} (page opened) or {"check": true} ("Check now").
// The gate is checkAdmin (admin/adminAuth.ts), the same sign-in and admin on/off switch as every admin path: any
// other caller gets its 404 and nothing is read or called. Then the ledger's own key `admin:modelsList`
// (ledgerModelsList.ts): a reserve step says whether a call may be made now and records the try in the same step,
// so two presses make one call; only when it says call is the provider's free list read (readModelsList, with a
// 10 s limit); the outcome is stored in a second step. The answer: time of the last good result or null, failed for
// the newest try, and versionNews for the versions the settings in use name (the same choice /v1/admin/models
// shows). No key, no address, no raw provider answer is logged or answered; the model settings record is never read
// for writing nor changed.
import { ERROR_STATUS } from '@arzi/core/api'
import { parsePrices } from '@arzi/core/prices'
import type { ErrorCode } from '@arzi/core/api'
import type { Env } from '../env'
import { parseModelConfig } from '../config'
import { parseModelsConfig } from '../modelsConfig'
import { adminModelsOf } from '../adminModels'
import type { AdminModelsPrompt } from '../adminModels'
import { readModelsList, versionNews } from '../upstream/modelsList'
import type { ModelInUse, ModelEntry, VersionNews } from '../upstream/modelsList'
import type { ModelsListStored, ModelsListStepResult } from '../ledgerModelsList'
import { readModelsRecordFrom } from '../ledgerDo'
import { readRecord } from './laidModels'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterLedger } from '../signaturesAdminLater'
import { checkAdmin } from '../admin/adminAuth'
import { MESSAGES, REFUSAL, isRecord, hasExactKeys } from './admin'

/** The provider's list is a free call; a reply slower than this is a failed check. */
export const MODELS_LIST_TIMEOUT_MS = 10_000

export interface AdminModelsListAnswer {
  lastGoodAtMs: number | null
  failed: boolean
  news: VersionNews
}

type ModelsListDeps = AdminRouteDeps & {
  laterLedger: AdminLaterLedger | null
  fetchImpl?: typeof fetch
}

/** Live prompt records under `prompt:`: name and stored JSON text (null when unreadable). As routes/adminLater.ts. */
async function promptRecordsOf(prompts: KVNamespace | undefined): Promise<AdminModelsPrompt[]> {
  if (prompts === undefined) return []
  const records: AdminModelsPrompt[] = []
  let cursor: string | undefined
  for (;;) {
    const page = cursor === undefined
      ? await prompts.list({ prefix: 'prompt:' })
      : await prompts.list({ prefix: 'prompt:', cursor })
    for (const key of page.keys) {
      let raw: string | null
      try {
        const value = await prompts.get(key.name, 'text')
        raw = typeof value === 'string' ? value : null
      } catch {
        raw = null
      }
      records.push({ name: key.name.slice('prompt:'.length), raw })
    }
    if (page.list_complete) break
    cursor = page.cursor
  }
  return records
}

/** The anthropic-version header value from the settings, '' when none is readable. */
function anthropicVersionOf(env: Env): string {
  try {
    const models = parseModelsConfig(env.MODELS_JSON)
    const block = models === null ? null : models.anthropic
    if (block !== null && typeof block === 'object' && 'version' in block && typeof block.version === 'string') {
      return block.version
    }
  } catch {
    // fall through to the legacy setting
  }
  try {
    const legacy = parseModelConfig(env.MODEL_CONFIG_JSON) as unknown as { anthropicVersion?: unknown } | null
    return legacy !== null && typeof legacy.anthropicVersion === 'string' ? legacy.anthropicVersion : ''
  } catch {
    return ''
  }
}

/** The models the current settings put to use: the model of each live prompt row /v1/admin/models shows. */
async function modelsInUse(env: Env, entries: readonly ModelEntry[] | null): Promise<ModelInUse[]> {
  let prompts: AdminModelsPrompt[]
  try {
    prompts = await promptRecordsOf(env.ARZI_PROMPTS)
  } catch {
    prompts = []
  }
  let prices: ReturnType<typeof parsePrices> | null
  try {
    prices = parsePrices(env.PRICES_JSON ?? '')
  } catch {
    prices = null
  }
  const models = parseModelsConfig(env.MODELS_JSON)
  const config = parseModelConfig(env.MODEL_CONFIG_JSON)
  const answer = adminModelsOf({
    month: '1970-01',
    prompts,
    models,
    config,
    prices,
    keys: { ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY, OPENAI_API_KEY: env.OPENAI_API_KEY },
    rows: null,
    // The saved settings record counts here as in every request; a failed read is the settings file.
    modelsRecord: await readRecord({ getModelsRecord: () => readModelsRecordFrom(env.USAGE_LEDGER) }),
  })
  const lineOf = new Map<string, string>()
  for (const entry of entries ?? []) if (entry.line !== null && !lineOf.has(entry.id)) lineOf.set(entry.id, entry.line)
  const inUse: ModelInUse[] = []
  const seen = new Set<string>()
  for (const row of answer.rows) {
    if (row.model === null || seen.has(row.model)) continue
    seen.add(row.model)
    inUse.push({ model: row.model, line: lineOf.get(row.model) ?? '' })
  }
  return inUse
}

/**
 * The route after checkAdmin: session is the verified admin. A bad body is 400 bad_request; no ledger is 404; a
 * refused session is that refusal; a rejected ledger is 503. Nothing is logged.
 */
export async function handleAdminModelsListWithSession(
  _req: Request, env: Env, deps: ModelsListDeps, session: AdminSessionClaim, body: unknown,
): Promise<Response> {
  const fail = (code: ErrorCode, message: string): Response =>
    deps.respond(ERROR_STATUS[code], { error: { code, message } })
  const refused = (reason: keyof typeof REFUSAL): Response => {
    const [code, message] = REFUSAL[reason]
    return fail(code, message)
  }
  const parse = (raw: unknown): { check: boolean } | null =>
    isRecord(raw) && hasExactKeys(raw, ['check']) && typeof raw.check === 'boolean' ? { check: raw.check } : null
  const parsed = parse(body)
  if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
  const ledger = deps.laterLedger
  if (ledger === null) return fail('not_found', MESSAGES.notFound)

  const step = async (s: Parameters<AdminLaterLedger['read']>[2]): Promise<ModelsListStepResult | Response> => {
    try {
      const answer = await ledger.read(session, deps.auth.nowMs(), s)
      if (!answer.ok) return refused(answer.reason)
      return answer.value as ModelsListStepResult
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  const reserved = await step({ view: 'modelsList', step: { step: 'reserve', check: parsed.check } })
  if (reserved instanceof Response) return reserved
  let current = reserved
  if (current.call) {
    let next: ModelsListStepResult | Response
    const apiKey = env.ANTHROPIC_API_KEY
    if (typeof apiKey !== 'string' || apiKey.trim() === '') {
      next = await step({ view: 'modelsList', step: { step: 'store', ok: false } })
    } else {
      const fetchImpl = deps.fetchImpl ?? fetch
      const read = await readModelsList({
        fetchImpl, apiKey, version: anthropicVersionOf(env), timeoutMs: MODELS_LIST_TIMEOUT_MS,
      }).catch(() => ({ ok: false as const }))
      next = read.ok
        ? await step({ view: 'modelsList', step: { step: 'store', ok: true, models: read.models } })
        : await step({ view: 'modelsList', step: { step: 'store', ok: false } })
    }
    if (next instanceof Response) return next
    current = next
  }
  const stored: ModelsListStored = current.stored
  const news: VersionNews = stored.entries === null
    ? { offered: [], warnings: [] }
    : versionNews(stored.entries, await modelsInUse(env, stored.entries), new Date(deps.auth.nowMs()).toISOString())
  const answer: AdminModelsListAnswer = { lastGoodAtMs: stored.lastGoodAtMs, failed: stored.failed, news }
  return deps.respond(200, answer)
}

/** The route with its own gate: checkAdmin first; any failure gets its 404 and nothing is read or called. */
export async function handleAdminModelsList(
  req: Request, env: Env, deps: ModelsListDeps,
): Promise<Response> {
  const gate = await checkAdmin(req, env, deps.auth, 'models-list' as Parameters<typeof checkAdmin>[3])
  if (!gate.ok) return gate.response
  const session = gate.admin
  if (session === null) {
    const code: ErrorCode = 'not_found'
    return deps.respond(ERROR_STATUS[code], { error: { code, message: MESSAGES.notFound } })
  }
  return handleAdminModelsListWithSession(req, env, deps, session, gate.body)
}
