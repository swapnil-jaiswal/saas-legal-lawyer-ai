// M3b: the stored result of the AI versions check (its own key) and the one ledger step that says whether a call
// may be made and records the try. Pure: no clock, no I/O. A stored value that cannot be read is treated as none.
// Stored shape: { v: 1, lastGoodAtMs, lastTryAtMs, failed, entries } where entries is the last good list
// (ModelEntry[] from upstream/modelsList.ts) or null. Never changed by the step, only by storing a new result.
import type { ModelEntry } from './upstream/modelsList'

/** The one key: the stored AI versions check result. */
export const MODELS_LIST_KEY = 'admin:modelsList'
/** An automatic check (page opened, check false) calls only when the last try, good or failed, is older than this. */
export const MODELS_LIST_REFRESH_MS = 24 * 60 * 60 * 1000
/** "Check now" (check true) calls at most once in this gap. */
export const MODELS_LIST_MANUAL_GAP_MS = 60 * 1000

export interface ModelsListStored {
  lastGoodAtMs: number | null
  lastTryAtMs: number | null
  failed: boolean
  entries: ModelEntry[] | null
}

export type ModelsListStep =
  | { step: 'reserve'; check: boolean }
  | { step: 'store'; ok: true; models: ModelEntry[] }
  | { step: 'store'; ok: false }

export interface ModelsListStepResult {
  stored: ModelsListStored
  /** True only on a reserve step that may call the provider now. */
  call: boolean
}

const NONE: ModelsListStored = { lastGoodAtMs: null, lastTryAtMs: null, failed: false, entries: null }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isEntry = (value: unknown): value is ModelEntry =>
  isRecord(value) && typeof value.id === 'string' && typeof value.displayName === 'string'
  && (value.line === null || typeof value.line === 'string') && typeof value.lifecycle === 'string'
  && (value.createdAt === null || typeof value.createdAt === 'string')
  && (value.deprecatedAt === null || typeof value.deprecatedAt === 'string')
  && (value.retiresAt === null || typeof value.retiresAt === 'string')
  && typeof value.structuredOutputs === 'boolean'

/** The stored result, or none when missing or unreadable (never throws). Pure. */
export function readModelsListStored(values: ReadonlyMap<string, unknown>): ModelsListStored {
  const raw = values.get(MODELS_LIST_KEY)
  if (!isRecord(raw)) return { ...NONE }
  const { lastGoodAtMs, lastTryAtMs, failed, entries } = raw
  if (lastGoodAtMs !== null && !isAmount(lastGoodAtMs)) return { ...NONE }
  if (lastTryAtMs !== null && !isAmount(lastTryAtMs)) return { ...NONE }
  if (typeof failed !== 'boolean') return { ...NONE }
  if (entries !== null && !(Array.isArray(entries) && entries.every(isEntry))) return { ...NONE }
  return {
    lastGoodAtMs: lastGoodAtMs as number | null,
    lastTryAtMs: lastTryAtMs as number | null,
    failed,
    entries: entries === null ? null : (entries as ModelEntry[]).map((e) => ({ ...e })),
  }
}

/**
 * One ledger step. reserve: decides whether a call may be made now and, when it may, stores lastTryAtMs in the
 * same step, so two presses make one call. check true ("Check now"): at most once in MODELS_LIST_MANUAL_GAP_MS
 * from the last try. check false: only when nothing was tried yet or the last try is older than
 * MODELS_LIST_REFRESH_MS. store: a good result sets lastGoodAtMs, entries and failed false; a failed try keeps
 * the old lastGoodAtMs and entries and sets failed true. A damaged stored value reads as none and is replaced.
 */
export function applyModelsListStep(
  values: ReadonlyMap<string, unknown>,
  step: ModelsListStep,
  nowMs: number,
): { result: ModelsListStepResult; writes: Map<string, unknown> } {
  const stored = readModelsListStored(values)
  const writes = new Map<string, unknown>()
  if (step.step === 'reserve') {
    const due = step.check
      ? stored.lastTryAtMs === null || nowMs - stored.lastTryAtMs >= MODELS_LIST_MANUAL_GAP_MS
      : stored.lastTryAtMs === null || nowMs - stored.lastTryAtMs >= MODELS_LIST_REFRESH_MS
    if (!due) return { result: { stored, call: false }, writes }
    const next: ModelsListStored = { ...stored, lastTryAtMs: nowMs }
    writes.set(MODELS_LIST_KEY, { v: 1, ...next })
    return { result: { stored: next, call: true }, writes }
  }
  const next: ModelsListStored = step.ok
    ? { lastGoodAtMs: nowMs, lastTryAtMs: nowMs, failed: false, entries: step.models }
    : { ...stored, lastTryAtMs: nowMs, failed: true }
  writes.set(MODELS_LIST_KEY, { v: 1, ...next })
  return { result: { stored: next, call: false }, writes }
}
