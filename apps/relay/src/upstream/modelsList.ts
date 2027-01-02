// M3a: reading the provider's list of AI versions, and the news for the versions a deployment uses.
// Two pure parts (parseModelsPage, versionNews) and one thin reader with fetch passed in (readModelsList).
// No screen words here: a warning carries a kind and a date, and the page writes the words. Nothing here stores,
// logs, shows a key or changes any record; the reader sends one free GET per page with no body.
import { indiaDayOf } from '@arzi/core/indiaTime'
import { MODEL_PROVIDER_HOST } from './providerAddress'

/** One model entry as the provider's list holds it, trimmed to what this piece reads. */
export interface ModelEntry {
  id: string
  displayName: string
  line: string | null
  lifecycle: string
  createdAt: string | null
  deprecatedAt: string | null
  retiresAt: string | null
  structuredOutputs: boolean
}

export type ModelsPage =
  | { ok: true; models: ModelEntry[]; hasMore: boolean; lastId: string | null }
  | { ok: false }

export type WarningKind = 'stops_on' | 'date_passed' | 'stopped' | 'not_listed'

export interface VersionWarning {
  model: string
  kind: WarningKind
  /** The retirement day in Indian date form (1 Feb 2027), or null when the kind carries no date. */
  date: string | null
}

export interface OfferedVersion {
  id: string
  displayName: string
  line: string
  /** The provider's created_at, kept as given. */
  createdAt: string
}

export interface VersionNews {
  offered: OfferedVersion[]
  warnings: VersionWarning[]
}

export interface ModelInUse {
  model: string
  line: string
}

export interface ReadModelsListInput {
  fetchImpl: (url: string, init: RequestInit) => Promise<Response>
  apiKey: string
  version: string
  timeoutMs: number
}

export type ReadModelsListResult = { ok: true; models: ModelEntry[] } | { ok: false }

/** The provider asks for at most 1,000 models a page, and a check stops after this many pages. */
export const MODELS_PAGE_LIMIT = 1000
export const MAX_MODELS_PAGES = 10

// The list must name retired models too, or a version in use that retired would silently disappear from the answer.
const MODELS_URL =
  `https://${MODEL_PROVIDER_HOST}/v1/models?limit=${MODELS_PAGE_LIMIT}`
  + '&lifecycle[]=active&lifecycle[]=deprecated&lifecycle[]=retired'

const UNKNOWN_DAY = '1970-01-01'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const nonEmptyText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

const nullableText = (value: unknown): string | null => (typeof value === 'string' ? value : null)

const readModel = (raw: unknown): ModelEntry | null => {
  if (!isPlainObject(raw)) return null
  const id = nonEmptyText(raw.id)
  if (id === null) return null
  // A row without its display name is not a model the page could ever show as offered.
  if (typeof raw.display_name !== 'string') return null
  const capabilities = isPlainObject(raw.capabilities) ? raw.capabilities : null
  const structuredOutputs = capabilities !== null && isPlainObject(capabilities.structured_outputs)
    ? capabilities.structured_outputs.supported === true
    : false
  return {
    id,
    displayName: raw.display_name,
    line: nonEmptyText(raw.line),
    lifecycle: typeof raw.lifecycle === 'string' ? raw.lifecycle : '',
    createdAt: nullableText(raw.created_at),
    deprecatedAt: nullableText(raw.deprecated_at),
    retiresAt: nullableText(raw.retires_at),
    structuredOutputs,
  }
}

/**
 * One page of the provider's list. A body that is not JSON, or is JSON of another shape, is unreadable: { ok: false }.
 * A page that says there is more without a last id is unreadable too. `line: null` stays null; it is never guessed.
 */
export const parseModelsPage = (body: unknown): ModelsPage => {
  if (!isPlainObject(body)) return { ok: false }
  if (!Array.isArray(body.data) || typeof body.has_more !== 'boolean') return { ok: false }
  const models: ModelEntry[] = []
  for (const raw of body.data) {
    const model = readModel(raw)
    if (model === null) return { ok: false }
    models.push(model)
  }
  const lastId = nonEmptyText(body.last_id)
  if (body.has_more && lastId === null) return { ok: false }
  return { ok: true, models, hasMore: body.has_more, lastId }
}

/** The Indian calendar day (YYYY-MM-DD) of a real timestamp, or null when it is missing or not a time. */
const indiaDayFromText = (text: string | null): string | null => {
  if (text === null) return null
  const ms = Date.parse(text)
  return Number.isFinite(ms) ? indiaDayOf(ms) : null
}

/** 2027-02-01 as the admin screens write an Indian day: 1 Feb 2027. */
const indianDate = (isoDay: string): string => {
  const parts = isoDay.split('-')
  const month = MONTHS[Number(parts[1]) - 1] ?? ''
  return `${Number(parts[2])} ${month} ${parts[0]}`
}

/** A created_at the provider could really mean: a real time that is not the 1 January 1970 placeholder. */
const knownCreatedDay = (text: string | null): string | null => {
  const day = indiaDayFromText(text)
  return day === null || day === UNKNOWN_DAY ? null : day
}

/**
 * The news for the versions in use against one read of the list.
 * - A version in use that is missing from the list is `not_listed`.
 * - `retired` is `stopped`; a retirement date already behind today, while lifecycle is not retired, is `date_passed`;
 *   any other retirement date is `stops_on`. Only lifecycle says a version has stopped, never the date alone.
 * - Offered: an active model of the same line, closed to none, with structured outputs, whose created_at is known
 *   and later than the created_at of the version in use on that line. Same list of ids in the list's order.
 */
export const versionNews = (
  list: readonly ModelEntry[],
  inUse: readonly ModelInUse[],
  now: string,
): VersionNews => {
  const nowDay = indiaDayFromText(now)
  const byId = new Map<string, ModelEntry>()
  for (const entry of list) {
    if (!byId.has(entry.id)) byId.set(entry.id, entry)
  }
  const offered: OfferedVersion[] = []
  const offeredIds = new Set<string>()
  const warnings: VersionWarning[] = []
  const warned = new Set<string>()

  for (const use of inUse) {
    const current = byId.get(use.model)
    if (current === undefined) {
      if (!warned.has(use.model)) {
        warned.add(use.model)
        warnings.push({ model: use.model, kind: 'not_listed', date: null })
      }
      continue
    }
    if (!warned.has(use.model)) {
      const retireDay = indiaDayFromText(current.retiresAt)
      if (current.lifecycle === 'retired') {
        warned.add(use.model)
        warnings.push({ model: use.model, kind: 'stopped', date: retireDay === null ? null : indianDate(retireDay) })
      } else if (retireDay !== null && nowDay !== null && retireDay < nowDay) {
        warned.add(use.model)
        warnings.push({ model: use.model, kind: 'date_passed', date: indianDate(retireDay) })
      } else if (retireDay !== null) {
        warned.add(use.model)
        warnings.push({ model: use.model, kind: 'stops_on', date: indianDate(retireDay) })
      }
    }

    const line = use.line.trim()
    const baseDay = knownCreatedDay(current.createdAt)
    if (line === '' || baseDay === null) continue
    for (const entry of list) {
      if (entry.id === use.model) continue
      if (entry.lifecycle !== 'active' || !entry.structuredOutputs) continue
      if (entry.line === null || entry.line !== line) continue
      if (entry.createdAt === null) continue
      const day = knownCreatedDay(entry.createdAt)
      if (day === null || day <= baseDay) continue
      if (offeredIds.has(entry.id)) continue
      offeredIds.add(entry.id)
      offered.push({ id: entry.id, displayName: entry.displayName, line: entry.line, createdAt: entry.createdAt })
    }
  }
  return { offered, warnings }
}

const TIMED_OUT = Symbol('timeout')

/**
 * Reads every page of the list, one free GET at a time, with no body and the key only in the header.
 * Any failure gives { ok: false } and leaves the caller's stored result alone: an HTTP error, a body that is not
 * JSON, an unreadable page, an empty list, a reply slower than timeoutMs, or more than MAX_MODELS_PAGES pages.
 * A redirect is not followed, so the key never travels to another address. Nothing is logged or kept.
 */
export const readModelsList = async (input: ReadModelsListInput): Promise<ReadModelsListResult> => {
  const { fetchImpl, apiKey, version, timeoutMs } = input
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve(TIMED_OUT)
    }, timeoutMs)
  })

  const readAll = async (): Promise<ModelEntry[] | null> => {
    const models: ModelEntry[] = []
    let afterId: string | null = null
    for (let page = 1; page <= MAX_MODELS_PAGES; page += 1) {
      const url = afterId === null ? MODELS_URL : `${MODELS_URL}&after_id=${encodeURIComponent(afterId)}`
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: { 'x-api-key': apiKey, 'anthropic-version': version },
        redirect: 'manual',
        signal: controller.signal,
      })
      if (!response.ok) return null
      const text = await response.text()
      let body: unknown
      try {
        body = JSON.parse(text) as unknown
      } catch {
        return null
      }
      const parsed = parseModelsPage(body)
      if (!parsed.ok) return null
      models.push(...parsed.models)
      if (!parsed.hasMore) return models.length === 0 ? null : models
      if (parsed.lastId === null) return null
      afterId = parsed.lastId
    }
    // The tenth page still said there is more: more than ten pages counts as a failed check.
    return null
  }

  let result: ModelEntry[] | null | typeof TIMED_OUT
  try {
    result = await Promise.race([readAll(), timeout])
  } catch {
    result = null
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
  if (result === TIMED_OUT || result === null) return { ok: false }
  return { ok: true, models: result }
}
