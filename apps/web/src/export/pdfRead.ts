// Piece S3B-3 (web reader): what one chosen file really is, before a page of it is joined. Reads a PDF with pdf-lib
// and asks pdfjs whether each page holds searchable text. Both packages are imported inside readSource, so the first
// page load carries neither. Contract and decisions: @arzi/core/pdfJoinFormat (SourceFacts, decisions 4, 5, 12, 14).
//
// Everything here is a fact about the file: a page whose text could not be read is not in textPages, and textChecked
// is false when the question could not be asked at all. A form field and a signature are named here because the join
// copies pages and not the form, so both are lost by it and the checks say so before that happens. Nothing is
// uploaded, logged or kept after the call.
//
// The file name is never read here: only the type, the bytes and the part key matter, so nothing of the advocate's
// can travel to a later step. The worker of pdfjs is left unset on purpose, so pdfjs reads in the thread that asked
// and no extra file is fetched on a page load; that keeps the first load free of the reader entirely.
import type { PaperMm, ReadSourceFn, SourceFacts } from '@arzi/core/pdfJoinFormat'
import { visibleBox } from './visibleBox'

const MM_PER_POINT = 25.4 / 72
const PNG_MAGIC: readonly number[] = [0x89, 0x50, 0x4e, 0x47]
const JPEG_MAGIC: readonly number[] = [0xff, 0xd8, 0xff]

const startsWith = (bytes: Uint8Array, magic: readonly number[]): boolean =>
  bytes.length >= magic.length && magic.every((byte, at) => bytes[at] === byte)

/**
 * A picture's own kind: a type the browser reports is kept as the claim it is (a PNG sent as a JPEG is damaged),
 * and when the browser reports no picture type at all (a phone or a file manager can say nothing) the bytes say
 * what the picture is, the same way the join names them.
 */
const imageTypeOf = (type: string, bytes: Uint8Array): 'image/jpeg' | 'image/png' | null => {
  const declared = type.toLowerCase().split(';')[0]?.trim() ?? ''
  if (declared === 'image/jpeg' || declared === 'image/jpg') return 'image/jpeg'
  if (declared === 'image/png') return 'image/png'
  if (declared.startsWith('image/')) return null
  if (startsWith(bytes, PNG_MAGIC)) return 'image/png'
  if (startsWith(bytes, JPEG_MAGIC)) return 'image/jpeg'
  return null
}

type PdfLib = typeof import('pdf-lib')
type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs')

/** A copy, because both readers may transfer or detach the buffer they are given and the caller keeps the file. */
const copyOf = (bytes: Uint8Array): Uint8Array => new Uint8Array(bytes)

const blank = (key: string, bytes: number, kind: SourceFacts['kind']): SourceFacts => ({
  key,
  kind,
  pages: 0,
  bytes,
  encrypted: false,
  damaged: false,
  signed: false,
  pageSizes: [],
  rotated: [],
  textPages: [],
  textChecked: false,
})

const nameOf = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const value = (error as { name?: unknown }).name
    if (typeof value === 'string') return value
  }
  return ''
}

const saysPassword = (error: unknown): boolean => nameOf(error) === 'PasswordException'

/** pdf-lib says the file is encrypted; pdfjs says it with a PasswordException. Both mean the same fact. pdf-lib's
 *  error keeps neither its class nor its name when it is thrown (both read as plain Error), so its words are read too. */
const saysEncrypted = (error: unknown, lib: PdfLib): boolean =>
  error instanceof lib.EncryptedPDFError || nameOf(error) === 'EncryptedPDFError' || saysPassword(error)
  || (error instanceof Error && /\.load` is encrypted/.test(error.message))

/** A signature is a field of a form whose FT is /Sig, or any object of Type /Sig in the file. */
const scanForm = (doc: import('pdf-lib').PDFDocument, lib: PdfLib): { signed: boolean; formFields: number | undefined } => {
  const { PDFName, PDFDict, PDFArray } = lib
  const typeKey = PDFName.of('Type')
  const ftKey = PDFName.of('FT')
  const kidsKey = PDFName.of('Kids')
  const sigName = '/Sig'

  const isSigDict = (value: unknown): boolean => {
    if (!(value instanceof PDFDict)) return false
    const type = value.get(typeKey)
    const resolved = type instanceof PDFName ? type : undefined
    return resolved !== undefined && resolved.asString() === sigName
  }

  const isSigField = (value: unknown, depth: number): boolean => {
    if (!(value instanceof PDFDict) || depth > 8) return false
    const ft = value.get(ftKey)
    if (ft instanceof PDFName && ft.asString() === sigName) return true
    const kids = value.get(kidsKey)
    if (kids instanceof PDFArray) {
      for (let index = 0; index < kids.size(); index += 1) {
        const kid = doc.context.lookup(kids.get(index))
        if (isSigField(kid, depth + 1)) return true
      }
    }
    return false
  }

  /** The type of a field: its own, or the one of its first widget when it keeps it there. */
  const fieldType = (field: import('pdf-lib').PDFDict): string => {
    const own = field.get(ftKey)
    if (own instanceof PDFName) return own.asString()
    const kids = doc.context.lookup(field.get(kidsKey))
    if (kids instanceof PDFArray && kids.size() > 0) {
      const first = doc.context.lookup(kids.get(0))
      if (first instanceof PDFDict) {
        const fromKid = first.get(ftKey)
        if (fromKid instanceof PDFName) return fromKid.asString()
      }
    }
    return ''
  }

  let signed = false
  // undefined while no form was found: a file with no form has no field question to answer.
  let formFields: number | undefined
  const form = doc.context.lookup(doc.catalog.get(PDFName.of('AcroForm')))
  if (form instanceof PDFDict) {
    const list = doc.context.lookup(form.get(PDFName.of('Fields')))
    if (list instanceof PDFArray) {
      formFields = 0
      for (let index = 0; index < list.size(); index += 1) {
        const field = doc.context.lookup(list.get(index))
        if (isSigField(field, 0)) {
          signed = true
        } else if (field instanceof PDFDict) {
          // Every field but a signature is counted: joining copies pages and not the form, so it is lost too.
          if (fieldType(field) === sigName) signed = true
          else formFields += 1
        }
      }
    }
  }

  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (isSigDict(object)) {
      signed = true
      break
    }
  }
  return { signed, formFields }
}

/** One page's paper as it will be seen: a page turned by a quarter reports its turned width and height. */
const paperOf = (widthPoints: number, heightPoints: number, angle: number): PaperMm => {
  const quarter = Math.abs(Math.round(angle / 90)) % 2 === 1
  const width = (quarter ? heightPoints : widthPoints) * MM_PER_POINT
  const height = (quarter ? widthPoints : heightPoints) * MM_PER_POINT
  return { widthMm: Math.round(width * 10) / 10, heightMm: Math.round(height * 10) / 10 }
}

interface TextPass { textPages: readonly number[]; textChecked: boolean; encrypted: boolean }

/**
 * The text question, asked of pdfjs after pdf-lib has already read the file.
 *
 * A page whose text could not be read is the one page the question was not answered about, and the answer stays true
 * for the file only while every page was answered. So one unreadable page makes textChecked false: the checks then
 * name the whole file as unknown and never name that page as a page without text, which would be a claim nobody made.
 * (The contract's SourceFacts has no per-page word for "unknown", so the file's own word carries it; a page of known
 * text beside it can then be reported no further, which is the honest side of the error.) When pdfjs cannot open the
 * file at all the question was never answered either, and textChecked is false the same way.
 */
const readText = async (pdfjs: PdfJs, bytes: Uint8Array): Promise<TextPass> => {
  let task: ReturnType<PdfJs['getDocument']> | null = null
  try {
    task = pdfjs.getDocument({
      data: copyOf(bytes),
      // 0 silences the reader's own warnings: nothing about this file is printed anywhere.
      verbosity: 0,
      useSystemFonts: false,
      disableFontFace: true,
      disableAutoFetch: true,
    })
    const doc = await task.promise
    const textPages: number[] = []
    let everyPageRead = true
    for (let page = 1; page <= doc.numPages; page += 1) {
      try {
        const proxy = await doc.getPage(page)
        const content = await proxy.getTextContent()
        const holdsText = content.items.some((item) => 'str' in item && typeof item.str === 'string'
          && item.str.length > 0)
        if (holdsText) textPages.push(page)
        proxy.cleanup()
      } catch {
        // This page's text could not be read, so the question has no answer for this file: nothing about it is said.
        everyPageRead = false
      }
    }
    return { textPages, textChecked: everyPageRead, encrypted: false }
  } catch (error) {
    return { textPages: [], textChecked: false, encrypted: saysPassword(error) }
  } finally {
    if (task !== null) {
      try {
        await task.destroy()
      } catch {
        // Nothing is left to close.
      }
    }
  }
}

/** One lazy load of the text reader. In a browser pdfjs also needs the name of its worker file, or it refuses to
 * read at all; that file is taken from the build as its own asset, so the first page load still carries neither. */
const loadPdfJs = async (): Promise<PdfJs | null> => {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    if (typeof window !== 'undefined' && !pdfjs.GlobalWorkerOptions.workerSrc) {
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    }
    return pdfjs
  } catch {
    // The text question cannot be asked at all: the checks then say unknown and never pass.
    return null
  }
}

/** A picture is one page, and its paper is decided when it is placed, so no paper is claimed here. */
const readImage = async (lib: PdfLib, key: string, type: string, bytes: Uint8Array): Promise<SourceFacts> => {
  try {
    // pdf-lib checks the picture's own header, so a file named .png that is not one is reported as damaged.
    const probe = await lib.PDFDocument.create()
    const data = copyOf(bytes)
    if (type === 'image/png') await probe.embedPng(data)
    else await probe.embedJpg(data)
    // The join draws every photo upright on a page of its own, mirrored back when the mark asks for it, and never
    // turns the page. So a photo is never reported as a turned page, whatever its orientation mark says.
    return { ...blank(key, bytes.length, 'image'), pages: 1, rotated: [], textChecked: true }
  } catch {
    return { ...blank(key, bytes.length, 'image'), damaged: true }
  }
}

export const readSource: ReadSourceFn = async (key, name, type, bytes) => {
  void name // The file name is never kept, read or logged: it is the advocate's own data.
  const lib = await import('pdf-lib')

  const imageType = imageTypeOf(type, bytes)
  if (imageType !== null) return readImage(lib, key, imageType, bytes)

  let doc: import('pdf-lib').PDFDocument
  try {
    doc = await lib.PDFDocument.load(copyOf(bytes), {
      ignoreEncryption: false,
      updateMetadata: false,
      throwOnInvalidObject: false,
    })
  } catch (error) {
    if (saysEncrypted(error, lib)) return { ...blank(key, bytes.length, 'pdf'), encrypted: true }
    return { ...blank(key, bytes.length, 'pdf'), damaged: true }
  }

  // pdf-lib has read the file, so the pages and their paper are known even if the text question cannot be asked.
  // A file whose page tree cannot be walked at all stops the read here: it is reported as damaged, which is a plain
  // refusal the panel can say out loud, never a crash and never a join. A file that opens and simply holds no page is
  // not damaged: it is reported with 0 pages, as its own fact.
  const pageSizes: PaperMm[] = []
  const rotated: number[] = []
  let pages: number
  try {
    pages = doc.getPageCount()
    for (let index = 0; index < pages; index += 1) {
      const page = doc.getPage(index)
      // The part of the page a reader sees: the crop box clipped to the media box, or the media box when the two do
      // not meet at all. A crop box that reaches past the media box is hidden there, so it cannot set the paper.
      const { width, height } = visibleBox(page)
      const angle = page.getRotation().angle
      pageSizes.push(paperOf(width, height, angle))
      if (angle % 360 !== 0) rotated.push(index + 1)
    }
  } catch {
    return { ...blank(key, bytes.length, 'pdf'), damaged: true }
  }

  const form = scanForm(doc, lib)
  const facts: SourceFacts = {
    ...blank(key, bytes.length, 'pdf'),
    pages,
    pageSizes,
    rotated,
    signed: form.signed,
    ...(form.formFields === undefined ? {} : { formFields: form.formFields }),
  }

  const pdfjs = await loadPdfJs()
  if (pdfjs === null) {
    // The text question cannot be asked: the checks then say unknown and never pass.
    return facts
  }
  const text = await readText(pdfjs, bytes)
  return {
    ...facts,
    textPages: text.textPages,
    textChecked: text.textChecked,
    encrypted: text.encrypted,
  }
}
