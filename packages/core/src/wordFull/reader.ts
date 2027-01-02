// The one reader of the full final Word check: every part of the package, piece by piece, every character counted.
// See types.ts for the contract. Namespaces are matched by address, never by prefix; prefixes are only used to
// show a name in a could-not entry.
import type {
  CouldNot, FieldInfo, PackageParts, PartCount, PartKey, Piece, PieceKind, PieceMark, ReadPart, ReadWordParts,
  WordRead,
} from './types'
import { LAYOUT_ELEMENTS } from './types'
import type { XmlElement, XmlText } from './xmlScan'
import { isElement, parseXmlPart } from './xmlScan'
import { rawTextCount } from './rawCount'

// ---------------------------------------------------------------------------------------------------------------
// Namespace families.

type Family = 'w' | 'm' | 'a' | 'wp' | 'wps' | 'wp14' | 'w14' | 'mc' | 'v'

const WML_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const WML_STRICT_NS = 'http://purl.oclc.org/ooxml/wordprocessingml/main'
const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006'
const V_NS = 'urn:schemas-microsoft-com:vml'

// Each family keeps one short prefix for the layout and text lists and for could-not names, whatever prefix the
// part itself bound the address to.
const familyOf = (ns: string): Family | null => {
  if (ns === WML_NS || ns === WML_STRICT_NS) return 'w'
  if (ns === MC_NS) return 'mc'
  if (ns === V_NS) return 'v'
  if (ns.endsWith('/2006/math') || ns.endsWith('/ooxml/officeDocument/math')) return 'm'
  if (ns.endsWith('/drawingml/2006/main') || ns.endsWith('/ooxml/drawingml/main')) return 'a'
  if (ns.endsWith('/2010/wordprocessingDrawing')) return 'wp14'
  if (ns.endsWith('/2006/wordprocessingDrawing') || ns.endsWith('/ooxml/drawingml/wordprocessingDrawing')) return 'wp'
  if (ns.endsWith('/wordprocessingShape')) return 'wps'
  if (ns.endsWith('/2010/wordml')) return 'w14'
  return null
}

// An unknown namespace keeps the prefix the part itself wrote; a known one uses its family's prefix.
const canonName = (el: XmlElement): string => {
  const family = familyOf(el.ns)
  const prefix = family ?? el.prefix
  return prefix === '' ? el.local : `${prefix}:${el.local}`
}

const wAttr = (el: XmlElement, local: string): string | undefined => {
  for (const attr of el.attrs) if (attr.local === local && familyOf(attr.ns) === 'w') return attr.value
  return undefined
}

const plainAttr = (el: XmlElement, local: string): string | undefined => {
  for (const attr of el.attrs) if (attr.local === local && attr.ns === '') return attr.value
  return undefined
}

const directChild = (el: XmlElement, canon: string): XmlElement | undefined =>
  el.children.find((child): child is XmlElement => isElement(child) && canonName(child) === canon)

// An r:id: an attribute named id whose prefix is bound to a relationships address.
const relationshipId = (el: XmlElement): string | undefined => {
  for (const attr of el.attrs) {
    if (attr.local === 'id' && attr.ns.endsWith('/relationships')) return attr.value
  }
  return undefined
}

// ---------------------------------------------------------------------------------------------------------------
// Paths and relationships.

const normalizePath = (path: string): string => {
  const out: string[] = []
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') { out.pop(); continue }
    out.push(part)
  }
  return out.join('/')
}

const dirOf = (path: string): string => {
  const at = path.lastIndexOf('/')
  return at < 0 ? '' : path.slice(0, at)
}

const baseOf = (path: string): string => {
  const at = path.lastIndexOf('/')
  return at < 0 ? path : path.slice(at + 1)
}

const decodeTarget = (target: string): string => {
  try {
    return decodeURIComponent(target)
  } catch {
    return target
  }
}

const resolveTarget = (mainDir: string, target: string): string => {
  const decoded = decodeTarget(target.replace(/\\/g, '/'))
  if (decoded.startsWith('/')) return normalizePath(decoded)
  return normalizePath(mainDir === '' ? decoded : `${mainDir}/${decoded}`)
}

const relsPathOf = (mainPath: string): string => {
  const dir = dirOf(mainPath)
  const name = baseOf(mainPath)
  return dir === '' ? `_rels/${name}.rels` : `${dir}/_rels/${name}.rels`
}

interface Relationship {
  readonly kind: string
  readonly target: string
}

const readRelationships = (parts: PackageParts, relsPath: string, mainDir: string): Map<string, Relationship> => {
  const out = new Map<string, Relationship>()
  const bytes = parts.get(relsPath)
  if (bytes === undefined || bytes === null) return out
  const root = parseXmlPart(bytes)
  if (root === null) return out
  for (const child of root.children) {
    if (!isElement(child) || child.local !== 'Relationship') continue
    const id = plainAttr(child, 'Id')
    const type = plainAttr(child, 'Type')
    const target = plainAttr(child, 'Target')
    if (id === undefined || type === undefined || target === undefined) continue
    const slash = type.lastIndexOf('/')
    const kind = slash < 0 ? type : type.slice(slash + 1)
    out.set(id, { kind, target: resolveTarget(mainDir, target) })
  }
  return out
}

// The main document: the content-types override for the main document part, else word/document.xml.
const findMainOverride = (el: XmlElement): string | undefined => {
  if (el.local === 'Override') {
    const type = plainAttr(el, 'ContentType')
    const partName = plainAttr(el, 'PartName')
    if (type !== undefined && partName !== undefined && type.endsWith('wordprocessingml.document.main+xml')) {
      return normalizePath(partName)
    }
  }
  for (const child of el.children) {
    if (!isElement(child)) continue
    const found = findMainOverride(child)
    if (found !== undefined) return found
  }
  return undefined
}

const mainDocumentPath = (parts: PackageParts): string => {
  const bytes = parts.get('[Content_Types].xml')
  if (bytes !== undefined && bytes !== null) {
    const root = parseXmlPart(bytes)
    if (root !== null) {
      const found = findMainOverride(root)
      if (found !== undefined) return found
    }
  }
  return 'word/document.xml'
}

// ---------------------------------------------------------------------------------------------------------------
// Which package paths are not text of the paper, by the fixed list of the contract.

const BINARY_EXTENSIONS: ReadonlySet<string> = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'emf', 'wmf', 'tif', 'tiff', 'svg', 'bin'])

const PICTURE_EXTENSIONS: ReadonlySet<string> = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'emf', 'wmf', 'tif', 'tiff', 'svg'])

const NOT_TEXT_EXACT: ReadonlySet<string> = new Set([
  '[Content_Types].xml', 'word/styles.xml', 'word/stylesWithEffects.xml', 'word/settings.xml',
  'word/webSettings.xml', 'word/fontTable.xml', 'word/numbering.xml', 'word/commentsExtended.xml',
  'word/commentsIds.xml', 'word/commentsExtensible.xml', 'word/people.xml', 'word/vbaData.xml',
])

const extensionOf = (path: string): string => {
  const name = baseOf(path)
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

const isKnownNotText = (path: string): boolean => {
  if (NOT_TEXT_EXACT.has(path)) return true
  if (path.endsWith('.rels')) return true
  if (path.startsWith('docProps/')) return true
  if (path.startsWith('word/theme/')) return true
  if (path.startsWith('word/media/')) return true
  if (path.startsWith('customXml/_rels/')) return true
  if (/^customXml\/itemProps[^/]*\.xml$/.test(path)) return true
  return BINARY_EXTENSIONS.has(extensionOf(path))
}

// ---------------------------------------------------------------------------------------------------------------
// Styles: only the numbering a paragraph style carries, following w:basedOn.

interface StyleEntry { readonly numId?: string; readonly basedOn?: string; readonly ilvl?: string }
type StyleTable = ReadonlyMap<string, StyleEntry>

const readStyles = (parts: PackageParts): StyleTable => {
  const styles = new Map<string, StyleEntry>()
  const bytes = parts.get('word/styles.xml')
  if (bytes === undefined || bytes === null) return styles
  const root = parseXmlPart(bytes)
  if (root === null) return styles
  for (const child of root.children) {
    if (!isElement(child) || canonName(child) !== 'w:style') continue
    const id = wAttr(child, 'styleId')
    if (id === undefined) continue
    let numId: string | undefined
    let ilvl: string | undefined
    const pPr = directChild(child, 'w:pPr')
    if (pPr !== undefined) {
      const numPr = directChild(pPr, 'w:numPr')
      if (numPr !== undefined) {
        const numIdEl = directChild(numPr, 'w:numId')
        if (numIdEl !== undefined) numId = wAttr(numIdEl, 'val')
        const ilvlEl = directChild(numPr, 'w:ilvl')
        if (ilvlEl !== undefined) ilvl = wAttr(ilvlEl, 'val')
      }
    }
    const based = directChild(child, 'w:basedOn')
    const basedOn = based === undefined ? undefined : wAttr(based, 'val')
    styles.set(id, basedOn === undefined ? { numId, ilvl } : { numId, basedOn, ilvl })
  }
  return styles
}

// ---------------------------------------------------------------------------------------------------------------
// Automatic numbering: w:numId to the abstract definition, w:lvlOverride, w:numStyleLink, and the form of a number.

interface NumLevel { readonly start: number; readonly format: string; readonly text: string }
interface NumDef { readonly abstractNumId?: string; readonly overrides: ReadonlyMap<number, { readonly start?: number; readonly lvl?: NumLevel }> }
interface AbstractDef { readonly levels: ReadonlyMap<number, NumLevel>; readonly numStyleLink?: string }

interface NumberingTable {
  readonly resolve: (numId: string, ilvl: number) => NumLevel | undefined
}

const readLevel = (lvl: XmlElement): NumLevel => {
  let start = 1
  let format = 'decimal'
  let text = ''
  const startEl = directChild(lvl, 'w:start')
  if (startEl !== undefined) {
    const raw = Number.parseInt(wAttr(startEl, 'val') ?? '', 10)
    if (!Number.isNaN(raw)) start = raw
  }
  const fmtEl = directChild(lvl, 'w:numFmt')
  if (fmtEl !== undefined) format = wAttr(fmtEl, 'val') ?? 'decimal'
  const textEl = directChild(lvl, 'w:lvlText')
  if (textEl !== undefined) text = wAttr(textEl, 'val') ?? ''
  return { start, format, text }
}

const readNumbering = (parts: PackageParts, path: string, styles: StyleTable): NumberingTable | undefined => {
  const bytes = parts.get(path)
  if (bytes === undefined || bytes === null) return undefined
  const root = parseXmlPart(bytes)
  if (root === null) return undefined
  const abstracts = new Map<string, AbstractDef>()
  const nums = new Map<string, NumDef>()
  for (const child of root.children) {
    if (!isElement(child)) continue
    const name = canonName(child)
    if (name === 'w:abstractNum') {
      const id = wAttr(child, 'abstractNumId')
      if (id === undefined) continue
      const levels = new Map<number, NumLevel>()
      let numStyleLink: string | undefined
      for (const sub of child.children) {
        if (!isElement(sub)) continue
        const subName = canonName(sub)
        if (subName === 'w:lvl') {
          const ilvl = Number.parseInt(wAttr(sub, 'ilvl') ?? '0', 10)
          levels.set(Number.isNaN(ilvl) ? 0 : ilvl, readLevel(sub))
        } else if (subName === 'w:numStyleLink' && numStyleLink === undefined) {
          numStyleLink = wAttr(sub, 'val')
        }
      }
      abstracts.set(id, numStyleLink === undefined ? { levels } : { levels, numStyleLink })
    } else if (name === 'w:num') {
      const id = wAttr(child, 'numId')
      if (id === undefined) continue
      const absEl = directChild(child, 'w:abstractNumId')
      const abstractNumId = absEl === undefined ? undefined : wAttr(absEl, 'val')
      const overrides = new Map<number, { start?: number; lvl?: NumLevel }>()
      for (const sub of child.children) {
        if (!isElement(sub) || canonName(sub) !== 'w:lvlOverride') continue
        const ilvl = Number.parseInt(wAttr(sub, 'ilvl') ?? '0', 10)
        const at = Number.isNaN(ilvl) ? 0 : ilvl
        const entry: { start?: number; lvl?: NumLevel } = {}
        for (const inner of sub.children) {
          if (!isElement(inner)) continue
          const innerName = canonName(inner)
          if (innerName === 'w:startOverride') {
            const value = Number.parseInt(wAttr(inner, 'val') ?? '', 10)
            if (!Number.isNaN(value)) entry.start = value
          } else if (innerName === 'w:lvl') {
            entry.lvl = readLevel(inner)
          }
        }
        overrides.set(at, entry)
      }
      nums.set(id, { abstractNumId, overrides })
    }
  }
  const resolve = (numId: string, ilvl: number): NumLevel | undefined => {
    const num = nums.get(numId)
    if (num === undefined) return undefined
    let abstractId = num.abstractNumId
    let abstract = abstractId === undefined ? undefined : abstracts.get(abstractId)
    const seenLinks = new Set<string>()
    while (abstract !== undefined && abstract.numStyleLink !== undefined && !seenLinks.has(abstract.numStyleLink)) {
      seenLinks.add(abstract.numStyleLink)
      const style = styles.get(abstract.numStyleLink)
      const nextNum = style?.numId === undefined ? undefined : nums.get(style.numId)
      if (nextNum === undefined) break
      abstractId = nextNum.abstractNumId
      abstract = abstractId === undefined ? undefined : abstracts.get(abstractId)
    }
    const override = num.overrides.get(ilvl)
    const base = override?.lvl ?? (abstract === undefined ? undefined : abstract.levels.get(ilvl))
    if (base === undefined) return undefined
    return { start: override?.start ?? base.start, format: base.format, text: base.text }
  }
  return { resolve }
}

const ROMAN: readonly (readonly [number, string])[] = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
]

const romanOf = (n: number): string => {
  let out = ''
  let left = Math.max(0, Math.trunc(n))
  for (const [value, letter] of ROMAN) {
    while (left >= value) { out += letter; left -= value }
  }
  return out
}

const letterOf = (n: number, upper: boolean): string => {
  let left = Math.max(1, Math.trunc(n))
  let out = ''
  while (left > 0) {
    left -= 1
    out = String.fromCharCode((upper ? 65 : 97) + (left % 26)) + out
    left = Math.floor(left / 26)
  }
  return out
}

/** The visible form of a level's start number: its w:lvlText with the level's own place (%<level+1>) filled. */
const numberingForm = (level: number, format: string, text: string, start: number): string => {
  let shown: string
  if (format === 'upperRoman') shown = romanOf(start)
  else if (format === 'lowerRoman') shown = romanOf(start).toLowerCase()
  else if (format === 'upperLetter') shown = letterOf(start, true)
  else if (format === 'lowerLetter') shown = letterOf(start, false)
  else if (format === 'decimalZero') shown = start < 10 ? `0${String(start)}` : String(start)
  else if (format === 'none' || format === 'bullet' || format === 'unknown') shown = ''
  else shown = String(start)
  const place = `%${String(level + 1)}`
  const out = text.split(place).join(shown)
  return format === 'unknown' ? '' : out
}

// ---------------------------------------------------------------------------------------------------------------
// Headers and footers: a section number and a type name, never a file name.

const findBody = (el: XmlElement): XmlElement | undefined => {
  if (canonName(el) === 'w:body') return el
  for (const child of el.children) {
    if (!isElement(child)) continue
    const found = findBody(child)
    if (found !== undefined) return found
  }
  return undefined
}

type ReferenceType = 'default' | 'first' | 'even'

// The key each header or footer part gets from the first section reference to it. Sections are numbered in the
// order their w:sectPr stands; a w:sectPr inside w:sectPrChange holds the old properties and is not a section.
const sectionReferences = (root: XmlElement, rels: ReadonlyMap<string, Relationship>): Map<string, PartKey> => {
  const keys = new Map<string, PartKey>()
  const body = findBody(root)
  if (body === undefined) return keys
  let sectionNumber = 0
  const visit = (el: XmlElement, parent: XmlElement | null): void => {
    if (canonName(el) === 'w:sectPr' && (parent === null || canonName(parent) !== 'w:sectPrChange')) {
      sectionNumber += 1
      for (const child of el.children) {
        if (!isElement(child)) continue
        const name = canonName(child)
        if (name !== 'w:headerReference' && name !== 'w:footerReference') continue
        const kind = name === 'w:headerReference' ? 'header' : 'footer'
        const rawType = wAttr(child, 'type')
        const type: ReferenceType = rawType === 'first' || rawType === 'even' ? rawType : 'default'
        const id = relationshipId(child)
        if (id === undefined) continue
        const rel = rels.get(id)
        if (rel === undefined || rel.kind !== kind) continue
        if (keys.has(rel.target)) continue
        keys.set(rel.target, `${kind}:${sectionNumber}:${type}`)
      }
    }
    for (const child of el.children) if (isElement(child)) visit(child, el)
  }
  visit(body, null)
  return keys
}

// ---------------------------------------------------------------------------------------------------------------
// Reading one text part.

interface RunProps {
  hidden: boolean
  oldFont: string | undefined
}

interface OpenField {
  readonly index: number
  instruction: string
  state: 'instruction' | 'result'
  locked: boolean
  ended: boolean
  separated: boolean
}

type Bucket = 'read' | 'instructions' | 'layout' | 'unknown'

const WHITE_ONLY = /^[ \t\r\n]*$/
const LINE_END = /[\r\n]/

// The same rule the raw counter applies to characters between tags: a run of only white space that holds a line
// end is layout, not text.
const isSkippedRun = (raw: string): boolean => WHITE_ONLY.test(raw) && LINE_END.test(raw)

const OLD_FONTS: readonly string[] = [
  'Kruti Dev', 'Shusha', 'DevLys', 'Chanakya', 'Walkman-Chanakya', 'Agra', 'Kundli', 'Aakriti', 'Akshar', 'Shree-Dev',
]

const isOldHindiFont = (name: string): boolean => {
  const lower = name.trim().toLowerCase()
  return OLD_FONTS.some((font) => lower.startsWith(font.toLowerCase()))
}

const isOff = (value: string): boolean => /^(?:0|false|off)$/i.test(value.trim())

const isOn = (value: string | undefined): boolean => value !== undefined && /^(?:true|1|on)$/i.test(value.trim())

// Rule 1: the fields whose shown value may change by itself. Only these four codes can ever be calculated.
const PAGE_CODES: ReadonlySet<string> = new Set(['PAGE', 'NUMPAGES', 'SECTIONPAGES', 'PAGEREF'])

// One page number as Word writes it: digits of any script, a well-formed roman number in one case, or one latin letter,
// repeated after the 26th page (AA, BBB); optionally between two hyphens. A word such as CIVIL or no is none of these.
const ROMAN_NUMBER = /^(?=.)M*(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/

const isCalculatedResult = (text: string): boolean => {
  const trimmed = text.trim()
  if (trimmed === '') return true
  const number = /^-\s*(\S+)\s*-$/u.exec(trimmed)?.[1] ?? trimmed
  return /^\p{Nd}+$/u.test(number) || /^([A-Za-z])\1*$/.test(number) && !/^I{4,}$/i.test(number)
    || ROMAN_NUMBER.test(number) || (number === number.toLowerCase() && ROMAN_NUMBER.test(number.toUpperCase()))
}

const fieldInfoOf = (instruction: string): FieldInfo => {
  const first = /^\S+/.exec(instruction.trim())
  const code = first === null ? '' : (first[0] as string).toUpperCase()
  return { instruction, code, calculated: false }
}

const trackedKind = (canon: string): NonNullable<PieceMark['tracked']> => {
  if (canon === 'w:ins') return 'inserted'
  if (canon === 'w:del') return 'deleted'
  if (canon === 'w:moveTo') return 'moved_to'
  return 'moved_from'
}

const LAYOUT_SET: ReadonlySet<string> = new Set(LAYOUT_ELEMENTS)

interface PartReading {
  readonly part: ReadPart
  readonly couldNot: CouldNot[]
}

const readTextPart = (
  path: string,
  key: PartKey,
  root: XmlElement,
  bytes: Uint8Array,
  styles: StyleTable,
  oldFonts: string[],
  numbering: NumberingTable | undefined,
  noteOrder: readonly string[] | undefined,
): PartReading => {
  const pieces: Piece[] = []
  const fields: FieldInfo[] = []
  const fieldDone: boolean[] = []
  const fieldLocked: boolean[] = []
  const fieldSeparated: boolean[] = []
  const copies: Piece[][] = []
  const couldNot: CouldNot[] = []
  const unknownNames = new Set<string>()
  let total = 0
  let read = 0
  let instructions = 0
  let layout = 0
  let copyChars = 0
  let unknownSeen = false
  let alternateDiffers = false
  let boxCounter = 0
  let suppressed = 0
  let mode: 'main' | 'copy' = 'main'
  let sink: Piece[] = pieces
  const fieldStack: OpenField[] = []
  const trackedStack: NonNullable<PieceMark['tracked']>[] = []
  const runStack: RunProps[] = []

  const addChars = (bucket: Bucket, count: number): void => {
    total += count
    if (suppressed > 0 || bucket === 'unknown') return
    if (mode === 'copy') copyChars += count
    else if (bucket === 'read') read += count
    else if (bucket === 'instructions') instructions += count
    else layout += count
  }

  const flagUnknown = (name: string): void => {
    unknownSeen = true
    if (unknownNames.has(name)) return
    unknownNames.add(name)
    couldNot.push({ reason: 'unknown_element', where: `${path}, ${name}` })
  }

  const noteOldFont = (name: string): void => {
    if (!oldFonts.includes(name)) oldFonts.push(name)
  }

  const currentMark = (extra?: PieceMark): PieceMark | undefined => {
    const mark: PieceMark = {}
    const tracked = trackedStack[trackedStack.length - 1]
    if (tracked !== undefined) mark.tracked = tracked
    const run = runStack[runStack.length - 1]
    if (run !== undefined) {
      if (run.hidden) mark.hidden = true
      if (run.oldFont !== undefined) mark.oldFont = run.oldFont
    }
    const field = fieldStack[fieldStack.length - 1]
    if (field !== undefined) mark.field = field.index
    if (extra !== undefined) {
      if (extra.id !== undefined) mark.id = extra.id
      if (extra.numbered === true) mark.numbered = true
      if (extra.tracked !== undefined) mark.tracked = extra.tracked
      if (extra.hidden === true) mark.hidden = true
      if (extra.oldFont !== undefined) mark.oldFont = extra.oldFont
      if (extra.field !== undefined) mark.field = extra.field
      if (extra.numbering !== undefined) mark.numbering = extra.numbering
      if (extra.note !== undefined) mark.note = extra.note
      if (extra.notePart !== undefined) mark.notePart = extra.notePart
      if (extra.symFont !== undefined) mark.symFont = extra.symFont
    }
    return Object.keys(mark).length > 0 ? mark : undefined
  }

  const emit = (kind: PieceKind, text: string, extra?: PieceMark): void => {
    if (suppressed > 0) return
    const mark = currentMark(extra)
    sink.push(mark === undefined ? { kind, text } : { kind, text, mark })
  }

  // The characters of a leaf element: one text child after another, entities already decoded by the scanner.
  const leafText = (el: XmlElement): string => {
    let out = ''
    for (const child of el.children) {
      if (isElement(child)) continue
      if (!child.cdata && isSkippedRun(child.raw)) continue
      out += child.text
    }
    return out
  }

  // The list a paragraph belongs to: w:numPr in the paragraph, else its style and basedOn. Null when none.
  const paragraphNumbering = (p: XmlElement): { numId: string; ilvl: number } | null => {
    let direct: string | undefined
    let directIlvl: string | undefined
    let styleId: string | undefined
    const pPr = directChild(p, 'w:pPr')
    if (pPr !== undefined) {
      const numPr = directChild(pPr, 'w:numPr')
      if (numPr !== undefined) {
        const numIdEl = directChild(numPr, 'w:numId')
        if (numIdEl !== undefined) direct = wAttr(numIdEl, 'val')
        const ilvlEl = directChild(numPr, 'w:ilvl')
        if (ilvlEl !== undefined) directIlvl = wAttr(ilvlEl, 'val')
      }
      const pStyle = directChild(pPr, 'w:pStyle')
      if (pStyle !== undefined) styleId = wAttr(pStyle, 'val')
    }
    const level = (raw: string | undefined): number => {
      const n = Number.parseInt(raw ?? '0', 10)
      return Number.isNaN(n) || n < 0 ? 0 : n
    }
    if (direct !== undefined) return direct === '0' ? null : { numId: direct, ilvl: level(directIlvl) }
    if (styleId === undefined) return null
    let current: string | undefined = styleId
    const seen = new Set<string>()
    while (current !== undefined && !seen.has(current)) {
      seen.add(current)
      const style = styles.get(current)
      if (style === undefined) return null
      if (style.numId !== undefined) {
        if (style.numId === '0') return null
        return { numId: style.numId, ilvl: level(directIlvl ?? style.ilvl) }
      }
      current = style.basedOn
    }
    return null
  }

  // The mark of a numbered paragraph's end, as Word resolves its numbering; the running count is never kept.
  const numberState = new Map<string, { last: number | undefined; seen: Set<number> }>()
  const numberingMark = (numId: string, ilvl: number): NonNullable<PieceMark['numbering']> => {
    let state = numberState.get(numId)
    if (state === undefined) { state = { last: undefined, seen: new Set<number>() }; numberState.set(numId, state) }
    const first = state.last === undefined || state.last < ilvl || !state.seen.has(ilvl)
    state.seen.add(ilvl)
    state.last = ilvl
    const level = numbering === undefined ? undefined : numbering.resolve(numId, ilvl)
    if (level === undefined) return { level: ilvl, format: 'unknown', text: '', start: 1, first, form: '' }
    return {
      level: ilvl, format: level.format, text: level.text, start: level.start, first,
      form: numberingForm(ilvl, level.format, level.text, level.start),
    }
  }

  const readRunProps = (rPr: XmlElement, run: RunProps): void => {
    for (const child of rPr.children) {
      if (!isElement(child)) continue
      const name = canonName(child)
      if (name === 'w:vanish' || name === 'w:specVanish') {
        const value = wAttr(child, 'val')
        if (value === undefined || !isOff(value)) run.hidden = true
      } else if (name === 'w:rFonts') {
        for (const attr of child.attrs) {
          if (!isOldHindiFont(attr.value)) continue
          if (run.oldFont === undefined) run.oldFont = attr.value
          noteOldFont(attr.value)
        }
      }
    }
  }

  const visitLooseText = (parent: XmlElement, node: XmlText): void => {
    if (!node.cdata && isSkippedRun(node.raw)) return
    if (node.text.length === 0) return
    addChars('unknown', node.text.length)
    if (suppressed === 0) flagUnknown(canonName(parent))
  }

  const visitChildren = (el: XmlElement): void => {
    for (const child of el.children) {
      if (isElement(child)) visitElement(child, el)
      else visitLooseText(el, child)
    }
  }

  const visitAlternate = (el: XmlElement): void => {
    const branches = el.children.filter(isElement)
    const firstChoice = branches.findIndex((child) => canonName(child) === 'mc:Choice')
    const firstFallback = branches.findIndex((child) => canonName(child) === 'mc:Fallback')
    const mainIndex = firstChoice >= 0 ? firstChoice : firstFallback
    let firstText = ''
    if (mainIndex >= 0) {
      const start = sink.length
      visitChildren(branches[mainIndex] as XmlElement)
      firstText = sink.slice(start).map((piece) => piece.text).join('')
    }
    branches.forEach((branch, at) => {
      if (at === mainIndex) return
      const name = canonName(branch)
      if (name !== 'mc:Choice' && name !== 'mc:Fallback') return
      const savedSink = sink
      const savedMode = mode
      const copy: Piece[] = []
      sink = copy
      mode = 'copy'
      visitChildren(branch)
      sink = savedSink
      mode = savedMode
      copies.push(copy)
      const copyText = copy.map((piece) => piece.text).join('')
      if (copyText !== firstText && !alternateDiffers) {
        alternateDiffers = true
        couldNot.push({ reason: 'alternate_differs', where: path })
      }
    })
    for (const child of el.children) if (!isElement(child)) visitLooseText(el, child)
  }

  const visitElement = (el: XmlElement, parent: XmlElement | null): void => {
    const canon = canonName(el)
    if ((canon === 'w:footnotes' || canon === 'w:endnotes') && noteOrder !== undefined) {
      // Notes are read in the order the body first refers to them, then the rest in file order.
      const children = el.children.filter(isElement)
      const ranked = children.map((child, at) => {
        const childCanon = canonName(child)
        const id = childCanon === 'w:footnote' || childCanon === 'w:endnote' ? wAttr(child, 'id') ?? '' : undefined
        const refAt = id === undefined ? -1 : noteOrder.indexOf(id)
        return { child, rank: refAt >= 0 ? refAt : noteOrder.length + at }
      })
      ranked.sort((a, b) => a.rank - b.rank)
      for (const entry of ranked) visitElement(entry.child, el)
      return
    }
    if (canon === 'mc:AlternateContent') { visitAlternate(el); return }
    if (canon === 'w:r') {
      const run: RunProps = { hidden: false, oldFont: undefined }
      runStack.push(run)
      for (const child of el.children) {
        if (!isElement(child)) { visitLooseText(el, child); continue }
        if (canonName(child) === 'w:rPr') readRunProps(child, run)
        else visitElement(child, el)
      }
      runStack.pop()
      return
    }
    if (canon === 'w:t' || canon === 'w:delText' || canon === 'm:t' || canon === 'a:t') {
      const text = leafText(el)
      if (text.length > 0) { addChars('read', text.length); emit('text', text) }
      return
    }
    if (canon === 'w:instrText' || canon === 'w:delInstrText') {
      const text = leafText(el)
      if (text.length > 0) {
        addChars('instructions', text.length)
        if (suppressed === 0) {
          const field = fieldStack[fieldStack.length - 1]
          if (field !== undefined && field.state === 'instruction') field.instruction += text
        }
      }
      return
    }
    if (LAYOUT_SET.has(canon)) {
      const text = leafText(el)
      if (text.length > 0) addChars('layout', text.length)
      return
    }
    if (canon === 'w:tab' || canon === 'w:ptab') {
      if (parent !== null) {
        const up = canonName(parent)
        if (up === 'w:tabs' || up === 'w:pPr') return
      }
      emit('tab', '\t')
      return
    }
    if (canon === 'w:br') {
      const type = wAttr(el, 'type')
      if (type === 'page') emit('page_break', '\f')
      else if (type === 'column') emit('column_break', '\v')
      else emit('line_break', '\n')
      return
    }
    if (canon === 'w:cr') { emit('line_break', '\n'); return }
    if (canon === 'w:sym') {
      const hex = wAttr(el, 'char')
      const code = hex === undefined ? Number.NaN : Number.parseInt(hex, 16)
      const symFont = wAttr(el, 'font')
      emit('symbol', Number.isNaN(code) ? '' : String.fromCharCode(code), symFont === undefined ? undefined : { symFont })
      return
    }
    if (canon === 'w:noBreakHyphen') { emit('no_break_hyphen', '\u2011'); return }
    if (canon === 'w:softHyphen') { emit('soft_hyphen', '\u00ad'); return }
    if (canon === 'w:footnoteReference' || canon === 'w:endnoteReference') {
      emit('note_ref', '', {
        id: wAttr(el, 'id') ?? '',
        notePart: canon === 'w:footnoteReference' ? 'footnotes' : 'endnotes',
      })
      return
    }
    if (canon === 'w:commentRangeStart') { emit('comment_start', '', { id: wAttr(el, 'id') ?? '' }); return }
    if (canon === 'w:commentRangeEnd') { emit('comment_end', '', { id: wAttr(el, 'id') ?? '' }); return }
    if (canon === 'w:commentReference') return
    if (canon === 'w:footnote' || canon === 'w:endnote') {
      const type = wAttr(el, 'type')
      if (type === 'separator' || type === 'continuationSeparator' || type === 'continuationNotice') {
        suppressed += 1
        visitChildren(el)
        suppressed -= 1
        return
      }
      const id = wAttr(el, 'id') ?? ''
      emit('note_start', '', { id })
      visitChildren(el)
      emit('note_end', '', { id })
      return
    }
    if (canon === 'w:comment') {
      const id = wAttr(el, 'id') ?? ''
      emit('comment_start', '', { id })
      visitChildren(el)
      emit('comment_end', '', { id })
      return
    }
    if (canon === 'w:p') {
      const savedRuns = runStack.splice(0, runStack.length)
      visitChildren(el)
      const list = paragraphNumbering(el)
      if (list === null) emit('paragraph_end', '\n')
      else emit('paragraph_end', '\n', { numbered: true, numbering: numberingMark(list.numId, list.ilvl) })
      for (const run of savedRuns) runStack.push(run)
      return
    }
    if (canon === 'w:tc') { visitChildren(el); emit('cell_end', ''); return }
    if (canon === 'w:tr') { visitChildren(el); emit('row_end', ''); return }
    if (canon === 'w:txbxContent' || canon === 'a:txBody') {
      const savedRuns = runStack.splice(0, runStack.length)
      boxCounter += 1
      const id = String(boxCounter)
      emit('box_start', '', { id })
      visitChildren(el)
      emit('box_end', '', { id })
      for (const run of savedRuns) runStack.push(run)
      return
    }
    if (canon === 'w:fldSimple') {
      const instruction = wAttr(el, 'instr') ?? ''
      const index = fields.length
      fields.push({ instruction: '', code: '', calculated: false })
      fieldDone.push(true)
      fieldLocked.push(isOn(wAttr(el, 'fldLock')))
      fieldSeparated.push(true)
      fieldStack.push({ index, instruction, state: 'result', locked: isOn(wAttr(el, 'fldLock')), ended: true, separated: true })
      emit('field_start', '')
      visitChildren(el)
      emit('field_end', '')
      fields[index] = fieldInfoOf(instruction)
      fieldStack.pop()
      return
    }
    if (canon === 'w:fldChar') {
      const type = wAttr(el, 'fldCharType')
      if (type === 'begin') {
        const index = fields.length
        fields.push({ instruction: '', code: '', calculated: false })
        fieldDone.push(false)
        fieldLocked.push(isOn(wAttr(el, 'fldLock')))
        fieldSeparated.push(false)
        fieldStack.push({
          index, instruction: '', state: 'instruction', locked: isOn(wAttr(el, 'fldLock')), ended: false, separated: false,
        })
        emit('field_start', '')
      } else if (type === 'separate') {
        const field = fieldStack[fieldStack.length - 1]
        if (field !== undefined) field.state = 'result'
        if (field !== undefined) field.separated = true
        if (field !== undefined) fieldSeparated[field.index] = true
      } else if (type === 'end') {
        const field = fieldStack[fieldStack.length - 1]
        if (field !== undefined) {
          emit('field_end', '')
          fields[field.index] = fieldInfoOf(field.instruction)
          fieldDone[field.index] = true
          fieldStack.pop()
        }
      }
      return
    }
    if (canon === 'w:ins' || canon === 'w:del' || canon === 'w:moveTo' || canon === 'w:moveFrom') {
      trackedStack.push(trackedKind(canon))
      visitChildren(el)
      trackedStack.pop()
      return
    }
    if (canon === 'v:textpath') {
      // VML keeps the words of a text path in a string attribute, where no character data is counted.
      const hasString = el.attrs.some((attr) => attr.local === 'string')
      if (hasString && suppressed === 0) flagUnknown('v:textpath')
      visitChildren(el)
      return
    }
    visitChildren(el)
  }

  visitElement(root, null)
  // Rule 1: a field is calculated only when its code is PAGE, NUMPAGES, SECTIONPAGES or PAGEREF, it is not locked,
  // it has an end, and everything between separate and end is text runs whose joined trimmed text is empty or one
  // number. Every other field is read and compared like ordinary text.
  {
    const startAt: number[] = []
    const endAt: number[] = []
    for (let at = 0; at < pieces.length; at += 1) {
      const piece = pieces[at]
      if (piece?.mark?.field === undefined) continue
      if (piece.kind === 'field_start' && startAt[piece.mark.field] === undefined) startAt[piece.mark.field] = at
      if (piece.kind === 'field_end') endAt[piece.mark.field] = at
    }
    for (let i = 0; i < fields.length; i += 1) {
      const info = fields[i]
      if (info === undefined) continue
      let calculated = PAGE_CODES.has(info.code) && fieldLocked[i] !== true && fieldDone[i] === true
      if (calculated) {
        const start = startAt[i]
        const end = endAt[i]
        if (start === undefined || end === undefined || end < start) calculated = false
        else if (fieldSeparated[i] === true) {
          let joined = ''
          for (let at = start + 1; at < end; at += 1) {
            const piece = pieces[at]
            if (piece === undefined || piece.kind !== 'text' || piece.mark?.field !== i) { calculated = false; break }
            joined += piece.text
          }
          if (calculated && !isCalculatedResult(joined)) calculated = false
        }
      }
      fields[i] = { ...info, calculated }
    }
  }
  // A field whose end never comes still has its instruction compared: a changed link address must not pass unseen.
  // It is never taken as calculated, because every word after it carries its mark and would then go uncompared.
  while (fieldStack.length > 0) {
    const open = fieldStack.pop()
    if (open !== undefined) fields[open.index] = { ...fieldInfoOf(open.instruction), calculated: false }
  }

  const raw = rawTextCount(bytes) ?? -1
  if (!unknownSeen) {
    const sum = read + instructions + copyChars + layout
    if (total !== raw || total !== sum) couldNot.push({ reason: 'count_differs', where: path })
  }

  const count: PartCount = { total, read, layout, instructions, alternateCopies: copyChars, raw }
  const part: ReadPart = { key, path, pieces, fields, alternateCopies: copies, count }
  return { part, couldNot }
}

// ---------------------------------------------------------------------------------------------------------------
// The words of the automatic numbers: each w:lvlText that holds a letter once the %1 places are taken out, in the
// order numbering.xml gives them, one paragraph each. Null when there are none; 'damaged' when the part is.

const LETTER = /\p{L}/u

const numberingLabels = (parts: PackageParts, path: string): ReadPart | null | 'damaged' => {
  const bytes = parts.get(path)
  if (bytes === undefined) return null
  if (bytes === null) return 'damaged'
  const root = parseXmlPart(bytes)
  if (root === null) return 'damaged'
  const values: string[] = []
  const walk = (el: XmlElement): void => {
    if (canonName(el) === 'w:lvlText') {
      const value = wAttr(el, 'val') ?? ''
      if (LETTER.test(value.replace(/%\d/g, ''))) values.push(value)
    }
    for (const child of el.children) if (isElement(child)) walk(child)
  }
  walk(root)
  if (values.length === 0) return null
  const pieces: Piece[] = []
  let chars = 0
  for (const value of values) {
    pieces.push({ kind: 'text', text: value }, { kind: 'paragraph_end', text: '\n' })
    chars += value.length
  }
  const count: PartCount = { total: chars, read: chars, layout: 0, instructions: 0, alternateCopies: 0, raw: chars }
  return { key: 'numbering', path, pieces, fields: [], alternateCopies: [], count }
}

// ---------------------------------------------------------------------------------------------------------------
// The package.

const TYPE_RANK: Readonly<Record<string, number>> = { default: 0, first: 1, even: 2 }

const headerFooterOrder = (key: PartKey): readonly [number, number, number] => {
  const pieces = key.split(':')
  const section = Number(pieces[1] ?? '0')
  const kind = pieces[0] === 'header' ? 0 : 1
  const rank = TYPE_RANK[pieces[2] ?? 'default'] ?? 0
  return [section, kind, rank]
}

const readPackage = (parts: PackageParts): WordRead => {
  const mainPath = mainDocumentPath(parts)
  const mainBytes = parts.get(mainPath)
  if (mainBytes === undefined) return { ok: false, reason: 'no_document' }
  if (mainBytes === null) return { ok: false, reason: 'damaged' }
  const mainRoot = parseXmlPart(mainBytes)
  if (mainRoot === null) return { ok: false, reason: 'damaged' }

  const rels = readRelationships(parts, relsPathOf(mainPath), dirOf(mainPath))
  const styles = readStyles(parts)
  const oldFonts: string[] = []
  const couldNot: CouldNot[] = []

  const keyByPath = new Map<string, PartKey>()
  keyByPath.set(mainPath, 'body')
  for (const [path, key] of sectionReferences(mainRoot, rels)) {
    if (parts.has(path) && !keyByPath.has(path)) keyByPath.set(path, key)
  }

  const firstOfKind = (kind: string): string | undefined => {
    for (const rel of rels.values()) if (rel.kind === kind) return rel.target
    return undefined
  }
  const notePath = (kind: 'footnotes' | 'endnotes' | 'comments'): void => {
    const path = firstOfKind(kind)
    if (path !== undefined && parts.has(path) && !keyByPath.has(path)) keyByPath.set(path, kind)
  }
  notePath('footnotes')
  notePath('endnotes')
  notePath('comments')

  // Header and footer relationships no section refers to are still read, under unused:<path>.
  for (const rel of rels.values()) {
    if (rel.kind !== 'header' && rel.kind !== 'footer') continue
    if (!parts.has(rel.target) || keyByPath.has(rel.target)) continue
    keyByPath.set(rel.target, `unused:${rel.target}`)
  }

  // Any other part whose root element is w:hdr or w:ftr is an unused header or footer too.
  for (const path of parts.keys()) {
    if (keyByPath.has(path) || isKnownNotText(path)) continue
    const bytes = parts.get(path)
    if (bytes === undefined || bytes === null) continue
    const root = parseXmlPart(bytes)
    if (root === null) continue
    const name = canonName(root)
    if (name === 'w:hdr' || name === 'w:ftr') keyByPath.set(path, `unused:${path}`)
  }

  const ordered: { path: string; key: PartKey }[] = []
  const headerFooters: { path: string; key: PartKey }[] = []
  const unused: { path: string; key: PartKey }[] = []
  for (const [path, key] of keyByPath) {
    if (key === 'body') ordered.push({ path, key })
    else if (key.startsWith('header:') || key.startsWith('footer:')) headerFooters.push({ path, key })
    else if (key.startsWith('unused:')) unused.push({ path, key })
  }
  headerFooters.sort((a, b) => {
    const left = headerFooterOrder(a.key)
    const right = headerFooterOrder(b.key)
    return left[0] - right[0] || left[1] - right[1] || left[2] - right[2]
  })
  unused.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  ordered.push(...headerFooters)
  for (const kind of ['footnotes', 'endnotes', 'comments'] as const) {
    for (const [path, key] of keyByPath) if (key === kind) ordered.push({ path, key })
  }
  ordered.push(...unused)

  const partsOut: ReadPart[] = []
  const numberingPath = firstOfKind('numbering') ?? 'word/numbering.xml'
  const labels = numberingLabels(parts, numberingPath)
  if (labels === 'damaged') couldNot.push({ reason: 'damaged_part', where: numberingPath })
  const numbering = readNumbering(parts, numberingPath, styles)
  // Rule 2: the notes the body refers to, in the order of the first reference, for each kind of notes part.
  const noteOrders: Record<'footnotes' | 'endnotes', string[]> = { footnotes: [], endnotes: [] }
  const collectRefs = (read: ReadPart): void => {
    for (const piece of read.pieces) {
      if (piece.kind !== 'note_ref' || piece.mark?.notePart === undefined) continue
      const id = piece.mark.id ?? ''
      const list = noteOrders[piece.mark.notePart]
      if (!list.includes(id)) list.push(id)
    }
  }
  for (const { path, key } of ordered) {
    if (path === mainPath) {
      try {
        const reading = readTextPart(path, key, mainRoot, mainBytes, styles, oldFonts, numbering, undefined)
        partsOut.push(reading.part)
        collectRefs(reading.part)
        couldNot.push(...reading.couldNot)
      } catch {
        return { ok: false, reason: 'damaged' }
      }
      continue
    }
    const bytes = parts.get(path)
    if (bytes === undefined) continue
    if (bytes === null) { couldNot.push({ reason: 'damaged_part', where: path }); continue }
    try {
      const root = parseXmlPart(bytes)
      if (root === null) { couldNot.push({ reason: 'damaged_part', where: path }); continue }
      const order = key === 'footnotes' || key === 'endnotes' ? noteOrders[key] : undefined
      const reading = readTextPart(path, key, root, bytes, styles, oldFonts, numbering, order)
      partsOut.push(reading.part)
      couldNot.push(...reading.couldNot)
    } catch {
      couldNot.push({ reason: 'internal', where: path })
    }
  }

  // Rule 2: each note_ref carries the number of its note in the notes part's own read order (1-based), 0 when the
  // notes part has no such note. Ids themselves are never compared.
  {
    const numbers: Record<'footnotes' | 'endnotes', Map<string, number>> = {
      footnotes: new Map<string, number>(), endnotes: new Map<string, number>(),
    }
    for (const part of partsOut) {
      if (part.key !== 'footnotes' && part.key !== 'endnotes') continue
      const map = numbers[part.key]
      let at = 0
      for (const piece of part.pieces) {
        if (piece.kind !== 'note_start') continue
        at += 1
        const id = piece.mark?.id ?? ''
        if (!map.has(id)) map.set(id, at)
      }
    }
    for (const part of partsOut) {
      for (const piece of part.pieces) {
        if (piece.kind !== 'note_ref') continue
        const partKind = piece.mark?.notePart ?? 'footnotes'
        const number = numbers[partKind].get(piece.mark?.id ?? '')
        piece.mark = { ...(piece.mark ?? {}), note: number ?? 0 }
      }
    }
  }

  const notText: string[] = []
  for (const [path, bytes] of parts) {
    if (keyByPath.has(path)) continue
    // An embedded object (a sheet, another document, an OLE object) may show words on the page that are not read
    // here; only a picture is passed over as not text.
    if (path.startsWith('word/embeddings/') && !PICTURE_EXTENSIONS.has(extensionOf(path))) {
      couldNot.push({ reason: 'unknown_part', where: path })
      continue
    }
    if (isKnownNotText(path)) { notText.push(path); continue }
    if (bytes === null) { couldNot.push({ reason: 'damaged_part', where: path }); continue }
    const raw = rawTextCount(bytes)
    if (raw === null) { couldNot.push({ reason: 'damaged_part', where: path }); continue }
    if (raw > 0) couldNot.push({ reason: 'unknown_part', where: path })
    else notText.push(path)
  }
  notText.sort()
  // The words of the automatic numbers come after the notes: compared like any text, listed apart from the paper.
  if (labels !== 'damaged' && labels !== null) {
    partsOut.push(labels)
    const at = notText.indexOf(numberingPath)
    if (at >= 0) notText.splice(at, 1)
  }

  const hasText = partsOut.some((part) => part.pieces.some((piece) => piece.kind === 'text' || piece.kind === 'symbol'))
  if (!hasText) return { ok: false, reason: 'empty' }

  return { ok: true, parts: partsOut, notText, couldNot, oldFonts }
}

export const readWordParts: ReadWordParts = (parts) => {
  try {
    return readPackage(parts)
  } catch {
    return { ok: false, reason: 'damaged' }
  }
}
