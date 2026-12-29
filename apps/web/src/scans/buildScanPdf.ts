import { GREY_QUALITIES } from '@arzi/core/scans/contract'
import type { GreyPlane, PageEdits, PageFacts, ScanOptions, ScanPage } from '@arzi/core/scans/contract'
import { dpiOf, drawLongSide, packBits, placePicture } from '@arzi/core/scans/layout'
import type { PlacedPage } from '@arzi/core/scans/layout'
import { applyEdits, countLostInk, toBlackWhite } from '@arzi/core/scans/pixels'
import type { BuildScanDeps, BuildScanPdf } from './contractScans'
import { planeCanvas } from './planeCanvas'

/** One finished page, kept until the PDF is saved: its bits or its JPEG, and where it stands. */
type Pressed =
  | { kind: 'bits'; width: number; height: number; place: PlacedPage; bytes: Uint8Array; deflated: boolean; facts: PageFacts }
  | { kind: 'grey'; place: PlacedPage; jpeg: Uint8Array; facts: PageFacts }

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

/**
 * One page: drawn once, cleaned up, and pressed. A page asked for in black and white stays grey unless its
 * black-and-white copy loses nothing; `force` makes the copy even when it loses something (the size limit did).
 * The picture is let go when this returns.
 */
const pressPage = async (page: ScanPage, edits: PageEdits, options: ScanOptions, quality: number, deps?: BuildScanDeps, force = false): Promise<Pressed> => {
  const drawn = await page.render(drawLongSide(page.aspect, edits, options.paper))
  const plane = applyEdits(drawn, edits)
  const place = placePicture(plane.width / plane.height, options.paper)
  const facts: PageFacts = {
    dpi: page.nativeLongSide === null ? null : dpiOf(plane.width, place.width),
    hadText: page.hasText,
    ...(page.undrawnNote === true ? { undrawnNote: true } : {}),
    ...(page.undrawnField === true ? { undrawnField: true } : {}),
  }
  if (options.colour === 'grey') {
    const jpeg = await (deps?.encodeJpeg ?? encodeJpegOnCanvas)(plane, quality)
    return { kind: 'grey', place, jpeg, facts }
  }
  // Straightening smooths grain away and adds white corners, so a tilted page is judged as it was before that.
  const judged = edits.tilt === 0 ? plane : applyEdits(drawn, { ...edits, tilt: 0 })
  const judgedBinary = toBlackWhite(judged)
  const lost = countLostInk(judged, judgedBinary)
  if (lost > 0 && !force) {
    facts.keptGrey = true
    const jpeg = await (deps?.encodeJpeg ?? encodeJpegOnCanvas)(plane, quality)
    return { kind: 'grey', place, jpeg, facts }
  }
  if (lost > 0) facts.lostInk = true
  const binary = edits.tilt === 0 ? judgedBinary : toBlackWhite(plane)
  const raw = packBits(binary)
  const deflated = await deflateOf(raw, deps)
  return { kind: 'bits', width: plane.width, height: plane.height, place, bytes: deflated ?? raw, deflated: deflated !== null, facts }
}

/** The pressed pages as one PDF. */
const assemble = async (pages: readonly Pressed[]): Promise<Uint8Array> => {
  const { PDFDocument, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState } = await import('pdf-lib')
  // No title, author, producer or dates: nothing of the advocate's goes into the file.
  const doc = await PDFDocument.create({ updateMetadata: false })
  for (const page of pages) {
    const { place } = page
    const pdfPage = doc.addPage([place.paperWidth, place.paperHeight])
    if (page.kind === 'grey') {
      const image = await doc.embedJpg(page.jpeg)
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
  const best = GREY_QUALITIES[0]!
  for (const [index, { page, edits }] of pages.entries()) {
    if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
    progress.onPage(index + 1)
    try {
      pressed.push(await pressPage(page, edits, options, best, deps))
    } catch {
      return { ok: false, reason: 'page_failed', page: index + 1 }
    }
    if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
  }
  if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }

  // Only grey pages with a limit try more than one quality (photos kept in grey among black and white ones too), and a lower quality is pressed only when the one above it,
  // made whole and saved, is over the limit. Each try draws a page again and its old JPEG is let go at once, so one
  // JPEG of each page is held, not three. The pages are pressed in the order of GREY_QUALITIES, so the file is the same.
  const limit = options.sizeLimitMb === null ? null : options.sizeLimitMb * 1_000_000
  let bytes = await assemble(pressed)
  if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
  if (limit !== null && pressed.some((one) => one.kind === 'grey')) {
    for (let pick = 1; pick < GREY_QUALITIES.length && bytes.length > limit; pick += 1) {
      const quality = GREY_QUALITIES[pick]!
      for (const [index, { page, edits }] of pages.entries()) {
        if (pressed[index]!.kind !== 'grey') continue
        if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
        progress.onPage(index + 1)
        try {
          pressed[index] = await pressPage(page, edits, options, quality, deps)
        } catch {
          return { ok: false, reason: 'page_failed', page: index + 1 }
        }
        if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
      }
      const assembled = await assemble(pressed)
      if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
      // Each step down is smaller, so the file kept is the smallest made when no step meets the limit.
      if (assembled.length < bytes.length) bytes = assembled
    }
  }
  // Where the limit still cannot be met, pages kept grey for black and white are forced into black and white, and
  // the report says what that may have lost, as before.
  if (limit !== null && options.colour === 'black_white' && bytes.length > limit && pressed.some((one) => one.kind === 'grey')) {
    for (const [index, { page, edits }] of pages.entries()) {
      if (pressed[index]!.kind !== 'grey') continue
      if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
      progress.onPage(index + 1)
      try {
        pressed[index] = await pressPage(page, edits, options, best, deps, true)
      } catch {
        return { ok: false, reason: 'page_failed', page: index + 1 }
      }
      if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
    }
    const forced = await assemble(pressed)
    if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
    if (forced.length < bytes.length) bytes = forced
  }
  return { ok: true, bytes, facts: { bytes: bytes.length, pages: pressed.map((p) => p.facts), options: { ...options } } }
}
