/**
 * Privacy check for the Arzi repository.
 *
 * The repository is public, so nothing that identifies a real person or a real
 * secret may be committed to it. This module scans tracked text and reports
 * findings. `scanText` is pure; the CLI at the bottom of the file walks
 * `git ls-files` and exits 1 when it finds anything.
 *
 * Finding shape: { path, line, rule }
 * Rules: secret_file, private_key, api_key, email, phone, citation,
 * binary_document.
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The only address tests and docs may use. */
export const ALLOWED_EMAILS = ['advocate@example.com']

/** Rule names, kept in one place so the allow-list can reason about them. */
const RULE = {
  secretFile: 'secret_file',
  privateKey: 'private_key',
  apiKey: 'api_key',
  email: 'email',
  phone: 'phone',
  citation: 'citation',
  binaryDocument: 'binary_document',
}

/**
 * A secret can never be excused by the allow-list: an entry that tries is a
 * mistake, not an exception.
 */
const NEVER_ALLOWABLE_RULES = new Set([RULE.secretFile, RULE.privateKey, RULE.apiKey])

/** These rules only clear the exact text named in the entry's `match`. */
const MATCH_REQUIRED_RULES = new Set([RULE.email, RULE.phone, RULE.citation])

/** Files whose text cannot be scanned, so they are findings by name. */
const BINARY_DOCUMENT_EXTENSIONS = new Set(['.doc', '.docx', '.dotx', '.pdf', '.xlsx', '.zip'])

/**
 * Marker strings are assembled here so this file does not contain them
 * literally; otherwise the check would flag its own source. The middle allows
 * any words between BEGIN and PRIVATE KEY, which covers RSA, EC, OPENSSH,
 * ENCRYPTED and the PGP "... PRIVATE KEY BLOCK-----" header.
 */
const KEY_BLOCK_OPEN = ['-----BEGIN', ''].join(' ')
const KEY_BLOCK_MIDDLE = '(?:[A-Z0-9]+ )*'
const KEY_BLOCK_BASE = ['PRIVATE', 'KEY'].join(' ')
const KEY_BLOCK_BLOCK = '(?: BLOCK)?'
const KEY_BLOCK_DASHES = '-----'
const ANTHROPIC_KEY_PREFIX = ['sk-', 'ant-'].join('')
const PROJECT_KEY_PREFIX = ['sk-', 'proj-'].join('')
const GOOGLE_CLIENT_SECRET_PREFIX = ['GOCS', 'PX-'].join('')
const GITHUB_PAT_PREFIX = ['github', '_pat_'].join('')
const JWT_SHARED_PREFIX = ['ey', 'J'].join('')

const PRIVATE_KEY_PATTERN =
  escapeRegExp(KEY_BLOCK_OPEN) +
  KEY_BLOCK_MIDDLE +
  escapeRegExp(KEY_BLOCK_BASE) +
  KEY_BLOCK_BLOCK +
  escapeRegExp(KEY_BLOCK_DASHES)

/** Key shapes we recognize. Prefixes above are assembled; the rest stay regex. */
const API_KEY_PATTERNS = [
  escapeRegExp(ANTHROPIC_KEY_PREFIX) + '[A-Za-z0-9_-]{20,}',
  escapeRegExp(PROJECT_KEY_PREFIX) + '[A-Za-z0-9_-]{20,}',
  escapeRegExp(GOOGLE_CLIENT_SECRET_PREFIX) + '[A-Za-z0-9_-]{20,}',
  escapeRegExp(GITHUB_PAT_PREFIX) + '[A-Za-z0-9_]{20,}',
  'AIza[0-9A-Za-z_-]{35}',
  'sk-[A-Za-z0-9]{32,}',
  'gh[pousr]_[A-Za-z0-9]{30,}',
  'AKIA[0-9A-Z]{16}',
  'xox[baprs]-[0-9A-Za-z-]{10,}',
  // Two dot-separated base64url parts that both start with the JWT prefix,
  // then a signature.
  '\\b' + escapeRegExp(JWT_SHARED_PREFIX) + '[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+',
  // npm automation tokens.
  '\\bnpm_[A-Za-z0-9]{20,}',
  // Google OAuth access tokens.
  '\\bya29\\.[A-Za-z0-9_-]{10,}',
]

/**
 * Any name ending in KEY, TOKEN, SECRET or PASSWORD (any case, joined with _ or
 * -) assigned a literal-looking value through = or :. The value is captured so
 * placeholders, function calls and plain type names can be ignored.
 */
const ASSIGNED_SECRET_PATTERN = new RegExp(
  '\\b[A-Za-z0-9_-]*(?:KEY|TOKEN|SECRET|PASSWORD)["\'`]?\\s*[:=]\\s*["\'`]?([A-Za-z0-9_-]{16,})',
  'gi',
)

/** Citation shapes: reporter-first, neutral citations and the AIR form. */
const CITATION_PATTERNS = [
  '\\(\\d{4}\\)\\s+\\d+\\s+(?:SCC|SCR|AIR|CrLJ|SCALE|AC)\\s+\\d+',
  '\\bAIR\\s+\\d{4}\\s+(?:[A-Z]{2,6}|All|[A-Z][a-z]{2,5})\\s+\\d+',
  '\\b\\d{4}\\s+SCC\\s+OnLine\\s+[A-Za-z]{2,10}\\s+\\d+',
  '\\b\\d{4}:(?:AHC(?:-LKO)?):\\d+',
  '\\b\\d{4}\\s+\\(\\d+\\)\\s+(?:ADJ|AWC|UPLBEC|LCD)\\s+\\d+',
  '\\[\\d{4}\\]\\s+\\d+\\s+SCR\\s+\\d+',
  '\\(\\d{4}\\)\\s+\\d+\\s+All\\s+LJ\\s+\\d+',
  '\\b\\d{4}\\s+(?:Cri\\s+LJ|CrLJ)\\s+\\d+',
  '\\bMANU/[A-Z]{2}/\\d+/\\d{4}',
  '\\b\\d{4}\\s+INSC\\s+\\d+',
]

/** Ten digits from 6-9, optionally after 0, 91 or +91, split after the fifth. */
const PHONE_MOBILE_PATTERN =
  /(?<![\w.])(?:\+?91[\s-]?|0[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\w|\.\d)/g

/** 0, a 2-4 digit STD code, a space or hyphen, then 6-8 digits. */
const PHONE_LANDLINE_PATTERN = /(?<![\w.])0\d{2,4}[\s-]\d{6,8}(?!\w|\.\d)/g

/** The same landline shape written with an explicit country code. */
const PHONE_LANDLINE_INTL_PATTERN = /(?<![\w.])\+91[\s-]?0?\d{2,4}[\s-]\d{6,8}(?!\w|\.\d)/g

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g

/** Content rules in reporting order. */
const CONTENT_RULES = [
  { rule: RULE.privateKey, pattern: new RegExp(PRIVATE_KEY_PATTERN, 'g') },
  { rule: RULE.apiKey, pattern: new RegExp(API_KEY_PATTERNS.join('|'), 'g') },
  { rule: RULE.apiKey, pattern: ASSIGNED_SECRET_PATTERN, ignore: ignoreAssignedValue },
  { rule: RULE.email, pattern: EMAIL_PATTERN, ignore: ignoreEmail },
  { rule: RULE.phone, pattern: PHONE_MOBILE_PATTERN },
  { rule: RULE.phone, pattern: PHONE_LANDLINE_PATTERN },
  { rule: RULE.phone, pattern: PHONE_LANDLINE_INTL_PATTERN },
  { rule: RULE.citation, pattern: new RegExp(CITATION_PATTERNS.join('|'), 'g') },
]

/** Names that always hold secrets. `*.example` opt-out happens before this. */
const SECRET_FILE_PATTERNS = [
  /^(?:\.env|\.dev\.vars)(?:\.[A-Za-z0-9._-]+)?$/,
  /\.(?:pem|p12|pfx|key)$/i,
  /^id_(?:rsa|ed25519)[A-Za-z0-9._-]*$/,
  /^\.npmrc$/,
  /^service-account[A-Za-z0-9._-]*\.json$/,
]

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** True when the path names a secret file, ignoring the checked-in examples. */
export function isSecretFile(path) {
  const name = basename(path)
  if (/\.example$/i.test(name)) return false
  return SECRET_FILE_PATTERNS.some((pattern) => pattern.test(name))
}

/** True when the path names a document whose text this check cannot read. */
export function isBinaryDocument(path) {
  return BINARY_DOCUMENT_EXTENSIONS.has(extname(path).toLowerCase())
}

/** Only the root lockfile gets the integrity exemption. */
function isRootLockfile(path) {
  return path === 'package-lock.json'
}

/** Blanks integrity hashes so their base64 bodies cannot look like anything. */
function stripIntegrityValues(text) {
  return text.replace(/("integrity"\s*:\s*")[^"]*(")/g, '$1$2')
}

function lineOf(text, index) {
  let line = 1
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1
  }
  return line
}

/** The SSH clone address; assembled so this file does not contain it whole. */
const SSH_GITHUB_ADDRESS = ['git', '@', 'github.com'].join('')

/** `advocate@example.com`, SSH clone URLs and retina file names are not people. */
function ignoreEmail(match, text) {
  const address = String(match[0]).toLowerCase()
  if (ALLOWED_EMAILS.some((allowed) => allowed.toLowerCase() === address)) return true
  const next = text[match.index + match[0].length] ?? ''
  if (address === SSH_GITHUB_ADDRESS && (next === ':' || next === '/')) return true
  const host = address.slice(address.indexOf('@') + 1)
  // logo@2x.png, icon@3x.svg: an asset name, not a mailbox.
  return /^[2-4]x\.[a-z0-9]{2,5}$/.test(host)
}

/** Placeholders, function calls and bare type names are not credentials. */
function ignoreAssignedValue(match, text) {
  const value = String(match[1] ?? '')
  if (/placeholder|example|test/i.test(value)) return true
  if (text[match.index + match[0].length] === '(') return true
  // A PascalCase word with no digits or separators reads as a type name.
  return /^[A-Z][a-z]+(?:[A-Z][a-z]+)*$/.test(value)
}

/**
 * Drops findings the allow-list covers. Every entry must record its source,
 * and email, phone and citation entries only clear the exact text they name.
 */
function isAllowed(finding, allow) {
  return allow.some((entry) => {
    if (!entry || typeof entry !== 'object') return false
    if (typeof entry.source !== 'string' || entry.source.length === 0) return false
    if (NEVER_ALLOWABLE_RULES.has(entry.rule)) return false
    if (entry.path !== finding.path || entry.rule !== finding.rule) return false
    if (entry.rule === RULE.binaryDocument) return true
    if (typeof entry.match !== 'string' || entry.match.length === 0) return false
    return entry.match === finding.match
  })
}

/**
 * Findings that follow from the file's name alone. A secret file or an
 * unscannable document is reported before any byte of it is read.
 */
function scanNameRules(path, allow) {
  const findings = []
  if (isSecretFile(path)) findings.push({ path, line: 0, rule: RULE.secretFile, match: '' })
  if (isBinaryDocument(path)) findings.push({ path, line: 0, rule: RULE.binaryDocument, match: '' })
  return findings.filter((finding) => !isAllowed(finding, allow))
}

/**
 * Scans one file's text.
 * @param {string} path repository-relative path, forward slashes
 * @param {string} text file contents
 * @param {Array<{path: string, rule: string, source: string, match?: string}>} [allow] allow-list entries
 * @returns {Array<{path: string, line: number, rule: string}>} findings
 */
export function scanText(path, text, allow = []) {
  // Every match is collected first: dedupe happens after the allow-list runs,
  // so an allowed match on a line cannot hide an unallowed one beside it.
  const candidates = [...scanNameRules(path, allow)]
  const scanned = isRootLockfile(path) ? stripIntegrityValues(text) : text

  for (const { rule, pattern, ignore } of CONTENT_RULES) {
    pattern.lastIndex = 0
    for (const match of scanned.matchAll(pattern)) {
      if (ignore && ignore(match, scanned)) continue
      const line = lineOf(scanned, match.index ?? 0)
      candidates.push({ path, line, rule, match: String(match[0]) })
    }
  }

  const findings = []
  const seen = new Set()
  for (const candidate of candidates) {
    if (isAllowed(candidate, allow)) continue
    const key = `${candidate.rule}:${candidate.line}`
    if (seen.has(key)) continue
    seen.add(key)
    findings.push({ path: candidate.path, line: candidate.line, rule: candidate.rule })
  }
  return findings
}

/**
 * Reads the allow-list file and refuses entries that cannot be honoured: an
 * entry without a source, an attempt to excuse a secret, or a text rule without
 * the exact text it clears.
 *
 * A missing file means an empty list; a file that is present but unreadable as
 * JSON is an error, never an empty list, so a typo cannot disable the check.
 */
export function loadAllowList(path) {
  if (!existsSync(path)) return []
  const text = readFileSync(path, 'utf8')
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`${path}: allow-list is not valid JSON (${reason})`, { cause: error })
  }
  const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed.entries) ? parsed.entries : []
  for (const entry of entries) {
    if (!entry || typeof entry.path !== 'string' || typeof entry.rule !== 'string') {
      throw new Error(`${path}: every allow-list entry needs "path" and "rule"`)
    }
    if (typeof entry.source !== 'string' || entry.source.length === 0) {
      throw new Error(`${path}: allow-list entry for ${entry.path} does not record a source`)
    }
    if (NEVER_ALLOWABLE_RULES.has(entry.rule)) {
      throw new Error(
        `${path}: allow-list entry for ${entry.path} cannot excuse rule "${entry.rule}"; ` +
          'secrets are never allow-listed',
      )
    }
    if (MATCH_REQUIRED_RULES.has(entry.rule) && typeof entry.match !== 'string') {
      throw new Error(
        `${path}: allow-list entry for ${entry.path} needs "match", the exact text of the ` +
          `${entry.rule} it clears`,
      )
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
    if (isBinaryDocument(path)) {
      // A document's text cannot be scanned, so the name itself is the finding.
      findings.push(...scanText(path, '', allow))
      continue
    }
    let text
    try {
      text = readFileSync(join(root, path), 'utf8')
    } catch {
      findings.push(...scanNameRules(path, allow))
      continue
    }
    if (text.includes('\u0000')) {
      findings.push(...scanNameRules(path, allow))
      continue
    }
    findings.push(...scanText(path, text, allow))
  }
  return findings
}

/** Runs git and returns stdout, or throws with git's message. */
function git(root, args) {
  const result = spawnSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed in ${root}: ${(result.stderr || '').trim()}`)
  }
  return result.stdout
}

/** Resolves a revision to a commit hash, or null when git does not know it. */
export function resolveCommit(root, revision) {
  const result = spawnSync('git', ['-C', root, 'rev-parse', '--verify', '--quiet', `${revision}^{commit}`], {
    encoding: 'utf8',
  })
  if (result.status !== 0) return null
  return result.stdout.trim()
}

/** Pulls the added lines out of a unified diff, with their new line numbers. */
function addedLines(patch) {
  const entries = []
  let path = null
  let line = 0
  for (const raw of patch.split('\n')) {
    if (raw.startsWith('+++ ')) {
      const name = raw.slice(4).trim()
      path = name === '/dev/null' ? null : name.replace(/^b\//, '')
      continue
    }
    if (raw.startsWith('@@')) {
      const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(raw)
      line = hunk ? Number(hunk[1]) : 0
      continue
    }
    if (path === null) continue
    if (raw.startsWith('+')) {
      entries.push({ path, line, text: raw.slice(1) })
      line += 1
    }
  }
  return entries
}

/**
 * Scans the added lines and the added file names of every commit in
 * `base..HEAD`, so a secret that was committed and later removed is still
 * found. Findings carry the short commit hash they came from.
 */
export function scanHistory(root, base, allow = []) {
  const log = git(root, ['log', '--format=%H %h', `${base}..HEAD`])
  const commits = log
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const [sha, short] = line.split(' ')
      return { sha, short }
    })
    .reverse()

  const findings = []
  const seen = new Set()

  const push = (path, line, rule, commit) => {
    const key = `${path}:${line}:${rule}:${commit}`
    if (seen.has(key)) return
    seen.add(key)
    findings.push({ path, line, rule, commit })
  }

  for (const { sha, short } of commits) {
    const patch = git(root, ['show', '--format=', '--unified=0', '--no-color', sha])
    for (const entry of addedLines(patch)) {
      for (const finding of scanText(entry.path, entry.text, allow)) {
        if (finding.rule === RULE.secretFile || finding.rule === RULE.binaryDocument) continue
        push(finding.path, entry.line, finding.rule, short)
      }
    }

    const names = git(root, ['diff-tree', '--no-commit-id', '--name-status', '-r', '--root', sha])
    for (const row of names.split('\n')) {
      const [status, ...rest] = row.split('\t')
      if (status !== 'A' || rest.length === 0) continue
      const path = rest[rest.length - 1]
      if (isSecretFile(path)) push(path, 0, RULE.secretFile, short)
      if (isBinaryDocument(path)) push(path, 0, RULE.binaryDocument, short)
    }
  }

  return findings
}

/** Parses the CLI arguments; only --history takes a value. */
function parseArgs(argv) {
  const options = { history: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--history') {
      const base = argv[i + 1]
      if (base === undefined || base.startsWith('-')) {
        throw new Error('--history needs a base revision')
      }
      options.history = base
      i += 1
    } else if (arg.startsWith('--history=')) {
      options.history = arg.slice('--history='.length)
    } else {
      throw new Error(`unknown option ${arg}`)
    }
  }
  return options
}

function fail(error) {
  const reason = error instanceof Error ? error.message : String(error)
  console.error(`privacy: ${reason}`)
  process.exit(1)
}

function main() {
  const root = process.cwd()
  let options
  let allow
  try {
    options = parseArgs(process.argv.slice(2))
    allow = loadAllowList(join(root, 'scripts', 'privacy-allow.json'))
  } catch (error) {
    fail(error)
    return
  }

  const findings = scanRepository(root, allow)
  const lines = findings.map((finding) => `${finding.path}:${finding.line} ${finding.rule}`)

  if (options.history !== null) {
    if (resolveCommit(root, options.history) === null) {
      console.error(`privacy: unknown history base "${options.history}"`)
      process.exit(1)
    }
    for (const finding of scanHistory(root, options.history, allow)) {
      lines.push(`${finding.path}:${finding.line} ${finding.rule} (commit ${finding.commit})`)
    }
  }

  for (const line of lines) {
    console.log(line)
  }
  console.log(`privacy: ${lines.length} findings`)
  process.exit(lines.length === 0 ? 0 : 1)
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (invokedDirectly) {
  main()
}
