// Deployment settings tests (S8-CONFIG).
//
// These read the two configuration files as data, the way Wrangler reads them, and prove what production needs:
// one public origin, the same limits and configuration in both places, every binding repeated in the production
// environment, and migrations that reach both. The site's build settings are read here too, so that the public
// addresses live in one test that fails when one of them drifts.
//
// No new package: the TOML reader below covers the small subset `wrangler.toml` uses (comments, `[tables]`,
// `[[arrays of tables]]`, quoted strings with the JSON escapes, booleans, numbers).
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const relayDir = resolve(here, '..')
const webDir = resolve(here, '../../../apps/web')

// ---------------------------------------------------------------------------------------------------------------
// A small TOML reader for the subset the file uses.

type Table = Record<string, unknown>

/** The line without its trailing comment; a `#` inside a quoted string is text, not a comment. */
function stripComment(line: string): string {
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (quoted) {
      if (ch === '\\') i += 1
      else if (ch === '"') quoted = false
    } else if (ch === '"') quoted = true
    else if (ch === '#') return line.slice(0, i)
  }
  return line
}

function parseValue(raw: string): unknown {
  const value = raw.trim()
  if (value.startsWith('"')) return JSON.parse(value) as unknown
  if (value.startsWith('[') && value.endsWith(']')) {
    // One line, no newlines: split on the commas outside quoted strings.
    const parts: string[] = []
    let quoted = false
    let from = 1
    for (let i = 1; i < value.length - 1; i += 1) {
      const ch = value[i]
      if (quoted) {
        if (ch === '\\') i += 1
        else if (ch === '"') quoted = false
      } else if (ch === '"') quoted = true
      else if (ch === ',') {
        parts.push(value.slice(from, i))
        from = i + 1
      }
    }
    parts.push(value.slice(from, -1))
    return parts
      .map((part) => part.trim())
      .filter((part) => part !== '')
      .map((part) => parseValue(part))
  }
  if (value === 'true') return true
  if (value === 'false') return false
  const number = Number(value)
  if (value !== '' && Number.isFinite(number)) return number
  throw new Error('unreadable TOML value: ' + value)
}

function parseToml(text: string): Table {
  const root: Table = {}
  let current: Table = root

  const child = (parent: Table, key: string): Table => {
    const existing = parent[key]
    if (existing === undefined) {
      const created: Table = {}
      parent[key] = created
      return created
    }
    if (typeof existing !== 'object' || existing === null || Array.isArray(existing)) {
      throw new Error('a value and a table share the name ' + key)
    }
    return existing as Table
  }

  const descend = (path: string[], array: boolean): Table => {
    let parent: Table = root
    for (const name of path.slice(0, -1)) parent = child(parent, name)
    const last = path[path.length - 1]
    if (last === undefined || last === '') throw new Error('empty table name')
    if (!array) return child(parent, last)
    const existing = parent[last]
    const list: unknown[] = Array.isArray(existing) ? existing : []
    if (existing === undefined) parent[last] = list
    const element: Table = {}
    list.push(element)
    return element
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripComment(rawLine).trim()
    if (line === '') continue
    if (line.startsWith('[[') && line.endsWith(']]')) {
      current = descend(line.slice(2, -2).trim().split('.'), true)
      continue
    }
    if (line.startsWith('[') && line.endsWith(']')) {
      current = descend(line.slice(1, -1).trim().split('.'), false)
      continue
    }
    const equals = line.indexOf('=')
    if (equals < 0) throw new Error('unreadable TOML line: ' + line)
    current[line.slice(0, equals).trim()] = parseValue(line.slice(equals + 1))
  }
  return root
}

const table = (parent: Table, key: string): Table => {
  const value = parent[key]
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('missing table ' + key)
  }
  return value as Table
}

const rowList = (parent: Table, key: string): Table[] => {
  const value = parent[key]
  if (!Array.isArray(value)) throw new Error('missing tables ' + key)
  return value as Table[]
}

const str = (parent: Table, key: string): string => {
  const value = parent[key]
  if (typeof value !== 'string') throw new Error('missing text ' + key)
  return value
}

/** The comma-separated origin list as written, without blanks. */
const origins = (value: string): string[] =>
  value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '')

// ---------------------------------------------------------------------------------------------------------------
// The files.

const toml = parseToml(readFileSync(join(relayDir, 'wrangler.toml'), 'utf8'))
const topVars = table(toml, 'vars')
const production = table(table(toml, 'env'), 'production')
const prodVars = table(production, 'vars')

const SITE_ORIGIN = 'https://arzi-cjf.pages.dev'
const RELAY_URL = 'https://arzi-relay.arzisupport.workers.dev'

/** `KEY=value` lines of a dotenv file, comments and blanks dropped. */
function dotenv(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) continue
    const equals = line.indexOf('=')
    if (equals < 0) continue
    out[line.slice(0, equals).trim()] = line.slice(equals + 1).trim()
  }
  return out
}

const webEnvText = readFileSync(join(webDir, '.env.production'), 'utf8')
const webEnv = dotenv(webEnvText)
const playwrightText = readFileSync(resolve(here, '../../../playwright.config.ts'), 'utf8')

// ---------------------------------------------------------------------------------------------------------------

describe('wrangler.toml: the production environment', () => {
  it('gives production its own Worker name and workers.dev address, and only there', () => {
    expect(str(toml, 'name')).toBe('arzi-relay-local')
    expect(toml.workers_dev).toBe(false)
    expect(str(production, 'name')).toBe('arzi-relay')
    expect(production.workers_dev).toBe(true)

    // No other table may switch the public address on: a stray `workers_dev = true` elsewhere would publish it.
    for (const name of Object.keys(toml)) {
      if (name === 'env') continue
      const value = toml[name]
      if (typeof value !== 'object' || value === null || Array.isArray(value)) continue
      expect({ table: name, workers_dev: (value as Table).workers_dev }).not.toEqual({ table: name, workers_dev: true })
    }
  })

  it('allows exactly the public site in production, and no local address', () => {
    expect(origins(str(prodVars, 'ALLOWED_ORIGINS'))).toEqual([SITE_ORIGIN])

    // Nothing in the production block carries a development origin, in any key.
    const written = JSON.stringify(production)
    expect(written.toLowerCase()).not.toContain('localhost')
    expect(written).not.toContain('127.0.0.1')
    for (const origin of origins(str(prodVars, 'ALLOWED_ORIGINS'))) {
      expect(origin.startsWith('https://')).toBe(true)
      expect(origin.endsWith('/')).toBe(false)
    }
  })

  it('keeps the local origins at the top level for local work', () => {
    expect(origins(str(topVars, 'ALLOWED_ORIGINS'))).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173'])
  })

  it('carries the same five JSON settings, unchanged and readable, in both places', () => {
    for (const key of ['LIMITS_JSON', 'MODEL_CONFIG_JSON', 'PRICES_JSON', 'IK_CONFIG_JSON', 'DICTATION_CONFIG_JSON']) {
      const written = str(prodVars, key)
      expect({ key, value: written }).toEqual({ key, value: str(topVars, key) })
      expect({ key, parsed: JSON.parse(written) }).toEqual({ key, parsed: JSON.parse(str(topVars, key)) })
    }
  })

  it('binds Workers AI for dictation at the top level and in production', () => {
    expect(str(table(toml, 'ai'), 'binding')).toBe('AI')
    expect(str(table(production, 'ai'), 'binding')).toBe('AI')
    expect(table(production, 'ai')).toEqual(table(toml, 'ai'))
  })

  it('ships dictation off in both places, with the two daily limits', () => {
    for (const vars of [topVars, prodVars]) {
      const config = JSON.parse(str(vars, 'DICTATION_CONFIG_JSON')) as Record<string, unknown>
      expect(config.enabled).toBe(false)
      expect(typeof config.model).toBe('string')
      expect(typeof config.maxChunkMs).toBe('number')
      expect(typeof config.maxAudioBase64Chars).toBe('number')
      expect(Array.isArray(config.allowedMime)).toBe(true)
      expect(typeof config.timeoutMs).toBe('number')

      const limits = JSON.parse(str(vars, 'LIMITS_JSON')) as Record<string, unknown>
      expect(limits.dictationSecondsPerDayPerAccount).toBe(1800)
      expect(limits.dictationSecondsPerDayTotal).toBe(12000)
    }
  })

  it('names the same settings in both places, with the public Google client id in production only', () => {
    expect(Object.keys(prodVars).sort()).toEqual(Object.keys(topVars).sort())
    expect(str(prodVars, 'GOOGLE_CLIENT_ID')).toMatch(/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/)
    expect(str(topVars, 'GOOGLE_CLIENT_ID')).toBe('placeholder.apps.googleusercontent.com')
  })

  it('repeats every binding of the top level, with the same names and the same classes', () => {
    const pairs = (parent: Table): { binding: string; id: string }[] =>
      rowList(parent, 'kv_namespaces').map((row) => ({ binding: str(row, 'binding'), id: str(row, 'id') }))
    expect(pairs(production)).toEqual(pairs(toml))

    const objects = (parent: Table): { name: string; class_name: string }[] =>
      rowList(table(parent, 'durable_objects'), 'bindings').map((row) => ({
        name: str(row, 'name'),
        class_name: str(row, 'class_name'),
      }))
    expect(objects(production)).toEqual(objects(toml))
    expect(objects(production)).toContainEqual({ name: 'USAGE_LEDGER', class_name: 'UsageLedgerDO' })

    // The ids stay placeholders: a real id never reaches this public repository.
    for (const row of pairs(production)) expect(row.id.startsWith('placeholder-')).toBe(true)
  })

  it('applies the migrations to production too, and to the top level', () => {
    expect(rowList(production, 'migrations')).toEqual(rowList(toml, 'migrations'))
    expect(rowList(production, 'migrations')).toContainEqual({ tag: 'v1', new_sqlite_classes: ['UsageLedgerDO'] })
  })
})

describe('apps/web/.env.production: the site of a build', () => {
  it('points the site at the public relay and signs in with the client id that the relay checks', () => {
    expect(webEnv['VITE_RELAY_URL']).toBe(RELAY_URL)
    expect(webEnv['VITE_GOOGLE_CLIENT_ID']).toBe(str(prodVars, 'GOOGLE_CLIENT_ID'))
    expect(webEnvText).not.toContain('localhost')
    expect(webEnvText).not.toContain('127.0.0.1')
  })

  it('is read by a production build and by no other mode, so the tests keep their own address', () => {
    expect(loadEnvFor('production')['VITE_RELAY_URL']).toBe(RELAY_URL)
    expect(loadEnvFor('test')['VITE_RELAY_URL']).toBeUndefined()
    expect(loadEnvFor('development')['VITE_RELAY_URL']).toBeUndefined()

    // The browser tests pin the local relay on the command line, which wins over any file.
    expect(playwrightText).toContain("VITE_RELAY_URL: 'http://127.0.0.1:8787'")
  })
})

// Vite ships with the workspace, so the real loader is used here instead of a copy of its rules.
interface ViteModule {
  loadEnv: (mode: string, dir: string, prefix: string) => Record<string, string>
}
const vite = (await import('vite')) as unknown as ViteModule

/**
 * The environment a tool sees in one mode, read the way Vite reads it: `.env.production` loads for a production
 * build only, `.env.test` for a test run and `.env.development` for the development server.
 */
function loadEnvFor(mode: string): Record<string, string> {
  return vite.loadEnv(mode, webDir, 'VITE_')
}
