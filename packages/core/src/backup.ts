import type { BackupError, BackupErrorCode, BackupFileV1, BackupPayload, DraftRecord, PaperSize } from './types'
import type { DecryptBackupFn, EncryptBackupFn } from './signatures'
import { goodDate, isIsoTimestamp, validateMeta } from './drafts'
import { isValidDefectSettings } from './defectSettings'

const FORMAT = 'arzi-backup'
const VERSION = 1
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

// The same check the form, the store, the import and the export use, with the 1000-01-01 floor: an empty string is
// not a stored date. One predicate for both backup doors so a file never carries a date the restore would clear.
export const badStoredDate = (value: unknown): boolean =>
  value !== null && value !== undefined && (value === '' || !goodDate(value))

/**
 * A copy of a draft with the workspace's A4 default when its meta has no paperSize key at all, and with a dueDate or
 * nextDate that is not a real calendar date cleared to null. A paperSize that is present but wrong is left as it is
 * for validateMeta to refuse, as is every other field. The input is never changed.
 */
export function normalizeDraftForRestore(draft: DraftRecord): DraftRecord {
  const meta = draft.meta as unknown as Record<string, unknown>
  const hasPaper = Object.prototype.hasOwnProperty.call(meta, 'paperSize')
  const dueBad = badStoredDate(meta.dueDate)
  const nextBad = badStoredDate(meta.nextDate)
  if (hasPaper && !dueBad && !nextBad) return draft
  const normalized = {
    ...draft,
    meta: {
      ...draft.meta,
      ...(hasPaper ? {} : { paperSize: DEFAULT_RESTORE_PAPER_SIZE }),
      ...(dueBad ? { dueDate: null } : {}),
      ...(nextBad ? { nextDate: null } : {}),
    },
  } as DraftRecord
  if (!hasPaper) defaultedPaperRecords.add(normalized)
  if (dueBad || nextBad) clearedDateRecords.add(normalized)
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
  if (!isPlainObject(payload) || payload.schemaVersion !== 1) fail('bad_format', unreadable)
  // The export time may carry any number of fraction digits, but it must be a real date and time.
  if (!isIsoTimestamp(payload.exportedAt)) fail('bad_format', unreadable)
  if (!Array.isArray(payload.drafts)) fail('bad_format', unreadable)
  const drafts: DraftRecord[] = []
  for (const draft of payload.drafts) {
    if (!isPlainObject(draft) || draft.schemaVersion !== 1) fail('bad_format', unreadable)
    if (!isPlainObject(draft.meta)) fail('bad_format', unreadable)
    // Normalise a draft saved before paperSize was kept before validating it; validateMeta itself stays strict for
    // saving and sync, and the parsed input objects are never changed.
    const normalized = normalizeDraftForRestore(draft as unknown as DraftRecord)
    if (validateMeta(normalized.meta).length > 0) {
      fail('bad_format', unreadable)
    }
    if (!isPlainObject(draft.body)) fail('bad_format', unreadable)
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

// Parses an untrusted file into a shape safe to hand to the cipher.
function readFile(file: unknown): {
  iterations: number
  salt: Uint8Array<ArrayBuffer>
  iv: Uint8Array<ArrayBuffer>
  data: Uint8Array<ArrayBuffer>
} {
  if (!isRecord(file) || file.format !== FORMAT) fail('bad_format', 'not an Arzi backup file')
  if (file.version !== VERSION) fail('unsupported_version', 'backup version is not supported')

  const kdf = file.kdf
  if (!isRecord(kdf) || kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256') fail('bad_format', 'unsupported key derivation')
  if (!isIterationCount(kdf.iterations)) fail('bad_format', 'invalid key derivation count')
  if (!isBase64(kdf.salt)) fail('bad_format', 'invalid salt')

  const cipher = file.cipher
  if (!isRecord(cipher) || cipher.name !== 'AES-GCM') fail('bad_format', 'unsupported cipher')
  if (!isBase64(cipher.iv)) fail('bad_format', 'invalid iv')

  if (!isBase64(file.data)) fail('bad_format', 'invalid ciphertext')

  const salt = fromBase64(kdf.salt as string)
  const iv = fromBase64(cipher.iv as string)
  if (salt.length < SALT_BYTES || iv.length !== IV_BYTES) fail('bad_format', 'invalid salt or iv')

  return { iterations: kdf.iterations, salt, iv, data: fromBase64(file.data as string) }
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
  const key = await deriveKey(password, salt, iterations)
  const plaintext = new TextEncoder().encode(JSON.stringify(payload))
  const ciphertext = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)

  const file: BackupFileV1 = {
    format: FORMAT,
    version: VERSION,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    data: toBase64(new Uint8Array(ciphertext)),
  }
  return file
}

export const decryptBackup: DecryptBackupFn = async (file, password) => {
  const parsed = readFile(file)
  if (typeof password !== 'string' || password.length === 0) fail('wrong_password', 'password does not open this backup')

  const key = await deriveKey(password, parsed.salt, parsed.iterations)

  let plaintext: ArrayBuffer
  try {
    // AES-GCM authenticates the ciphertext: a bad password fails here, not later.
    plaintext = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: parsed.iv },
      key,
      parsed.data,
    )
  } catch {
    fail('wrong_password', 'password does not open this backup')
  }

  let payload: unknown
  try {
    payload = JSON.parse(new TextDecoder().decode(plaintext))
  } catch {
    fail('bad_format', 'backup contents are not readable')
  }
  return checkPayload(payload)
}
