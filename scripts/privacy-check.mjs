/**
 * Privacy check for the Arzi repository.
 *
 * The repository is public, so nothing that identifies a real person or a real
 * secret may be committed to it. This module scans tracked text and reports
 * findings. `scanText` is pure; the CLI at the bottom of the file walks
 * `git ls-files` and exits 1 when it finds anything.
 *
 * Finding shape: { path, line, rule }
 * Rules: secret_file, private_key, api_key, secret_assignment, email, phone,
 * citation, binary_document.
 *
 * Every pattern is bounded: no rule may do more than a fixed amount of work per
 * character, so one very long line cannot stall the check.
 */

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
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
  secretAssignment: 'secret_assignment',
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
const MATCH_REQUIRED_RULES = new Set([RULE.email, RULE.phone, RULE.citation, RULE.secretAssignment])

/** Files whose text cannot be scanned, so they are findings by name. */
const BINARY_DOCUMENT_EXTENSIONS = new Set([
  '.doc',
  '.docx',
  '.dotx',
  '.pdf',
  '.xlsx',
  '.zip',
  '.png',
  '.jpg',
  '.jpeg',
  '.heic',
  '.tif',
  '.tiff',
  '.webp',
])

/** Shipped web assets may be images; anywhere else an image is a document. */
const PUBLIC_ASSET_PREFIX = 'apps/web/public/'

/** Extensions this check expects to read as text. */
const TEXT_EXTENSIONS = new Set([
  '',
  '.cjs',
  '.css',
  '.csv',
  '.env',
  '.gitignore',
  '.html',
  '.ico',
  '.js',
  '.json',
  '.jsx',
  '.lock',
  '.map',
  '.md',
  '.mjs',
  '.mts',
  '.nvmrc',
  '.scss',
  '.sh',
  '.svg',
  '.toml',
  '.ts',
  '.tsx',
  '.txt',
  '.yaml',
  '.yml',
])

/** Binary files whose bytes are key material, never scanned as text. */
const KEY_MATERIAL_EXTENSIONS = new Set(['.der', '.gpg', '.jks', '.p8', '.p12', '.pfx'])

/** The allow-list may name a binary file, but only at a known hash. */
const ALLOW_LIST_PATH = 'scripts/privacy-allow.json'

/** Blobs larger than this are not pulled out of history to be scanned. */
const MAX_BLOB_BYTES = 4 * 1024 * 1024

/**
 * Marker strings are assembled here so this file does not contain them
 * literally; otherwise the check would flag its own source. The middle allows
 * any words between BEGIN and PRIVATE KEY, which covers RSA, EC, OPENSSH,
 * ENCRYPTED and the PGP "... PRIVATE KEY BLOCK-----" header.
 */
const KEY_BLOCK_OPEN = ['-----BEGIN', ''].join(' ')
const KEY_BLOCK_MIDDLE = '(?:[A-Z0-9]+ ){0,4}'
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
  escapeRegExp(ANTHROPIC_KEY_PREFIX) + '[A-Za-z0-9_-]{20,300}',
  escapeRegExp(PROJECT_KEY_PREFIX) + '[A-Za-z0-9_-]{20,300}',
  escapeRegExp(GOOGLE_CLIENT_SECRET_PREFIX) + '[A-Za-z0-9_-]{20,300}',
  escapeRegExp(GITHUB_PAT_PREFIX) + '[A-Za-z0-9_]{20,300}',
  'AIza[0-9A-Za-z_-]{35,60}',
  'sk-[A-Za-z0-9]{32,200}',
  'gh[pousr]_[A-Za-z0-9]{30,200}',
  'AKIA[0-9A-Z]{16}',
  'xox[baprs]-[0-9A-Za-z-]{10,200}',
  // Two dot-separated base64url parts that both start with the JWT prefix,
  // then a signature.
  '\\b' + escapeRegExp(JWT_SHARED_PREFIX) + '[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+',
  // npm automation tokens.
  '\\bnpm_[A-Za-z0-9]{20,200}',
  // Google OAuth access tokens.
  '\\bya29\\.[A-Za-z0-9_-]{10,400}',
  // `Authorization: Token <hex>` for a hexadecimal token.
  '\\bAuthorization[ \\t]{0,4}:[ \\t]{0,4}Token[ \\t]{1,4}[0-9a-fA-F]{30,200}',
  // A bearer credential of 32 characters or more.
  '\\bBearer[ \\t]{1,4}[A-Za-z0-9._~+/=-]{32,512}',
  // Google OAuth refresh tokens.
  '\\b1//0[A-Za-z0-9_-]{20,300}',
]

/**
 * A name ending in KEY, TOKEN, SECRET or PASSWORD (or holding one of those as a
 * word before a suffix such as _PROD) assigned a value through = or :
 * The value is captured so placeholders, calls and type names can be ignored.
 */
const SECRET_ASSIGNMENT_PATTERN = new RegExp(
  '([A-Za-z0-9_$.-]{1,64})["\'`]?[ \\t]{0,16}[:=](?![=>])[ \\t]{0,16}' +
    '(?:"([^"\\n]{0,300})"|\'([^\'\\n]{0,300})\'|`([^`\\n]{0,300})`|([^\\s\'"`,;()]{1,300}))',
  'g',
)

/** Names that hold a credential, in any case and joined by _ - or camelCase. */
const SECRET_NAME_WORDS = ['KEY', 'TOKEN', 'SECRET', 'PASSWORD']

/** Value shapes that are obviously not a credential. */
const PLACEHOLDER_PATTERNS = [
  /^replace[-_]/i,
  /^your[-_]/i,
  /^changeme/i,
  /^x{3,}/i,
  /^</,
  /^test[-_]/i,
  /^example[-_]/i,
  /^placeholder[-_]/i,
  /^fake[-_]/i,
]

/** Citation shapes: reporter-first, neutral citations and the AIR form. */
const CITATION_PATTERNS = [
  '\\(\\d{4}\\)[ \\t]{1,4}\\d{1,6}[ \\t]{1,4}(?:SCC|SCR|AIR|CrLJ|SCALE|AC)[ \\t]{1,4}\\d{1,9}',
  '\\bAIR[ \\t]{1,4}\\d{4}[ \\t]{1,4}(?:[A-Z]{2,6}|All|[A-Z][a-z]{2,5})[ \\t]{1,4}\\d{1,9}',
  '\\b\\d{4}[ \\t]{1,4}SCC[ \\t]{1,4}OnLine[ \\t]{1,4}[A-Za-z]{2,10}[ \\t]{1,4}\\d{1,9}',
  '\\b\\d{4}:(?:AHC(?:-LKO)?):\\d{1,9}',
  '\\b\\d{4}[ \\t]{1,4}\\(\\d{1,4}\\)[ \\t]{1,4}(?:ADJ|AWC|UPLBEC|LCD)[ \\t]{1,4}\\d{1,9}',
  '\\[\\d{4}\\]\\s{0,2}\\d{1,6}\\s{0,2}SCR\\s{0,2}\\d{1,9}',
  '\\(\\d{4}\\)[ \\t]{1,4}\\d{1,6}[ \\t]{1,4}All[ \\t]{1,4}LJ[ \\t]{1,4}\\d{1,9}',
  '\\b\\d{4}[ \\t]{1,4}(?:Cri[ \\t]{1,4}LJ|CrLJ)[ \\t]{1,4}\\d{1,9}',
  '\\bMANU/[A-Z]{2}/\\d{1,9}/\\d{4}',
  '\\b\\d{4}[ \\t]{1,4}INSC[ \\t]{1,4}\\d{1,9}',
  // Year, a bracketed volume, ALJ, then a page.
  '\\b\\d{4}[ \\t]{1,4}\\(\\d{1,4}\\)[ \\t]{1,4}ALJ[ \\t]{1,4}\\d{1,9}',
  // Reporter-first form with SCC (Cri) in the middle.
  '\\(\\d{4}\\)[ \\t]{1,4}\\d{1,6}[ \\t]{1,4}SCC[ \\t]{1,4}\\(Cri\\)[ \\t]{1,4}\\d{1,9}',
  // Year, LiveLaw, the court in brackets, then a page.
  '\\b\\d{4}[ \\t]{1,4}LiveLaw[ \\t]{1,4}\\([A-Za-z. ]{2,24}\\)[ \\t]{1,4}\\d{1,9}',
]

/** Ten digits from 6-9, optionally after 0, 91 or +91, split after the fifth. */
const PHONE_MOBILE_PATTERN =
  /(?<![\w.])(?:\+?91[\s-]?|0[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\w|\.\d)/g

/** 0, a 2-4 digit STD code, a space or hyphen, then 6-8 digits. */
const PHONE_LANDLINE_PATTERN = /(?<![\w.])0\d{2,4}[\s-]\d{6,8}(?!\w|\.\d)/g

/** The same landline shape written with an explicit country code. */
const PHONE_LANDLINE_INTL_PATTERN = /(?<![\w.])\+91[\s-]?0?\d{2,4}[\s-]\d{6,8}(?!\w|\.\d)/g

/** A landline with the STD code in brackets. */
const PHONE_AREA_CODE_PATTERN = /(?<![\w.])\(0\d{2,4}\)[\s]{0,2}\d{6,8}(?!\w|\.\d)/g

/** A mobile written in three-three-four groups. */
const PHONE_GROUPED_PATTERN = /(?<![\w.])[6-9]\d{2}[\s-]\d{3}[\s-]\d{4}(?!\w|\.\d)/g

/** A mobile written as country code and three groups. */
const PHONE_INTL_GROUPED_PATTERN = /(?<![\w.])\+91[-\s]\d{2}[-\s]\d{4}[-\s]\d{4}(?!\w|\.\d)/g

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,24}/g

/** Content rules in reporting order. */
const CONTENT_RULES = [
  { rule: RULE.privateKey, pattern: new RegExp(PRIVATE_KEY_PATTERN, 'g') },
  { rule: RULE.apiKey, pattern: new RegExp(API_KEY_PATTERNS.join('|'), 'g') },
  {
    rule: RULE.secretAssignment,
    pattern: SECRET_ASSIGNMENT_PATTERN,
    accept: acceptSecretAssignment,
  },
  { rule: RULE.email, pattern: EMAIL_PATTERN, accept: (match, text) => !ignoreEmail(match, text) },
  { rule: RULE.phone, pattern: PHONE_MOBILE_PATTERN },
  { rule: RULE.phone, pattern: PHONE_LANDLINE_PATTERN },
  { rule: RULE.phone, pattern: PHONE_LANDLINE_INTL_PATTERN },
  { rule: RULE.phone, pattern: PHONE_AREA_CODE_PATTERN },
  { rule: RULE.phone, pattern: PHONE_GROUPED_PATTERN },
  { rule: RULE.phone, pattern: PHONE_INTL_GROUPED_PATTERN },
  { rule: RULE.citation, pattern: new RegExp(CITATION_PATTERNS.join('|'), 'g') },
]

/** Names that always hold secrets. `*.example` opt-out happens before this. */
const SECRET_FILE_PATTERNS = [
  /^(?:\.env|\.dev\.vars)(?:\.[A-Za-z0-9._-]+)?$/,
  /\.(?:pem|p12|pfx|key)$/i,
  /^id_(?:rsa|ed25519)[A-Za-z0-9._-]*$/,
  /^\.npmrc$/,
  /^service-account[A-Za-z0-9._-]*\.json$/i,
  /^client_secret[A-Za-z0-9._-]*\.json$/i,
]

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** True when the path names a secret file, ignoring the checked-in examples. */
export function isSecretFile(path) {
  const name = basename(path)
  if (/\.example$/i.test(name)) return false
  // A public key is not a secret; it exists to be handed out.
  if (/\.pub$/i.test(name)) return false
  return SECRET_FILE_PATTERNS.some((pattern) => pattern.test(name))
}

/** True when the path names a document whose text this check cannot read. */
export function isBinaryDocument(path) {
  const extension = extname(path).toLowerCase()
  if (!BINARY_DOCUMENT_EXTENSIONS.has(extension)) return false
  return !path.startsWith(PUBLIC_ASSET_PREFIX)
}

/** Only the root lockfile gets the integrity exemption. */
function isRootLockfile(path) {
  return path === 'package-lock.json'
}

/** Total characters of a digest, padding included, per algorithm. */
const INTEGRITY_LENGTHS = {
  sha512: [88, '=='],
  sha384: [64, ''],
  sha256: [44, '='],
  sha1: [28, '='],
}

const INTEGRITY_TEXT = /("integrity"[ \t]{0,4}:[ \t]{0,4}")(sha512|sha384|sha256|sha1)-([A-Za-z0-9+/]{20,100}={0,2})(")/g

/**
 * Blanks integrity digests so their base64 bodies cannot look like anything.
 * Only a well-formed digest of a known algorithm is blanked; any other value
 * after `integrity` is left in place and scanned like ordinary text.
 */
function maskIntegrityValues(text) {
  return text.replace(INTEGRITY_TEXT, (whole, before, algorithm, body, after) => {
    const [length, padding] = INTEGRITY_LENGTHS[algorithm]
    if (body.length !== length) return whole
    if (!body.endsWith(padding)) return whole
    return before + algorithm + after
  })
}

/** Offsets of every line start, computed once so lookups stay cheap. */
function buildLineStarts(text) {
  const starts = [0]
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) starts.push(index + 1)
  }
  return starts
}

/** The 1-based line containing `index`, by binary search over line starts. */
function lineAt(index, lineStarts) {
  let low = 0
  let high = lineStarts.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (lineStarts[middle] <= index) low = middle
    else high = middle - 1
  }
  return low + 1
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

/** Splits a variable name into words, so camelCase and snake_case agree. */
function nameWords(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word.length > 0)
}

/**
 * The credential word a name carries: KEY, TOKEN, SECRET or PASSWORD, either as
 * the last word or followed only by suffix words such as PROD.
 */
function secretWordOf(name) {
  const words = nameWords(name)
  // The last credential word wins, because that is the one the name ends in.
  for (let index = words.length - 1; index >= 0; index -= 1) {
    const word = words[index].toUpperCase()
    if (!SECRET_NAME_WORDS.includes(word)) continue
    const suffix = words.slice(index + 1)
    if (suffix.length === 0 || suffix.every((part) => /^[A-Z0-9]{1,8}$/.test(part))) return word
  }
  return null
}

/** `replace-with-your-key`, `your-token`, `changeme`, `<your-key>`, ... */
function isPlaceholder(value) {
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(value))
}

/** A name in the environment style: upper case, at the start of its line. */
function isEnvName(name, index, lineStarts, text) {
  if (!/^[A-Z][A-Z0-9_]{0,62}$/.test(name)) return false
  const lineStart = lineStarts[lineAt(index, lineStarts) - 1]
  // `export` is how a shell spells the same env line, and a quoted diff line
  // keeps its marker.
  return /^[ \t]*(?:[+-]{1,2}[ \t])?(?:export[ \t]{1,8})?$/.test(text.slice(lineStart, index))
}

/**
 * True when the value reads as a real credential for a KEY or TOKEN name:
 * 20 characters or more, letters and digits, at most two of - and _.
 */
function looksLikeKeyValue(value) {
  if (value.length < 20 || value.length > 300) return false
  if (!/^[A-Za-z0-9+/=._-]+$/.test(value)) return false
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return false
  const separators = value.split('').filter((char) => char === '-' || char === '_').length
  return separators <= 2
}

/** True when the value reads as a real credential for a SECRET or PASSWORD. */
function looksLikePasswordValue(value) {
  if (value.length < 8 || value.length > 300) return false
  return !/\s/.test(value)
}

/** A call, a type name or a plain word on the right is not a credential. */
function looksLikeCode(value, text, end) {
  if (value.length === 0) return false
  if (text[end] === '(') return true
  return /^[A-Z][a-z]+(?:[A-Z][a-z]+)*$/.test(value)
}

/** The literal text on the right of an assignment. */
function assignedValueOf(match) {
  const raw = match[2] ?? match[3] ?? match[4] ?? match[5] ?? ''
  return String(raw).trim()
}

/** Decides whether one assignment finding is worth reporting. */
function acceptSecretAssignment(match, text, lineStarts) {
  const name = String(match[1])
  const word = secretWordOf(name)
  if (word === null) return false

  const quoted = match[2] ?? match[3] ?? match[4]
  const raw = quoted ?? match[5]
  if (raw === undefined) return false

  const value = raw.trim()
  if (value.length === 0) return false
  if (isPlaceholder(value)) return false

  const nameIndex = match.index ?? 0
  if (quoted === undefined) {
    // An unquoted value only counts for an environment-style name.
    if (!isEnvName(name, nameIndex, lineStarts, text)) return false
    if (/^[$([{]/.test(value)) return false
    if (looksLikeCode(value, text, nameIndex + match[0].length)) return false
  }

  return word === 'PASSWORD' || word === 'SECRET'
    ? looksLikePasswordValue(value)
    : looksLikeKeyValue(value)
}

function hashBytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/**
 * Drops findings the allow-list covers. Every entry must record its source;
 * a secret is never excused; a binary entry must carry the file's sha256.
 */
function isAllowed(finding, allow) {
  return allow.some((entry) => {
    if (!entry || typeof entry !== 'object') return false
    if (typeof entry.source !== 'string' || entry.source.length === 0) return false
    if (NEVER_ALLOWABLE_RULES.has(entry.rule)) return false
    if (entry.path !== finding.path || entry.rule !== finding.rule) return false
    if (entry.rule === RULE.binaryDocument) {
      return typeof entry.sha256 === 'string' && entry.sha256 === finding.sha256
    }
    if (typeof entry.match !== 'string' || entry.match.length === 0) return false
    // A secret assignment may be named by its whole text or by its value.
    if (entry.rule === RULE.secretAssignment && typeof finding.value === 'string') {
      return entry.match === finding.match || entry.match === finding.value
    }
    return entry.match === finding.match
  })
}

/**
 * Findings that follow from the file's name alone, plus a binary document's
 * hash so an allow-list entry can be tied to these exact bytes.
 */
function scanNameRules(path, sha256, allow) {
  const findings = []
  if (isSecretFile(path)) findings.push({ path, line: 0, rule: RULE.secretFile, match: '' })
  if (isBinaryDocument(path)) {
    findings.push({ path, line: 0, rule: RULE.binaryDocument, match: '', sha256 })
  }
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
  const candidates = [...scanNameRules(path, hashBytes(text), allow)]
  const scanned = isRootLockfile(path) ? maskIntegrityValues(text) : text
  const lineStarts = buildLineStarts(scanned)

  for (const { rule, pattern, accept } of CONTENT_RULES) {
    pattern.lastIndex = 0
    for (const match of scanned.matchAll(pattern)) {
      if (accept && !accept(match, scanned, lineStarts)) continue
      const line = lineAt(match.index ?? 0, lineStarts)
      const candidate = { path, line, rule, match: String(match[0]) }
      if (rule === RULE.secretAssignment) candidate.value = assignedValueOf(match)
      candidates.push(candidate)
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
    if (entry.rule === RULE.binaryDocument) {
      const digest = entry.sha256
      if (typeof digest !== 'string' || !/^[0-9a-f]{64}$/i.test(digest)) {
        throw new Error(
          `${path}: allow-list entry for ${entry.path} needs "sha256", the digest of the file ` +
            'it clears; the entry stops working when the file changes',
        )
      }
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

/** The match texts an allow-list file permits, so it may quote them. */
function allowedMatchTexts(entries) {
  return entries
    .map((entry) => (typeof entry?.match === 'string' ? entry.match : ''))
    .filter((text) => text.length > 0)
}

/** Blanks the allow-list's own match texts so quoting them is not a finding. */
function maskAllowedTexts(text, entries) {
  let output = text
  for (const allowed of allowedMatchTexts(entries)) {
    output = output.split(allowed).join(' '.repeat(allowed.length))
  }
  return output
}

/** Lists tracked files relative to the repository root. */
export function listTrackedFiles(root) {
  const result = spawnSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`git ls-files failed in ${root}: ${result.stderr || ''}`.trim())
  }
  return result.stdout.split('\0').filter((name) => name.length > 0)
}

/** Decodes a UTF-16 byte-order-marked buffer, or returns null. */
function decodeUtf16(buffer) {
  if (buffer.length < 2) return null
  if (buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString('utf16le')
  }
  if (buffer[0] === 0xfe && buffer[1] === 0xff) {
    const swapped = Buffer.from(buffer.subarray(2))
    swapped.swap16()
    return swapped.toString('utf16le')
  }
  return null
}

/**
 * True when the extension is known to this check, so a NUL byte inside it is
 * not a reason to call the file an unknown document. Images, archives and key
 * material are known even though their bytes are not text.
 */
function isKnownExtension(path) {
  const extension = extname(path).toLowerCase()
  if (TEXT_EXTENSIONS.has(extension)) return true
  if (KEY_MATERIAL_EXTENSIONS.has(extension)) return true
  return BINARY_DOCUMENT_EXTENSIONS.has(extension)
}

/** Scans one file's bytes: UTF-16 by its mark, text by its extension. */
function scanBuffer(path, buffer, text, allow) {
  const decoded = decodeUtf16(buffer)
  if (decoded !== null) return scanText(path, decoded, allow)

  const body = text ?? buffer.toString('utf8')
  const digest = hashBytes(buffer)
  if (body.includes('\u0000') && !isKnownExtension(path)) {
    const findings = [{ path, line: 0, rule: RULE.binaryDocument, match: '', sha256: digest }]
    const nameFindings = scanNameRules(path, digest, [])
    return [...findings, ...nameFindings].filter((finding) => !isAllowed(finding, allow))
  }
  if (body.includes('\u0000')) return scanNameRules(path, digest, allow)
  return scanText(path, body, allow)
}

/** Scans every tracked text file under root. */
export function scanRepository(root, allow = []) {
  const findings = []
  for (const path of listTrackedFiles(root)) {
    const isAllowList = path === ALLOW_LIST_PATH
    const entries = isAllowList ? allow : []
    if (isBinaryDocument(path)) {
      // A document's text cannot be scanned, so the name itself is the finding.
      const buffer = safeRead(join(root, path))
      const digest = buffer === null ? '' : hashBytes(buffer)
      findings.push(...scanNameRules(path, digest, allow))
      continue
    }
    const buffer = safeRead(join(root, path))
    if (buffer === null) {
      findings.push(...scanNameRules(path, '', allow))
      continue
    }
    if (isAllowList) {
      const text = buffer.toString('utf8')
      findings.push(...scanText(path, maskAllowedTexts(text, entries), allow))
      continue
    }
    findings.push(...scanBuffer(path, buffer, null, allow))
  }
  return findings
}

/** The file's bytes, or null when it cannot be read. */
function safeRead(path) {
  try {
    return readFileSync(path)
  } catch {
    return null
  }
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

/** Runs git and returns a buffer, or null when git fails. */
function gitBytes(root, args) {
  const result = spawnSync('git', ['-C', root, ...args], { maxBuffer: 64 * 1024 * 1024 })
  if (result.status !== 0) return null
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

/**
 * Splits a zero-separated name-status listing into { status, path } pairs.
 * A rename or copy record carries the old name too; the new name is what the
 * commit actually contains, so that is the one reported.
 */
function parseNameStatusZ(output) {
  const rows = []
  const parts = output.split('\0')
  let index = 0
  while (index < parts.length) {
    const status = parts[index]
    if (status === undefined || status.length === 0) {
      index += 1
      continue
    }
    const kind = status[0]
    if (kind === 'R' || kind === 'C') {
      const path = parts[index + 2]
      if (path !== undefined) rows.push({ status: kind, path })
      index += 3
      continue
    }
    const path = parts[index + 1]
    if (path !== undefined && path.length > 0) rows.push({ status: kind, path })
    index += 2
  }
  return rows
}

/** The parent hashes of a commit, oldest first. */
function parentsOf(root, sha) {
  const line = git(root, ['rev-list', '--parents', '-n', '1', sha]).trim()
  return line.split(' ').slice(1)
}

/** The files a commit changed, compared with its first parent when it merges. */
function changedFiles(root, sha, parents) {
  const args =
    parents.length > 0
      ? ['diff', '--name-status', '-z', parents[0], sha]
      : ['diff-tree', '--root', '-r', '--name-status', '-z', '--no-commit-id', sha]
  return parseNameStatusZ(git(root, args))
}

/** The blob hash for a path at a commit, or null when it is not there. */
function blobId(root, sha, path) {
  const result = spawnSync('git', ['-C', root, 'rev-parse', '--verify', '--quiet', `${sha}:${path}`], {
    encoding: 'utf8',
  })
  if (result.status !== 0) return null
  return result.stdout.trim()
}

/** The commits named by a history base, oldest first. */
function commitsForHistory(root, base) {
  const range = base === null ? ['rev-list', 'HEAD'] : ['rev-list', `${base}..HEAD`]
  return git(root, range)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .reverse()
    .map((sha) => ({ sha, short: sha.slice(0, 7) }))
}

/** The commit's changes as a text diff, with raw (unquoted) paths. */
function commitPatch(root, sha, parents) {
  const options = ['-c', 'core.quotePath=false']
  const diff = ['--no-color', '--unified=0']
  const args =
    parents.length > 0
      ? [...options, 'diff', ...diff, parents[0], sha]
      : [...options, 'show', '--format=', ...diff, sha]
  return git(root, args)
}

/**
 * Collects the added lines of a unified diff, with the path they belong to and
 * their line number in the new file. Hunk headers carry the line counts, so the
 * body is consumed exactly: a content line that begins with "++ " or "-- " is
 * content, never a file header.
 */
function parsePatchSections(patch) {
  const sections = new Map()
  let path = null
  let lineNumber = 0
  let oldLeft = 0
  let newLeft = 0

  const addLine = (text) => {
    if (path === null) return
    const key = path
    if (!sections.has(key)) sections.set(key, [])
    sections.get(key).push({ line: lineNumber, text })
  }

  for (const raw of patch.split('\n')) {
    if (oldLeft > 0 || newLeft > 0) {
      const marker = raw[0]
      if (marker === '\\') continue
      if (marker === '+') {
        addLine(raw.slice(1))
        lineNumber += 1
        newLeft -= 1
        continue
      }
      if (marker === '-') {
        oldLeft -= 1
        continue
      }
      if (marker === ' ' || raw.length === 0) {
        oldLeft -= 1
        newLeft -= 1
        lineNumber += 1
        continue
      }
      // Anything else ends the hunk early; fall through to header handling.
      oldLeft = 0
      newLeft = 0
    }

    if (raw.startsWith('diff --git ')) {
      path = null
      continue
    }
    if (raw.startsWith('+++ ')) {
      const name = raw.slice(4).trim()
      path = name === '/dev/null' ? null : name.replace(/^b\//, '')
      continue
    }
    if (raw.startsWith('@@')) {
      const hunk = /^@@ -\d{1,12}(?:,(\d{1,12}))? \+(\d{1,12})(?:,(\d{1,12}))? @@/.exec(raw)
      if (hunk) {
        oldLeft = hunk[1] === undefined ? 1 : Number(hunk[1])
        lineNumber = Number(hunk[2])
        newLeft = hunk[3] === undefined ? 1 : Number(hunk[3])
      }
    }
  }
  return sections
}

/**
 * Scans the lines each commit in `base..HEAD` added, so a secret that was
 * committed and later removed is still found. File names and statuses come from
 * git with -z, so non-ASCII names and renames are covered; a merge commit is
 * compared with its first parent. A file git calls binary is still read when it
 * turns out to be UTF-16, so those blobs are covered too.
 *
 * `base` may be null, 'all' or an all-zero hash, which means every commit.
 */
export function scanHistory(root, base, allow = []) {
  const findings = []
  const seen = new Set()

  const push = (path, line, rule, commit) => {
    const key = `${path}:${line}:${rule}:${commit}`
    if (seen.has(key)) return
    seen.add(key)
    findings.push({ path, line, rule, commit })
  }

  const pushFindings = (path, entries, allow, short) => {
    for (const entry of entries) {
      for (const finding of scanText(path, entry.text, allow)) {
        if (finding.rule === RULE.secretFile || finding.rule === RULE.binaryDocument) continue
        push(path, entry.line, finding.rule, short)
      }
    }
  }

  for (const { sha, short } of commitsForHistory(root, base)) {
    const parents = parentsOf(root, sha)
    const sections = parsePatchSections(commitPatch(root, sha, parents))

    for (const { status, path } of changedFiles(root, sha, parents)) {
      if (status === 'D') continue
      if (isBinaryDocument(path)) {
        const buffer = blobBytes(root, sha, path)
        const digest = buffer === null ? '' : hashBytes(buffer)
        for (const finding of scanNameRules(path, digest, allow)) {
          push(finding.path, finding.line, finding.rule, short)
        }
        continue
      }
      if (isSecretFile(path)) {
        for (const finding of scanNameRules(path, '', allow)) {
          push(finding.path, finding.line, finding.rule, short)
        }
        continue
      }

      const added = sections.get(path) ?? []
      if (added.length > 0) {
        const entries =
          path === ALLOW_LIST_PATH
            ? added.map((entry) => ({ line: entry.line, text: maskAllowedTexts(entry.text, allow) }))
            : added
        pushFindings(path, entries, allow, short)
        continue
      }

      // No added text lines: either the change touched no text, or git calls
      // the file binary. A UTF-16 file is binary to git, so read the blob.
      const buffer = blobBytes(root, sha, path)
      if (buffer === null || buffer.length > MAX_BLOB_BYTES) continue
      const decoded = decodeUtf16(buffer)
      if (decoded === null) continue
      pushFindings(path, splitLines(decoded), allow, short)
    }
  }

  return findings
}

/** Splits text into numbered lines, for a blob that git treats as binary. */
function splitLines(text) {
  return text.split('\n').map((line, index) => ({ line: index + 1, text: line }))
}

/** The bytes of a path at a commit, or null when it is missing or huge. */
function blobBytes(root, sha, path) {
  const id = blobId(root, sha, path)
  if (id === null) return null
  return gitBytes(root, ['cat-file', 'blob', id])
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

/** True for the placeholder bases that mean "every commit". */
function isWholeHistory(base) {
  return base === 'all' || /^0{7,}$/.test(base)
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
    allow = loadAllowList(join(root, ALLOW_LIST_PATH))
  } catch (error) {
    fail(error)
    return
  }

  const findings = scanRepository(root, allow)
  const lines = findings.map((finding) => `${finding.path}:${finding.line} ${finding.rule}`)

  if (options.history !== null) {
    let base = options.history
    if (isWholeHistory(base)) {
      base = null
    } else if (resolveCommit(root, base) === null) {
      console.error(`privacy: unknown history base "${options.history}"`)
      process.exit(1)
    }
    for (const finding of scanHistory(root, base, allow)) {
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
