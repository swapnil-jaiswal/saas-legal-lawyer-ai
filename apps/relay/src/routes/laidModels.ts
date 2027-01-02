// M2c: one place that lays the stored model settings record over this request's settings (modelsRecord.ts), so the
// model route, the reading route, the reading estimate and the largest-call bound all read the record the same way.
// Nothing here throws: a failed ledger read is the settings file and one neutral log line, without content.
import type { Prices } from '@arzi/core/types'
import type { ModelConfig, UsageLedger } from '../signatures'
import { withModelsRecord } from '../modelsRecord'
import type { ModelTaskName, ModelsConfig } from '../signaturesProvider'

export interface LaidModels {
  /** The models config after the record is laid over it (null: the settings file names no models config). */
  models: ModelsConfig | null
  /** The prices after the record is laid over them. */
  prices: Prices | null
  /** True when this task goes through resolveModel on these laid settings. */
  usesModels(task: ModelTaskName): boolean
}

/** Lays the stored record text over the settings given. Only a covered task on the legacy path takes the models path. */
export function layModels(baseModels: ModelsConfig | null, basePrices: Prices | null,
  legacyConfig: ModelConfig | null, raw: string | null): LaidModels {
  const laid = withModelsRecord(baseModels, basePrices, raw, legacyConfig)
  return {
    models: laid.models,
    prices: laid.prices,
    // MODELS_JSON present: every task already takes the models path, the covered ones on the laid settings.
    usesModels: (task) => baseModels !== null || laid.covers.includes(task),
  }
}

/** One neutral line when the ledger could not be read: no key, no value, no text. */
const logReadFailed = (): void => {
  // eslint-disable-next-line no-console -- the one neutral line for a failed models record read
  console.error(JSON.stringify({ event: 'models_record_unreadable' }))
}

/** Reads the stored record text once for this request. A ledger without the read, or a failed read, is null. */
export function readRecord(ledger: Pick<UsageLedger, 'getModelsRecord'> | null | undefined):
  Promise<string | null> {
  if (ledger === null || ledger === undefined || typeof ledger.getModelsRecord !== 'function') {
    return Promise.resolve(null)
  }
  return ledger.getModelsRecord().catch(() => {
    logReadFailed()
    return null
  })
}
