/** Bindings and variables the relay reads from its environment. */
/** The one method of the Workers AI binding the relay uses, written by hand so tests pass a plain object. */
export interface AiBinding {
  run(model: string, inputs: { audio: string; language: string; initial_prompt: string; vad_filter?: boolean }): Promise<unknown>
}

export interface Env {
  /** Approved emails only. Usage counters and spend are in USAGE_LEDGER, never here. */
  ARZI_KV: KVNamespace
  /** The one SQLite-backed Durable Object (UsageLedgerDO) that holds usage counters, counted matter ids and spend. */
  USAGE_LEDGER: DurableObjectNamespace
  /** The real drafting prompts. They never leave the relay. */
  ARZI_PROMPTS?: KVNamespace
  /** Workers AI binding for dictation. The binding is the credential: no token lives in the repository. */
  AI?: AiBinding
  GOOGLE_CLIENT_ID: string
  /** Admin page v1: the separate Google client of /admin.html, a secret. Absent: every /v1/admin/* path is 404. */
  ADMIN_GOOGLE_CLIENT_ID?: string
  /** Admin nonce fix (AF1): HMAC secret of the stateless admin nonce. Absent: every /v1/admin/* path is 404. */
  ADMIN_NONCE_SECRET?: string
  /** Comma-separated list of origins the site may call from. */
  ALLOWED_ORIGINS: string
  /** JSON that parses to the Limits shape; must match wrangler.toml. */
  LIMITS_JSON: string
  RELEASE_VERSION: string
  /** Secrets, stage 2 and 3. Absent until the owner sets them. */
  ANTHROPIC_API_KEY?: string
  /** PROV: the OpenAI key, a secret like the one above. Used only when MODELS_JSON names openai for a use. */
  OPENAI_API_KEY?: string
  INDIAN_KANOON_API_TOKEN?: string
  /** One sign-in (docs/ONE_SIGN_IN.md): the Google client's secret, and base64 of 32 random bytes that seal a grant. */
  GOOGLE_CLIENT_SECRET?: string
  GRANT_KEY?: string
  /** Plain variables in wrangler.toml [vars], not secrets: prices and configuration are not keys. */
  PRICES_JSON?: string
  /** Private deployment configuration. Missing or invalid values disable the affected route. */
  MODEL_CONFIG_JSON?: string
  /** PROV: provider and model for each use (signaturesProvider.ts). When absent, MODEL_CONFIG_JSON works as before. */
  MODELS_JSON?: string
  IK_CONFIG_JSON?: string
  /** Dictation settings and limits: missing or invalid values keep dictation off (503 not_configured). */
  DICTATION_CONFIG_JSON?: string
}
