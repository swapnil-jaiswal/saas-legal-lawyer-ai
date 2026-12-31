import type { BackupError, BackupErrorCode, BackupFileV1, BackupPayload, DraftRecord, PaperSize } from './types'
import type { DecryptBackupFn, EncryptBackupFn } from './signatures'
import { badStoredDate, clearBadDraftDates, isIsoTimestamp, validateMeta } from './drafts'
import { isValidDefectSettings } from './defectSettings'
import { BACKUP_VERSION_WITH_CASES } from './caseTypes'
import { readCaseRecord } from './caseState'

const FORMAT = 'arzi-backup'
const VERSION = 1
// A file that holds cases is written as version 2 (decision 5) so an older build refuses it with its own clear message.
const DEFAULT_ITERATIONS = 600_000
// A file that asks for more work than this is treated as hostile, not as a backup.
const MAX_ITERATIONS = 10_000_000
const PASSWORD_MIN_LENGTH = 10
const SALT_BYTES = 16
const IV_BYTES = 12
// Keep each String.fromCharCode call well under the argument limit, so a large
// backup does not overflow the call stack while being turned into base64.
const B64_CHUNK = 8 * 1024

// One file, two different drafts under one id. The code cannot grow a member, so the screen is told
// which bad_format this is through an extra field beside it, and the titles of the drafts concerned
// through a second one, so the sentence can name them.
export const DUPLICATE_DRAFT_ID = 'duplicate_draft_id'
// A file that starts as an Arzi backup but is cut off or damaged inside: the screen says damaged or incomplete.
export const DAMAGED_FILE = 'damaged_file'

/** A failed backup call: the code the screen switches on, with the mark and the titles this refusal carries. */
export type BackupFailure = BackupError & { reason?: string; titles?: string[] }

function failed(code: BackupErrorCode, message: string, reason?: string, titles?: string[]): BackupFailure {
  const error = new Error(message) as BackupFailure
  error.code = code
  if (reason !== undefined) error.reason = reason
  if (titles !== undefined) error.titles = titles
  return error
}

function fail(code: BackupErrorCode, message: string, reason?: string, titles?: string[]): never {
  throw failed(code, message, reason, titles)
}

function toBase64(bytes: Uint8Array<ArrayBuffer>): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += B64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + B64_CHUNK))
  }
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function isIterationCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= MAX_ITERATIONS
}

function isBase64(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false
  try {
    atob(value)
    return true
  } catch {
    return false
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// A plain object: not null, not an array. The draft body is a JSON object, never a bare value or a list.
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && !Array.isArray(value)
}

// The same data whatever order the keys were written in, so a repeated draft that is truly the same
// draft is not refused over key order.
function sameData(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(sameData).join(',')}]`
  if (isRecord(value)) {
    const pairs = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${sameData(value[key])}`)
    return `{${pairs.join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/**
 * The titles of the drafts a list names more than once with different contents, or null when every id carries one
 * draft. A list with one id twice cannot be told apart when it is restored, so both doors use this one rule: the
 * file is refused whole before a record is handed back, and a list handed over already read is refused before a
 * record is written. The same draft listed twice is not damage.
 */
export function duplicateDraftTitles(drafts: readonly DraftRecord[]): string[] | null {
  const seen = new Map<string, { data: string; title: string }>()
  let concerned: string[] | null = null
  for (const draft of drafts) {
    const data = sameData(draft)
    const earlier = seen.get(draft.meta.id)
    if (earlier === undefined) {
      seen.set(draft.meta.id, { data, title: draft.meta.title })
      continue
    }
    if (earlier.data === data) continue
    concerned ??= []
    for (const title of [earlier.title, draft.meta.title]) {
      if (!concerned.includes(title)) concerned.push(title)
    }
  }
  return concerned
}

/** The refusal both doors throw, so a damaged file and a damaged list say the same thing and name the drafts. */
export const duplicateDraftRefusal = (titles: readonly string[]): BackupFailure =>
  failed('bad_format', `two different drafts in this backup share one id: ${titles.join(', ')}`, DUPLICATE_DRAFT_ID,
    [...titles])

// The cipher proves the bytes were not changed; it does not prove they describe drafts. Everything is checked
// before a single record is handed back, and fields this version does not know are kept, not refused.

/** The paper size a draft saved before paperSize was kept prints on in the workspace: initial.meta.paperSize ?? 'A4'. */
export const DEFAULT_RESTORE_PAPER_SIZE: PaperSize = 'A4'

// Records whose missing paperSize was filled at the restore boundary, and records whose bad date was cleared there,
// so the restore screen can name them. WeakSets keep the record itself untouched and leave no field in the payload.
const defaultedPaperRecords = new WeakSet<object>()
const clearedDateRecords = new WeakSet<object>()

// The backup doors import the one stored-date rule from drafts.ts; it stays exported here for the screens that
// already read it from this module.
export { badStoredDate }

/** A stored schema version the store reads as version 1: the number 1, or its text form "1" (draftRepair.ts). */
const isVersionOne = (value: unknown): boolean =>
  value === 1 || (typeof value === 'string' && value.trim() === '1')

/**
 * A copy of a draft with the workspace's A4 default when its meta has no paperSize key at all, and with a dueDate or
 * nextDate that is not a real calendar date cleared to null. A paperSize that is present but wrong is left as it is
 * for validateMeta to refuse, as is every other field. The input is never changed. A schema version written as the
 * text "1" is the store's version 1 and is handed back as the number 1; any other version is left as it is.
 */
export function normalizeDraftForRestore(draft: DraftRecord): DraftRecord {
  // An earlier build wrote the version as the text "1": the store repairs it to 1 on every read, so restore reads
  // the same record as version 1 and hands it back that way. No other version is changed here.
  const version = draft.schemaVersion as unknown
  const versioned = typeof version === 'string' && version.trim() === '1'
    ? ({ ...draft, schemaVersion: 1 } as DraftRecord)
    : draft
  const meta = versioned.meta as unknown as Record<string, unknown>
  const hasPaper = Object.prototype.hasOwnProperty.call(meta, 'paperSize')
  const cleared = clearBadDraftDates(versioned)
  const datesCleared = cleared !== versioned
  if (hasPaper && !datesCleared && versioned === draft) return draft
  const normalized = (hasPaper
    ? cleared
    : { ...cleared, meta: { ...cleared.meta, paperSize: DEFAULT_RESTORE_PAPER_SIZE } }) as DraftRecord
  if (!hasPaper) defaultedPaperRecords.add(normalized)
  if (datesCleared) clearedDateRecords.add(normalized)
  return normalized
}

/** True when the draft came in with no paperSize and was given the A4 default at restore. */
export const wasRestoredWithDefaultPaper = (draft: DraftRecord): boolean => defaultedPaperRecords.has(draft)

/** True when a dueDate or nextDate that is not a real date was cleared at restore. */
export const wasRestoredWithClearedDate = (draft: DraftRecord): boolean => clearedDateRecords.has(draft)

/** The same check the import makes of a decrypted payload, for the export screen to check its own file first. */
export function checkBackupPayload(payload: unknown): BackupPayload {
  return checkPayload(payload)
}

function checkPayload(payload: unknown): BackupPayload {
  const unreadable = 'backup contents are not readable'
  if (!isPlainObject(payload) || payload.schemaVersion !== 1) fail('bad_format', unreadable, DAMAGED_FILE)
  // The export time may carry any number of fraction digits, but it must be a real date and time.
  if (!isIsoTimestamp(payload.exportedAt)) fail('bad_format', unreadable, DAMAGED_FILE)
  if (!Array.isArray(payload.drafts)) fail('bad_format', unreadable, DAMAGED_FILE)
  const drafts: DraftRecord[] = []
  for (const draft of payload.drafts) {
    if (!isPlainObject(draft) || !isVersionOne(draft.schemaVersion)) fail('bad_format', unreadable, DAMAGED_FILE)
    if (!isPlainObject(draft.meta)) fail('bad_format', unreadable, DAMAGED_FILE)
    // Normalise a draft saved before paperSize was kept before validating it; validateMeta itself stays strict for
    // saving and sync, and the parsed input objects are never changed.
    const normalized = normalizeDraftForRestore(draft as unknown as DraftRecord)
    if (validateMeta(normalized.meta).length > 0) {
      fail('bad_format', unreadable, DAMAGED_FILE)
    }
    if (!isPlainObject(draft.body)) fail('bad_format', unreadable, DAMAGED_FILE)
    drafts.push(normalized)
  }
  // The returned payload is a cleaned copy, never the parsed object itself.
  const clean: Record<string, unknown> = { ...payload, drafts }
  // Each id, and the draft that first carried it. Two different drafts under one id cannot be told apart when
  // they are restored, so the file is refused before anything on the device is touched, and the refusal names
  // the drafts it is about. The same draft listed twice is not damage: the second one writes nothing.
  // Defect settings are optional so files made before them open as before. A damaged defectChecks field is dropped
  // on its own, not the whole file: the drafts and every other field are still worth restoring.
  if (clean.defectChecks !== undefined && !isValidDefectSettings(clean.defectChecks)) {
    delete clean.defectChecks
  }
  const titles = duplicateDraftTitles(drafts)
  if (titles !== null) throw duplicateDraftRefusal(titles)
  // Settings travel with the file, optional so older backups open as before. The report order is cleaned when it is
  // restored. Like the defect checks, a damaged optional settings block (not an object) or report order (not a list
  // of text) is dropped on its own: the drafts and every other field are still worth restoring.
  // Cases are optional so a file made without a register opens as before. A damaged cases field refuses the whole
  // file rather than being dropped: unlike the optional settings, dropping it would lose the advocate's register
  // without telling them. Each record has its outer shape checked and keeps its versions exactly as received
  // (decision 3 of caseTypes.ts). An empty list means no cases, so the file stays version 1 and holds no key.
  if (clean.cases !== undefined) {
    if (!Array.isArray(clean.cases)) fail('bad_format', unreadable, DAMAGED_FILE)
    const cases = clean.cases.map((one) => readCaseRecord(one))
    if (cases.some((one) => one === null)) fail('bad_format', unreadable, DAMAGED_FILE)
    if (cases.length === 0) delete clean.cases
    else clean.cases = cases
  }
  const settings = clean.settings
  if (settings !== undefined) {
    if (!isPlainObject(settings)) {
      delete clean.settings
    } else {
      const reportOrder = settings.reportOrder
      if (reportOrder !== undefined && (!Array.isArray(reportOrder) || reportOrder.some((entry) => typeof entry !== 'string'))) {
        const copied = { ...settings }
        delete copied.reportOrder
        clean.settings = copied
      }
    }
  }
  return clean as unknown as BackupPayload
}

// A text that begins like a file this app writes: a backup cut off or broken inside still starts this way.
export function looksLikeArziBackup(text: string): boolean {
  return /^\s*\{\s*"format"\s*:\s*"arzi-backup"/.test(text)
}

// Parses an untrusted file into a shape safe to hand to the cipher.
function readFile(file: unknown): {
  version: number
  iterations: number
  salt: Uint8Array<ArrayBuffer>
  iv: Uint8Array<ArrayBuffer>
  data: Uint8Array<ArrayBuffer>
} {
  if (!isRecord(file) || file.format !== FORMAT) fail('bad_format', 'not an Arzi backup file')
  // This build writes version 1, and version 2 when the payload holds cases. A version 2 file that turns out to hold
  // no cases is refused after decryption, so every other version is refused here as before.
  if (file.version !== VERSION && file.version !== BACKUP_VERSION_WITH_CASES) {
    fail('unsupported_version', 'backup version is not supported')
  }

  const kdf = file.kdf
  if (!isRecord(kdf) || kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256') fail('bad_format', 'unsupported key derivation', DAMAGED_FILE)
  if (!isIterationCount(kdf.iterations)) fail('bad_format', 'invalid key derivation count', DAMAGED_FILE)
  if (!isBase64(kdf.salt)) fail('bad_format', 'invalid salt', DAMAGED_FILE)

  const cipher = file.cipher
  if (!isRecord(cipher) || cipher.name !== 'AES-GCM') fail('bad_format', 'unsupported cipher', DAMAGED_FILE)
  if (!isBase64(cipher.iv)) fail('bad_format', 'invalid iv', DAMAGED_FILE)

  if (!isBase64(file.data)) fail('bad_format', 'invalid ciphertext', DAMAGED_FILE)

  const salt = fromBase64(kdf.salt as string)
  const iv = fromBase64(cipher.iv as string)
  if (salt.length < SALT_BYTES || iv.length !== IV_BYTES) fail('bad_format', 'invalid salt or iv', DAMAGED_FILE)

  return { version: file.version as number, iterations: kdf.iterations, salt, iv, data: fromBase64(file.data as string) }
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle
  const baseKey = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export const encryptBackup: EncryptBackupFn = async (payload, password, opts) => {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
    fail('weak_password', `password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  }
  const iterations = opts?.iterations ?? DEFAULT_ITERATIONS
  if (!isIterationCount(iterations)) fail('bad_format', 'invalid key derivation count')

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES))
  // The same Hindi password can reach the app in two Unicode forms, so a new file is made with one of them.
  const key = await deriveKey(password.normalize('NFC'), salt, iterations)
  // A file that holds cases is version 2 (decision 5). Without cases it stays version 1 and equal to before, byte for
  // byte: an empty cases list is not written, so the plaintext is the same as a payload that never had the key.
  const holdsCases = Array.isArray(payload.cases) && payload.cases.length > 0
  const version = holdsCases ? BACKUP_VERSION_WITH_CASES : VERSION
  let written: unknown = payload
  if (Array.isArray(payload.cases) && payload.cases.length === 0) {
    const { cases: _empty, ...rest } = payload
    written = rest
  }
  const plaintext = new TextEncoder().encode(JSON.stringify(written))
  const ciphertext = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)

  const file: BackupFileV1 = {
    format: FORMAT,
    version,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    data: toBase64(new Uint8Array(ciphertext)),
  }
  return file
}

// U+0958 to U+095F: the Devanagari letters with a nukta as one code point. Some keyboards type them so, and no Unicode
// form ever gives them back.
const NUKTA_LETTERS = Array.from({ length: 8 }, (_, index) => String.fromCharCode(0x0958 + index))

// The ways one typed password can be written. A new file is made with the first; an older file was made with the
// password exactly as its keyboard gave it, so the others are tried after it. Most passwords have one form only.
const passwordForms = (password: string): string[] => {
  const composed = password.normalize('NFC')
  const nukta = NUKTA_LETTERS.reduce((text, letter) => text.split(letter.normalize('NFD')).join(letter), composed)
  return [...new Set([composed, password, nukta, password.normalize('NFD')])]
}

export const decryptBackup: DecryptBackupFn = async (file, password) => {
  const parsed = readFile(file)
  if (typeof password !== 'string' || password.length === 0) fail('wrong_password', 'password does not open this backup')

  let plaintext: ArrayBuffer | null = null
  for (const form of passwordForms(password)) {
    const key = await deriveKey(form, parsed.salt, parsed.iterations)
    try {
      // AES-GCM authenticates the ciphertext: a bad password fails here, not later.
      plaintext = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: parsed.iv }, key, parsed.data)
      break
    } catch {
      plaintext = null
    }
  }
  if (plaintext === null) fail('wrong_password', 'password does not open this backup')

  let payload: unknown
  try {
    payload = JSON.parse(new TextDecoder().decode(plaintext))
  } catch {
    fail('bad_format', 'backup contents are not readable', DAMAGED_FILE)
  }
  const checked = checkPayload(payload)
  // Version 2 is written for one reason only, the cases it holds. A version 2 file holding no cases is not a file this
  // build wrote, so it is refused with the same unsupported_version an older build gives.
  if (parsed.version === BACKUP_VERSION_WITH_CASES && checked.cases === undefined) {
    fail('unsupported_version', 'backup version is not supported')
  }
  return checked
}
