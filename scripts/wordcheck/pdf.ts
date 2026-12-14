// Read one PDF with the pdfjs-dist the app already has. Node's own build of the package wants a worker and a browser;
// the legacy build is the one pdfjs ships for Node, and it is the same parser and the same text items.
//
// Only what a layout check needs comes out of it: for each page its size in points and one record per run of text with
// the place it stands. A file that cannot be opened gives a plain reason and no pages, never a guess.
import { readFileSync } from 'node:fs'

export interface PdfTextItem { str: string; x: number; y: number; width: number; height: number }

export interface PdfPage { number: number; widthPt: number; heightPt: number; items: readonly PdfTextItem[] }

export interface PdfFile { pages: readonly PdfPage[]; fonts: readonly string[] }

export interface PdfFailure { ok: false; reason: 'unreadable' | 'damaged' | 'password' }
export type PdfRead = { ok: true; pdf: PdfFile } | PdfFailure

interface PdfPageLike {
  view: readonly number[]
  // `disableCombineTextItems` keeps one item per run Word drew, so the cells of a table row can be told apart.
  getTextContent(options?: { disableCombineTextItems?: boolean }):
    Promise<{ items: readonly unknown[]; styles?: Record<string, { fontFamily?: unknown }> }>
  // The fonts pdfjs has loaded for this page, by the name a text run carries. A font is named by `loadedName`, which
  // is the name the PDF itself gives it (`Helvetica`, `TimesNewRomanPSMT`, `ABCDEF+Mangal`).
  commonObjs?: { get(id: string): unknown }
  // The page's own drawing operations. Reading them is what makes pdfjs load the font objects a text run names.
  getOperatorList(): Promise<unknown>
  cleanup?(): void
}
interface PdfDocumentLike { numPages: number; getPage(n: number): Promise<PdfPageLike>; destroy?(): Promise<void> }
interface PdfLoadingTask {
  promise: Promise<PdfDocumentLike>
  destroy?(): Promise<void>
}
interface PdfjsLike {
  getDocument(params: Record<string, unknown>): PdfLoadingTask
  VerbosityLevel: { ERRORS: number }
}

const loadPdfjs = async (): Promise<PdfjsLike> =>
  (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsLike

/** The generic CSS families pdfjs falls back to: they name no font a court format asks for. */
const GENERIC_FAMILIES: ReadonlySet<string> = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy',
  'system-ui', 'math', 'emoji', 'fangsong', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded'])

/**
 * The font names a PDF really carries, read from its own font dictionaries (`/BaseFont`). A subset written by a
 * printer is named `ABCDEF+TimesNewRomanPSMT`, so the six letters and the plus are taken off; a name written with
 * `#xx` escapes is decoded. pdfjs states a CSS family for the text, which is kept too when it names a real font.
 */
export function fontsInBytes(bytes: Uint8Array): string[] {
  const text = new TextDecoder('latin1').decode(bytes)
  const out = new Set<string>()
  for (const match of text.matchAll(/\/BaseFont\s*\/([^\s/[\]<>()]+)/gu)) {
    const raw = match[1]
    if (raw === undefined) continue
    const decoded = raw.replace(/#([0-9A-Fa-f]{2})/gu, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    const name = decoded.replace(/^[A-Z]{6}\+/u, '')
    if (name !== '') out.add(name)
  }
  return [...out]
}

const itemOf = (raw: unknown): PdfTextItem | null => {
  if (typeof raw !== 'object' || raw === null) return null
  const item = raw as { str?: unknown; width?: unknown; height?: unknown; transform?: unknown }
  if (typeof item.str !== 'string' || item.str === '') return null
  const transform = Array.isArray(item.transform) ? item.transform : []
  const x = transform[4]
  const y = transform[5]
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null
  return {
    str: item.str, x, y,
    width: typeof item.width === 'number' && Number.isFinite(item.width) ? item.width : 0,
    height: typeof item.height === 'number' && Number.isFinite(item.height) && item.height > 0 ? item.height : 10,
  }
}

/** Read a PDF file. A file that is not a PDF, or a PDF this build cannot parse, is reported and nothing is invented. */
export async function readPdf(path: string): Promise<PdfRead> {
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(readFileSync(path))
  } catch {
    return { ok: false, reason: 'unreadable' }
  }
  return readPdfBytes(bytes)
}

/** The same, from bytes already in hand: a test makes its PDF and checks it without touching the disk. */
export async function readPdfBytes(bytes: Uint8Array): Promise<PdfRead> {
  const pdfjs = await loadPdfjs()
  const fonts = new Set<string>(fontsInBytes(bytes))
  let doc: PdfDocumentLike
  const task: PdfLoadingTask = pdfjs.getDocument({
    // No font face is asked for, but pdfjs loads the font object itself, which is where the name of the font comes
    // from: with faces disabled it never does, and a font that is not loaded names nothing.
    data: bytes, useSystemFonts: false, isEvalSupported: false,
    disableAutoFetch: true, verbosity: pdfjs.VerbosityLevel.ERRORS,
  })
  try {
    doc = await task.promise
  } catch (error) {
    const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined
    return { ok: false, reason: name === 'PasswordException' ? 'password' : 'damaged' }
  }
  const pages: PdfPage[] = []
  try {
    for (let at = 1; at <= doc.numPages; at += 1) {
      const page = await doc.getPage(at)
      const view = page.view
      const widthPt = (view[2] ?? 0) - (view[0] ?? 0)
      const heightPt = (view[3] ?? 0) - (view[1] ?? 0)
      // Every run the page draws, kept apart: pdfjs otherwise joins the runs of one line into one item, and the cells
      // of a table row then cannot be told apart. One run per cell is what the check reads a row by.
      const content = await page.getTextContent({ disableCombineTextItems: true })
      for (const family of Object.values(content.styles ?? {})) {
        if (typeof family.fontFamily === 'string' && !GENERIC_FAMILIES.has(family.fontFamily.toLowerCase())) {
          fonts.add(family.fontFamily)
        }
      }
      // The name the PDF itself gives each font: what a print driver writes, and what the check compares against.
      const used = new Set<string>(Object.keys(content.styles ?? {}))
      for (const raw of content.items) {
        const name = (raw as { fontName?: unknown }).fontName
        if (typeof name === 'string') used.add(name)
      }
      // Reading the page's operations loads the fonts those runs name; without it pdfjs has not resolved them yet.
      await page.getOperatorList()
      for (const name of used) {
        try {
          const font = page.commonObjs?.get(name)
          if (typeof font === 'object' && font !== null) {
            for (const field of ['loadedName', 'name'] as const) {
              const value = (font as Record<string, unknown>)[field]
              if (typeof value === 'string' && value !== '' && !GENERIC_FAMILIES.has(value.toLowerCase())) {
                fonts.add(value)
              }
            }
          }
        } catch {
          // A font pdfjs has not loaded for this page names nothing: it is left out, never guessed.
        }
      }
      const items: PdfTextItem[] = []
      for (const raw of content.items) {
        const item = itemOf(raw)
        if (item !== null) items.push(item)
      }
      pages.push({ number: at, widthPt, heightPt, items })
      page.cleanup?.()
    }
  } catch {
    return { ok: false, reason: 'damaged' }
  } finally {
    // The loading task owns the worker and the file: it is what is closed, not the document.
    await task.destroy?.().catch(() => undefined)
  }
  return { ok: true, pdf: { pages, fonts: [...fonts] } }
}
