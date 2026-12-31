// S1-1 PDF. Contract: ../contractReading.ts.
//
// One picked file — PDF, Word or plain text — read here, in the browser, into a ReadDocument: every page numbered,
// its text in reading order, a scanned or unreadable page marked, and a plain reason for a file that cannot be read at
// all. pdfjs-dist is reached only inside readDocumentFile, through a dynamic import, and only when the bytes really
// are a PDF, so the site's first page chunk holds no pdfjs code.
//
// Nothing here renders a page, runs a script, opens an attachment or follows a link, and no text leaves the browser:
// the result is page text and page status only. Nothing is logged, and a file name is never echoed in a message.
import { extractImportText } from '@arzi/core/importText'
import { documentFromParagraphs, orderPageText, pageReadOf } from '@arzi/core/reading/pageText'
import { DEFAULT_PAGES_PER_DOCUMENT, MAX_DOCUMENT_BYTES } from '@arzi/core/reading/contract'
import type { PdfTextItem, ReadDocument, ReadFailure, ReadOutcome, ReadPage } from '@arzi/core/reading/contract'
import type * as E from '@arzi/core/export'
import type { ReadDocumentFile } from '../contractReading'

/** A file handed to the reader: the name the advocate chose, the type the browser reported and the bytes. */
interface PickedFile { name: string; type: string; bytes: Uint8Array }

// ---- what the bytes and the name say the file is ------------------------------------------------------------------
// The bytes decide first (a .txt holding a ZIP header is a Word file, as the import already treats it), and the name
// and the type decide only when the bytes say nothing. A file that claims to be a PDF, or a Word file, and is not,
// is damaged rather than quietly read as text: the advocate asked for a page by page reading and did not get one.
type Detected = 'pdf' | 'docx' | 'text' | 'damaged' | 'unsupported'

const PDF_MAGIC: readonly number[] = [0x25, 0x50, 0x44, 0x46]   // %PDF
const ZIP_MAGIC: readonly number[] = [0x50, 0x4b, 0x03, 0x04]   // the local file header signature of every zip, not the letters PK
const OLE_MAGIC: readonly number[] = [0xd0, 0xcf, 0x11, 0xe0]   // Word 97-2003 and other compound files
const IMAGE_MAGICS: readonly (readonly number[])[] = [
  [0x89, 0x50, 0x4e, 0x47],   // PNG
  [0xff, 0xd8, 0xff],         // JPEG
  [0x49, 0x49, 0x2a, 0x00],   // TIFF, little endian
  [0x4d, 0x4d, 0x00, 0x2a],   // TIFF, big endian
]

const startsWith = (bytes: Uint8Array, magic: readonly number[]): boolean =>
  bytes.length >= magic.length && magic.every((byte, at) => bytes[at] === byte)

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf('.')
  if (dot < 0 || dot === name.length - 1) return ''
  return name.slice(dot + 1).toLowerCase()
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

const detect = (file: PickedFile): Detected => {
  const { bytes, name, type } = file
  const mime = type.toLowerCase()
  if (startsWith(bytes, PDF_MAGIC)) return 'pdf'
  if (startsWith(bytes, ZIP_MAGIC)) return 'docx'
  if (startsWith(bytes, OLE_MAGIC)) return 'unsupported'
  if (IMAGE_MAGICS.some((magic) => startsWith(bytes, magic))) return 'unsupported'
  const extension = extensionOf(name)
  // A name or a type that promises a PDF or a Word file, over bytes that are neither: damaged, not unsupported.
  if (extension === 'pdf' || mime.split(';')[0]?.trim() === 'application/pdf') return 'damaged'
  if (extension === 'docx' || mime.split(';')[0]?.trim() === DOCX_MIME) return 'damaged'
  if (mime.startsWith('image/')) return 'unsupported'
  if (extension === 'txt' || mime.startsWith('text/plain')) return 'text'
  return 'unsupported'
}

// ---- outcomes -----------------------------------------------------------------------------------------------------
const failed = (reason: ReadFailure, pageCount?: number): ReadOutcome =>
  pageCount === undefined ? { ok: false, reason } : { ok: false, reason, pageCount }

/** The most pages this document may have: what the relay sends, kept to a whole number and never negative. */
const pageCap = (limits: { maxPages: number }): number =>
  Number.isFinite(limits.maxPages) ? Math.max(0, Math.floor(limits.maxPages)) : DEFAULT_PAGES_PER_DOCUMENT

/** The most bytes this file may have: the caller's limit, never above the contract's own 25 MB. */
const byteCap = (limits: { maxBytes: number }): number =>
  Number.isFinite(limits.maxBytes) ? Math.min(Math.max(0, limits.maxBytes), MAX_DOCUMENT_BYTES) : MAX_DOCUMENT_BYTES

// ---- Word and plain text ------------------------------------------------------------------------------------------
// Both go through the core import, which owns the decoding: a UTF-16 mark, Windows' own code page, a Word part that a
// real XML parser would refuse. Each non-empty paragraph becomes one 'para' unit, numbered from 1, and nothing here
// invents text the file did not hold.
const fromImport = (name: string, source: 'docx' | 'text', result: E.ImportResult): ReadOutcome => {
  if (result.messageKey === 'unsupported') return failed('unsupported')
  if (result.messageKey === 'empty') return failed('empty')
  if (result.messageKey !== 'imported' && result.messageKey !== 'imported_old_font') return failed('damaged')
  const doc: ReadDocument = documentFromParagraphs(name, source, result.text.split('\n'))
  // A file of nothing but blank lines is empty, even though the import counted no paragraph to complain about.
  if (doc.pages.length === 0) return failed('empty')
  return { ok: true, doc }
}

const importInput = (file: PickedFile): E.ImportInput => ({
  fileName: file.name.length > 0 ? file.name : null,
  mime: file.type.length > 0 ? file.type : null,
  bytes: file.bytes,
  pasted: null,
})

const readWord = async (file: PickedFile): Promise<ReadOutcome> => {
  // The app binds the browser's inflate and the zip reader in one place (exportDeps); loaded only for a Word file.
  const { unzipEntry } = await import('../app/exportDeps')
  return fromImport(file.name, 'docx', await extractImportText(importInput(file), { unzip: unzipEntry }))
}

const readText = async (file: PickedFile): Promise<ReadOutcome> =>
  // A text file is never a zip, so the unzip is never called: it answers null and says so plainly.
  fromImport(file.name, 'text', await extractImportText(importInput(file), { unzip: async () => null }))

// ---- the pdfjs module, as this file needs it -----------------------------------------------------------------------
// Only the parts the reader uses, so a test can hand in a fake module (PdfDeps) without the real package. The real
// module is typed by pdfjs' own declarations in loadRealPdfjs below and narrowed to this shape here.
interface PdfTextContentLike { items: readonly unknown[] }
interface PdfPageLike { getTextContent(): Promise<PdfTextContentLike>; cleanup?(): void }
interface PdfDocumentLike { numPages: number; getPage(n: number): Promise<PdfPageLike>; destroy?(): Promise<void> }
interface PdfLoadingTaskLike { promise: Promise<PdfDocumentLike>; destroy?(): Promise<void> }
interface PdfjsLike { getDocument(params: Record<string, unknown>): PdfLoadingTaskLike }

const isPdfjs = (module: unknown): module is PdfjsLike =>
  typeof module === 'object' && module !== null && typeof (module as { getDocument?: unknown }).getDocument === 'function'

/** The real package, with its worker taken from this site's own build: no other host is ever asked for a script. */
const loadRealPdfjs = async (): Promise<unknown> => {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs
}

const loadPdfjs = async (load: (() => Promise<unknown>) | undefined): Promise<unknown> => {
  try {
    return await (load ?? loadRealPdfjs)()
  } catch {
    // The package or its chunk could not be fetched: the file cannot be read here, and nothing else is tried.
    return null
  }
}

// ---- the PDF itself -----------------------------------------------------------------------------------------------
// The document is opened with every way of running or fetching something turned off: no eval, no XFA forms, no font
// loading beyond what the text needs, no range or stream request, and no annotation layer. Attachments and links are
// never asked for at all, so a PDF cannot make this reader open or fetch anything.
const openOptions = (bytes: Uint8Array): Record<string, unknown> => ({
  data: bytes,
  isEvalSupported: false,
  enableXfa: false,
  disableFontFace: true,
  useSystemFonts: false,
  disableAutoFetch: true,
  disableStream: true,
  disableRange: true,
  useWorkerFetch: false,
  stopAtErrors: false,
})

/** pdfjs' own error names, as plain reasons: a password is never asked for. */
const reasonFor = (error: unknown): ReadFailure => {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined
  if (name === 'PasswordException') return 'password'
  // The reader's own worker file did not arrive (a lost connection, or a tab older than the site): not the file's fault.
  const message = typeof error === 'object' && error !== null ? (error as { message?: unknown }).message : undefined
  if (typeof message === 'string' && message.startsWith('Setting up fake worker failed')) return 'reader_missing'
  return 'damaged'   // InvalidPDFException, MissingPDFException, and anything else pdfjs throws on opening
}

const numberAt = (list: readonly unknown[], at: number): number => {
  const value = list[at]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/** One pdfjs text run as the ordering step wants it, or null for anything that is not a run of text. */
const textItem = (raw: unknown): PdfTextItem | null => {
  if (typeof raw !== 'object' || raw === null) return null
  const item = raw as { str?: unknown; width?: unknown; height?: unknown; transform?: unknown }
  if (typeof item.str !== 'string') return null
  const transform = Array.isArray(item.transform) ? item.transform : []
  const width = typeof item.width === 'number' && Number.isFinite(item.width) ? item.width : 0
  const height = typeof item.height === 'number' && Number.isFinite(item.height) ? item.height : 0
  return { str: item.str, x: numberAt(transform, 4), y: numberAt(transform, 5), width, height }
}

const textItems = (raw: readonly unknown[]): PdfTextItem[] => {
  const items: PdfTextItem[] = []
  for (const one of raw) {
    const item = textItem(one)
    // An empty run carries no text and no place: it is dropped before the ordering step sees it.
    if (item !== null && item.str.length > 0) items.push(item)
  }
  return items
}

// One page: its number, its text in reading order and its status. A page whose text cannot be taken at all is marked
// unreadable and the rest of the document is still read: one broken page never costs the advocate the whole paper.
const readPage = async (doc: PdfDocumentLike, n: number): Promise<ReadPage> => {
  const ref = { kind: 'page' as const, n }
  try {
    const page = await doc.getPage(n)
    try {
      const content = await page.getTextContent()
      const text = orderPageText(textItems(Array.isArray(content.items) ? content.items : []))
      const read = pageReadOf(text)
      // Characters that cannot be seen are not words of the paper, and Word will not hold them.
      // eslint-disable-next-line no-control-regex
      const kept = read.status === 'read' ? read.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffe\uffff]/g, '') : ''
      // A page kept for its readable part names the part that was left out ('hindi'), so every result can say so.
      return read.leftOut === undefined ? { ref, status: read.status, text: kept }
        : { ref, status: read.status, text: kept, leftOut: read.leftOut }
    } finally {
      page.cleanup?.()
    }
  } catch {
    return { ref, status: 'unreadable', text: '' }
  }
}

const readPdf = async (file: PickedFile, limits: { maxPages: number }, load: (() => Promise<unknown>) | undefined):
  Promise<ReadOutcome> => {
  const module = await loadPdfjs(load)
  if (!isPdfjs(module)) return failed('reader_missing')
  let task: PdfLoadingTaskLike | null = null
  let doc: PdfDocumentLike | null = null
  try {
    task = module.getDocument(openOptions(file.bytes))
    try {
      doc = await task.promise
    } catch (error) {
      return failed(reasonFor(error))
    }
    const numPages = doc.numPages
    if (!Number.isInteger(numPages) || numPages < 0) return failed('damaged')
    // A PDF with no pages at all has nothing in it: not a scan, which is a paper of pages with no text.
    if (numPages === 0) return failed('empty')
    // Too many pages is refused before a single page is read, and the count is named so the screen can say it.
    if (numPages > pageCap(limits)) return failed('too_many_pages', numPages)
    const pages: ReadPage[] = []
    for (let n = 1; n <= numPages; n += 1) pages.push(await readPage(doc, n))
    // Every page scanned or unreadable is not an empty read: nothing could be read at all.
    if (!pages.some((page) => page.status === 'read')) return failed('nothing_readable')
    return { ok: true, doc: { name: file.name, source: 'pdf', pages } }
  } finally {
    // The document and its worker are released whatever happened above: a second file must not wait for the first.
    try {
      await doc?.destroy?.()
    } catch {
      // Already gone, or never opened: there is nothing left to free.
    }
    try {
      await task?.destroy?.()
    } catch {
      // Same: the task frees whatever it still holds.
    }
  }
}

// ---- the reader ---------------------------------------------------------------------------------------------------
export const readDocumentFile: ReadDocumentFile = async (file, limits, deps) => {
  const picked: PickedFile = { name: file.name, type: file.type, bytes: file.bytes }
  // Nothing at all, and anything past the limit, is refused before a byte is handed to a reader.
  if (picked.bytes.length === 0) return failed('empty')
  if (picked.bytes.length > byteCap(limits)) return failed('too_large')
  switch (detect(picked)) {
    case 'pdf':
      return readPdf(picked, limits, deps?.loadPdfjs)
    case 'docx':
      return readWord(picked)
    case 'text':
      return readText(picked)
    case 'damaged':
      return failed('damaged')
    case 'unsupported':
      return failed('unsupported')
  }
}
