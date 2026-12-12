/**
 * Privacy check for the Arzi repository.
 *
 * The repository is public, so nothing that identifies a real person or a real
 * secret may be committed to it. This module scans tracked text, and the blobs
 * history contains, and reports findings. `scanText` is pure; the CLI at the
 * bottom of the file walks `git ls-files` and exits 1 when it finds anything.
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
 * - Passphrases written with spaces inside quotes.
 * - Unquoted lower-case YAML keys.
 * - Key formats this file does not list.
 * - Secrets that are encoded, or split across lines or fields.
 * - CI runs only after a push, so run this locally before pushing.
 */

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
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

/** The only extensions the public asset folder exempts. */
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.heic', '.tif', '.tiff', '.webp'])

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

/** The end of one token part, or -1; never reads more than JWT_PART_LIMIT. */
const JWT_PART_LIMIT = 400
function jwtPartEnd(text, start) {
  const limit = Math.min(text.length, start + JWT_PART_LIMIT)
  let index = start
  while (index < limit && isJwtChar(text[index])) index += 1
  return index === start ? -1 : index
}

/**
 * Finds the shared-prefix JWT shape (three dot-separated parts) by walking the
 * text once. Each candidate reads at most three parts of bounded length, so a
 * line of repeated look-alikes costs a fixed amount per character.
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

/** The gap a name may have before its separator, and after it. */
const ASSIGN_GAP = '[ \\t]{0,16}'
/** An assignment may put its value on the line after the separator. */
const ASSIGN_CONTINUATION = '(?:\\r?\\n[ \\t]{0,16})?'

/**
 * A name ending in KEY, TOKEN, SECRET or PASSWORD (or holding one of those as a
 * word before a suffix such as _PROD) assigned a value through = or :
 * The value is captured so placeholders, calls and type names can be ignored.
 */
const SECRET_ASSIGNMENT_PATTERN = new RegExp(
  '([A-Za-z0-9_$.-]{1,64})["\'`]?' +
    ASSIGN_GAP +
    '[:=](?![=>])' +
    ASSIGN_GAP +
    ASSIGN_CONTINUATION +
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

/** Separator inside a citation: any run of spaces, tabs or no-break spaces. */
const CIT_GAP = '[ \\t\\u00a0]+'

/** Citation shapes: reporter-first, neutral citations and the AIR form. */
const CITATION_PATTERNS = [
  '\\(\\d{4}\\)' + CIT_GAP + '\\d{1,6}' + CIT_GAP + '(?:SCC|SCR|AIR|CrLJ|SCALE|AC)' + CIT_GAP + '\\d{1,9}',
  '\\bAIR' + CIT_GAP + '\\d{4}' + CIT_GAP + '(?:[A-Z]{2,6}|All|[A-Z][a-z]{2,5})' + CIT_GAP + '\\d{1,9}',
  '\\b\\d{4}' + CIT_GAP + 'SCC' + CIT_GAP + 'OnLine' + CIT_GAP + '[A-Za-z]{2,10}' + CIT_GAP + '\\d{1,9}',
  '\\b\\d{4}:(?:AHC(?:-LKO)?):\\d{1,9}',
  '\\b\\d{4}' + CIT_GAP + '\\(\\d{1,4}\\)' + CIT_GAP + '(?:ADJ|AWC|UPLBEC|LCD)' + CIT_GAP + '\\d{1,9}',
  '\\[\\d{4}\\]' + CIT_GAP + '\\d{1,6}' + CIT_GAP + 'SCR' + CIT_GAP + '\\d{1,9}',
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
    rule: RULE.secretAssignment,
    pattern: SECRET_ASSIGNMENT_PATTERN,
    accept: acceptSecretAssignment,
  },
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

/** True when the path is an image shipped in the public asset folder. */
function isPublicImage(path) {
  return path.startsWith(PUBLIC_ASSET_PREFIX) && IMAGE_EXTENSIONS.has(extname(path).toLowerCase())
}

/** True when the path names a document whose text this check cannot read. */
export function isBinaryDocument(path) {
  const extension = extname(path).toLowerCase()
  if (!BINARY_DOCUMENT_EXTENSIONS.has(extension)) return false
  return !isPublicImage(path)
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

/**
 * True when the value reads as a real credential for a KEY or TOKEN name:
 * 20 characters or more, letters and digits, at most two of - and _.
 */
function looksLikeKeyValue(value) {
  if (value.length > 300) return false
  if (!/^[A-Za-z0-9+/=._-]+$/.test(value)) return false
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return false
  const separators = value.split('').filter((char) => char === '-' || char === '_').length
  if (separators > 2) return false
  // A separator or a long digit run is itself evidence of a generated value, so
  // a shorter mixed value still counts; a plain word-length value must be 20.
  const digits = value.replace(/[^0-9]/g, '').length
  const generated = separators > 0 || digits >= 12
  return value.length >= (generated ? 12 : 20)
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

/** A kebab-case run of words with no digits: `new-password`, `api-key`. */
function isKebabWords(value) {
  return /^[a-z]+(?:-[a-z]+)+$/i.test(value) && !/[0-9]/.test(value)
}

/**
 * Words and a single number: `section-heading-2026a`, `arziDraftsStorage2026`,
 * query keys and design tokens. A random key has more than one digit run, so
 * this stays cheap to satisfy and expensive to fake.
 */
function isWordsAndOneNumber(value) {
  if (!/^[A-Za-z][A-Za-z0-9._ -]*$/.test(value)) return false
  const runs = value.match(/[0-9]+/g)
  if (runs !== null && runs.length > 1) return false
  const letters = value.replace(/[^A-Za-z]/g, '')
  return letters.length >= 3
}

/** Decides whether one assignment finding is worth reporting. */
function acceptSecretAssignment(match, text, lineStarts, path, resolveEnvStart) {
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
    if (!isEnvName(name, nameIndex, resolveEnvStart)) return false
    if (/^[$([{]/.test(value)) return false
    if (looksLikeCode(value, text, nameIndex + match[0].length)) return false
  } else {
    // Quoted values that read as something other than a credential.
    if (value.startsWith('/') || value.startsWith('./')) return false
    if (value.toLowerCase() === name.toLowerCase()) return false
    if (isKebabWords(value)) return false
    if ((word === 'KEY' || word === 'TOKEN') && (value.includes('/') || isWordsAndOneNumber(value))) {
      return false
    }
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
 * a secret is never excused; a binary entry must carry the file's sha256. A
 * secret assignment is cleared only by its whole text, never by its value.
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
    if (typeof entry.match !== 'string' || entry.match.length < MIN_MATCH_LENGTH) return false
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
  const candidates = [...scanNameRules(path, hashBytes(text), allow)]
  const scanned = isRootLockfile(path) ? maskIntegrityValues(text) : text
  const lineStarts = buildLineStarts(scanned)

  const resolveEnvStart = makeEnvStartResolver(scanned, lineStarts)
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
 * entry without a source, an unknown rule, an attempt to excuse a secret, a
 * `match` on a rule that has none, a match too short to mean anything.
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
    if (!KNOWN_RULES.has(entry.rule)) {
      throw new Error(`${path}: allow-list entry for ${entry.path} names unknown rule "${entry.rule}"`)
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
    if (MATCH_REQUIRED_RULES.has(entry.rule)) {
      if (typeof entry.match !== 'string') {
        throw new Error(
          `${path}: allow-list entry for ${entry.path} needs "match", the exact text of the ` +
            `${entry.rule} it clears`,
        )
      }
      if (entry.match.length < MIN_MATCH_LENGTH) {
        throw new Error(
          `${path}: allow-list entry for ${entry.path} has a "match" shorter than ` +
            `${MIN_MATCH_LENGTH} characters; that excuses more than it clears`,
        )
      }
    } else if (entry.match !== undefined) {
      throw new Error(
        `${path}: allow-list entry for ${entry.path} cannot carry "match" for rule ` +
          `"${entry.rule}"; only ${[...MATCH_REQUIRED_RULES].join(', ')} may`,
      )
    }
  }
  return entries
}

/** The `match` values the allow-list file is allowed to quote. */
function matchValuesOf(entries) {
  return entries
    .filter((entry) => entry && MATCH_REQUIRED_RULES.has(entry.rule))
    .map((entry) => entry.match)
    .filter((value) => typeof value === 'string' && value.length > 0)
}

/**
 * Blanks the `match` values of the allow-list file, and only inside their own
 * `match` field: `source` and every other field are scanned like ordinary text.
 * Records any blanked value whose own text looks like a secret, because hiding
 * it from the scan must not hide the problem.
 */
function maskAllowListMatches(text, entries) {
  const values = new Set(matchValuesOf(entries))
  const secretMatches = []
  const masked = text.replace(/"match"\s*:\s*"((?:[^"\\]|\\.)*)"/g, (whole, body, offset) => {
    let decoded
    try {
      decoded = JSON.parse('"' + body + '"')
    } catch {
      return whole
    }
    if (!values.has(decoded)) return whole
    if (matchesPrivateKey(decoded) || matchesApiKey(decoded)) {
      secretMatches.push({ value: decoded, offset })
    }
    return whole.replace(body, ' '.repeat(body.length))
  })
  return { text: masked, secretMatches }
}

/** True when a stand-alone string matches one of the key shapes. */
function matchesApiKey(value) {
  return new RegExp(API_KEY_PATTERNS.join('|')).test(value) || findJwtKeys(value).length > 0
}

/** True when a stand-alone string holds a private key header. */
function matchesPrivateKey(value) {
  return new RegExp(PRIVATE_KEY_PATTERN).test(value)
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
 */
function classifyBlob(path, buffer, allow) {
  const digest = hashBytes(buffer)
  if (isBinaryDocument(path)) return scanNameRules(path, digest, allow)
  // Key material is a secret by its name; its bytes are never text.
  if (KEY_MATERIAL_EXTENSIONS.has(extname(path).toLowerCase())) {
    return scanNameRules(path, digest, allow)
  }

  const decoded = decodeUtf16(buffer)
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
    if (isPublicImage(path)) return scanNameRules(path, digest, allow)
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

/** Scans every tracked text file under root. */
export function scanRepository(root, allow = []) {
  const findings = []
  for (const path of listTrackedFiles(root)) {
    const buffer = safeRead(join(root, path))
    if (buffer === null) {
      findings.push(...scanNameRules(path, '', allow))
      continue
    }
    findings.push(...classifyBlob(path, buffer, allow))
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

/** Escapes control characters so a path with a newline cannot split a line. */
function printablePath(path) {
  const text = String(path)
  let escaped = ''
  for (const char of text) {
    const code = char.charCodeAt(0)
    escaped += code < 0x20 || code === 0x7f ? '\\x' + code.toString(16).padStart(2, '0') : char
  }
  return escaped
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

  const lines = scanRepository(root, allow).map(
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
