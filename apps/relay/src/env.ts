/** Bindings and variables the relay reads from its environment. */
export interface Env {
  /** Allow-list, quotas and counters. Email addresses and counts only. */
  ARZI_KV: KVNamespace
  /** The real drafting prompts. They never leave the relay. */
  ARZI_PROMPTS?: KVNamespace
  GOOGLE_CLIENT_ID: string
  /** Comma-separated list of origins the site may call from. */
  ALLOWED_ORIGINS: string
  /** JSON that parses to the Limits shape; must match wrangler.toml. */
  LIMITS_JSON: string
  RELEASE_VERSION: string
  /** Secrets, stage 2 and 3. Absent until the owner sets them. */
  ANTHROPIC_API_KEY?: string
  INDIAN_KANOON_API_TOKEN?: string
  PRICES_JSON?: string
}
