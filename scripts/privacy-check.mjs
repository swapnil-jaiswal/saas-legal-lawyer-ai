/**
 * Privacy check for the Arzi repository.
 *
 * The repository is public, so nothing that identifies a real person or a real
 * secret may be committed to it. This module scans tracked text and reports
 * findings. `scanText` is pure; the CLI at the bottom of the file walks
 * `git ls-files` and exits 1 when it finds anything.
 *
 * Finding shape: { path, line, rule }
 * Rules: secret_file, private_key, api_key, email, phone, citation.
 */

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The only address tests and docs may use. */
export const ALLOWED_EMAILS = ['advocate@example.com']

/** Files that never carry a finding of a content rule: hashes and versions only. */
const LOCKFILE_PATTERN = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$/

/** Content rules that are meaningless in a lockfile. */
const LOCKFILE_EXEMPT_RULES = new Set(['email', 'api_key', 'private_key', 'phone', 'citation'])

/**
 * Marker strings are assembled here so this file does not contain them
 * literally; otherwise the check would flag its own source.
 */
const PRIVATE_KEY_MARKER = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ')
const ANTHROPIC_KEY_PREFIX = ['sk-', 'ant-'].join('')

const CONTENT_RULES = [
  { rule: 'private_key', pattern: new RegExp(escapeRegExp(PRIVATE_KEY_MARKER), 'g') },
  {
    rule: 'api_key',
    pattern: new RegExp(
      [
        escapeRegExp(ANTHROPIC_KEY_PREFIX) + '[A-Za-z0-9_-]{20,}',
        'AIza[0-9A-Za-z_-]{35}',
        'sk-[A-Za-z0-9]{32,}',
        'gh[pousr]_[A-Za-z0-9]{30,}',
        'AKIA[0-9A-Z]{16}',
        'xox[baprs]-[0-9A-Za-z-]{10,}',
      ].join('|'),
      'g',
    ),
  },
  { rule: 'email', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { rule: 'phone', pattern: /\+91[\s-]?[6-9]\d{9}\b/g },
  { rule: 'phone', pattern: /\+91[\s-]?[0-9][0-9 ()-]{6,}[0-9]/g },
  {
    rule: 'citation',
    pattern: /\(\d{4}\)\s+\d+\s+(?:SCC|SCR|AIR|CrLJ|SCALE|AC)\s+\d+/g,
  },
]

const SECRET_FILE_PATTERN = /(^|\/)(\.dev\.vars|\.env|\.env\.[A-Za-z0-9._-]+)$/

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** True when the path is a secret file, ignoring the checked-in examples. */
export function isSecretFile(path) {
  const name = basename(path)
  if (/\.example$/.test(name)) return false
  return SECRET_FILE_PATTERN.test(path)
}

function lineOf(text, index) {
  let line = 1
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1
  }
  return line
}

/** Drops findings the allow-list covers. Every entry must record its source. */
function isAllowed(finding, allow) {
  return allow.some((entry) => {
    if (!entry || typeof entry !== 'object') return false
    if (!entry.source) return false
    return entry.path === finding.path && entry.rule === finding.rule
  })
}

/**
 * Scans one file's text.
 * @param {string} path repository-relative path, forward slashes
 * @param {string} text file contents
 * @param {Array<{path: string, rule: string, source: string}>} [allow] allow-list entries
 * @returns {Array<{path: string, line: number, rule: string}>} findings
 */
export function scanText(path, text, allow = []) {
  const findings = []
  const seen = new Set()

  const push = (rule, index) => {
    const line = lineOf(text, index)
    const key = `${rule}:${line}`
    if (seen.has(key)) return
    seen.add(key)
    findings.push({ path, line, rule })
  }

  if (isSecretFile(path)) {
    push('secret_file', 0)
  }

  const lockfile = LOCKFILE_PATTERN.test(path)

  for (const { rule, pattern } of CONTENT_RULES) {
    if (lockfile && LOCKFILE_EXEMPT_RULES.has(rule)) continue
    pattern.lastIndex = 0
    for (const match of text.matchAll(pattern)) {
      if (rule === 'email') {
        const address = String(match[0]).toLowerCase()
        if (ALLOWED_EMAILS.some((allowed) => allowed.toLowerCase() === address)) continue
        // Placeholder domains still count as addresses, so tests stay obvious.
        if (address.endsWith('@example.com') && ALLOWED_EMAILS.includes(address)) continue
      }
      push(rule, match.index ?? 0)
    }
  }

  return findings.filter((finding) => !isAllowed(finding, allow))
}

/** Reads the allow-list file and refuses entries that do not record a source. */
export function loadAllowList(path) {
  let parsed
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return []
  }
  const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed.entries) ? parsed.entries : []
  for (const entry of entries) {
    if (!entry || typeof entry.path !== 'string' || typeof entry.rule !== 'string') {
      throw new Error(`${path}: every allow-list entry needs "path" and "rule"`)
    }
    if (typeof entry.source !== 'string' || entry.source.length === 0) {
      throw new Error(`${path}: allow-list entry for ${entry.path} does not record a source`)
    }
  }
  return entries
}

/** Lists tracked files relative to the repository root. */
export function listTrackedFiles(root) {
  const result = spawnSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`git ls-files failed in ${root}: ${result.stderr || ''}`.trim())
  }
  return result.stdout.split('\0').filter((name) => name.length > 0)
}

/** Scans every tracked text file under root. */
export function scanRepository(root, allow = []) {
  const findings = []
  for (const path of listTrackedFiles(root)) {
    let text
    try {
      text = readFileSync(join(root, path), 'utf8')
    } catch {
      continue
    }
    if (text.includes('\u0000')) continue
    findings.push(...scanText(path, text, allow))
  }
  return findings
}

function main() {
  const root = process.cwd()
  const allow = loadAllowList(join(root, 'scripts', 'privacy-allow.json'))
  const findings = scanRepository(root, allow)
  for (const finding of findings) {
    console.log(`${finding.path}:${finding.line} ${finding.rule}`)
  }
  console.log(`privacy: ${findings.length} findings`)
  process.exit(findings.length === 0 ? 0 : 1)
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (invokedDirectly) {
  main()
}
