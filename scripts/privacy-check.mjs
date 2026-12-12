/**
 * Privacy check for the Arzi repository.
 *
 * The repository is public, so nothing that identifies a real person or a real
 * secret may be committed to it. This module scans tracked text, the untracked
 * files git does not ignore, and the blobs history contains, and reports
 * findings. `scanText` is pure; the CLI at the bottom of the file walks
 * `git ls-files` and exits 1 when it finds anything.
 *
 * Finding shape: { path, line, rule }; history findings also carry `commit`.
 * Rules: secret_file, private_key, api_key, secret_assignment, email, phone,
 * citation, binary_document, commit_email, unscannable.
 *
 * Every pattern is bounded and every scan is linear in the size of its input:
 * no rule does more than a fixed amount of work per character, and no rule
 * looks backwards over text it has already read.
 *
 * Accepted limits, so a green run is read for what it is:
 * - Names of people in prose and in fields: a pattern cannot tell an invented
 *   name from a real one. The worker rules and the reviews cover those.
 * - A password made of real words passes: "correct-horse-battery" reads as
 *   words, and no pattern can tell that from a shopping list.
 * - Passphrases written with spaces inside quotes.
 * - Unquoted lower-case YAML keys.
 * - Key formats this file does not list.
 * - Secrets that are encoded, or split across lines or fields.
 * - Files git ignores: a local run covers untracked files git does not ignore,
 *   so an ignored .env is not scanned until it is added.
 * - An `.env` file that carries only `VITE_` settings is not refused by its
 *   name: Vite inlines such a value into the browser bundle, so it is public by
 *   construction. Its text is still scanned, and one other setting restores the
 *   refusal.
 * - CI runs only after a push, so run this locally before pushing.
 */

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readlinkSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The only address tests and docs may use. */
export const ALLOWED_EMAILS = ['advocate@example.com']

/** GitHub's per-user no-reply host and the two shared no-reply addresses. */
const NO_REPLY_HOST = 'users.noreply.github.com'
const NO_REPLY_EMAILS = [['noreply', 'github.com'].join('@'), ['noreply', 'anthropic.com'].join('@')]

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
  commitEmail: 'commit_email',
  unscannable: 'unscannable',
}

/** Every rule the checker knows; an allow-list may not name any other. */
const KNOWN_RULES = new Set(Object.values(RULE))

/**
 * A secret can never be excused by the allow-list: an entry that tries is a
 * mistake, not an exception. A commit address is a person, and a blob that
 * cannot be read is exactly what the check exists to notice.
 */
const NEVER_ALLOWABLE_RULES = new Set([
  RULE.secretFile,
  RULE.privateKey,
  RULE.apiKey,
  RULE.commitEmail,
  RULE.unscannable,
])

/** These rules clear the exact text named in the entry's `match`. */
const MATCH_REQUIRED_RULES = new Set([
  RULE.email,
  RULE.phone,
  RULE.citation,
  RULE.secretAssignment,
])

/** The shortest `match` worth trusting; anything shorter excuses too much. */
const MIN_MATCH_LENGTH = 6

/** Files whose text cannot be scanned, so they are findings by name. */
const BINARY_DOCUMENT_EXTENSIONS = new Set([
  '.avif',
  '.doc',
  '.docx',
  '.dotx',
  '.gif',
  '.ico',
  '.odp',
  '.ods',
  '.odt',
  '.pdf',
  '.woff',
  '.woff2',
  '.xlsx',
  '.zip',
  '.png',
  '.jpg',
  '.jpeg',
  '.heic',
  '.rtf',
  '.tif',
  '.tiff',
  '.webp',
])

/** Shipped web assets may be images; anywhere else an image is a document. */
const PUBLIC_ASSET_PREFIX = 'apps/web/public/'

/**
 * The extensions the public asset folder exempts: images, which are shipped
 * as they are, and fonts. Documents, archives, key material and photographs
 * that are meant to be read as documents (.heic, .tif, .tiff) never pass.
 * An .svg is text, so it is scanned like any other source file.
 */
const PUBLIC_ASSET_EXTENSIONS = new Set([
  '.avif',
  '.gif',
  '.ico',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.svg',
  '.woff',
  '.woff2',
])

/** Extensions this check expects to read as text. */
const TEXT_EXTENSIONS = new Set([
  '',
  '.cjs',
  '.css',
  '.csv',
  '.env',
  '.gitignore',
  '.html',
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
const KEY_MATERIAL_EXTENSIONS = new Set([
  '.der',
  '.gpg',
  '.jks',
  '.keystore',
  '.p8',
  '.p12',
  '.pfx',
])

/** The allow-list may name a binary file, but only at a known hash. */
const ALLOW_LIST_PATH = 'scripts/privacy-allow.json'

/** The only fields an allow-list entry may carry; anything else is refused. */
const ALLOW_ENTRY_FIELDS = new Set(['path', 'rule', 'source', 'match', 'sha256'])

/** Blobs larger than this are not pulled out of history to be scanned. */
const MAX_BLOB_BYTES = 4 * 1024 * 1024

/** The path a commit message is reported under. */
const COMMIT_MESSAGE_PATH = 'commit message'

/** The path a commit address is reported under (the address is never shown). */
const COMMIT_AUTHOR_PATH = 'commit'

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

/**
 * Key shapes we recognize. Prefixes above are assembled; the rest stay regex.
 * The JSON Web Token shape is not here: it has its own linear scanner below,
 * because a backtracking dot is what made it quadratic.
 */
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

/** One character of a JSON Web Token part. */
function isJwtChar(char) {
  if (char === undefined) return false
  const code = char.charCodeAt(0)
  if (code >= 48 && code <= 57) return true // 0-9
  if (code >= 65 && code <= 90) return true // A-Z
  if (code >= 97 && code <= 122) return true // a-z
  return char === '_' || char === '-'
}

/** The end of one token part, or -1. Parts have no length limit. */
function jwtPartEnd(text, start) {
  let index = start
  while (index < text.length && isJwtChar(text[index])) index += 1
  return index === start ? -1 : index
}

/**
 * Finds the shared-prefix JWT shape (three dot-separated parts) by walking the
 * text once. Every part is read once: a candidate can only begin where the
 * previous character is not a token character or a dot, so the run each
 * candidate reads is its own, and a line of repeated look-alikes stays linear.
 */
function findJwtKeys(text) {
  const found = []
  let from = 0
  while (from < text.length) {
    const at = text.indexOf(JWT_SHARED_PREFIX, from)
    if (at < 0) break
    from = at + 1
    // \b before the prefix: the previous character must not join the word.
    if (at > 0 && (isJwtChar(text[at - 1]) || text[at - 1] === '.')) continue
    const first = jwtPartEnd(text, at + JWT_SHARED_PREFIX.length)
    if (first < 0 || text[first] !== '.') continue
    const second = jwtPartEnd(text, first + 1)
    if (second < 0 || text[second] !== '.') continue
    const third = jwtPartEnd(text, second + 1)
    if (third < 0) continue
    found.push({ index: at, text: text.slice(at, third) })
    from = third
  }
  return found
}

/** The shortest value worth reporting under a KEY or TOKEN name. */
const SHORTEST_KEY = 20

/** A value with a separator or twelve digits is a key shape from twelve characters up. */
function isKeyShape(value) {
  const generated = /[-_]/.test(value) || value.replace(/[^0-9]/g, '').length >= 12
  return value.length >= (generated ? 12 : SHORTEST_KEY)
}

/** Limits that keep the assignment scan linear in the size of the text. */
const NAME_LIMIT = 64
const ASSIGN_GAP_LIMIT = 32
const UNQUOTED_VALUE_LIMIT = 300
const QUOTED_VALUE_LIMIT = 8192

/** The quotes a name or a value may be wrapped in. */
const QUOTE_CHARS = new Set(['"', "'", '`'])

/** Characters that close an unquoted value. */
const VALUE_STOP_CHARS = new Set([' ', '\t', '\r', '\n', "'", '"', '`', ',', ';', '(', ')'])

/** Names that hold a credential, in any case and joined by _ - or camelCase. */
const SECRET_NAME_WORDS = 'KEY TOKEN SECRET PASSWORD PASSPHRASE'.split(' ')

/** True when the character may be part of a candidate name. */
function isNameChar(char) {
  if (char === undefined) return false
  const code = char.charCodeAt(0)
  if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122)) return true
  return char === '_' || char === '$' || char === '.' || char === '-'
}

/** Skips spaces and tabs, at most `limit` of them. */
function skipBlanks(text, from, limit) {
  let index = from
  while (index < text.length && index - from < limit && (text[index] === ' ' || text[index] === '\t')) {
    index += 1
  }
  return index
}

/** The end of a quoted value: its closing quote, the line end, or 8,192. */
function quotedValueEnd(text, from, quote) {
  const limit = Math.min(text.length, from + QUOTED_VALUE_LIMIT)
  for (let index = from; index < limit; index += 1) {
    const char = text[index]
    // An escaped character is part of the value: `"q7A\"x"` ends at its last
    // quote, so JSON and JavaScript escaping cannot cut a value short.
    if (char === '\\') {
      index += 1
      continue
    }
    if (char === quote || char === '\n') return index
  }
  return limit
}

/**
 * Reads the assignment that starts at `start`: a candidate name, an optional
 * quote, spaces, = or :, and then its own value. Returns null when the text
 * there is not an assignment. Everything is read once, left to right.
 */
function readAssignment(text, start) {
  let cursor = start
  const nameLimit = Math.min(text.length, start + NAME_LIMIT)
  while (cursor < nameLimit && isNameChar(text[cursor])) cursor += 1
  const name = text.slice(start, cursor)
  if (name.length === 0) return null
  // A quote closing the name: `"password": "***"` in JSON and in objects.
  if (QUOTE_CHARS.has(text[cursor])) cursor += 1
  cursor = skipBlanks(text, cursor, ASSIGN_GAP_LIMIT)
  const separator = text[cursor]
  const after = text[cursor + 1]
  if ((separator !== '=' && separator !== ':') || after === '=' || after === '>') return null
  let valueStart = skipBlanks(text, cursor + 1, ASSIGN_GAP_LIMIT)
  if (text[valueStart] === '\r') valueStart += 1
  if (text[valueStart] === '\n') {
    // A value on the next line counts only when it starts with a quote.
    valueStart = skipBlanks(text, valueStart + 1, Number.POSITIVE_INFINITY)
    if (!QUOTE_CHARS.has(text[valueStart])) return null
  }
  const quote = QUOTE_CHARS.has(text[valueStart]) ? text[valueStart] : null
  if (quote === null) {
    let end = valueStart
    while (end < text.length && end - valueStart < UNQUOTED_VALUE_LIMIT && !VALUE_STOP_CHARS.has(text[end])) {
      end += 1
    }
    if (end === valueStart) return null
    return { name, quoted: false, quote: null, value: text.slice(valueStart, end), start, end }
  }
  const closed = quotedValueEnd(text, valueStart + 1, quote)
  const end = text[closed] === quote ? closed + 1 : closed
  return { name, quoted: true, quote, value: text.slice(valueStart + 1, closed), start, end }
}

/**
 * Every assignment in the text, found by walking it once. Each candidate name
 * gets its own value read, so one candidate never uses up the text that
 * belongs to another: an empty `EMPTY_KEY=` cannot swallow the assignment on
 * the line below it, and several secrets may share a line.
 */
function findAssignments(text) {
  const found = []
  for (let index = 0; index < text.length; index += 1) {
    if (!isNameChar(text[index]) || isNameChar(text[index - 1])) continue
    const assignment = readAssignment(text, index)
    if (assignment !== null) found.push(assignment)
  }
  return found
}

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

/**
 * A password inside a connection string: scheme://user:password@host. It is a
 * credential under any name, because DATABASE_URL and MYSQL_URL carry no key
 * word. The user part may be empty, the host may be a bracketed IPv6 address,
 * and a template such as a dollar-braced name is a value kept elsewhere while
 * a password that merely starts with a dollar sign or a bracket is not.
 * A placeholder, `user:password`, `postgres:postgres`, `root:root` and a
 * word-like password to `localhost` exactly are not credentials. The scheme is
 * bounded, so a long run of letters cannot make the walk quadratic.
 */
const CONNECTION_HOST = '(\\[[0-9a-fA-F:.]{1,64}\\]|[A-Za-z0-9._-]{1,255})'
const CONNECTION_PATTERN = new RegExp(
  `([a-z][a-z0-9+.-]{0,31}):\\/\\/([^:/@\\s]{0,64}):([^@/\\s]{1,300})@${CONNECTION_HOST}`,
  'g',
)

/**
 * True when the value stands for a value kept elsewhere: ${x}, $(x), an
 * upper-case $NAME, {{x}} or [x]. A password that merely begins with `$` or
 * `[` and is written as a literal is not one of these.
 */
function isTemplateValue(value) {
  return /^(?:\$\{[^}]{1,200}\}|\$\([^)]{1,200}\)|\$[A-Z_][A-Z0-9_]{1,200}|\{\{[^}]{1,200}\}\}|\[[^\]]{1,200}\])$/.test(
    value,
  )
}

/** The password part of every connection string in the text, read once. */
function findConnectionPasswords(text) {
  const hits = []
  for (const match of text.matchAll(CONNECTION_PATTERN)) {
    const user = match[2]
    const password = match[3]
    const host = match[4]
    if (isPlaceholder(password) || isTemplateValue(password)) continue
    // A word-like password equal to its user, or the documented defaults, is
    // read as a default and not as a credential.
    if (user === password && looksLikeWords(password)) continue
    if (/^(user:password|admin:admin|guest:guest|mysql:mysql)$/i.test(user + ':' + password)) continue
    // The host is compared exactly: `localhost.corp.example` is remote.
    if (host.toLowerCase() === 'localhost' && looksLikeWords(password)) continue
    hits.push({ index: match.index ?? 0, text: match[0] })
  }
  return hits
}

/** Separator inside a citation: any run of spaces, no-break or thin spaces. */
const CIT_GAP = '[ \\t\\u00a0\\u202f\\u2009]+'

/** Citation shapes: reporter-first, neutral citations and the AIR form. */
const CITATION_PATTERNS = [
  '\\(\\d{4}\\)' + CIT_GAP + '\\d{1,6}' + CIT_GAP + '(?:SCC|SCR|AIR|CrLJ|SCALE|AC)' + CIT_GAP + '\\d{1,9}',
  '\\bAIR' + CIT_GAP + '\\d{4}' + CIT_GAP + '(?:[A-Z]{2,6}|All|[A-Z][a-z]{2,5})' + CIT_GAP + '\\d{1,9}',
  '\\b\\d{4}' + CIT_GAP + 'SCC' + CIT_GAP + 'OnLine' + CIT_GAP + '[A-Za-z]{2,10}' + CIT_GAP + '\\d{1,9}',
  '\\b\\d{4}:(?:AHC(?:-LKO)?):\\d{1,9}',
  '\\b\\d{4}' + CIT_GAP + '\\(\\d{1,4}\\)' + CIT_GAP + '(?:ADJ|AWC|UPLBEC|LCD)' + CIT_GAP + '\\d{1,9}',
  '\\[\\d{4}\\]' + CIT_GAP + '\\d{1,6}' + CIT_GAP + 'SCR' + CIT_GAP + '\\d{1,9}',
  // The same neutral citation written with no spaces at all.
  '\\[\\d{4}\\]\\d{1,6}SCR\\d{1,9}',
  '\\(\\d{4}\\)' + CIT_GAP + '\\d{1,6}' + CIT_GAP + 'All' + CIT_GAP + 'LJ' + CIT_GAP + '\\d{1,9}',
  '\\b\\d{4}' + CIT_GAP + '(?:Cri' + CIT_GAP + 'LJ|CrLJ)' + CIT_GAP + '\\d{1,9}',
  '\\bMANU/[A-Z]{2}/\\d{1,9}/\\d{4}',
  '\\b\\d{4}' + CIT_GAP + 'INSC' + CIT_GAP + '\\d{1,9}',
  // Year, a bracketed volume, ALJ, then a page.
  '\\b\\d{4}' + CIT_GAP + '\\(\\d{1,4}\\)' + CIT_GAP + 'ALJ' + CIT_GAP + '\\d{1,9}',
  // Reporter-first form with SCC (Cri) in the middle.
  '\\(\\d{4}\\)' + CIT_GAP + '\\d{1,6}' + CIT_GAP + 'SCC' + CIT_GAP + '\\(Cri\\)' + CIT_GAP + '\\d{1,9}',
  // Year, LiveLaw, the court in brackets, then a page.
  '\\b\\d{4}' + CIT_GAP + 'LiveLaw' + CIT_GAP + '\\([A-Za-z. ]{2,24}\\)' + CIT_GAP + '\\d{1,9}',
]

/** Spaces, up to two of them, between the halves of a phone; never a newline. */
const PHONE_HALF_GAP = '(?:[ ]{1,2}|-)'

/** Ten digits from 6-9, optionally after 0, 91 or +91, split after the fifth. */
const PHONE_MOBILE_PATTERN = new RegExp(
  '(?<![\\w.])(?:\\+?91[ ]?|0[ ]?)?[6-9]\\d{4}(?:[ ]{1,2}|-)?\\d{5}(?!\\w|\\.\\d)',
  'g',
)

/** 0, a 2-4 digit STD code, a space or hyphen, then 6-8 digits. */
const PHONE_LANDLINE_PATTERN = new RegExp(
  '(?<![\\w.])0\\d{2,4}' + PHONE_HALF_GAP + '\\d{6,8}(?!\\w|\\.\\d)',
  'g',
)

/** The same landline shape written with an explicit country code. */
const PHONE_LANDLINE_INTL_PATTERN = new RegExp(
  '(?<![\\w.])\\+91[ -]?0?\\d{2,4}' + PHONE_HALF_GAP + '\\d{6,8}(?!\\w|\\.\\d)',
  'g',
)

/** A landline with the STD code in brackets. */
const PHONE_AREA_CODE_PATTERN = /(?<![\w.])\(0\d{2,4}\)[ ]{0,2}\d{6,8}(?!\w|\.\d)/g

/** A mobile written in three-three-four groups. */
const PHONE_GROUPED_PATTERN = /(?<![\w.])[6-9]\d{2}[ -]\d{3}[ -]\d{4}(?!\w|\.\d)/g

/** A mobile written as country code and three groups. */
const PHONE_INTL_GROUPED_PATTERN = /(?<![\w.])\+91[- ]\d{2}[- ]\d{4}[- ]\d{4}(?!\w|\.\d)/g

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,24}/g

/** A list of finders; a rule either has a regex or a scanner of its own. */
const CONTENT_RULES = [
  { rule: RULE.privateKey, pattern: new RegExp(PRIVATE_KEY_PATTERN, 'g') },
  { rule: RULE.apiKey, pattern: new RegExp(API_KEY_PATTERNS.join('|'), 'g') },
  { rule: RULE.apiKey, find: findJwtKeys },
  {
    rule: RULE.email,
    pattern: EMAIL_PATTERN,
    accept: (match, text, lineStarts, path) => !ignoreEmail(match, text, path),
  },
  { rule: RULE.phone, pattern: PHONE_MOBILE_PATTERN },
  { rule: RULE.phone, pattern: PHONE_LANDLINE_PATTERN },
  { rule: RULE.phone, pattern: PHONE_LANDLINE_INTL_PATTERN },
  { rule: RULE.phone, pattern: PHONE_AREA_CODE_PATTERN },
  { rule: RULE.phone, pattern: PHONE_GROUPED_PATTERN },
  { rule: RULE.phone, pattern: PHONE_INTL_GROUPED_PATTERN },
  { rule: RULE.citation, pattern: new RegExp(CITATION_PATTERNS.join('|'), 'g') },
  { rule: RULE.secretAssignment, find: findConnectionPasswords },
]

/** Names that always hold secrets. `*.example` opt-out happens before this. */
const SECRET_FILE_PATTERNS = [
  /^(?:\.env|\.dev\.vars)(?:\.[A-Za-z0-9._-]+)?$/i,
  /\.(?:pem|p12|pfx|key|gpg|jks|keystore|p8|der|PGP|asc)$/i,
  /^id_(?:rsa|ed25519|ecdsa|dsa)[A-Za-z0-9._-]*$/i,
  /^\.npmrc$/i,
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

/** A Vite setting, which the build inlines into the browser bundle. */
const VITE_SETTING_PATTERN = /^VITE_[A-Z0-9_]+$/;

/**
 * True when the file is an `.env` file that carries nothing but Vite settings.
 * Vite inlines a `VITE_` value into the browser bundle, so such a value is public
 * by construction and cannot be a secret: refusing the file by its name would only
 * stop the site's own addresses from being committed. A file with no assignment,
 * with any other setting, or with any other name keeps the refusal.
 */
function isPublicBuildSettings(path, text) {
  const fileName = basename(path)
  if (!/^\.env(?:\.[A-Za-z0-9._-]+)?$/i.test(fileName)) return false
  const settings = []
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const equals = trimmed.indexOf('=')
    if (equals < 1) return false
    settings.push(trimmed.slice(0, equals).trim().replace(/^export\s+/, ''))
  }
  if (settings.length === 0) return false
  return settings.every((setting) => VITE_SETTING_PATTERN.test(setting))
}

/** True when the path is an image or a font shipped in the public folder. */
function isPublicAsset(path) {
  return path.startsWith(PUBLIC_ASSET_PREFIX) && PUBLIC_ASSET_EXTENSIONS.has(extname(path).toLowerCase())
}

/** True when the path names a document whose text this check cannot read. */
export function isBinaryDocument(path) {
  const extension = extname(path).toLowerCase()
  if (!BINARY_DOCUMENT_EXTENSIONS.has(extension)) return false
  return !isPublicAsset(path)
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

/** `advocate@example.com`, clone URLs and retina file names are not people. */
function ignoreEmail(match, text, path) {
  const address = String(match[0]).toLowerCase()
  if (ALLOWED_EMAILS.some((allowed) => allowed.toLowerCase() === address)) return true
  // A commit message may name the no-reply addresses a forge writes.
  if (path === COMMIT_MESSAGE_PATH) {
    if (NO_REPLY_EMAILS.includes(address)) return true
    if (address.endsWith('@' + NO_REPLY_HOST)) return true
  }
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
 * The credential word a name carries: KEY, TOKEN, SECRET, PASSWORD or
 * PASSPHRASE, either as the last word or followed only by suffix words such as
 * PROD. PASSPHRASE is judged as strictly as PASSWORD.
 */
function secretWordOf(name) {
  const words = nameWords(name)
  // The last credential word wins, because that is the one the name ends in.
  for (let index = words.length - 1; index >= 0; index -= 1) {
    const word = words[index].toUpperCase()
    if (!SECRET_NAME_WORDS.includes(word)) continue
    const suffix = words.slice(index + 1)
    if (suffix.length === 0 || suffix.every((part) => /^[A-Z0-9]{1,8}$/.test(part))) {
      return word === 'PASSPHRASE' ? 'PASSWORD' : word
    }
  }
  return null
}

/** `replace-with-your-key`, `your-token`, `changeme`, `<your-key>`, ... */
function isPlaceholder(value) {
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(value))
}

/** A quoted hyphen-joined list of letters: `purple-monkey-dish`. */
function isKebabWords(value) {
  return /^[a-z]+(?:-[a-z]+)+$/i.test(value) && !/[0-9]/.test(value)
}

/**
 * The index where a name at the start of a line may begin, computed once per
 * line. The old check rebuilt the prefix string for every match, which cost a
 * line's length per assignment and went quadratic; this is a single walk.
 */
function makeEnvStartResolver(text, lineStarts) {
  const cache = new Map()
  return (index) => {
    const line = lineAt(index, lineStarts)
    const cached = cache.get(line)
    if (cached !== undefined) return cached
    const lineStart = lineStarts[line - 1]
    let cursor = lineStart
    while (cursor < text.length && (text[cursor] === ' ' || text[cursor] === '\t')) cursor += 1
    let start = cursor
    // An optional diff marker, then one space.
    if (text[start] === '+' || text[start] === '-') {
      let marker = start + 1
      if (text[marker] === '+' || text[marker] === '-') marker += 1
      if (text[marker] === ' ' || text[marker] === '\t') {
        let after = marker + 1
        while (after < text.length && (text[after] === ' ' || text[after] === '\t')) after += 1
        start = after
      }
    }
    // `export` is how a shell spells the same env line.
    if (text.startsWith('export', start)) {
      let after = start + 'export'.length
      let spaces = 0
      while (after < text.length && (text[after] === ' ' || text[after] === '\t')) {
        after += 1
        spaces += 1
      }
      if (spaces >= 1 && spaces <= 8) start = after
    }
    cache.set(line, start)
    return start
  }
}

/** A name in the environment style: upper case, at the start of its line. */
function isEnvName(name, index, resolveEnvStart) {
  if (!/^[A-Z][A-Z0-9_]{0,62}$/.test(name)) return false
  return resolveEnvStart(index) === index
}

/** True when the value reads as a real credential for a SECRET or PASSWORD. */
function looksLikePasswordValue(value) {
  if (value.length < 8) return false
  return !/\s/.test(value)
}

/** A call on the right of an assignment is code, not a credential. */
function looksLikeCode(value, text, end) {
  return value.length > 0 && text[end] === '('
}

/** Letters that count as a vowel when a part is judged as a word; y does. */
const VOWEL_CHARS = new Set(['a', 'e', 'i', 'o', 'u', 'y'])

/** The separators a value is split at before its parts are judged. */
const PART_SEPARATORS = new Set(['-', '_', '.', '/', ':'])

/**
 * Parts that read as a word although they have no vowel or an unusual run of
 * letters: scheme and format names, key and identifier abbreviations. Only
 * these pass as a part of three letters or fewer; every other one is a run of
 * letters, not a word. Add to this list rather than loosening the test below.
 */
const KNOWN_PARTS = new Set([
  'add', 'aes', 'all', 'and', 'any', 'api', 'app', 'at', 'by', 'co', 'col', 'com',
  'cors', 'csrf', 'css', 'csv', 'db', 'der', 'dev', 'dir', 'doc', 'dst', 'edu',
  'end', 'env', 'err', 'fix', 'gcm', 'get', 'gov', 'html', 'http', 'https', 'id',
  'in', 'int', 'io', 'js', 'json', 'jwt', 'key', 'log', 'low', 'map', 'max',
  'md5', 'mid', 'min', 'msg', 'net', 'new', 'no', 'now', 'num', 'obj', 'oauth',
  'ocr', 'of', 'off', 'ok', 'old', 'on', 'one', 'or', 'org', 'out', 'pem',
  'per', 'png', 'post', 'postgres', 'pre', 'prod', 'raw', 'redis', 'req', 'res',
  'row', 'rsa', 'run',
  'set', 'sha', 'sql', 'src', 'stg', 'str', 'sub', 'svg', 'sync', 'tmp', 'to',
  'top', 'ts', 'ttl', 'two', 'ui', 'up', 'uri', 'url', 'use', 'utf', 'val',
  'via', 'xsrf', 'yaml', 'yml',
])

function isLetterChar(char) {
  if (char === undefined) return false
  const code = char.charCodeAt(0)
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122)
}

function isDigitChar(char) {
  return char !== undefined && char >= '0' && char <= '9'
}

/** How many letters a part holds. */
function countLetters(part) {
  let count = 0
  for (const char of part) if (isLetterChar(char)) count += 1
  return count
}

/** True when a part is one of the known word-like abbreviations. */
function isKnownPart(part) {
  return KNOWN_PARTS.has(part.toLowerCase())
}

/**
 * Splits a value at - _ . / : and where a lower-case letter turns into an
 * upper-case one, so `arziDraftsStorage2026` and `arzi-device-id` are judged
 * the same way. A letter next to a digit is not a split.
 */
function splitValueParts(value) {
  const parts = []
  let current = ''
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    const previous = value[index - 1]
    const camel = isLetterChar(previous) && previous === previous.toLowerCase() && isLetterChar(char) && char === char.toUpperCase()
    if (PART_SEPARATORS.has(char) || camel) {
      if (current.length > 0) parts.push(current)
      current = ''
    }
    if (!PART_SEPARATORS.has(char)) current += char
  }
  if (current.length > 0) parts.push(current)
  return parts
}

/**
 * True for a part that reads as a word: letters only, no upper-case letter
 * after its first position (unless the whole value is upper case, as in an
 * environment name), at least one vowel, no run of more than three consonants
 * or two vowels, no more than one three-consonant run and no more than one of
 * j, q, x and z directly before a vowel. 'UUhx', 'QNZOz' and 'IBKTuz' fail it;
 * 'Storage', 'drafts' and 'rhythm' pass.
 */
function isWordPart(part, allUpper) {
  if (part.length < 4 || !/^[A-Za-z]+$/.test(part)) return false
  if (!allUpper && /[A-Z]/.test(part.slice(1))) return false
  let vowels = 0
  let triples = 0
  let stray = 0
  let run = ''
  let runLength = 0
  for (let index = 0; index < part.length; index += 1) {
    const char = part[index].toLowerCase()
    const vowel = VOWEL_CHARS.has(char)
    if (vowel) {
      vowels += 1
    } else if (index + 1 < part.length && VOWEL_CHARS.has(part[index + 1].toLowerCase()) && 'jqxz'.includes(char)) {
      stray += 1
    }
    const kind = vowel ? 'v' : 'c'
    if (kind === run) {
      runLength += 1
    } else {
      if (run === 'c' && runLength === 3) triples += 1
      run = kind
      runLength = 1
    }
    if (runLength > 3 || (vowel && runLength > 2)) return false
  }
  if (run === 'c' && runLength === 3) triples += 1
  return vowels > 0 && triples <= 1 && stray <= 1
}

/** A number of up to four digits, or a version such as v1, a1 or 2026a. */
const VERSION_PART = /^(\d{1,4}|[A-Za-z]\d{1,4}|\d{1,4}[A-Za-z])$/

/** A part that reads as words: a known part, a word, or a word and a number. */
function isWordsPart(part, allUpper) {
  if (isKnownPart(part)) return true
  if (isWordPart(part, allUpper)) return true
  // A word with up to four digits and an optional letter glued on the end:
  // 'Storage2026', 'Shade500', 'Court2026x'.
  const glued = /^([A-Za-z]{3,})(\d{1,4}[A-Za-z]?)$/.exec(part)
  if (glued !== null && (isKnownPart(glued[1]) || isWordPart(glued[1], allUpper))) return true
  return VERSION_PART.test(part)
}

/**
 * True when the value reads as words rather than as a generated secret:
 * `section-heading-2026a`, `arziDraftsStorage2026`, `arzi-sync-state`,
 * `https://oauth2.googleapis.com/token`. A value is not words when it is
 * sixteen or more hexadecimal characters, when it changes between letters and
 * digits more than twice, when a part carries an upper-case letter after its
 * first position, when it has fewer than 60 percent of its letters in words of
 * four or more letters, or when its letter parts are three letters or shorter
 * on average (a value carried by known abbreviations is judged by those).
 */
function looksLikeWords(value) {
  if (value.length >= 16 && /^[0-9a-fA-F]+$/.test(value)) return false
  // More than two changes between a letter and a digit inside a run is a
  // generated value; a separator ends a run, so `aes-gcm-256-v1` has two.
  let changes = 0
  let previous = ''
  for (const char of value) {
    const kind = isLetterChar(char) ? 'l' : isDigitChar(char) ? 'd' : ''
    if (kind === '') {
      previous = ''
    } else if (previous !== '' && kind !== previous) {
      changes += 1
      previous = kind
    } else {
      previous = kind
    }
  }
  if (changes > 2) return false
  // A scheme is not a word; the rest of the URL is judged as one.
  const scheme = value.indexOf(':')
  if (scheme > 0 && value[scheme + 1] === '/' && value[scheme + 2] === '/' && /^[A-Za-z][A-Za-z0-9+.-]*$/.test(value.slice(0, scheme))) {
    const rest = value.slice(scheme + 3)
    return rest.length > 0 && looksLikeWords(rest)
  }
  const allUpper = value === value.toUpperCase()
  const parts = splitValueParts(value)
  if (parts.length === 0) return false
  let letters = 0
  let lettersInWords = 0
  let letterParts = 0
  for (const part of parts) {
    if (!isWordsPart(part, allUpper)) return false
    const count = countLetters(part)
    if (count === 0) continue
    letters += count
    letterParts += 1
    // A known part is evidence of words, and a glued number must not dilute
    // the letters of the word it is glued to.
    const glued = /^([A-Za-z]{3,})(\d{1,4}[A-Za-z]?)$/.exec(part)
    const word = isWordPart(part, allUpper) ? part : glued !== null && isWordPart(glued[1], allUpper) ? glued[1] : ''
    if (isKnownPart(part) || word.length > 0) lettersInWords += countLetters(word.length > 0 ? word : part)
  }
  if (letters === 0) return false
  if (lettersInWords * 10 < letters * 6) return false
  // A value whose letter parts are all known abbreviations or versions is
  // judged by those parts alone ('aes-gcm-256-v1'); anything else whose parts
  // are three letters or shorter on average is a run of pieces, not words.
  const allKnown = parts.every(
    (part) => countLetters(part) === 0 || isKnownPart(part) || VERSION_PART.test(part),
  )
  return allKnown || letters / letterParts > 3
}

/**
 * True when any part of the value reads as a word, so a generated value that
 * begins with one ('draftQ7xZ9kW2pR4vM8') is reported whatever its length.
 */
function hasWordPart(value) {
  const allUpper = value === value.toUpperCase()
  return splitValueParts(value).some((part) => isKnownPart(part) || isWordPart(part, allUpper))
}

/** The most a label may run, in characters and in letters of one part. */
const LABEL_MAX_CHARS = 40
const LABEL_MAX_LETTERS = 14
/** A part of up to this many letters is short enough to be an abbreviation. */
const LABEL_SHORT_LETTERS = 4
/** A part with digits carries at most this many, and only one part may. */
const LABEL_MAX_DIGITS = 4
/**
 * Word-length parts a name may hold. More than this, joined by separators with
 * nothing short between them, is a phrase only when the parts are groups of the
 * same length (see `isGroupedPhrase`); every other name is judged on the whole
 * value, as before.
 */
const LABEL_MAX_WORD_PARTS = 3
/** The shortest group a phrase is spelled from. */
const LABEL_PHRASE_GROUP = 4

/** The separators of a label: kebab, snake, dotted, route and namespaced. */
const LABEL_SEPARATORS = new Set(['-', '_', '.', ':', '/'])

/** The casings an ordinary label part is written in. */
const LABEL_PART_CASINGS = [/^[a-z0-9]+$/, /^[A-Z0-9]+$/, /^[A-Z][a-z0-9]+$/]

/**
 * True when a run of letters reads as a word: it has a vowel (y counts) and no
 * run of more than four consonants. This is the test a part longer than four
 * letters must pass; `three`, `layout`, `keyval` and `drafts` pass it.
 */
function readsAsWord(letters) {
  let vowels = 0
  let run = 0
  for (const char of letters) {
    if (VOWEL_CHARS.has(char)) {
      vowels += 1
      run = 0
      continue
    }
    run += 1
    if (run > 4) return false
  }
  return vowels > 0
}

/** The parts of a value split at its separators; empty parts are dropped. */
function labelParts(value) {
  const parts = []
  let current = ''
  for (const char of value) {
    if (LABEL_SEPARATORS.has(char)) {
      if (current.length > 0) parts.push(current)
      current = ''
      continue
    }
    current += char
  }
  if (current.length > 0) parts.push(current)
  return parts
}

/**
 * True when the value is spelled from groups of one size: four or more parts,
 * each letters only, all of the same length, and four letters or more. Such a
 * value is a generated one written down in groups (`qkxwr-mnbvc-plmko-hjdgf`),
 * so a name that holds a credential judges it as a key whatever its letters
 * look like. A name written from words of different lengths is not a phrase.
 */
function isGroupedPhrase(parts) {
  if (parts.length < 4) return false
  const length = parts[0].length
  if (length < LABEL_PHRASE_GROUP) return false
  return parts.every((part) => part.length === length && /^[A-Za-z]+$/.test(part))
}

/**
 * Blanks each address on an allowed example domain in the value, so a label
 * that carries one (`allow:advocate@example.com`) is judged as the label it is
 * while any other address is left whole and judged. The address rule itself is
 * untouched: this only decides how a name holding a credential is read.
 */
function maskAllowedAddresses(value) {
  return value.replace(EMAIL_PATTERN, (match) =>
    ALLOWED_EMAILS.some((allowed) => allowed.toLowerCase() === match.toLowerCase()) ? 'x' : match,
  )
}

/**
 * Judges a value written in ordinary label style: lower-case words joined by
 * - _ . : or /, `arzi-export-pdf`, `x-api-key`, `en-IN`, `RSA-OAEP-256`,
 * `/api/v1/drafts/:id`. Returns 'label' for such a name, 'phrase' for groups of
 * one size (see `isGroupedPhrase`) and null for anything else. A label has at
 * least two parts, no more than forty characters, no part longer than fourteen
 * letters, at most one part carrying at most four digits, and every part either
 * short (up to four letters) or reading as a word. An address on an allowed
 * example domain is not a credential: it stands in the value as a short part.
 */
function labelVerdict(value) {
  if (value.length === 0 || value.length > LABEL_MAX_CHARS) return null
  const parts = labelParts(maskAllowedAddresses(value))
  if (parts.length < 2) return null
  // A phrase is judged before its parts are read as words: its groups need not
  // read as words themselves.
  if (isGroupedPhrase(parts)) return 'phrase'
  let digitParts = 0
  let wordParts = 0
  for (const raw of parts) {
    if (!LABEL_PART_CASINGS.some((pattern) => pattern.test(raw))) return null
    const part = raw.toLowerCase()
    const digits = part.replace(/[^0-9]/g, '').length
    if (digits > 0) {
      digitParts += 1
      if (digitParts > 1 || digits > LABEL_MAX_DIGITS) return null
    }
    const letters = part.replace(/[0-9]/g, '')
    if (letters.length > LABEL_MAX_LETTERS) return null
    if (letters.length <= LABEL_SHORT_LETTERS) continue
    if (!readsAsWord(letters)) return null
    wordParts += 1
  }
  return wordParts <= LABEL_MAX_WORD_PARTS ? 'label' : null
}

/**
 * True when the value is a dotted chain ending in the assigned name, so it
 * points at a value kept elsewhere: `process.env.DB_PASSWORD`,
 * `env.SESSION_SECRET`.
 */
function isReference(value, name) {
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)+$/.test(value)) return false
  return value.endsWith('.' + name)
}

/**
 * True for a route or a relative path: words, versions and short ids between
 * slashes, each at most 24 characters. The check is a walk, not a pattern with
 * nested runs, so a forty-character value cannot make it backtrack.
 */
function isRoute(value) {
  if (!value.startsWith('/') && !value.startsWith('./') && !value.startsWith('../')) return false
  const body = value.replace(/^\.{0,2}\//, '')
  if (body.length === 0) return false
  for (const part of body.split('/')) {
    if (part.length === 0 || part.length > 24) return false
    for (const char of part) {
      if (!isLetterChar(char) && !isDigitChar(char) && !'._~-'.includes(char)) return false
    }
  }
  return true
}

/**
 * Decides whether one assignment finding is worth reporting.
 */
function acceptSecretAssignment(assignment, text, resolveEnvStart) {
  const { name, quoted, quote } = assignment
  const word = secretWordOf(name)
  if (word === null) return false

  const value = assignment.value.trim()
  if (value.length === 0) return false
  // A passphrase with spaces is an accepted limit, and a regex or a sentence
  // is not a credential: a value with whitespace is never judged as a key.
  if (/\s/.test(value)) return false
  if (isPlaceholder(value)) return false

  // The name's word decides the test. Only KEY and TOKEN names read the value
  // as a name: a label is clean for them, and a phrase of groups is a key. A
  // PASSWORD, a SECRET and every other credential word keep the answer they
  // have always had, so a season and a year or a few joined words are found.
  const keyed = word === 'KEY' || word === 'TOKEN'
  const label = keyed ? labelVerdict(value) : null
  if (label === 'label') return false
  if (quoted) {
    // Quoted values that read as something other than a credential. A route
    // or a relative path is a value this check does not judge by its words.
    if (isRoute(value)) return false
    if (value.toLowerCase() === name.toLowerCase()) return false
    // ${name}, $(command), {{name}} and "$NAME" stand for a value kept elsewhere.
    if (/^(?:\$[{(]|\{\{|\$[A-Z_][A-Z0-9_]*$)/.test(value)) return false
    // A backtick string with an interpolation is code, not a literal secret.
    if (quote === '`' && value.includes('${')) return false
    // A kebab-case list of real words is a label, not a secret; a phrase of
    // groups of one size is a key shape even where its groups read as words.
    if (label !== 'phrase' && isKebabWords(value) && looksLikeWords(value)) return false
  } else {
    // An unquoted value only counts for an environment-style name.
    if (!isEnvName(name, assignment.start, resolveEnvStart)) return false
    if (/^[$([{]/.test(value)) return false
    // A dotted chain that ends in this name points at a value kept elsewhere.
    if (isReference(value, name)) return false
    if (looksLikeCode(value, text, assignment.end)) return false
  }

  // KEY and TOKEN names are judged by one test of the value's shape, quoted or
  // not, so a random key and a name that reads as words are told apart the same
  // way in a .env line and in a quoted assignment. A value that is shorter than
  // a provider key, and holds no word, is not worth a finding; one that starts
  // with a real word is reported whatever its length.
  if (keyed) {
    // Code, references and routes are ruled out above, so a phrase is a literal.
    if (label === 'phrase') return true
    return !looksLikeWords(value) && (hasWordPart(value) || isKeyShape(value))
  }
  return looksLikePasswordValue(value)
}

function hashBytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/** Marks an object that is already a built allow-list index. */
const ALLOW_INDEX = Symbol('allowIndex')

/** The map key of one allow-list entry, for an exact lookup. */
function allowKey(path, rule, match) {
  return `${path}\u0000${rule}\u0000${match}`
}

/**
 * Drops the quote at each end of a `match`, so `password": "***"` and
 * `"password": "***"` clear the same finding, whatever the file writes.
 */
function withoutNameQuote(text) {
  let value = text
  if (QUOTE_CHARS.has(value[0])) value = value.slice(1)
  if (QUOTE_CHARS.has(value[value.length - 1])) value = value.slice(0, -1)
  return value
}

/**
 * Indexes the allow-list by path, rule and text, so a lookup costs the same
 * whether the list holds three entries or five thousand: the scan of a long
 * line never walks the list.
 */
function makeAllowIndex(entries) {
  const byText = new Set()
  const byDigest = new Set()
  const listed = []
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    if (typeof entry.source !== 'string' || entry.source.length === 0) continue
    if (NEVER_ALLOWABLE_RULES.has(entry.rule)) continue
    if (typeof entry.path !== 'string' || typeof entry.rule !== 'string') continue
    if (entry.rule === RULE.binaryDocument) {
      if (typeof entry.sha256 === 'string') byDigest.add(allowKey(entry.path, entry.rule, entry.sha256))
      continue
    }
    if (typeof entry.match !== 'string' || entry.match.length < MIN_MATCH_LENGTH) continue
    listed.push(entry)
    byText.add(allowKey(entry.path, entry.rule, entry.match))
    // A quoted name: the entry may hold the assignment with or without the
    // opening quote of the name, or the closing quote of the value.
    if (entry.rule === RULE.secretAssignment) {
      byText.add(allowKey(entry.path, entry.rule, withoutNameQuote(entry.match)))
    }
  }
  return { [ALLOW_INDEX]: true, byText, byDigest, entries: listed }
}

/** The index for a list of entries, or the index already built. */
function allowIndexOf(allow) {
  if (allow && allow[ALLOW_INDEX] === true) return allow
  return makeAllowIndex(allow ?? [])
}

/**
 * Drops findings the allow-list covers. Every entry must record its source;
 * a secret is never excused; a binary entry must carry the file's sha256. A
 * secret assignment is cleared only by its whole text, never by its value.
 */
function isAllowed(finding, allow) {
  const index = allowIndexOf(allow)
  if (finding.rule === RULE.binaryDocument && typeof finding.sha256 === 'string') {
    return index.byDigest.has(allowKey(finding.path, finding.rule, finding.sha256))
  }
  if (typeof finding.match !== 'string') return false
  if (index.byText.has(allowKey(finding.path, finding.rule, finding.match))) return true
  if (finding.rule !== RULE.secretAssignment) return false
  return index.byText.has(allowKey(finding.path, finding.rule, withoutNameQuote(finding.match)))
}

/**
 * Findings that follow from the file's name alone, plus a binary document's
 * hash so an allow-list entry can be tied to these exact bytes.
 */
function scanNameRules(path, sha256, allow, text = null) {
  const findings = []
  if (isSecretFile(path) && !(text !== null && isPublicBuildSettings(path, text))) {
    findings.push({ path, line: 0, rule: RULE.secretFile, match: '' })
  }
  if (isBinaryDocument(path)) {
    findings.push({ path, line: 0, rule: RULE.binaryDocument, match: '', sha256 })
  }
  return findings.filter((finding) => !isAllowed(finding, allow))
}

/** Every match of a regex, as {index, text}. */
function regexHits(text, pattern) {
  const hits = []
  pattern.lastIndex = 0
  for (const match of text.matchAll(pattern)) {
    hits.push({ index: match.index ?? 0, text: String(match[0]), matches: match })
  }
  return hits
}

/**
 * Scans one file's text.
 * @param {string} path repository-relative path, forward slashes
 * @param {string} text file contents
 * @param {Array<{path: string, rule: string, source: string, match?: string}>} [allow] allow-list entries
 * @returns {Array<{path: string, line: number, rule: string}>} findings
 */
export function scanText(path, text, allow = []) {
  // A text file holding a NUL byte (UTF-16 without a mark, for instance) is
  // read with the NULs removed and reported as a binary document as well.
  if (text.includes('\u0000') && isTextExtension(path)) {
    const findings = scanText(path, text.split('\u0000').join(''), allow)
    findings.push({ path, line: 0, rule: RULE.binaryDocument })
    return dedupeFindings(findings)
  }
  // Every match is collected first: dedupe happens after the allow-list runs,
  // so an allowed match on a line cannot hide an unallowed one beside it.
  const candidates = [...scanNameRules(path, hashBytes(text), allow, text)]
  const scanned = isRootLockfile(path) ? maskIntegrityValues(text) : text
  const lineStarts = buildLineStarts(scanned)

  const resolveEnvStart = makeEnvStartResolver(scanned, lineStarts)
  const allowIndex = allowIndexOf(allow)
  for (const assignment of findAssignments(scanned)) {
    if (!acceptSecretAssignment(assignment, scanned, resolveEnvStart)) continue
    candidates.push({
      path,
      line: lineAt(assignment.start, lineStarts),
      rule: RULE.secretAssignment,
      match: scanned.slice(assignment.start, assignment.end),
    })
  }
  for (const { rule, pattern, find, accept } of CONTENT_RULES) {
    const hits = find
      ? find(scanned)
      : regexHits(scanned, pattern).map((hit) => ({ index: hit.index, text: hit.text, match: hit.matches }))
    for (const hit of hits) {
      const match = hit.match ?? { 0: hit.text, index: hit.index, length: hit.text.length }
      if (accept && !accept(match, scanned, lineStarts, path, resolveEnvStart)) continue
      const line = lineAt(hit.index, lineStarts)
      candidates.push({ path, line, rule, match: hit.text })
    }
  }

  const findings = []
  const seen = new Set()
  for (const candidate of candidates) {
    if (isAllowed(candidate, allowIndex)) continue
    const key = `${candidate.rule}:${candidate.line}`
    if (seen.has(key)) continue
    seen.add(key)
    findings.push({ path: candidate.path, line: candidate.line, rule: candidate.rule })
  }
  return findings
}

/**
 * Reads the allow-list file and refuses entries that cannot be honoured: an
 * entry without a source, an unknown rule, an attempt to excuse a secret, a
 * `match` on a rule that has none, a match too short to mean anything.
 *
 * The list is read only from a regular file, so a FIFO or a directory cannot
 * stall the scan before it reports; anything else is read from the index, and
 * when neither holds it the check fails with a message. A missing file means an
 * empty list; a file that is present but not readable as JSON is an error,
 * never an empty list, so a typo cannot disable the check. A list whose parent
 * folder is a symbolic link is read from the index by the same rule the scan
 * uses, so a link cannot swap the list for one kept outside the repository.
 */
export function loadAllowList(path, root = null) {
  let text = null
  // The same reader the tree scan uses, so a linked folder is not followed here.
  const linked = root !== null && makeLinkedParentCheck(root)(ALLOW_LIST_PATH)
  const stats = linked ? null : tryCall(() => lstatSync(path))
  if (stats === null && !linked && !existsSync(path)) return []
  if (stats !== null && stats.isFile()) text = tryCall(() => readFileSync(path, 'utf8'))
  if (text === null) {
    const bytes = root === null ? null : tryCall(() => gitBytes(root, ['cat-file', 'blob', `:${ALLOW_LIST_PATH}`]))
    if (bytes === null) {
      // The repository-relative name only: the root may name a person, and
      // git's own message never leaves this function.
      throw new Error(
        `${ALLOW_LIST_PATH}: the allow-list is not a regular file and the index holds no copy; ` +
          'restore it as a plain file',
      )
    }
    text = bytes.toString('utf8')
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    // Never repeat the file's own text: it may hold the very thing it hides.
    throw new Error(`${path}: allow-list is not valid JSON`, { cause: error })
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`${path}: allow-list must be a plain array of entries`)
  }
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`${path}: every allow-list entry must be an object with "path" and "rule"`)
    }
    for (const field of Object.keys(entry)) {
      if (!ALLOW_ENTRY_FIELDS.has(field)) {
        throw new Error(`${path}: an allow-list entry carries a field this check does not know`)
      }
    }
    if (typeof entry.path !== 'string' || typeof entry.rule !== 'string') {
      throw new Error(`${path}: every allow-list entry needs "path" and "rule"`)
    }
    if (!KNOWN_RULES.has(entry.rule)) {
      throw new Error(`${path}: an allow-list entry names a rule this check does not know`)
    }
    if (typeof entry.source !== 'string' || entry.source.length === 0) {
      throw new Error(`${path}: an allow-list entry does not record a source`)
    }
    if (NEVER_ALLOWABLE_RULES.has(entry.rule)) {
      throw new Error(
        `${path}: an allow-list entry cannot excuse rule "${entry.rule}"; ` +
          'secrets and unreadable blobs are never allow-listed',
      )
    }
    if (entry.rule === RULE.binaryDocument) {
      const digest = entry.sha256
      if (typeof digest !== 'string' || !/^[0-9a-f]{64}$/i.test(digest)) {
        throw new Error(
          `${path}: an allow-list entry for a binary document needs "sha256", the digest of ` +
            'the file it clears; the entry stops working when the file changes',
        )
      }
    }
    if (MATCH_REQUIRED_RULES.has(entry.rule)) {
      if (typeof entry.match !== 'string') {
        throw new Error(
          `${path}: an allow-list entry needs "match", the exact text of the ${entry.rule} ` +
            'it clears',
        )
      }
      if (entry.match.length < MIN_MATCH_LENGTH) {
        throw new Error(
          `${path}: an allow-list entry has a "match" shorter than ${MIN_MATCH_LENGTH} ` +
            'characters; that excuses more than it clears',
        )
      }
    } else if (entry.match !== undefined) {
      throw new Error(
        `${path}: an allow-list entry cannot carry "match" for a rule that has none; only ` +
          `${[...MATCH_REQUIRED_RULES].join(', ')} may`,
      )
    }
  }
  return parsed
}

/**
 * The string tokens of a JSON text: their spans, their decoded values and the
 * key each value belongs to. The walk reads each token once, honouring its own
 * escapes and any legal spacing between tokens, so a value is found at the
 * place it was parsed from and never by searching for equal text.
 */
function jsonStringTokens(text) {
  const tokens = []
  let index = 0
  let key = null
  while (index < text.length) {
    if (text[index] !== '"') {
      index += 1
      continue
    }
    let end = index + 1
    while (end < text.length && text[end] !== '"') end += text[end] === '\\' ? 2 : 1
    const body = text.slice(index + 1, Math.min(end, text.length))
    let after = end + 1
    while (after < text.length && /\s/.test(text[after])) after += 1
    let value = null
    try {
      value = JSON.parse('"' + body + '"')
    } catch {
      // A token that does not decode stays null and is never masked.
    }
    if (text[after] === ':') {
      key = value
    } else {
      tokens.push({ start: index + 1, body, value, key })
    }
    index = end + 1
  }
  return tokens
}

/**
 * Blanks the `match` values of the allow-list file at the place each one was
 * parsed from, never by searching for equal text: `source` and every other
 * field are scanned like ordinary text. The spans keep their length, so line
 * numbers stay right. Records any blanked value whose own text looks like a
 * secret, because hiding it from the scan must not hide the problem.
 */
function maskAllowListMatches(text, allow) {
  const expected = new Set(allowIndexOf(allow).entries.map((entry) => entry.match))
  const spans = []
  const secretMatches = []
  for (const token of jsonStringTokens(text)) {
    if (token.key !== 'match' || token.value === null || !expected.has(token.value)) continue
    spans.push({ start: token.start, length: token.body.length })
    if (matchesPrivateKey(token.value) || matchesApiKey(token.value)) {
      secretMatches.push({ value: token.value, offset: token.start })
    }
  }
  if (spans.length === 0) return { text, secretMatches }
  const pieces = []
  let cursor = 0
  for (const span of spans) {
    pieces.push(text.slice(cursor, span.start), ' '.repeat(span.length))
    cursor = span.start + span.length
  }
  pieces.push(text.slice(cursor))
  return { text: pieces.join(''), secretMatches }
}

/** True when a stand-alone string matches one of the key shapes. */
function matchesApiKey(value) {
  return new RegExp(API_KEY_PATTERNS.join('|')).test(value) || findJwtKeys(value).length > 0
}

/** True when a stand-alone string holds a private key header. */
function matchesPrivateKey(value) {
  return new RegExp(PRIVATE_KEY_PATTERN).test(value)
}

/**
 * Decodes a UTF-16 buffer with a byte-order mark: its text, 'binary' when the
 * payload has an odd number of bytes and cannot be decoded, or null.
 */
function decodeUtf16(buffer) {
  if (buffer.length < 2) return null
  const little = buffer[0] === 0xff && buffer[1] === 0xfe
  const big = buffer[0] === 0xfe && buffer[1] === 0xff
  if (!little && !big) return null
  if ((buffer.length - 2) % 2 !== 0) return 'binary'
  if (little) return buffer.subarray(2).toString('utf16le')
  const swapped = Buffer.from(buffer.subarray(2))
  swapped.swap16()
  return swapped.toString('utf16le')
}

/** True when the extension names a file this check reads as text. */
function isTextExtension(path) {
  return TEXT_EXTENSIONS.has(extname(path).toLowerCase())
}

/**
 * The allow-list file is scanned like any text, except that the `match` values
 * of its own entries are blanked in their own field; a blanked value that
 * itself looks like a key is still a finding.
 */
function scanAllowListText(path, text, allow) {
  const { text: masked, secretMatches } = maskAllowListMatches(text, allow)
  const findings = scanText(path, masked, allow)
  const lineStarts = buildLineStarts(text)
  for (const { value, offset } of secretMatches) {
    const rule = matchesPrivateKey(value) ? RULE.privateKey : RULE.apiKey
    findings.push({ path, line: lineAt(offset, lineStarts), rule })
  }
  return dedupeFindings(findings)
}

/**
 * The one classifier every scan uses, for the tree and for history blobs.
 * A document is a finding by its name; a UTF-16 file by its mark; a text file
 * with a NUL byte (UTF-16 without a mark included) is scanned with the NULs
 * removed and reported as a binary document, so neither half is silent.
 * A UTF-16 mark with an odd number of payload bytes cannot be decoded, so it is
 * a binary document rather than an exception.
 */
function classifyBlob(path, buffer, allow) {
  const digest = hashBytes(buffer)
  if (isBinaryDocument(path)) return scanNameRules(path, digest, allow)
  // Key material is a secret by its name; its bytes are never text.
  if (KEY_MATERIAL_EXTENSIONS.has(extname(path).toLowerCase())) {
    return scanNameRules(path, digest, allow)
  }

  const decoded = decodeUtf16(buffer)
  if (decoded === 'binary') {
    return [
      ...scanNameRules(path, digest, allow),
      { path, line: 0, rule: RULE.binaryDocument, match: '', sha256: digest },
    ]
  }
  if (decoded !== null) return scanText(path, decoded, allow)

  const body = buffer.toString('utf8')
  if (path === ALLOW_LIST_PATH) return scanAllowListText(path, body, allow)
  if (body.includes('\u0000')) {
    if (isTextExtension(path)) {
      const stripped = body.split('\u0000').join('')
      const findings = scanText(path, stripped, allow)
      findings.push({ path, line: 0, rule: RULE.binaryDocument, match: '', sha256: digest })
      return dedupeFindings(findings.filter((finding) => !isAllowed(finding, allow)))
    }
    if (isPublicAsset(path)) return scanNameRules(path, digest, allow)
    const findings = [{ path, line: 0, rule: RULE.binaryDocument, match: '', sha256: digest }]
    findings.push(...scanNameRules(path, digest, []))
    return dedupeFindings(findings.filter((finding) => !isAllowed(finding, allow)))
  }
  return scanText(path, body, allow)
}

/** One finding per path, line and rule. */
function dedupeFindings(findings) {
  const seen = new Set()
  const kept = []
  for (const finding of findings) {
    const key = `${finding.path}\u0000${finding.line}\u0000${finding.rule}`
    if (seen.has(key)) continue
    seen.add(key)
    kept.push(finding)
  }
  return kept
}

/**
 * Findings that come from the path itself: a file whose name holds an address,
 * a phone number or a key is a finding, because the name is committed too. In
 * a file name an underscore may separate the halves of a phone, and the spans
 * are returned in position order so masking cannot step over one of them.
 */
function scanPathFindings(path) {
  const phonePath = path.replace(/_/g, '-')
  const findings = []
  for (const { rule, pattern, find, accept } of CONTENT_RULES) {
    const subject = rule === RULE.phone ? phonePath : path
    for (const hit of find ? find(subject) : regexHits(subject, pattern)) {
      const match = hit.match ?? { 0: hit.text, index: hit.index }
      if (accept && !accept(match, subject, [0], path, () => -1)) continue
      findings.push({ path, line: 0, rule, match: hit.text, index: hit.index })
    }
  }
  return findings.sort((a, b) => a.index - b.index || b.match.length - a.match.length)
}

/** A path with its sensitive parts masked and every control character escaped. */
function printablePath(path) {
  const text = String(path)
  // Overlapping hits are one span: a phone inside an address, or a key inside
  // one, is masked whole, so no part of any hit is printed.
  const spans = []
  for (const hit of scanPathFindings(text)) {
    const end = hit.index + hit.match.length
    const last = spans[spans.length - 1]
    if (last !== undefined && hit.index <= last.end) {
      if (end > last.end) last.end = end
      continue
    }
    spans.push({ start: hit.index, end })
  }
  let masked = ''
  let cursor = 0
  for (const span of spans) {
    masked += text.slice(cursor, span.start) + '***'
    cursor = span.end
  }
  masked += text.slice(cursor)
  let escaped = ''
  for (const char of masked) {
    const code = char.charCodeAt(0)
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) {
      escaped += '\\x' + code.toString(16).padStart(2, '0')
    } else if (code === 0x2028 || code === 0x2029) {
      escaped += '\\u' + code.toString(16)
    } else {
      escaped += char
    }
  }
  return escaped
}

/** The mode of a symbolic link in the index; a gitlink is a commit, not a blob. */
const SYMLINK_MODE = '120000'
const GITLINK_MODE = '160000'

/** Runs a call and returns null when it throws. */
function tryCall(call) {
  try {
    return call()
  } catch {
    return null
  }
}

/**
 * Every path the scan covers: the index's entries with their mode and blob id,
 * plus untracked files that git does not ignore, so a local run before
 * `git add` sees what the working copy holds. An untracked path has no mode and
 * no blob id, so it can only be read from the working copy.
 *
 * A listing that fails is a failed scan, never a quiet gap: a green run over
 * part of the tree is the one answer this check must not give. A path ending in
 * `/` is a nested repository git does not descend into; it is recorded as a
 * note, because it is not part of this repository and cannot be a finding.
 */
function listTrackedEntries(root, notes = []) {
  const result = spawnSync('git', ['-C', root, 'ls-files', '-s', '-z'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.status !== 0) {
    // The operation alone: a raw path or git's own words may name a person.
    throw new Error('git ls-files failed, so the tracked files are unknown')
  }
  const entries = []
  for (const record of result.stdout.split('\0')) {
    const tab = record.indexOf('\t')
    if (tab < 0) continue
    const fields = record.slice(0, tab).split(' ')
    entries.push({ path: record.slice(tab + 1), mode: fields[0] ?? '', blobId: fields[1] ?? '' })
  }
  // Untracked files git does not ignore: a local run before `git add` has to
  // see them, because they are one command away from being committed.
  const others = spawnSync('git', ['-C', root, 'ls-files', '--others', '--exclude-standard', '-z'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (others.status !== 0) {
    throw new Error('git ls-files --others failed, so the untracked files are unknown')
  }
  for (const path of others.stdout.split('\0')) {
    if (path.length === 0) continue
    if (path.endsWith('/')) {
      notes.push(path)
      continue
    }
    entries.push({ path, mode: '', blobId: '' })
  }
  return entries
}

/** True when any parent folder of the path is a symbolic link. */
function makeLinkedParentCheck(root) {
  const cache = new Map()
  return (path) => {
    let depth = path.indexOf('/')
    while (depth > 0) {
      const folder = path.slice(0, depth)
      let linked = cache.get(folder)
      if (linked === undefined) {
        const stats = tryCall(() => lstatSync(join(root, folder)))
        linked = stats !== null && stats.isSymbolicLink()
        cache.set(folder, linked)
      }
      if (linked) return true
      depth = path.indexOf('/', depth + 1)
    }
    return false
  }
}

/**
 * Scans every path under root: the index's files and the untracked files git
 * does not ignore. A symbolic link is never followed: its target text is
 * scanned like a short text file, and a file whose parent folder is a link is
 * read from the index instead of from the working copy — the linked-parent
 * check comes first, so a link behind a link cannot slip past it either.
 * Anything that is neither a file nor a link is `unscannable`, and so is a path
 * whose working copy cannot be read and whose index bytes cannot be read
 * either. A nested repository git lists as untracked is recorded in `notes`.
 */
export function scanRepository(root, allow = [], notes = []) {
  const findings = []
  const index = allowIndexOf(allow)
  const readBlob = makeBlobReader(root)
  const linkedParent = makeLinkedParentCheck(root)
  for (const entry of listTrackedEntries(root, notes)) {
    findings.push(...scanPathFindings(entry.path))
    const full = join(root, entry.path)
    // A linked parent is read from the index before any other branch: reading
    // the working copy there would follow the link to someone else's bytes.
    const linked = linkedParent(entry.path)
    const stats = linked ? null : tryCall(() => lstatSync(full))
    if (entry.mode === GITLINK_MODE || (stats !== null && !stats.isFile() && !stats.isSymbolicLink())) {
      findings.push({ path: entry.path, line: 0, rule: RULE.unscannable })
      continue
    }
    if (entry.mode === SYMLINK_MODE || (stats !== null && stats.isSymbolicLink())) {
      // A link's target text is scanned; the file it points at never is.
      let target = linked ? null : tryCall(() => readlinkSync(full))
      if (target === null) {
        const bytes = entry.blobId.length > 0 ? readBlob(entry.blobId) : null
        target = bytes === null ? null : bytes.toString('utf8')
      }
      if (target === null) {
        findings.push({ path: entry.path, line: 0, rule: RULE.unscannable })
      } else {
        findings.push(...scanText(entry.path, target, index))
      }
      continue
    }
    let buffer = linked || stats === null ? null : safeRead(full)
    if (buffer === null && entry.blobId.length > 0) buffer = readBlob(entry.blobId)
    if (buffer === null) {
      findings.push({ path: entry.path, line: 0, rule: RULE.unscannable })
      continue
    }
    findings.push(...classifyBlob(entry.path, buffer, index))
  }
  return dedupeFindings(findings)
}

/** The file's bytes, or null when it cannot be read. */
function safeRead(path) {
  try {
    return readFileSync(path)
  } catch {
    return null
  }
}

/** Runs git and returns stdout, or throws naming the operation that failed. */
function git(root, args) {
  const result = spawnSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.status !== 0) {
    // Never the root and never git's own message: either may name a person.
    throw new Error(`git ${args[0]} failed`)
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
 * Splits a zero-separated raw diff listing into { status, path, blobId } rows.
 * The new path and the new blob id are what the commit contains, so a rename
 * reports the name it now has. Deleted paths carry the null blob id.
 */
function parseRawZ(output) {
  const rows = []
  const parts = output.split('\0')
  let index = 0
  while (index < parts.length) {
    const meta = parts[index]
    if (meta === undefined || meta.length === 0 || meta[0] !== ':') {
      index += 1
      continue
    }
    const fields = meta.slice(1).split(' ')
    const blobId = fields[3] ?? ''
    const status = fields[4] ?? ''
    const kind = status[0]
    if (kind === 'R' || kind === 'C') {
      const path = parts[index + 2]
      index += 3
      if (path !== undefined && path.length > 0) rows.push({ status: kind, path, blobId })
      continue
    }
    const path = parts[index + 1]
    index += 2
    if (path !== undefined && path.length > 0) rows.push({ status: kind, path, blobId })
  }
  return rows
}

/** The parent hashes of a commit, oldest first. */
function parentsOf(root, sha) {
  const line = git(root, ['rev-list', '--parents', '-n', '1', sha]).trim()
  return line.split(' ').slice(1)
}

/** The blobs a commit changed, compared with its first parent (or empty tree). */
function changedBlobs(root, sha, parents) {
  const args =
    parents.length > 0
      ? ['diff-tree', '-r', '--raw', '-z', '--no-commit-id', parents[0], sha]
      : ['diff-tree', '--root', '-r', '--raw', '-z', '--no-commit-id', sha]
  return parseRawZ(git(root, args))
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

/** How many commits a history base selects. */
export function historyCommitCount(root, base) {
  const range = base === null ? ['rev-list', '--count', 'HEAD'] : ['rev-list', '--count', `${base}..HEAD`]
  return Number(git(root, range).trim())
}

/** The message, author address and committer address of one commit. */
function commitMeta(root, sha) {
  const output = git(root, ['show', '-s', '--format=%B%x1e%ae%x1e%ce', sha])
  const parts = output.split('\u001e')
  const committer = (parts.pop() ?? '').trim()
  const author = (parts.pop() ?? '').trim()
  return { message: parts.join('\u001e'), author, committer }
}

/** Addresses a commit may carry; anything else is a person. */
function isAllowedCommitAddress(address) {
  const value = address.trim().toLowerCase()
  if (value.length === 0) return false
  if (NO_REPLY_EMAILS.includes(value)) return true
  return value.endsWith('@' + NO_REPLY_HOST)
}

/** The bytes of a blob, cached by object id; null when it cannot be read. */
function makeBlobReader(root) {
  const cache = new Map()
  return (id) => {
    if (cache.has(id)) return cache.get(id)
    const bytes = gitBytes(root, ['cat-file', 'blob', id])
    cache.set(id, bytes)
    return bytes
  }
}

/**
 * Scans the blobs every commit in `base..HEAD` holds, so a secret that was
 * committed and later removed is still found. The change list comes from
 * `git diff-tree -r --raw -z` against the first parent, so a name with a tab,
 * a quote, a trailing space, a newline or Devanagari letters arrives intact;
 * each blob is fetched by object id and read as bytes, so `.gitattributes`,
 * git's own binary guess and git's path quoting cannot change the answer.
 * A blob that cannot be read, or is over the size limit, is `unscannable`.
 *
 * `base` may be null, 'all' or an all-zero hash, which means every commit.
 */
export function scanHistory(root, base, allow = []) {
  const findings = []
  allow = allowIndexOf(allow)
  const seen = new Set()
  const readBlob = makeBlobReader(root)
  const scanned = new Map()

  const push = (finding, commit, identity) => {
    const key = `${finding.path}\u0000${finding.line}\u0000${finding.rule}\u0000${identity}`
    if (seen.has(key)) return
    seen.add(key)
    findings.push({ path: finding.path, line: finding.line, rule: finding.rule, commit })
  }

  for (const { sha, short } of commitsForHistory(root, base)) {
    const parents = parentsOf(root, sha)
    const meta = commitMeta(root, sha)

    // The message obeys the same text rules; the path says where it came from.
    for (const finding of scanText(COMMIT_MESSAGE_PATH, meta.message, allow)) {
      if (finding.rule === RULE.secretFile || finding.rule === RULE.binaryDocument) continue
      push(finding, short, `message:${sha}`)
    }

    // A commit is a person's address; the address itself is never printed.
    if (!isAllowedCommitAddress(meta.author) || !isAllowedCommitAddress(meta.committer)) {
      push({ path: COMMIT_AUTHOR_PATH, line: 0, rule: RULE.commitEmail }, short, `email:${sha}`)
    }

    for (const { status, path, blobId } of changedBlobs(root, sha, parents)) {
      if (status === 'D' || blobId.length === 0) continue
      for (const finding of scanPathFindings(path)) push(finding, short, `path:${sha}`)

      const cacheKey = `${blobId}\u0000${path}`
      let blobFindings = scanned.get(cacheKey)
      if (blobFindings === undefined) {
        const buffer = readBlob(blobId)
        if (buffer === null || buffer.length > MAX_BLOB_BYTES) {
          blobFindings = [{ path, line: 0, rule: RULE.unscannable }]
        } else {
          blobFindings = classifyBlob(path, buffer, allow)
        }
        scanned.set(cacheKey, blobFindings)
      }

      for (const finding of blobFindings) push(finding, short, blobId)
    }
  }

  return findings
}

/**
 * Parses the CLI arguments; only --history takes a value. A bare `--history`
 * means every commit, which is what a full check wants.
 */
function parseArgs(argv) {
  const options = { history: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--history') {
      const base = argv[i + 1]
      if (base === undefined || base.startsWith('-')) {
        options.history = 'all'
        continue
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

/** The top of the repository that holds `from`, or null when there is none. */
function repositoryRoot(from) {
  const result = spawnSync('git', ['-C', from, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' })
  if (result.status !== 0) return null
  const root = result.stdout.trim()
  return root.length > 0 ? root : null
}

/** True when the clone holds only part of its history. */
function isShallowRepository(root) {
  const result = spawnSync('git', ['-C', root, 'rev-parse', '--is-shallow-repository'], {
    encoding: 'utf8',
  })
  return result.status === 0 && result.stdout.trim() === 'true'
}

function main() {
  // The check always covers the whole repository, also when it is started in a
  // subfolder: the scan needs every tracked path, not the ones under the cwd.
  const root = repositoryRoot(process.cwd()) ?? process.cwd()
  let options
  let allow
  try {
    options = parseArgs(process.argv.slice(2))
    allow = loadAllowList(join(root, ALLOW_LIST_PATH), root)
  } catch (error) {
    fail(error)
    return
  }

  if (options.history !== null && isShallowRepository(root)) {
    console.error(
      'privacy: this is a shallow clone, so its history is incomplete; ' +
        'fetch the full history first: git fetch --unshallow',
    )
    process.exit(1)
  }

  const notes = []
  let findings
  try {
    findings = scanRepository(root, allow, notes)
  } catch (error) {
    fail(error)
    return
  }
  for (const note of notes) {
    console.log(`note: ${printablePath(note)} is a nested repository git does not track; it is not scanned`)
  }
  const lines = findings.map(
    (finding) => `${printablePath(finding.path)}:${finding.line} ${finding.rule}`,
  )

  let commitsScanned = null
  if (options.history !== null) {
    const whole = isWholeHistory(options.history)
    let base = options.history
    if (whole) {
      base = null
    } else if (resolveCommit(root, base) === null) {
      console.error(`privacy: unknown history base "${options.history}"`)
      process.exit(1)
    }

    let count
    try {
      count = historyCommitCount(root, base)
    } catch (error) {
      fail(error)
      return
    }
    if (count === 0 && !whole) {
      console.error(
        `privacy: the history range "${options.history}" is empty: no commits to scan`,
      )
      process.exit(1)
    }
    commitsScanned = count

    for (const finding of scanHistory(root, base, allow)) {
      lines.push(
        `${printablePath(finding.path)}:${finding.line} ${finding.rule} (commit ${finding.commit})`,
      )
    }
  }

  for (const line of lines) {
    console.log(line)
  }
  if (commitsScanned === null) {
    console.log(`privacy: ${lines.length} findings`)
  } else {
    console.log(`privacy: ${lines.length} findings, ${commitsScanned} commits scanned`)
  }
  process.exit(lines.length === 0 ? 0 : 1)
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (invokedDirectly) {
  main()
}
