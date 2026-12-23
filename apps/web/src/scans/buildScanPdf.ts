import { GREY_QUALITIES } from '@arzi/core/scans/contract'
import type { GreyPlane, PageEdits, PageFacts, ScanOptions, ScanPage } from '@arzi/core/scans/contract'
import { dpiOf, drawLongSide, packBits, placePicture } from '@arzi/core/scans/layout'
import type { PlacedPage } from '@arzi/core/scans/layout'
import { applyEdits, toBlackWhite } from '@arzi/core/scans/pixels'
import type { BuildScanDeps, BuildScanPdf } from './contractScans'
import { planeCanvas } from './planeCanvas'

/** One finished page, kept until the PDF is saved: its bits or its JPEG at each quality, and where it stands. */
type Pressed =
  | { kind: 'bits'; width: number; height: number; place: PlacedPage; bytes: Uint8Array; deflated: boolean; facts: PageFacts }
  | { kind: 'grey'; place: PlacedPage; jpegs: Uint8Array[]; facts: PageFacts }

const encodeJpegOnCanvas = async (plane: GreyPlane, quality: number): Promise<Uint8Array> => {
  const canvas = planeCanvas(plane)
  try {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob === null) throw new Error('no jpeg')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

// zlib, as a PDF's FlateDecode reads it. Null when the browser has no CompressionStream: pdf-lib then packs the bits itself.
const deflateOnStream = async (bytes: Uint8Array): Promise<Uint8Array> => {
  const zip = new CompressionStream('deflate')
  const writing = (async () => {
    const writer = zip.writable.getWriter()
    await writer.write(new Uint8Array(bytes))
    await writer.close()
  })()
  const out = new Uint8Array(await new Response(zip.readable).arrayBuffer())
  await writing
  return out
}
const deflateOf = async (bytes: Uint8Array, deps?: BuildScanDeps): Promise<Uint8Array | null> => {
  if (deps?.deflate !== undefined) return deps.deflate(bytes)
  if (typeof CompressionStream === 'undefined') return null
  return deflateOnStream(bytes)
}

/** One page: drawn once, cleaned up, and pressed. The picture is let go when this returns. */
const pressPage = async (page: ScanPage, edits: PageEdits, options: ScanOptions, deps?: BuildScanDeps): Promise<Pressed> => {
  const plane = applyEdits(await page.render(drawLongSide(page.aspect, edits, options.paper)), edits)
  const place = placePicture(plane.width / plane.height, options.paper)
  const facts: PageFacts = {
    dpi: page.nativeLongSide === null ? null : dpiOf(plane.width, place.width),
    hadText: page.hasText,
  }
  if (options.colour === 'grey') {
    // Without a limit only the best quality is made, so the picture is pressed once.
    const qualities = options.sizeLimitMb === null ? GREY_QUALITIES.slice(0, 1) : GREY_QUALITIES
    const jpegs: Uint8Array[] = []
    for (const quality of qualities) jpegs.push(await (deps?.encodeJpeg ?? encodeJpegOnCanvas)(plane, quality))
    return { kind: 'grey', place, jpegs, facts }
  }
  const raw = packBits(toBlackWhite(plane))
  const deflated = await deflateOf(raw, deps)
  return { kind: 'bits', width: plane.width, height: plane.height, place, bytes: deflated ?? raw, deflated: deflated !== null, facts }
}

/** The pressed pages as one PDF. `pick` is the JPEG quality to use for grey pages. */
const assemble = async (pages: readonly Pressed[], pick: number): Promise<Uint8Array> => {
  const { PDFDocument, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState } = await import('pdf-lib')
  // No title, author, producer or dates: nothing of the advocate's goes into the file.
  const doc = await PDFDocument.create({ updateMetadata: false })
  for (const page of pages) {
    const { place } = page
    const pdfPage = doc.addPage([place.paperWidth, place.paperHeight])
    if (page.kind === 'grey') {
      const image = await doc.embedJpg(page.jpegs[pick]!)
      pdfPage.drawImage(image, { x: place.x, y: place.y, width: place.width, height: place.height })
      continue
    }
    const dict = { Type: 'XObject', Subtype: 'Image', Width: page.width, Height: page.height, ColorSpace: 'DeviceGray', BitsPerComponent: 1 }
    const stream = page.deflated ? doc.context.stream(page.bytes, { ...dict, Filter: 'FlateDecode' }) : doc.context.flateStream(page.bytes, dict)
    const name = pdfPage.node.newXObject('Scan', doc.context.register(stream))
    pdfPage.pushOperators(
      pushGraphicsState(), concatTransformationMatrix(place.width, 0, 0, place.height, place.x, place.y), drawObject(name), popGraphicsState(),
    )
  }
  return doc.save()
}

export const buildScanPdf: BuildScanPdf = async (pages, options, progress, deps) => {
  const pressed: Pressed[] = []
  for (const [index, { page, edits }] of pages.entries()) {
    if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
    progress.onPage(index + 1)
    try {
      pressed.push(await pressPage(page, edits, options, deps))
    } catch {
      return { ok: false, reason: 'page_failed', page: index + 1 }
    }
    if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
  }
  if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }

  // Only grey pages with a limit try more than one quality, and each try builds and saves the whole file again.
  const tries = options.colour === 'grey' && options.sizeLimitMb !== null ? GREY_QUALITIES.length : 1
  const limit = options.sizeLimitMb === null ? null : options.sizeLimitMb * 1_000_000
  // Each step down is smaller, so the file kept is the smallest made when no step meets the limit.
  let bytes = await assemble(pressed, 0)
  for (let pick = 1; pick < tries && limit !== null && bytes.length > limit; pick += 1) {
    const next = await assemble(pressed, pick)
    if (next.length < bytes.length) bytes = next
  }
  return { ok: true, bytes, facts: { bytes: bytes.length, pages: pressed.map((p) => p.facts), options: { ...options } } }
}
