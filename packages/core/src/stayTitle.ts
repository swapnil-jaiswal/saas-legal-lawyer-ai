// Per-document stay title override (piece p6-stay-title): the lines of the stay application title live in the court
// template part "stayTitle". A draft may keep its own lines under an extension key of the matter body, the same way a
// draft keeps its page settings (pageFormat.ts, pageSets.ts). Pure: no I/O, no clock, no DOM.
//
// DECISIONS
// 1. Storage. The override is kept in the matter body under STAY_TITLE_OVERRIDE_KEY ('stayTitle') as
//    { kind: 'arzi-stay-title', version: 1, lines: string[] }. The key is not one matterOps names, so parseMatterBody
//    keeps it as an extension field, untouched; the body syncs and goes into the backup with the draft.
// 2. Reading is tolerant. A missing or damaged value reads as null and the draft prints the court default. A bad entry
//    inside lines is dropped on its own and the rest is kept.
// 3. Laying over the template. applyStayTitleOverride never changes the template it is given. With no override it
//    returns the template itself, so the printed file is byte-for-byte as before. With one it replaces only
//    parts.stayTitle.lines on a copy; the block's heading and alignment stay as the template has them.
// 4. Reset removes the key (withStayTitleOverride(matter, null)). A draft made before this feature has no key and
//    prints exactly as before.
// 5. Placeholders in a line are the template's own (courtFormat.ts TEMPLATE_PLACEHOLDERS), filled by parts.ts as
//    before. The editor explains the ones a stay title commonly uses in plain words; any token outside the template
//    grammar is reported as placeholder_missing by parts.ts and prints as underscores (parts.ts BLANK_DETAIL), as it
//    always did. Which tokens are known comes from TEMPLATE_PLACEHOLDERS itself, so the two lists cannot drift.
import { TEMPLATE_PLACEHOLDERS } from './courtFormat'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'
import { hasVisibleText } from './visibleText'

export const STAY_TITLE_OVERRIDE_KEY = 'stayTitle' as const
export const STAY_TITLE_KIND = 'arzi-stay-title' as const
export const STAY_TITLE_VERSION = 1 as const
export const MAX_STAY_TITLE_LINES = 40
export const MAX_STAY_TITLE_LINE_LENGTH = 300

export interface StayTitleOverride {
  kind: typeof STAY_TITLE_KIND
  version: typeof STAY_TITLE_VERSION
  lines: readonly string[]
}

/** One placeholder a title line may hold, with the catalogue key of its plain-words explanation. */
export interface StayTitlePlaceholder {
  token: `{{${string}}}`
  name: string
  descriptionKey: string
}

export const STAY_TITLE_PLACEHOLDERS: readonly StayTitlePlaceholder[] = [
  { token: '{{court}}', name: 'court', descriptionKey: 'stay_title.ph_court' },
  { token: '{{bench}}', name: 'bench', descriptionKey: 'stay_title.ph_bench' },
  { token: '{{application_number}}', name: 'application_number',
    descriptionKey: 'stay_title.ph_application_number' },
  { token: '{{case_number}}', name: 'case_number', descriptionKey: 'stay_title.ph_case_number' },
  { token: '{{parties}}', name: 'parties', descriptionKey: 'stay_title.ph_parties' },
  { token: '{{petitioners}}', name: 'petitioners', descriptionKey: 'stay_title.ph_petitioners' },
  { token: '{{respondents}}', name: 'respondents', descriptionKey: 'stay_title.ph_respondents' },
]

const PLACEHOLDER_TOKEN = /\{\{[^{}]*\}\}/g
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const cleanLine = (line: string): string =>
  line.length > MAX_STAY_TITLE_LINE_LENGTH ? line.slice(0, MAX_STAY_TITLE_LINE_LENGTH) : line

/** Reads the stored lines tolerantly: a bad entry is dropped on its own, the rest is kept. Null when not a list. */
export const parseStayTitleLines = (raw: unknown): string[] | null => {
  if (!Array.isArray(raw)) return null
  const lines: string[] = []
  for (const entry of raw) {
    if (typeof entry !== 'string' || lines.length >= MAX_STAY_TITLE_LINES) continue
    lines.push(cleanLine(entry))
  }
  return lines
}

/** Reads a stored override shape. Null when absent or damaged. */
export const parseStayTitleOverride = (raw: unknown): string[] | null => {
  if (!isRecord(raw)) return null
  if (raw.kind !== STAY_TITLE_KIND || raw.version !== STAY_TITLE_VERSION) return null
  return parseStayTitleLines(raw.lines)
}

/** One draft's override, read from the matter body's extension key. Null when absent or damaged. */
export const readStayTitleOverride = (matter: unknown): StayTitleOverride | null => {
  if (!isRecord(matter)) return null
  const raw = matter[STAY_TITLE_OVERRIDE_KEY]
  const lines = parseStayTitleOverride(raw)
  if (lines === null) return null
  return { kind: STAY_TITLE_KIND, version: STAY_TITLE_VERSION, lines }
}

/** The matter with its override set to these lines, or with the key removed when lines is null (reset). */
export const withStayTitleOverride = (matter: MatterBodyV1, lines: readonly string[] | null): MatterBodyV1 => {
  const body = { ...(matter as unknown as Record<string, unknown>) } as unknown as MatterBodyV1 & Record<string, unknown>
  if (lines === null) {
    delete body[STAY_TITLE_OVERRIDE_KEY]
    return body
  }
  const stored: StayTitleOverride = {
    kind: STAY_TITLE_KIND, version: STAY_TITLE_VERSION,
    lines: parseStayTitleLines(Array.from(lines)) ?? [],
  }
  body[STAY_TITLE_OVERRIDE_KEY] = stored
  return body
}

/** The shipped lines of the template's stay title: what the editor shows and resets to. */
export const defaultStayTitleLines = (template: CourtTemplateV1): readonly string[] =>
  [...template.parts.stayTitle.lines]

export const sameStayTitleLines = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((line, index) => line === b[index])

/** True when the lines hold a visible line of their own; an all-blank override is no override of the title. */
export const stayTitleHasBody = (lines: readonly string[]): boolean => lines.some((line) => hasVisibleText(line))

/** The template with the draft's lines laid over the stay title part, or the template itself when there is none. */
export const applyStayTitleOverride = (template: CourtTemplateV1, override: StayTitleOverride | null): CourtTemplateV1 => {
  if (override === null || !stayTitleHasBody(override.lines)) return template
  const copy = structuredClone(template)
  copy.parts.stayTitle = { ...copy.parts.stayTitle, lines: [...override.lines] }
  return copy
}

const KNOWN_TOKENS: ReadonlySet<string> = new Set<string>(TEMPLATE_PLACEHOLDERS)

/** The catalogue placeholders the court template uses in its own text: the editor offers only these. */
export const stayTitlePlaceholdersFor = (template: CourtTemplateV1): StayTitlePlaceholder[] => {
  const text = JSON.stringify(template)
  return STAY_TITLE_PLACEHOLDERS.filter((entry) => text.includes(entry.token))
}

/** Tokens in these lines that the stay title does not fill, in the order they first appear. */
export const unknownStayTitlePlaceholders = (lines: readonly string[]): string[] => {
  const found: string[] = []
  for (const line of lines) {
    for (const token of line.match(PLACEHOLDER_TOKEN) ?? []) {
      const canonical = token.replace(/^\{\{\s*/, '{{').replace(/\s*\}\}$/, '}}')
      if (!KNOWN_TOKENS.has(canonical) && !found.includes(token)) found.push(token)
    }
  }
  return found
}
