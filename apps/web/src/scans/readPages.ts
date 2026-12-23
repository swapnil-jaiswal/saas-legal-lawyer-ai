// Reads one chosen file into its pages. The bytes decide what the file is, never its name. A photo is only measured
// here; a PDF page is only listed here. Nothing is drawn until a page's render is asked for.
import type { GreyPlane, OpenedScan, ScanPage, ScanRefusal } from '@arzi/core/scans/contract'
import { greyFromRgba } from '@arzi/core/scans/pixels'
import { jpegOrientationOf } from '../export/jpegOrientation'
import type { OpenScanFile, PageCanvas, ReadPagesDeps, RgbaPicture } from './contractScans'
import { ScanAssetFactory, SCAN_ASSET_URLS } from './pdfAssets'

// ---- what the bytes are -----------------------------------------------------------------------------------------------
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const HEIC_BRANDS = ['heic', 'heix', 'hevc', 'mif1', 'msf1', 'heif', 'avif']

type Kind = 'jpeg' | 'png' | 'pdf' | ScanRefusal

const textAt = (bytes: Uint8Array, at: number, text: string): boolean =>
  [...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0))

const sniff = (bytes: Uint8Array): Kind => {
  if (bytes.length === 0) return 'damaged'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (PNG_MAGIC.every((byte, i) => bytes[i] === byte)) return 'png'
  if (bytes.length >= 12 && textAt(bytes, 4, 'ftyp') && HEIC_BRANDS.some((brand) => textAt(bytes, 8, brand))) return 'heic'
  // A PDF may have junk in front of its header, so the first kilobyte is searched.
  for (let at = 0; at < Math.min(1024, bytes.length - 3); at += 1) if (textAt(bytes, at, '%PDF')) return 'pdf'
  return 'unsupported'
}

// ---- a photo's size, from its header only -----------------------------------------------------------------------------
/** Width and height as stored. A JPEG is walked segment by segment to its first frame header, never searched. */
const jpegSize = (bytes: Uint8Array): [number, number] | null => {
  let at = 2
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]!
    // A fill byte of 0xff may come before a marker; it is stepped over.
    if (marker === 0xff) { at += 1; continue }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xd8) { at += 2; continue }
    // The end of the picture or the start of its data comes before any frame header: there is no size.
    if (marker === 0xd9 || marker === 0xda) return null
    const length = (bytes[at + 2]! << 8) | bytes[at + 3]!
    if (length < 2) return null
    // c4 (Huffman tables), c8 and cc (arithmetic coding) share the range but are not frame headers.
    const frame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (frame) {
      if (at + 9 > bytes.length) return null
      return [(bytes[at + 7]! << 8) | bytes[at + 8]!, (bytes[at + 5]! << 8) | bytes[at + 6]!]
    }
    at += 2 + length
  }
  return null
}

const pngSize = (bytes: Uint8Array): [number, number] | null => {
  if (bytes.length < 24 || !textAt(bytes, 12, 'IHDR')) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return [view.getUint32(16), view.getUint32(20)]
}

// ---- the shape of a page: fitting a size into the page -----------------------------------------------------------------
/** The size of a page of this shape with its longer side at longSide, whole pixels and at least 1 on each side. */
const fit = (aspect: number, longSide: number): [number, number] => {
  const long = Math.max(1, Math.round(longSide))
  return aspect >= 1 ? [long, Math.max(1, Math.round(long / aspect))] : [Math.max(1, Math.round(long * aspect)), long]
}

// ---- drawing: a white canvas, released as soon as it is read -----------------------------------------------------------
const whiteCanvas = (width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('no 2d canvas')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  return { canvas, context }
}

const defaultNewCanvas = (width: number, height: number): PageCanvas => {
  const { canvas, context } = whiteCanvas(width, height)
  return {
    canvas,
    context,
    read: () => ({ width, height, rgba: context.getImageData(0, 0, width, height).data }),
    release: () => { canvas.width = 0; canvas.height = 0 },
  }
}

const decodeInBrowser = async (bytes: Uint8Array, type: string, width: number, height: number): Promise<RgbaPicture> => {
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type }), { imageOrientation: 'from-image', resizeWidth: width, resizeHeight: height, resizeQuality: 'high' })
  const { canvas, context } = whiteCanvas(width, height)
  try {
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    return { width, height, rgba: context.getImageData(0, 0, width, height).data }
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

// ---- the PDF reader, as pdfRead.ts loads it, with the assets of pdfAssets.ts -------------------------------------------
// Only the parts this file uses. The real module is typed by pdfjs' own declarations and narrowed here.
type Matrix = [number, number, number, number, number, number]
interface PdfViewport { width: number; height: number }
/** The pictures the reader holds: a picture it could not decode is held as null. */
interface PdfObjectsLike { has(id: string): boolean; get(id: string): unknown }
interface PdfPageLike {
  getViewport(options: { scale: number }): PdfViewport
  getTextContent(): Promise<{ items: readonly unknown[] }>
  getOperatorList(): Promise<{ fnArray: readonly number[]; argsArray: readonly unknown[] }>
  render(params: Record<string, unknown>): { promise: Promise<unknown> }
  objs: PdfObjectsLike
  commonObjs: PdfObjectsLike
  cleanup(): unknown
}
interface PdfDocumentLike { numPages: number; getPage(n: number): Promise<PdfPageLike> }
interface PdfLoadingTaskLike { promise: Promise<PdfDocumentLike>; destroy?(): Promise<void> }
interface PdfjsLike { getDocument(params: Record<string, unknown>): PdfLoadingTaskLike; OPS: Record<string, number> }

const isPdfjs = (module: unknown): module is PdfjsLike =>
  typeof module === 'object' && module !== null && typeof (module as { getDocument?: unknown }).getDocument === 'function'
    && typeof (module as { OPS?: unknown }).OPS === 'object'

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

// The document is opened with every way of running or fetching something turned off, as in pdfRead.ts. The only
// files it may ask for are the scanner decoders and fonts in pdfAssets.ts, by name.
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
  ...SCAN_ASSET_URLS,
  BinaryDataFactory: ScanAssetFactory,
})

/** pdfjs' own error names, as plain reasons: a password is never asked for. */
const reasonFor = (error: unknown): 'password' | 'damaged' => {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined
  return name === 'PasswordException' ? 'password' : 'damaged'
}

const closeTask = (task: PdfLoadingTaskLike): void => {
  Promise.resolve(task.destroy?.()).catch(() => undefined)
}

const hasWords = (raw: unknown): boolean => {
  if (typeof raw !== 'object' || raw === null) return false
  const str = (raw as { str?: unknown }).str
  return typeof str === 'string' && str.trim() !== ''
}

// One picture a page paints: its pixels and its drawn size in points.
interface DrawnPicture { pixels: [number, number]; points: [number, number] }
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
const PICTURE_OPS = ['paintImageXObject', 'paintInlineImageXObject', 'paintImageMaskXObject']
// Painting that is not a picture. A scan has none of it; a clip (constructPath with endPath) is not painting.
const OTHER_PAINT_OPS = [
  'rawFillPath', 'shadingFill', 'paintSolidColorImageMask', 'beginAnnotation', 'paintImageMaskXObjectGroup',
  'paintImageMaskXObjectRepeat', 'paintInlineImageXObjectGroup', 'paintImageXObjectRepeat',
]
const TEXT_OPS = ['showText', 'showSpacedText', 'nextLineShowText', 'nextLineSetSpacingShowText']
// Text in rendering mode 3 or 7 is not seen: a scanner's hidden layer of words.
const UNSEEN_TEXT_MODES = [3, 7]

/** The matrix of a cm or transform step, applied before the current one, as PDF does. */
const multiply = (first: Matrix, then: Matrix): Matrix => [
  first[0] * then[0] + first[1] * then[2],
  first[0] * then[1] + first[1] * then[3],
  first[2] * then[0] + first[3] * then[2],
  first[2] * then[1] + first[3] * then[3],
  first[4] * then[0] + first[5] * then[2] + then[4],
  first[4] * then[1] + first[5] * then[3] + then[5],
]

/** Six numbers, as a plain array or a typed one: pdfjs gives a form's matrix as a Float32Array. */
const isMatrix = (value: unknown): value is ArrayLike<number> => {
  if (!Array.isArray(value) && !ArrayBuffer.isView(value)) return false
  const items = Array.from(value as ArrayLike<unknown>)
  return items.length === 6 && items.every((n) => typeof n === 'number')
}
const toMatrix = (value: ArrayLike<number>): Matrix => [value[0]!, value[1]!, value[2]!, value[3]!, value[4]!, value[5]!]
const firstOf = (args: unknown): unknown => (Array.isArray(args) ? args[0] : undefined)

/** The pixels of a picture from its paint call: the size is after the name, or on an inline picture's own record. */
const pixelsOf = (args: unknown): [number, number] | null => {
  if (!Array.isArray(args)) return null
  const [first, second, third] = args as unknown[]
  let width: unknown
  let height: unknown
  if (typeof second === 'number' && typeof third === 'number') [width, height] = [second, third]
  else if (typeof first === 'object' && first !== null) [width, height] = [(first as { width?: unknown }).width, (first as { height?: unknown }).height]
  if (typeof width !== 'number' || typeof height !== 'number' || !(width > 0 && height > 0)) return null
  return [width, height]
}

/** The id the reader holds a picture under: a name, or the data of a mask. Inline pictures have none. */
const pictureIdOf = (args: unknown): string | null => {
  const first = firstOf(args)
  if (typeof first === 'string') return first
  const data = typeof first === 'object' && first !== null ? (first as { data?: unknown }).data : undefined
  return typeof data === 'string' ? data : null
}

/** What one page paints, from its operator list: its pictures, whether anything else is painted and their ids. */
interface PageDrawing { pictures: DrawnPicture[]; otherPaint: boolean; pictureIds: string[] }

const drawingOf = (fnArray: readonly number[], argsArray: readonly unknown[], ops: Record<string, number>): PageDrawing => {
  const is = (fn: number | undefined, names: readonly string[]): boolean => names.some((name) => ops[name] === fn)
  const drawing: PageDrawing = { pictures: [], otherPaint: false, pictureIds: [] }
  let ctm: Matrix = IDENTITY
  let textMode = 0
  // Saving the state keeps the matrix and the text rendering mode. A form's drawing is saved the same way.
  const saved: { ctm: Matrix; textMode: number }[] = []
  for (let i = 0; i < fnArray.length; i += 1) {
    const fn = fnArray[i]
    const args = argsArray[i]
    if (fn === ops.save || fn === ops.paintFormXObjectBegin) {
      saved.push({ ctm, textMode })
      // A form's own matrix is null when it has none. It is applied as the form's drawing begins.
      if (fn === ops.paintFormXObjectBegin && isMatrix(firstOf(args))) ctm = multiply(toMatrix(firstOf(args) as ArrayLike<number>), ctm)
    } else if (fn === ops.restore || fn === ops.paintFormXObjectEnd) {
      const state = saved.pop()
      ctm = state?.ctm ?? IDENTITY
      textMode = state?.textMode ?? 0
    } else if (fn === ops.transform && isMatrix(args)) ctm = multiply(toMatrix(args), ctm)
    else if (fn === ops.setTextRenderingMode) textMode = Number(firstOf(args))
    else if (is(fn, TEXT_OPS)) {
      if (!UNSEEN_TEXT_MODES.includes(textMode)) drawing.otherPaint = true
    } else if (fn === ops.constructPath) {
      if (firstOf(args) !== ops.endPath) drawing.otherPaint = true
    } else if (is(fn, OTHER_PAINT_OPS)) drawing.otherPaint = true
    else if (is(fn, PICTURE_OPS)) {
      const id = pictureIdOf(args)
      if (id !== null) drawing.pictureIds.push(id)
      const pixels = pixelsOf(args)
      if (pixels === null) continue
      // A unit square is drawn as the matrix says: its sides are the lengths of the matrix's two columns.
      drawing.pictures.push({ pixels, points: [Math.hypot(ctm[0], ctm[1]), Math.hypot(ctm[2], ctm[3])] })
    }
  }
  return drawing
}

/**
 * The pixels the whole page would need to keep the scanner's detail, or null when the page is not plainly a scan.
 * It is one only when nothing but pictures is painted, the pictures agree in dpi within 10 per cent and together
 * they cover at least half of the page. Several strips of one scan count as one scan.
 */
const longSideOf = (view: PdfViewport, drawing: PageDrawing): number | null => {
  if (drawing.otherPaint || drawing.pictures.length === 0) return null
  let covered = 0
  const dpis: number[] = []
  for (const { pixels, points } of drawing.pictures) {
    const [drawnWidth, drawnHeight] = points
    if (!(drawnWidth > 0 && drawnHeight > 0)) return null
    covered += drawnWidth * drawnHeight
    // Dots per inch on each side, averaged: a picture drawn a little out of true keeps its detail.
    dpis.push((pixels[0] / (drawnWidth / 72) + pixels[1] / (drawnHeight / 72)) / 2)
  }
  if (covered * 2 < view.width * view.height) return null
  if (Math.max(...dpis) > Math.min(...dpis) * 1.1) return null
  const dpi = dpis.reduce((sum, one) => sum + one, 0) / dpis.length
  return Math.round((dpi / 72) * Math.max(view.width, view.height))
}

const nativeLongSideOf = async (page: PdfPageLike, ops: Record<string, number>, view: PdfViewport): Promise<number | null> => {
  try {
    const { fnArray, argsArray } = await page.getOperatorList()
    return longSideOf(view, drawingOf(fnArray, argsArray, ops))
  } catch {
    return null
  }
}

interface PageShape { aspect: number; hasText: boolean; nativeLongSide: number | null }

// One page is read and then let go, so only one page's picture list is held at a time.
const shapeOf = async (doc: PdfDocumentLike, n: number, ops: Record<string, number>): Promise<PageShape> => {
  const page = await doc.getPage(n)
  try {
    const view = page.getViewport({ scale: 1 })
    if (!(view.width > 0 && view.height > 0)) throw new Error('no size')
    const content = await page.getTextContent()
    return {
      aspect: view.width / view.height,
      hasText: content.items.some(hasWords),
      nativeLongSide: await nativeLongSideOf(page, ops, view),
    }
  } finally {
    page.cleanup()
  }
}

/** Whether the reader holds a picture it could decode. A picture it could not decode is held as null, or not held. */
const readerHolds = (page: PdfPageLike, id: string): boolean => {
  const store = id.startsWith('g_') ? page.commonObjs : page.objs
  if (!store.has(id)) return false
  const data = store.get(id)
  return data !== null && data !== undefined
}

const renderPdfPage = async (
  doc: PdfDocumentLike, n: number, shape: PageShape, longSide: number, newCanvas: (w: number, h: number) => PageCanvas,
  ops: Record<string, number>,
): Promise<GreyPlane> => {
  const target = shape.nativeLongSide === null ? longSide : Math.min(longSide, shape.nativeLongSide)
  const [width, height] = fit(shape.aspect, target)
  const page = await doc.getPage(n)
  let canvas: PageCanvas | null = null
  try {
    canvas = newCanvas(width, height)
    const base = page.getViewport({ scale: 1 })
    // Read just before the draw: the ids are those the draw uses, since cleanup clears the reader's store.
    const { fnArray, argsArray } = await page.getOperatorList()
    const { pictureIds } = drawingOf(fnArray, argsArray, ops)
    await page.render({
      canvasContext: canvas.context,
      canvas: canvas.canvas,
      viewport: page.getViewport({ scale: width / base.width }),
      background: 'rgb(255, 255, 255)',
    }).promise
    // A picture the reader could not decode is left out of the draw without a word, which would give a blank page.
    if (pictureIds.some((id) => !readerHolds(page, id))) throw new Error('a picture of this page could not be read')
    const picture = canvas.read()
    return greyFromRgba(picture.rgba, picture.width, picture.height)
  } finally {
    canvas?.release()
    page.cleanup()
  }
}

// ---- the files ----------------------------------------------------------------------------------------------------------
// Each file gets its own number, so its pages have ids no other file's pages share.
let fileCount = 0

const refused = (reason: ScanRefusal) => ({ ok: false as const, reason })

const openPhoto = (
  file: { name: string; bytes: Uint8Array }, kind: 'jpeg' | 'png', id: number, room: number, deps: ReadPagesDeps,
): OpenedScan => {
  const stored = kind === 'jpeg' ? jpegSize(file.bytes) : pngSize(file.bytes)
  if (stored === null) return refused('damaged')
  // A phone that stored its picture on its side marks it with the orientation: 5 to 8 swap width and height.
  const turned = kind === 'jpeg' && jpegOrientationOf(file.bytes) >= 5
  const [width, height] = turned ? [stored[1], stored[0]] : stored
  if (width === 0 || height === 0) return refused('damaged')
  if (room < 1) return refused('too_many_pages')

  const type = kind === 'jpeg' ? 'image/jpeg' : 'image/png'
  const decode = deps.decodePhoto ?? decodeInBrowser
  const longest = Math.max(width, height)
  let closed = false
  const page: ScanPage = {
    id: `scan${id}-1`,
    fileName: file.name,
    pageNumber: 1,
    pagesInFile: 1,
    kind: 'photo',
    aspect: width / height,
    nativeLongSide: longest,
    hasText: false,
    render: async (longSide: number): Promise<GreyPlane> => {
      if (closed) throw new Error('file closed')
      const [w, h] = fit(width / height, Math.min(longSide, longest))
      const picture = await decode(file.bytes.slice(), type, w, h)
      return greyFromRgba(picture.rgba, picture.width, picture.height)
    },
  }
  return { ok: true, pages: [page], close: () => { closed = true } }
}

const openPdf = async (
  file: { name: string; bytes: Uint8Array }, id: number, room: number, deps: ReadPagesDeps,
): Promise<OpenedScan> => {
  const lib = await loadPdfjs(deps.loadPdfjs)
  // A reader that is missing says nothing about the file, so it is not called the file's fault.
  if (!isPdfjs(lib)) return refused('no_reader')
  // pdfjs is given a copy, so nothing that reads the bytes can change the file.
  const task = lib.getDocument(openOptions(file.bytes.slice()))
  let doc: PdfDocumentLike
  try {
    doc = await task.promise
  } catch (error) {
    closeTask(task)
    return refused(reasonFor(error))
  }
  if (doc.numPages > room) {
    closeTask(task)
    return refused('too_many_pages')
  }
  if (doc.numPages < 1) {
    closeTask(task)
    return refused('damaged')
  }
  const shapes: PageShape[] = []
  try {
    for (let n = 1; n <= doc.numPages; n += 1) shapes.push(await shapeOf(doc, n, lib.OPS))
  } catch (error) {
    closeTask(task)
    return refused(reasonFor(error))
  }

  let closed = false
  const newCanvas = deps.newCanvas ?? defaultNewCanvas
  // One draw at a time in each file. The small pictures and the finished PDF may ask for a page at the same moment, and
  // the clean-up after one draw would take the pictures away from the other.
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = (draw: () => Promise<GreyPlane>): Promise<GreyPlane> => {
    const mine = last.then(draw)
    last = mine.catch(() => undefined)
    return mine
  }
  const pages: ScanPage[] = shapes.map((shape, index) => ({
    id: `scan${id}-${index + 1}`,
    fileName: file.name,
    pageNumber: index + 1,
    pagesInFile: shapes.length,
    kind: 'pdf',
    aspect: shape.aspect,
    nativeLongSide: shape.nativeLongSide,
    hasText: shape.hasText,
    render: async (longSide: number): Promise<GreyPlane> => {
      if (closed) throw new Error('file closed')
      return inTurn(() => {
        if (closed) throw new Error('file closed')
        return renderPdfPage(doc, index + 1, shape, longSide, newCanvas, lib.OPS)
      })
    },
  }))
  return {
    ok: true,
    pages,
    close: () => {
      if (closed) return
      closed = true
      closeTask(task)
    },
  }
}

export const openScanFile: OpenScanFile = async (file, room, deps = {}) => {
  try {
    const id = ++fileCount
    const kind = sniff(file.bytes)
    if (kind === 'pdf') return await openPdf(file, id, room, deps)
    if (kind === 'jpeg' || kind === 'png') return openPhoto(file, kind, id, room, deps)
    return refused(kind)
  } catch {
    // Whatever went wrong while reading, the file is a damaged one: a reason is given, never a throw.
    return refused('damaged')
  }
}
