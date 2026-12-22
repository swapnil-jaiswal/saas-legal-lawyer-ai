// Piece S3B-4 (web join): the parts in filing order into one PDF (or one PDF per part) with pdf-lib. Pages are copied,
// so text stays text and nothing becomes a picture. Bookmarks, page numbers and the label on the first page of an
// annexure are added to the copy only: the advocate's own files are never changed.
// pdf-lib is imported inside joinPdfs, so the first page load carries none of it.
// Contract and decisions: @arzi/core/pdfJoinFormat (JoinInput, JoinOutput, decisions 2, 5, 6, 7, 8, 14).
//
// Every refusal is a plain Error with words about the filing only: never a page, a label or a name of the advocate's
// file. Nothing is written until the whole filing has been built in memory, so a refusal never leaves a half file.
import type { FilingSettings, JoinOutput, JoinPart, JoinPdfsFn, JoinWarning } from '@arzi/core/pdfJoinFormat'
import { FILING_LIMITS, MAIN_PART_KEY, PRINCIPAL_PAPER_PREFIX } from '@arzi/core/pdfJoinFormat'
import type { PDFDocument, PDFFont, PDFImage, PDFObject, PDFPage, PDFRef } from 'pdf-lib'
import { jpegOrientationOf, uprightPlacementOf } from './jpegOrientation'

type PdfLib = typeof import('pdf-lib')

const MAX_STEM_CHARS = 60
/** Words printed in the margin, in points. */
const MARGIN_PT = 30
const NUMBER_SIZE_PT = 10
const LABEL_SIZE_PT = 10
/** One line of margin text: how far the next line sits below the one above it. */
const LINE_LEADING_PT = 14
/** The baseline of a number in the bottom margin, in points from the foot of the page as it is seen. */
const BOTTOM_BASELINE_PT = 22
/** The smallest size at which margin text is still readable. Below it the text is left off the page and reported. */
const MIN_TEXT_PT = 4
/** Helvetica's descender, as a fraction of the font size: a `g` or a `y` reaches this far below the baseline. */
const DESCENDER_EM = 0.207
// The clear space kept between the annexure label and the page number when both are drawn on one page.
const MARK_GAP_PT = 2

const refuse = (why: string): never => {
  throw new Error(`joinPdfs: ${why}`)
}

/** Letters and digits of the draft's name, lower case, words joined by dashes, at most 60 characters. */
const stemOf = (title: string): string => {
  const words = title.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 0)
  const joined = words.join('-')
  const cut = joined.length > MAX_STEM_CHARS ? joined.slice(0, MAX_STEM_CHARS).replace(/-+$/, '') : joined
  return cut.length > 0 ? cut : 'filing'
}

/** The words as one line: control characters become spaces, runs of space become one. Nothing is reworded here. */
const oneLine = (text: string): string => {
  let flat = ''
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    flat += code < 0x20 || code === 0x7f ? ' ' : char
  }
  return flat.replace(/\s+/g, ' ').trim()
}

/**
 * A bookmark title as a PDF string. Plain English is written as a literal string, which every reader shows and a
 * person can read in the file itself. Anything else is written as UTF-16, which is the only way a Hindi label
 * survives: a literal string is one byte per character and would lose it.
 */
const titleObject = (pdfLib: PdfLib, title: string): PDFObject =>
  /^[\x20-\x7e]+$/.test(title) && !/[()\\]/.test(title)
    ? pdfLib.PDFString.of(title)
    : pdfLib.PDFHexString.fromText(title)

/** A turned page shows its width and height the other way round. */
const turnOf = (page: PDFPage): 0 | 90 | 180 | 270 => {
  const angle = ((page.getRotation().angle % 360) + 360) % 360
  if (angle === 90) return 90
  if (angle === 180) return 180
  if (angle === 270) return 270
  return 0
}

type PageBox = { x: number; y: number; width: number; height: number }

/** A box as two corners: x and y are the lower left corner and width and height are never negative. */
const cornersOf = (box: PageBox): PageBox => ({
  x: box.width >= 0 ? box.x : box.x + box.width,
  y: box.height >= 0 ? box.y : box.y + box.height,
  width: Math.abs(box.width),
  height: Math.abs(box.height),
})

/**
 * The part of the page a reader sees: its crop box where that lies on the media box, or the whole media box when
 * there is no crop box or the two do not meet at all. A crop box that reaches past the media box is clipped, because
 * a reader shows only what lies on the page and a label or a number must never be drawn in the hidden part.
 */
const visibleBox = (page: PDFPage): PageBox => {
  const media = cornersOf(page.getMediaBox())
  let crop: PageBox
  try {
    crop = cornersOf(page.getCropBox())
  } catch {
    return media
  }
  const left = Math.max(crop.x, media.x)
  const right = Math.min(crop.x + crop.width, media.x + media.width)
  const bottom = Math.max(crop.y, media.y)
  const top = Math.min(crop.y + crop.height, media.y + media.height)
  if (right <= left || top <= bottom) return media
  return { x: left, y: bottom, width: right - left, height: top - bottom }
}

/** The page as the reader sees it, after the page's own turn. */
const seenSize = (page: PDFPage): { width: number; height: number } => {
  const { width, height } = visibleBox(page)
  const turn = turnOf(page)
  return turn === 90 || turn === 270 ? { width: height, height: width } : { width, height }
}

/**
 * Draws one line so it reads upright on the page as the reader sees it. u is the left end of the line and v its
 * baseline, both measured from the foot and the left edge of the page as it is seen. On a turned page the line is
 * turned with the page, so the number and the label are never printed sideways. The seen page is the crop box
 * clipped to the media box, so the line is placed from that box's own corner and never outside the page.
 */
const drawLine = (pdfLib: PdfLib, page: PDFPage, font: PDFFont, text: string, size: number, u: number,
  v: number): void => {
  const { x: left, y: bottom, width, height } = visibleBox(page)
  const turn = turnOf(page)
  let x = left + u
  let y = bottom + v
  if (turn === 90) {
    x = left + width - v
    y = bottom + u
  } else if (turn === 180) {
    x = left + width - u
    y = bottom + height - v
  } else if (turn === 270) {
    x = left + v
    y = bottom + height - u
  }
  page.drawText(text, { x, y, size, font, rotate: pdfLib.degrees(turn) })
}

/** A standard font can only show what its own encoding holds. A label it cannot show is left off, never drawn broken. */
const canShow = (font: PDFFont, text: string): boolean => {
  try {
    font.encodeText(text)
    return true
  } catch {
    return false
  }
}

const isTopPlace = (settings: FilingSettings): boolean =>
  settings.numberPlace === 'top_centre' || settings.numberPlace === 'top_right'

/** One line of margin text placed in the page as it is seen: its left end, its baseline and its size. */
type TextSpot = { u: number; v: number; size: number }

/**
 * How much the margins and the text must shrink to fit the visible box: at most 1, and never so far that the text
 * falls below MIN_TEXT_PT. Null when even the smallest readable size will not fit, so the text is left off.
 */
const fitOf = (nominal: number, limits: readonly number[]): number | null => {
  const scale = Math.min(1, ...limits)
  if (!(scale > 0) || !Number.isFinite(scale)) return null
  return nominal * scale >= MIN_TEXT_PT ? scale : null
}

/** Where the annexure label sits in the page as it is seen, or null when it cannot fit readably. */
const labelPlace = (font: PDFFont, text: string, settings: FilingSettings,
  seen: { width: number; height: number }): TextSpot | null => {
  const textWidth = font.widthOfTextAtSize(text, LABEL_SIZE_PT)
  const topGap = isTopPlace(settings) && settings.pageNumbers ? MARGIN_PT + LINE_LEADING_PT : MARGIN_PT
  // Descenders reach below the baseline, so the height fit and the baseline leave room for the font's descent.
  const descent = DESCENDER_EM * LABEL_SIZE_PT
  const scale = fitOf(LABEL_SIZE_PT, [seen.width / (MARGIN_PT + textWidth), seen.height / (topGap + descent)])
  if (scale === null) return null
  const size = LABEL_SIZE_PT * scale
  const v = Math.max(seen.height - topGap * scale, DESCENDER_EM * size)
  return { u: MARGIN_PT * scale, v, size }
}

/** Where one number sits in the page as it is seen, or null when it cannot fit readably. */
const numberPlace = (font: PDFFont, text: string, settings: FilingSettings,
  seen: { width: number; height: number }): TextSpot | null => {
  const textWidth = font.widthOfTextAtSize(text, NUMBER_SIZE_PT)
  const top = isTopPlace(settings)
  const side = settings.numberPlace === 'bottom_left' ? 'left'
    : settings.numberPlace === 'bottom_right' || settings.numberPlace === 'top_right' ? 'right' : 'centre'
  const sideLimit = side === 'centre' ? seen.width / textWidth : seen.width / (MARGIN_PT + textWidth)
  // The font's descender is kept inside the box too: the baseline never sits closer to the foot than the descent.
  const descent = DESCENDER_EM * NUMBER_SIZE_PT
  const baseline = Math.max(BOTTOM_BASELINE_PT, descent)
  const heightLimit = top ? seen.height / (MARGIN_PT + descent) : seen.height / (baseline + NUMBER_SIZE_PT)
  const scale = fitOf(NUMBER_SIZE_PT, [sideLimit, heightLimit])
  if (scale === null) return null
  const size = NUMBER_SIZE_PT * scale
  let u: number
  if (side === 'left') u = MARGIN_PT * scale
  else if (side === 'right') u = seen.width - (MARGIN_PT + textWidth) * scale
  else u = (seen.width - textWidth * scale) / 2
  const v = top ? Math.max(seen.height - MARGIN_PT * scale, DESCENDER_EM * size)
    : Math.max(baseline * scale, DESCENDER_EM * size)
  return { u, v, size }
}

/** The box one line of margin text takes in the page as it is seen: a full em above the baseline and the descender below. */
type TextBox = { left: number; right: number; bottom: number; top: number }

const boxOf = (font: PDFFont, text: string, spot: TextSpot): TextBox => ({
  left: spot.u,
  right: spot.u + font.widthOfTextAtSize(text, spot.size),
  bottom: spot.v - DESCENDER_EM * spot.size,
  top: spot.v + spot.size,
})

/** Two lines of text that keep at least MARK_GAP_PT clear of each other, from any side. */
const clearOf = (a: TextBox, b: TextBox): boolean =>
  a.right + MARK_GAP_PT <= b.left || b.right + MARK_GAP_PT <= a.left
  || a.top + MARK_GAP_PT <= b.bottom || b.top + MARK_GAP_PT <= a.bottom

/**
 * One bookmark as pdf-lib writes it. The keys are PDF names and the title is a PDF string, so a reader shows the
 * part's own words and never a word made up here.
 */
type OutlineItem = {
  Title: PDFObject
  Parent: PDFRef
  Prev: PDFObject
  Next: PDFObject
  Dest: (PDFRef | string)[]
}

/** One bookmark per part, at the page the part begins on. A part with no words of its own gets none: no title is made up. */
const addBookmarks = (pdfLib: PdfLib, target: PDFDocument, marks: readonly { title: string; page: PDFPage }[]): void => {
  if (marks.length === 0) return
  const context = target.context
  const rootRef = context.nextRef()
  const itemRefs = marks.map(() => context.nextRef())
  marks.forEach((mark, index) => {
    const item: OutlineItem = {
      Title: titleObject(pdfLib, mark.title),
      Parent: rootRef,
      Prev: pdfLib.PDFNull,
      Next: pdfLib.PDFNull,
      Dest: [mark.page.ref, 'Fit'],
    }
    const before = itemRefs[index - 1]
    const after = itemRefs[index + 1]
    if (index > 0 && before !== undefined) item.Prev = before
    if (after !== undefined) item.Next = after
    context.assign(itemRefs[index]!, context.obj(item))
  })
  context.assign(rootRef, context.obj({
    Type: 'Outlines',
    Count: marks.length,
    First: itemRefs[0]!,
    Last: itemRefs[itemRefs.length - 1]!,
  }))
  target.catalog.set(pdfLib.PDFName.of('Outlines'), rootRef)
  target.catalog.set(pdfLib.PDFName.of('PageMode'), pdfLib.PDFName.of('UseOutlines'))
}

interface LoadedPart {
  part: JoinPart
  /** The PDF the part was read from, or null when the part is a picture. */
  source: PDFDocument | null
  shape: FileShape
}

/** The part as it is filed: where its first page sits in the joined file, counting from 1. */
interface FiledPart extends LoadedPart {
  firstPage: number
}

/** A picture is 96 dots to the inch and a page is 72 points to the inch. */
const PICTURE_PT_PER_PX = 72 / 96

type FileShape = 'pdf' | 'jpeg' | 'png' | 'other'

/** What the bytes are, by their own first bytes. The caller has already checked; this is the join's own guard. */
const shapeOf = (bytes: Uint8Array): FileShape => {
  const at = (index: number): number => bytes[index] ?? -1
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'jpeg'
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a
    && at(6) === 0x1a && at(7) === 0x0a) return 'png'
  // A PDF may open with a little padding or a byte order mark before '%PDF'.
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024))
  return head.includes('%PDF-') ? 'pdf' : 'other'
}

/** The pages of one part as they go into the target file: copied pages of a PDF, or one page for a picture. */
const placePart = async (pdfLib: PdfLib, target: PDFDocument, entry: FiledPart): Promise<PDFPage[]> => {
  if (entry.source !== null) {
    const copied = await target.copyPages(entry.source, entry.source.getPageIndices())
    return copied.map((page) => target.addPage(page))
  }
  const embed = entry.shape === 'jpeg' ? target.embedJpg : target.embedPng
  const image: PDFImage = await embed.call(target, new Uint8Array(entry.part.bytes))
  const width = image.width * PICTURE_PT_PER_PX
  const height = image.height * PICTURE_PT_PER_PX
  // A phone stores a sideways or mirrored photo in the bytes as taken and records how to show it in the JPEG's own
  // orientation mark. The page is made upright and the picture is drawn onto it with the mark's own matrix, so the
  // joined paper shows the photo as it was meant to look without turning the page or touching a pixel.
  const orientation = entry.shape === 'jpeg' ? jpegOrientationOf(entry.part.bytes) : 1
  const placement = uprightPlacementOf(orientation, width, height)
  const page = target.addPage([placement.width, placement.height])
  const [a, b, c, d, e, f] = placement.matrix
  // The picture is drawn in its own unit square and the matrix places it on the page, so one matrix carries the
  // whole placement of the photo and the page is never turned.
  page.pushOperators(pdfLib.pushGraphicsState(), pdfLib.concatTransformationMatrix(a, b, c, d, e, f))
  page.drawImage(image, { x: 0, y: 0, width: 1, height: 1 })
  page.pushOperators(pdfLib.popGraphicsState())
  return [page]
}

/**
 * The bookmark title of one part, in the words the part itself holds (decision 6): the document's own name for the
 * main part, and the annexure's label with its description. Nothing is invented here, and a part with neither gets
 * no bookmark rather than a made-up title.
 */
const bookmarkTitleOf = (part: JoinPart, mainTitle: string): string => {
  // The petition's file is named by the draft; a principal paper is named by its own title, the application's name.
  if (part.kind === 'main' && !part.key.startsWith(PRINCIPAL_PAPER_PREFIX)) return oneLine(mainTitle)
  const label = oneLine(part.label ?? '')
  const own = oneLine(part.title ?? '')
  if (label.length > 0 && own.length > 0) return `${label} ${own}`
  return label.length > 0 ? label : own
}

const applicationOfPart = (part: JoinPart): string => {
  const given = typeof part.application === 'string' ? part.application.trim() : ''
  return given !== '' ? given : MAIN_PART_KEY
}

const buildFile = async (pdfLib: PdfLib, filed: readonly FiledPart[], settings: FilingSettings,
  mainTitle: string): Promise<{ bytes: Uint8Array; warnings: readonly JoinWarning[] }> => {
  const target = await pdfLib.PDFDocument.create()
  const font = await target.embedFont(pdfLib.StandardFonts.Helvetica)
  const marks: { title: string; page: PDFPage }[] = []
  const leftOff = new Set<number>()

  for (const entry of filed) {
    const added = await placePart(pdfLib, target, entry)
    const first = added[0]
    if (first === undefined) throw refuse('a part has no page to file')
    const title = bookmarkTitleOf(entry.part, mainTitle)
    if (title.length > 0) marks.push({ title, page: first })

    added.forEach((page, index) => {
      const seen = seenSize(page)
      const printed = settings.numberStart + entry.firstPage - 1 + index
      const pageNo = entry.firstPage + index
      // Both spots are worked out before anything is drawn, so the label can give way to the number when the two
      // would meet in a small visible box. The number is kept, since it is what finds the page.
      let label: { text: string; spot: TextSpot } | null = null
      if (settings.labelAnnexures && entry.part.kind === 'annexure' && index === 0) {
        const text = oneLine(entry.part.label ?? '')
        if (text.length > 0) {
          const spot = canShow(font, text) ? labelPlace(font, text, settings, seen) : null
          if (spot === null) leftOff.add(pageNo)
          else label = { text, spot }
        }
      }
      const numberText = String(printed)
      const number = settings.pageNumbers ? { text: numberText, spot: numberPlace(font, numberText, settings, seen) } : null
      if (number !== null && number.spot === null) leftOff.add(pageNo)
      if (label !== null && number?.spot) {
        const numberBox = boxOf(font, number.text, number.spot)
        if (!clearOf(boxOf(font, label.text, label.spot), numberBox)) {
          leftOff.add(pageNo)
          label = null
        }
      }
      if (label !== null) drawLine(pdfLib, page, font, label.text, label.spot.size, label.spot.u, label.spot.v)
      if (number?.spot) drawLine(pdfLib, page, font, number.text, number.spot.size, number.spot.u, number.spot.v)
    })
  }

  if (settings.bookmarks) addBookmarks(pdfLib, target, marks)
  // Objects are kept outside object streams so a bookmark's own title stays readable in the file by any reader.
  const bytes = await target.save({ useObjectStreams: false })
  const warnings: readonly JoinWarning[] = leftOff.size > 0
    ? [{ id: 'marks_left_off', pages: [...leftOff].sort((a, b) => a - b) }]
    : []
  return { bytes, warnings }
}

const loadPart = async (pdfLib: PdfLib, part: JoinPart): Promise<LoadedPart> => {
  if (!(part.bytes instanceof Uint8Array)) refuse('a part carries no file')
  if (!Number.isInteger(part.pages) || part.pages < FILING_LIMITS.pages.min) refuse('a part has no page to file')
  const shape = shapeOf(part.bytes)
  if (shape === 'jpeg' || shape === 'png') {
    if (part.pages !== 1) refuse('a picture part is one page, not the pages the filing was planned with')
    return { part, source: null, shape }
  }
  if (shape !== 'pdf') refuse('a part is neither a PDF nor a picture')
  let source: PDFDocument
  try {
    // A copy of the caller's bytes: nothing this module does can reach the file the advocate still holds.
    source = await pdfLib.PDFDocument.load(new Uint8Array(part.bytes), { updateMetadata: false })
  } catch {
    return refuse('a part is not a readable PDF')
  }
  const pages = source.getPageCount()
  if (pages !== part.pages) refuse('a part does not hold the pages the filing was planned with')
  return { part, source, shape }
}

export const joinPdfs: JoinPdfsFn = async (input) => {
  const { parts, settings, mainTitle } = input
  if (parts.length === 0) return []
  if (parts.length > FILING_LIMITS.parts.max) {
    refuse(`a filing of ${parts.length} parts is over the limit of ${FILING_LIMITS.parts.max} parts`)
  }
  if (!Number.isInteger(settings.numberStart) || settings.numberStart < FILING_LIMITS.numberStart.min
    || settings.numberStart > FILING_LIMITS.numberStart.max) {
    refuse(`the first page number must be a whole number from ${FILING_LIMITS.numberStart.min} to ${FILING_LIMITS.numberStart.max}`)
  }
  const declaredPages = parts.reduce((total, part) => total + (Number.isInteger(part.pages) ? part.pages : 0), 0)
  if (declaredPages > FILING_LIMITS.pages.max) {
    refuse(`a filing of ${declaredPages} pages is over the limit of ${FILING_LIMITS.pages.max} pages`)
  }

  const pdfLib: PdfLib = await import('pdf-lib')
  const loaded: LoadedPart[] = []
  for (const part of parts) loaded.push(await loadPart(pdfLib, part))

  const firstPageOf: FiledPart[] = []
  let nextPage = 1
  for (const entry of loaded) {
    firstPageOf.push({ ...entry, firstPage: nextPage })
    nextPage += entry.part.pages
  }

  const stem = stemOf(mainTitle)
  if (settings.onePerApplication) {
    // The petition and each application filed with it are separate PDFs. The groups keep the order their first
    // part appears in, and every group is numbered from the chosen first number as a filing of its own.
    const groups = new Map<string, FiledPart[]>()
    for (const entry of firstPageOf) {
      const key = applicationOfPart(entry.part)
      const group = groups.get(key)
      if (group === undefined) groups.set(key, [entry])
      else group.push(entry)
    }
    const out: JoinOutput[] = []
    for (const group of groups.values()) {
      let localPage = 1
      const local = group.map((entry) => {
        const placed = { ...entry, firstPage: localPage }
        localPage += entry.part.pages
        return placed
      })
      const built = await buildFile(pdfLib, local, settings, mainTitle)
      out.push({
        fileName: `${stem}-${out.length + 1}.pdf`,
        bytes: built.bytes,
        ...(built.warnings.length > 0 ? { warnings: built.warnings } : {}),
      })
    }
    return out
  }
  // Every non-split filing is one joined PDF. The old both-off state (oneFile false, onePerApplication false)
  // is read as this same single joined filing, never as an unlabelled file-per-input third mode.
  const built = await buildFile(pdfLib, firstPageOf, settings, mainTitle)
  return [{
    fileName: `${stem}-filing.pdf`,
    bytes: built.bytes,
    ...(built.warnings.length > 0 ? { warnings: built.warnings } : {}),
  }]
}
