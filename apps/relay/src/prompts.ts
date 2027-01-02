import type { CreatePromptStore, PromptName, PromptNameFor, PromptRecord } from './signatures'

/**
 * The drafting prompts live only in the private ARZI_PROMPTS namespace, one JSON record under `prompt:<name>`.
 * This store only ever reads. It never writes, never falls back to text kept in code, and treats a missing
 * namespace, unreadable JSON or an unexpected record shape as "no such prompt" so the route can answer
 * not_configured. `system.common` is a record of its own that the route prepends to the selected task record;
 * it never replaces the task text.
 */

const promptKey = (name: PromptName): string => 'prompt:' + name

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.length > 0

const isTier = (value: unknown): value is PromptRecord['tier'] => value === 'drafting' || value === 'light'

/** A stored prompt record as prompts.ts reads it, or null when it is damaged. Shared with adminModels.ts. */
export function parsePromptRecord(value: unknown): PromptRecord | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const fields = value as Record<string, unknown>
  if (!isNonEmptyString(fields.version)) return null
  if (!isNonEmptyString(fields.text)) return null
  if (!isTier(fields.tier)) return null
  if (!isNonEmptyString(fields.toolDescription)) return null
  const maxOutputTokens = fields.maxOutputTokens
  if (typeof maxOutputTokens !== 'number' || !Number.isSafeInteger(maxOutputTokens) || maxOutputTokens <= 0) return null
  return {
    version: fields.version,
    text: fields.text,
    tier: fields.tier,
    maxOutputTokens,
    toolDescription: fields.toolDescription,
  }
}

const toRecord = parsePromptRecord

export const createPromptStore: CreatePromptStore = (kv) => ({
  async get(name: PromptName): Promise<PromptRecord | null> {
    // Without the binding no prompt exists: a route that needs one is not configured, it does not improvise.
    if (kv === undefined) return null
    const raw = await kv.get(promptKey(name), 'text')
    if (typeof raw !== 'string') return null
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return null
    }
    return toRecord(parsed)
  },
})

/** Sections are built by code, so only the model-written sections ask for a prompt of their own. */
export const promptNameFor: PromptNameFor = (req) => {
  switch (req.task) {
    case 'extract':
      return 'extract'
    case 'support_check':
      return 'support_check'
    case 'revise_section':
      return req.reviseVersion === 2 ? 'revise.changes' : 'revise'
    case 'draft_section':
      return `section.${req.sectionId}`
  }
}
