/** Bindings and variables the relay reads from its environment. */
export interface Env {
  /** Allow-list, quotas and counters. Email addresses and counts only. */
  ARZI_KV: KVNamespace
  /** The real drafting prompts. They never leave the relay. */
  ARZI_PROMPTS: KVNamespace
  GOOGLE_CLIENT_ID: string
  ALLOWED_ORIGINS: string
  LIMITS_JSON: string
  RELEASE_VERSION: string
}
