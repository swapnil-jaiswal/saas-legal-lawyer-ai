import { GREY_QUALITIES } from '@arzi/core/scans/contract'
import type { GreyPlane, PageEdits, PageFacts, ScanColour, ScanOptions, ScanPage } from '@arzi/core/scans/contract'
import { dpiOf, drawLongSide, packBits, placePicture } from '@arzi/core/scans/layout'
import type { PlacedPage } from '@arzi/core/scans/layout'
import { cropPlane, straightenPlane, toBlackWhite, turnPlane } from '@arzi/core/scans/pixels'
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

/** Lets go of a full-size plane at once: the page is never held twice while the next one is drawn. */
const release = (plane: GreyPlane): void => {
  plane.data = new Uint8Array(0)
}

/** The edits on one plane, releasing each copy as soon as the next is made. The source is used up. */
const editPlane = (source: GreyPlane, edits: PageEdits): GreyPlane => {
  let out = source
  if (edits.turn !== 0) {
    const next = turnPlane(out, edits.turn)
    release(out)
    out = next
  }
  if (edits.tilt !== 0) {
    const next = straightenPlane(out, edits.tilt)
    release(out)
    out = next
  }
  const { crop } = edits
  if (crop.top || crop.right || crop.bottom || crop.left) {
    const next = cropPlane(out, crop)
    release(out)
    out = next
  }
  return out
}

/**
 * One page: drawn once, cleaned up, and pressed in the colour the advocate chose for this page. The picture is let
 * go as soon as its JPEG or its bits are made.
 */
const pressPage = async (
  page: ScanPage, edits: PageEdits, options: ScanOptions, colour: ScanColour, quality: number, deps?: BuildScanDeps,
): Promise<Pressed> => {
  const source = await page.render(drawLongSide(page.aspect, edits, options.paper))
  const plane = editPlane(source, edits)
  const width = plane.width
  const height = plane.height
  const place = placePicture(width / height, options.paper)
  const facts: PageFacts = {
    dpi: page.nativeLongSide === null ? null : dpiOf(width, place.width),
    hadText: page.hasText,
    colour,
    ...(page.undrawnNote === true ? { undrawnNote: true } : {}),
    ...(page.undrawnField === true ? { undrawnField: true } : {}),
  }
  const encode = deps?.encodeJpeg ?? encodeJpegOnCanvas
  if (colour === 'grey') {
    let jpeg: Uint8Array
    try {
      jpeg = await encode(plane, quality)
    } finally {
      release(plane)
    }
    return { kind: 'grey', place, jpeg, facts }
  }
  const binary = toBlackWhite(plane)
  release(plane)
  let raw: Uint8Array
  try {
    raw = packBits(binary)
  } finally {
    release(binary)
  }
  const deflated = await deflateOf(raw, deps)
  return { kind: 'bits', width, height, place, bytes: deflated ?? raw, deflated: deflated !== null, facts }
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
  for (const [index, { page, edits, colour }] of pages.entries()) {
    if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
    progress.onPage(index + 1)
    try {
      pressed.push(await pressPage(page, edits, options, colour ?? options.colour, best, deps))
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
      for (const [index, { page, edits, colour }] of pages.entries()) {
        if (pressed[index]!.kind !== 'grey') continue
        if (progress.isCancelled()) return { ok: false, reason: 'cancelled' }
        progress.onPage(index + 1)
        try {
          pressed[index] = await pressPage(page, edits, options, colour ?? options.colour, quality, deps)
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
  return { ok: true, bytes, facts: { bytes: bytes.length, pages: pressed.map((p) => p.facts), options: { ...options } } }
}
