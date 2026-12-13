// Piece PG1-CORE-PAGES: reading, checking and laying page values over the court template. Pure: no I/O, no clock,
// no DOM. The template given is never changed: every result is laid over a copy, and every result passes
// parseCourtTemplate (a value that would not is dropped, and named in `dropped`). Contract and decisions, which are
// fixed: pageFormat.ts. Ranges come from PAGE_LIMITS, FONT_NAME_PATTERN and the two text-room minimums only.
import { FONT_NAME_PATTERN, MIN_TEXT_HEIGHT_MM, MIN_TEXT_WIDTH_MM, PAGE_LIMITS, PAGE_VALUE_KEYS, PAGE_VALUE_PATHS,
  PAGE_VALUES_SOURCE } from './pageFormat'
import type {
  ApplyPageValuesFn, BodyAlignment, CheckPageValuesFn, NumberLimit, PageProblem, PageProblemCode, PageValueKey,
  PageValues, PaperChoice, ParsePageValuesFn, ReadPageValues, StandardPageValuesFn,
} from './pageFormat'
import type { CourtTemplateV1, PageNumberPlace, ProvenanceEntry } from './courtFormat'
import type { PaperSize } from './types'
import { PAPER_OPTIONS } from './paper'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
// Two decimals: a millimetre sum is compared with a minimum, and 59.99999999999999 is not a shortfall.
const round2 = (n: number): number => Math.round(n * 100) / 100

const KNOWN_KEYS: ReadonlySet<string> = new Set(PAGE_VALUE_KEYS)
const MARGIN_KEYS = ['topMm', 'bottomMm', 'leftMm', 'rightMm', 'headerMm', 'footerMm'] as const
type MarginKey = (typeof MARGIN_KEYS)[number]
const isMarginKey = (key: PageValueKey): key is MarginKey => (MARGIN_KEYS as readonly string[]).includes(key)
const PAPER_SIZES: readonly PaperSize[] = PAPER_OPTIONS.map((option) => option.value)
const PAGE_NUMBER_PLACES: readonly PageNumberPlace[] = ['header_left', 'header_center', 'header_right', 'footer_left',
  'footer_center', 'footer_right']
const ALIGNMENTS: readonly BodyAlignment[] = ['justify', 'left']

// The safe range of every numbered value. 'paper' has two, its width and its height, and is read on its own.
const NUMBER_LIMITS: Readonly<Partial<Record<PageValueKey, NumberLimit>>> = {
  topMm: PAGE_LIMITS.topMm, bottomMm: PAGE_LIMITS.bottomMm, leftMm: PAGE_LIMITS.leftMm, rightMm: PAGE_LIMITS.rightMm,
  headerMm: PAGE_LIMITS.headerMm, footerMm: PAGE_LIMITS.footerMm, fontSizePt: PAGE_LIMITS.fontSizePt,
  lineSpacingMultiple: PAGE_LIMITS.lineSpacingMultiple, spaceAfterPt: PAGE_LIMITS.spaceAfterPt,
  firstLineIndentMm: PAGE_LIMITS.firstLineIndentMm,
}

const chosenByAdvocate = (): ProvenanceEntry => ({ origin: 'lawyer', source: PAGE_VALUES_SOURCE, checkedOn: null,
  confirmed: true, note: null })

// ---------------------------------------------------------------------------------------------------------------
// One value, read on its own. Shared by the tolerant read, the check and the lay-over, so all three agree.

type PaperRead = { paper: PaperChoice; problem?: undefined; limit?: undefined }
  | { paper?: undefined; problem: PageProblemCode; limit?: NumberLimit }
type OneRead = { keep: true; value: unknown } | { keep: false; problem: PageProblemCode; limit?: NumberLimit }

function readPaper(raw: unknown): PaperRead {
  if (!isObj(raw)) return { problem: 'unknown_choice' }
  if (raw.size === 'custom') {
    const width = raw.widthMm
    const height = raw.heightMm
    if (!isNum(width) || !isNum(height)) return { problem: 'not_a_number', limit: PAGE_LIMITS.paperWidthMm }
    if (width < PAGE_LIMITS.paperWidthMm.min || height < PAGE_LIMITS.paperHeightMm.min) {
      return { problem: 'too_small', limit: PAGE_LIMITS.paperWidthMm }
    }
    if (width > PAGE_LIMITS.paperWidthMm.max || height > PAGE_LIMITS.paperHeightMm.max) {
      return { problem: 'too_large', limit: PAGE_LIMITS.paperWidthMm }
    }
    return { paper: { size: 'custom', widthMm: width, heightMm: height } }
  }
  if (typeof raw.size === 'string' && (PAPER_SIZES as readonly string[]).includes(raw.size)) {
    return { paper: { size: raw.size as PaperSize } }
  }
  return { problem: 'unknown_choice' }
}

function readOne(key: PageValueKey, raw: unknown): OneRead {
  const limit = NUMBER_LIMITS[key]
  if (limit !== undefined) {
    if (!isNum(raw)) return { keep: false, problem: 'not_a_number', limit }
    if (raw < limit.min) return { keep: false, problem: 'too_small', limit }
    if (raw > limit.max) return { keep: false, problem: 'too_large', limit }
    return { keep: true, value: raw }
  }
  switch (key) {
    case 'paper': {
      const read = readPaper(raw)
      if (read.paper !== undefined) return { keep: true, value: read.paper }
      return { keep: false, problem: read.problem, limit: read.limit }
    }
    case 'fontFamily': {
      if (typeof raw !== 'string') return { keep: false, problem: 'font_name' }
      const name = raw.trim()
      return FONT_NAME_PATTERN.test(name) ? { keep: true, value: name } : { keep: false, problem: 'font_name' }
    }
    case 'alignment':
      return typeof raw === 'string' && (ALIGNMENTS as readonly string[]).includes(raw)
        ? { keep: true, value: raw } : { keep: false, problem: 'unknown_choice' }
    case 'pageNumbers':
      return typeof raw === 'boolean' ? { keep: true, value: raw } : { keep: false, problem: 'unknown_choice' }
    case 'pageNumberPlace':
      return typeof raw === 'string' && (PAGE_NUMBER_PLACES as readonly string[]).includes(raw)
        ? { keep: true, value: raw } : { keep: false, problem: 'unknown_choice' }
    default:
      return { keep: false, problem: 'unknown_choice' }
  }
}

/** One problem, with the catalogue key its words live under and the parameters those words take. */
function pageProblem(key: PageValueKey, code: PageProblemCode, limit?: NumberLimit): PageProblem {
  const params: Record<string, string | number> = limit === undefined
    ? {} : { min: limit.min, max: limit.max, unit: limit.unit }
  return { key, code, messageKey: `pages_check.${code}`, params }
}

function roomProblem(key: PageValueKey, code: 'text_too_narrow' | 'text_too_short', room: number, need: number): PageProblem {
  return { key, code, messageKey: `pages_check.${code}`, params: { room, need } }
}

const same = (raw: Record<string, unknown>, key: PageValueKey): boolean => Object.hasOwn(raw, key)

// ---------------------------------------------------------------------------------------------------------------
// Tolerant read. Never throws; a bad or unknown value is dropped on its own and named, the rest is kept.

export const parsePageValues: ParsePageValuesFn = (raw: unknown): ReadPageValues => {
  if (!isObj(raw)) return { values: {}, dropped: [] }
  const values: Record<string, unknown> = {}
  const dropped: string[] = []
  for (const key of Object.keys(raw)) {
    if (!KNOWN_KEYS.has(key)) { dropped.push(key); continue }
    const one = readOne(key as PageValueKey, raw[key])
    if (one.keep) values[key] = one.value
    else dropped.push(key)
  }
  // Every key written here was read by readOne, so each value has the type its key names.
  return { values: values as PageValues, dropped }
}

// ---------------------------------------------------------------------------------------------------------------
// The text room of a page: after the margins, the page must keep MIN_TEXT_WIDTH_MM across and
// MIN_TEXT_HEIGHT_MM down. Only usable values count; a value the check refuses is reported once, not twice.

interface PageRoom { across: number; down: number; option: { widthMm: number; heightMm: number } | null }

function pageRoom(values: PageValues, template: CourtTemplateV1, paperSize: PaperSize): PageRoom {
  const raw = values as unknown as Record<string, unknown>
  const margin = (key: MarginKey): number => {
    if (!same(raw, key)) return template.margins[key]
    const one = readOne(key, raw[key])
    return one.keep && isNum(one.value) ? one.value : template.margins[key]
  }
  const read = same(raw, 'paper') ? readOne('paper', raw.paper) : undefined
  const choice = read !== undefined && read.keep ? (read.value as PaperChoice) : undefined
  const size: PaperSize = choice !== undefined && choice.size !== 'custom' ? choice.size : paperSize
  const option = template.paper.options.find((o) => o.size === size)
  if (option === undefined) return { across: 0, down: 0, option: null }
  const widthMm = choice !== undefined && choice.size === 'custom' ? choice.widthMm : option.widthMm
  const heightMm = choice !== undefined && choice.size === 'custom' ? choice.heightMm : option.heightMm
  return { across: round2(widthMm - margin('leftMm') - margin('rightMm')),
    down: round2(heightMm - margin('topMm') - margin('bottomMm')), option: { widthMm, heightMm } }
}

/** The value the short direction belongs to: the advocate's own margin first, the paper when no margin of his is used. */
function roomKey(raw: Record<string, unknown>, margins: readonly [PageValueKey, PageValueKey]): PageValueKey {
  for (const key of margins) {
    if (!same(raw, key)) continue
    // A margin the check itself refused did not shape the room, so the paper is named instead.
    if (readOne(key, raw[key]).keep) return key
  }
  return 'paper'
}

// ---------------------------------------------------------------------------------------------------------------
// The check the form runs before anything is saved: every value on its own, then the text room. In
// PAGE_VALUE_KEYS order, each with the catalogue key of its words.

export const checkPageValues: CheckPageValuesFn = (values, template, paperSize): PageProblem[] => {
  const raw = values as unknown as Record<string, unknown>
  const problems: PageProblem[] = []
  for (const key of PAGE_VALUE_KEYS) {
    if (!same(raw, key)) continue
    const one = readOne(key, raw[key])
    if (!one.keep) problems.push(pageProblem(key, one.problem, one.limit))
  }
  const room = pageRoom(values, template, paperSize)
  if (room.option !== null) {
    if (room.across < MIN_TEXT_WIDTH_MM) {
      problems.push(roomProblem(roomKey(raw, ['leftMm', 'rightMm']), 'text_too_narrow', room.across, MIN_TEXT_WIDTH_MM))
    }
    if (room.down < MIN_TEXT_HEIGHT_MM) {
      problems.push(roomProblem(roomKey(raw, ['topMm', 'bottomMm']), 'text_too_short', room.down, MIN_TEXT_HEIGHT_MM))
    }
  }
  const order = (key: PageValueKey): number => PAGE_VALUE_KEYS.indexOf(key)
  // A stable sort: problems of the same value keep the order they were found in.
  return problems.sort((a, b) => order(a.key) - order(b.key))
}

// ---------------------------------------------------------------------------------------------------------------
// Laying values over the template: template, then values, on a copy. Order of dropping: the advocate's two
// margins of the short direction, then his paper.

export const applyPageValues: ApplyPageValuesFn = (template, values, paperSize) => {
  const copy = structuredClone(template)
  const dropped: PageValueKey[] = []
  const raw = values as unknown as Record<string, unknown>
  const kept = new Map<PageValueKey, unknown>()
  for (const key of PAGE_VALUE_KEYS) {
    if (!same(raw, key)) continue
    const one = readOne(key, raw[key])
    if (one.keep) kept.set(key, one.value)
    else dropped.push(key)
  }

  // The paper. A named size wins over the size the file is set on; a custom one takes the place of that size's
  // dimensions, so the template keeps offering exactly PAPER_OPTIONS.
  let targetSize: PaperSize = paperSize
  let customIndex: number | null = null
  let paperLaid = false
  const choice = kept.get('paper') as PaperChoice | undefined
  if (choice !== undefined) {
    if (choice.size === 'custom') {
      const index = copy.paper.options.findIndex((option) => option.size === paperSize)
      const option = index < 0 ? undefined : copy.paper.options[index]
      if (option === undefined) {
        dropped.push('paper')
      } else {
        option.widthMm = choice.widthMm
        option.heightMm = choice.heightMm
        customIndex = index
        paperLaid = true
      }
    } else {
      targetSize = choice.size
      copy.paper.defaultSize = targetSize
      paperLaid = true
    }
  }

  // The margins, in a working record so one direction can be put back without touching the others.
  const margins: Record<MarginKey, number> = { topMm: copy.margins.topMm, bottomMm: copy.margins.bottomMm,
    leftMm: copy.margins.leftMm, rightMm: copy.margins.rightMm, headerMm: copy.margins.headerMm,
    footerMm: copy.margins.footerMm }
  const marginLaid = new Set<MarginKey>()
  for (const key of MARGIN_KEYS) {
    const value = kept.get(key)
    if (isNum(value)) { margins[key] = value; marginLaid.add(key) }
  }

  // Everything else, on its exact path.
  const otherLaid = new Set<PageValueKey>()
  for (const key of PAGE_VALUE_KEYS) {
    if (key === 'paper' || isMarginKey(key) || !kept.has(key)) continue
    const value = kept.get(key)
    switch (key) {
      case 'fontFamily': if (typeof value === 'string') { copy.body.fontFamily = value; otherLaid.add(key) } break
      case 'fontSizePt': if (isNum(value)) { copy.body.fontSizePt = value; otherLaid.add(key) } break
      case 'lineSpacingMultiple':
        if (isNum(value)) { copy.body.lineSpacingMultiple = value; otherLaid.add(key) } break
      case 'spaceAfterPt': if (isNum(value)) { copy.body.spaceAfterPt = value; otherLaid.add(key) } break
      case 'firstLineIndentMm':
        if (isNum(value)) { copy.body.firstLineIndentMm = value; otherLaid.add(key) } break
      case 'alignment':
        if (value === 'justify' || value === 'left') { copy.body.alignment = value; otherLaid.add(key) } break
      case 'pageNumbers': if (typeof value === 'boolean') { copy.pageNumbers.show = value; otherLaid.add(key) } break
      case 'pageNumberPlace':
        if (typeof value === 'string' && (PAGE_NUMBER_PLACES as readonly string[]).includes(value)) {
          copy.pageNumbers.place = value as PageNumberPlace
          otherLaid.add(key)
        }
        break
      default: break
    }
  }

  const paperDims = (): { widthMm: number; heightMm: number } | null => {
    const option = copy.paper.options.find((o) => o.size === targetSize)
    return option === undefined ? null : { widthMm: option.widthMm, heightMm: option.heightMm }
  }
  const roomAcross = (): number => {
    const dims = paperDims()
    return dims === null ? MIN_TEXT_WIDTH_MM : round2(dims.widthMm - margins.leftMm - margins.rightMm)
  }
  const roomDown = (): number => {
    const dims = paperDims()
    return dims === null ? MIN_TEXT_HEIGHT_MM : round2(dims.heightMm - margins.topMm - margins.bottomMm)
  }
  const putBack = (...keys: readonly MarginKey[]): void => {
    for (const key of keys) {
      if (!marginLaid.has(key)) continue
      margins[key] = template.margins[key]
      marginLaid.delete(key)
      dropped.push(key)
    }
  }
  const dropPaper = (): void => {
    if (!paperLaid) return
    copy.paper = structuredClone(template.paper)
    targetSize = paperSize
    customIndex = null
    paperLaid = false
    dropped.push('paper')
  }

  // The text room, both ways. The margins of a direction that leave too little are put back first; if the room is
  // still short, the advocate's paper goes back to the standard one. A paper fallback changes the width and the height
  // at once, so both are checked again after it, and the page this returns always passes checkPageValues: the width
  // that fitted on a wide custom paper is never left unread on the narrower standard one.
  for (let round = 0; round < 3; round += 1) {
    const narrow = roomAcross() < MIN_TEXT_WIDTH_MM
    const short = roomDown() < MIN_TEXT_HEIGHT_MM
    if (!narrow && !short) break
    if (narrow) putBack('leftMm', 'rightMm')
    if (short) putBack('topMm', 'bottomMm')
    if (roomAcross() >= MIN_TEXT_WIDTH_MM && roomDown() >= MIN_TEXT_HEIGHT_MM) break
    // Nothing more can be put back on the standard paper itself, so the loop ends there.
    if (!paperLaid) break
    dropPaper()
  }

  copy.margins = { topMm: margins.topMm, bottomMm: margins.bottomMm, leftMm: margins.leftMm,
    rightMm: margins.rightMm, headerMm: margins.headerMm, footerMm: margins.footerMm }

  // Provenance on the exact path of every value that was set, so the "not confirmed" notes go on naming only the
  // shipped values still in use. Identity (id, name, revision) is left as it is.
  const provenance: Record<string, ProvenanceEntry> = { ...copy.provenance }
  for (const key of PAGE_VALUE_KEYS) {
    if (key === 'paper') continue
    if (!marginLaid.has(key as MarginKey) && !otherLaid.has(key)) continue
    provenance[PAGE_VALUE_PATHS[key]] = chosenByAdvocate()
  }
  if (paperLaid) {
    if (customIndex === null) provenance['paper.defaultSize'] = chosenByAdvocate()
    else {
      provenance[`paper.options.${customIndex}.widthMm`] = chosenByAdvocate()
      provenance[`paper.options.${customIndex}.heightMm`] = chosenByAdvocate()
    }
  }
  copy.provenance = provenance

  return { template: copy, paperSize: targetSize, dropped }
}

// ---------------------------------------------------------------------------------------------------------------
// The template's own values, every key present: what the form shows as the standard.

export const standardPageValues: StandardPageValuesFn = (template, paperSize) => ({
  paper: { size: paperSize },
  topMm: template.margins.topMm,
  bottomMm: template.margins.bottomMm,
  leftMm: template.margins.leftMm,
  rightMm: template.margins.rightMm,
  headerMm: template.margins.headerMm,
  footerMm: template.margins.footerMm,
  fontFamily: template.body.fontFamily,
  fontSizePt: template.body.fontSizePt,
  lineSpacingMultiple: template.body.lineSpacingMultiple,
  spaceAfterPt: template.body.spaceAfterPt,
  firstLineIndentMm: template.body.firstLineIndentMm,
  alignment: template.body.alignment,
  pageNumbers: template.pageNumbers.show,
  pageNumberPlace: template.pageNumbers.place,
})
