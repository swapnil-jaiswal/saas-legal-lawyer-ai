// A small XML scanner for the full final Word check: it decodes a package part, checks it the way an XML parser
// does (nesting, quoted attributes, declared prefixes, references, the declaration) and gives back a tree whose
// names carry the namespace address they were bound to, never the prefix. No browser parser is used, because the
// check runs in a Web Worker. The encoding, declaration and reference rules are the same as in importText.ts.

export interface XmlAttr {
  readonly name: string
  readonly prefix: string
  readonly local: string
  readonly ns: string
  readonly value: string
}

export interface XmlElement {
  /** The name exactly as written, prefix included. */
  readonly name: string
  readonly prefix: string
  readonly local: string
  readonly ns: string
  readonly attrs: readonly XmlAttr[]
  readonly children: XmlNode[]
}

export interface XmlText {
  /** The characters as the reader should use them: entities decoded (CDATA as it stands). */
  readonly text: string
  /** The same characters exactly as the part stores them, for the white-space rule of the raw counter. */
  readonly raw: string
  /** True when the characters stood inside a CDATA section; those are never entity-decoded. */
  readonly cdata: boolean
}

export type XmlNode = XmlElement | XmlText

export const isElement = (node: XmlNode): node is XmlElement => 'local' in node

export interface DecodedPart {
  readonly text: string
  readonly encoding: 'utf-8' | 'utf-16'
}

const BOM_CODE = 0xfeff
const XML_NAMESPACE = ['http://www.w3.org', 'XML', '1998', 'namespace'].join('/')

const isSpace = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r'

// Characters XML forbids in character data and in an attribute value: the C0 controls other than tab, line feed
// and carriage return. A raw one means the part was written by something that is not an XML writer.
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHAR = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/

const startsWith = (bytes: Uint8Array, magic: readonly number[]): boolean =>
  bytes.length >= magic.length && magic.every((byte, at) => bytes[at] === byte)

// The five references XML defines without a declaration, and a character reference. Any other `&` is damage.
const ENTITY = /&(amp|lt|gt|quot|apos|#x[0-9A-Fa-f]+|#[0-9]+);/g
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
}

const fromCodePoint = (code: number, whole: string): string => {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return whole
  if (code >= 0xd800 && code <= 0xdfff) return whole
  return String.fromCodePoint(code)
}

export const decodeEntities = (text: string): string =>
  text.replace(ENTITY, (whole, body: string) => {
    if (body.startsWith('#x')) return fromCodePoint(Number.parseInt(body.slice(2), 16), whole)
    if (body.startsWith('#')) return fromCodePoint(Number.parseInt(body.slice(1), 10), whole)
    return NAMED_ENTITIES[body] ?? whole
  })

// The same references, matched where they stand, so a stray `&` or an undeclared entity is refused before any
// text is accepted.
const REFERENCE = /&(?:(amp|lt|gt|quot|apos)|#([0-9]+)|#x([0-9A-Fa-f]+));/y

const referencesAreWellFormed = (text: string): boolean => {
  let at = text.indexOf('&')
  while (at >= 0) {
    REFERENCE.lastIndex = at
    const match = REFERENCE.exec(text)
    if (match === null) return false
    if (match[1] === undefined) {
      const code = match[2] !== undefined ? Number(match[2]) : Number.parseInt(match[3] as string, 16)
      if (!Number.isInteger(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return false
    }
    at = text.indexOf('&', REFERENCE.lastIndex)
  }
  return true
}

// The bytes of a part as its characters. The mark decides the encoding: UTF-16 with a mark in either order, or
// UTF-8 with or without one. Bytes that are not UTF-8 at all are refused rather than turned into replacement marks,
// as the browser's parser refuses them.
const UTF16LE_MARK: readonly number[] = [0xff, 0xfe]
const UTF16BE_MARK: readonly number[] = [0xfe, 0xff]

export const decodeXmlBytes = (bytes: Uint8Array): DecodedPart | null => {
  try {
    if (startsWith(bytes, UTF16LE_MARK)) return { text: new TextDecoder('utf-16le', { fatal: true }).decode(bytes), encoding: 'utf-16' }
    if (startsWith(bytes, UTF16BE_MARK)) return { text: new TextDecoder('utf-16be', { fatal: true }).decode(bytes), encoding: 'utf-16' }
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' }
  } catch {
    return null
  }
}

// The names a declaration may give for an encoding, and the encoding each one means. A declaration naming a
// different encoding than the bytes are written in is refused: the text would be read as noise by a strict parser.
const ENCODING_NAMES: Readonly<Record<string, DecodedPart['encoding']>> = {
  'utf-8': 'utf-8', utf8: 'utf-8',
  'utf-16': 'utf-16', utf16: 'utf-16', 'utf-16le': 'utf-16', 'utf-16be': 'utf-16',
}

// The declaration, read the way XML 1.0 writes it: `version` first and once, then `encoding` and `standalone`
// in that order, each quoted, separated by white space, and nothing else.
const DECLARATION_PART = /^(?:[ \t\r\n]+)(version|encoding|standalone)[ \t\r\n]*=[ \t\r\n]*("([^"]*)"|'([^']*)')/
const DECLARATION_ORDER: Readonly<Record<string, number>> = { version: 0, encoding: 1, standalone: 2 }

// The offset where the markup starts, or -1 when the declaration is not one XML allows, or names another encoding.
const declarationStart = (xml: string, encoding: DecodedPart['encoding']): number => {
  const head = xml.length > 0 && xml.charCodeAt(0) === BOM_CODE ? 1 : 0
  if (!xml.startsWith('<?xml', head)) return head
  const after = xml[head + '<?xml'.length]
  if (after !== undefined && !isSpace(after)) return head
  const close = xml.indexOf('?>', head + '<?xml'.length)
  if (close < 0) return -1
  let body = xml.slice(head + '<?xml'.length, close)
  let last = -1
  let sawVersion = false
  while (/[^ \t\r\n]/.test(body)) {
    const part = DECLARATION_PART.exec(body)
    if (part === null) return -1
    const which = part[1] as string
    const order = DECLARATION_ORDER[which]
    if (order === undefined || order <= last) return -1
    last = order
    const value = (part[3] ?? part[4]) as string
    if (which === 'version') {
      if (value !== '1.0' && value !== '1.1') return -1
      sawVersion = true
    } else if (which === 'encoding') {
      if ((ENCODING_NAMES[value.trim().toLowerCase()] ?? null) !== encoding) return -1
    } else if (value !== 'yes' && value !== 'no') return -1
    body = body.slice(part[0].length)
  }
  if (!sawVersion) return -1
  return close + 2
}

// The characters XML 1.0 calls NameStartChar and NameChar, as ranges of code points.
const NAME_START_RANGES: readonly (readonly [number, number])[] = [
  [0x3a, 0x3a], [0x41, 0x5a], [0x5f, 0x5f], [0x61, 0x7a], [0xc0, 0xd6], [0xd8, 0xf6], [0xf8, 0x2ff],
  [0x370, 0x37d], [0x37f, 0x1fff], [0x200c, 0x200d], [0x2070, 0x218f], [0x2c00, 0x2fef], [0x3001, 0xd7ff],
  [0xf900, 0xfdcf], [0xfdf0, 0xfffd], [0x10000, 0xeffff],
]
const NAME_RANGES: readonly (readonly [number, number])[] = [
  ...NAME_START_RANGES, [0x2d, 0x2e], [0x30, 0x39], [0xb7, 0xb7], [0x300, 0x36f], [0x203f, 0x2040],
]

const inRanges = (code: number, ranges: readonly (readonly [number, number])[]): boolean =>
  ranges.some(([low, high]) => code >= low && code <= high)

const isName = (name: string): boolean => {
  if (name.length === 0) return false
  let colons = 0
  let start = true
  for (const character of name) {
    const code = character.codePointAt(0) as number
    if (character === ':') {
      if (start || colons > 0) return false
      colons += 1
      start = true
      continue
    }
    if (!inRanges(code, start ? NAME_START_RANGES : NAME_RANGES)) return false
    start = false
  }
  return !start
}

// Where a tag that starts at `at` ends: the first `>` that is not inside a quoted attribute value.
const tagEnd = (xml: string, at: number): number => {
  let quote = ''
  for (let i = at + 1; i < xml.length; i += 1) {
    const c = xml[i] as string
    if (quote !== '') { if (c === quote) quote = ''; continue }
    if (c === '"' || c === "'") { quote = c; continue }
    if (c === '>') return i
    if (c === '<') return -1
  }
  return -1
}

interface NamespaceChange { readonly prefix: string; readonly previous: string | undefined }

const restoreNamespaces = (changes: readonly NamespaceChange[], from: Map<string, string>): void => {
  for (let i = changes.length - 1; i >= 0; i -= 1) {
    const change = changes[i] as NamespaceChange
    if (change.previous === undefined) from.delete(change.prefix)
    else from.set(change.prefix, change.previous)
  }
}

// The whole part as a tree, or null when a real XML parser would refuse it. Nothing here looks to the end of the
// part for a closing tag: an unclosed element costs the steps it took to read it.
const parseMarkup = (xml: string, from: number): XmlElement | null => {
  const namespaces = new Map<string, string>([['xml', XML_NAMESPACE]])
  const declared: NamespaceChange[][] = []
  const open: XmlElement[] = []
  const attrNames: string[] = []
  const attrValues: string[] = []
  let root: XmlElement | null = null
  let roots = 0

  const childrenOf = (): XmlNode[] | null => (open.length === 0 ? null : (open[open.length - 1] as XmlElement).children)

  const takeText = (start: number, end: number): boolean => {
    if (start >= end) return true
    const chunk = xml.slice(start, end)
    const children = childrenOf()
    if (children === null) {
      // Outside the root only white space may stand.
      for (let i = 0; i < chunk.length; i += 1) if (!isSpace(chunk[i] as string)) return false
      return true
    }
    if (chunk.includes(']]>')) return false
    if (FORBIDDEN_CHAR.test(chunk)) return false
    if (chunk.includes('&') && !referencesAreWellFormed(chunk)) return false
    children.push({ text: decodeEntities(chunk), raw: chunk, cdata: false })
    return true
  }

  let at = from
  while (at < xml.length) {
    const lt = xml.indexOf('<', at)
    if (lt < 0) {
      if (!takeText(at, xml.length)) return null
      break
    }
    if (lt > at && !takeText(at, lt)) return null

    if (xml.startsWith('<!--', lt)) {
      const close = xml.indexOf('-->', lt + 4)
      if (close < 0) return null
      const doubleHyphen = xml.indexOf('--', lt + 4)
      if (doubleHyphen >= 0 && doubleHyphen < close) return null
      at = close + 3
      continue
    }

    if (xml.startsWith('<![CDATA[', lt)) {
      const close = xml.indexOf(']]>', lt + 9)
      if (close < 0) return null
      const content = xml.slice(lt + 9, close)
      if (FORBIDDEN_CHAR.test(content)) return null
      const children = childrenOf()
      // CDATA may stand inside an element only; outside one there is no text to hold it.
      if (children === null) return null
      children.push({ text: content, raw: content, cdata: true })
      at = close + 3
      continue
    }

    // A DOCTYPE or any other declaration could make a reader expand or fetch a definition it did not hold.
    if (xml.startsWith('<!', lt)) return null

    if (xml.startsWith('<?', lt)) {
      const close = xml.indexOf('?>', lt + 2)
      if (close < 0) return null
      const target = xml.slice(lt + 2, close).split(/[ \t\r\n]/, 1)[0] ?? ''
      if (!isName(target)) return null
      if (/^xml$/i.test(target)) return null
      at = close + 2
      continue
    }

    const end = tagEnd(xml, lt)
    if (end < 0) return null
    const content = xml.slice(lt + 1, end)
    at = end + 1
    if (content.length === 0) return null

    if ((content[0] as string) === '/') {
      const name = content.slice(1).trimEnd()
      if (!isName(name)) return null
      const changes = declared.pop()
      if (changes === undefined) return null
      const opened = open.pop()
      if (opened === undefined || opened.name !== name) return null
      restoreNamespaces(changes, namespaces)
      continue
    }

    const selfClosing = (content[content.length - 1] as string) === '/'
    const inner = selfClosing ? content.slice(0, -1) : content

    let cursor = 0
    while (cursor < inner.length && !isSpace(inner[cursor] as string)) cursor += 1
    const name = inner.slice(0, cursor)
    if (!isName(name)) return null

    attrNames.length = 0
    attrValues.length = 0
    const changes: NamespaceChange[] = []
    while (cursor < inner.length) {
      if (!isSpace(inner[cursor] as string)) return null
      while (cursor < inner.length && isSpace(inner[cursor] as string)) cursor += 1
      if (cursor >= inner.length) break
      const nameStart = cursor
      while (cursor < inner.length && !isSpace(inner[cursor] as string) && inner[cursor] !== '=') cursor += 1
      const attrName = inner.slice(nameStart, cursor)
      if (!isName(attrName)) return null
      while (cursor < inner.length && isSpace(inner[cursor] as string)) cursor += 1
      if (inner[cursor] !== '=') return null
      cursor += 1
      while (cursor < inner.length && isSpace(inner[cursor] as string)) cursor += 1
      const quote = inner[cursor]
      if (quote !== '"' && quote !== "'") return null
      const valueStart = cursor + 1
      const valueEnd = inner.indexOf(quote, valueStart)
      if (valueEnd < 0) return null
      const value = inner.slice(valueStart, valueEnd)
      if (value.includes('<')) return null
      if (FORBIDDEN_CHAR.test(value)) return null
      cursor = valueEnd + 1
      for (let i = 0; i < attrNames.length; i += 1) if (attrNames[i] === attrName) return null
      if (value.indexOf('&') >= 0 && !referencesAreWellFormed(value)) return null
      const decoded = decodeEntities(value)
      attrNames.push(attrName)
      attrValues.push(decoded)
      if (attrName === 'xmlns') {
        if (decoded === XML_NAMESPACE) return null
        changes.push({ prefix: '', previous: namespaces.get('') })
        namespaces.set('', decoded)
      } else if (attrName.startsWith('xmlns:')) {
        const bound = attrName.slice('xmlns:'.length)
        if (bound.length === 0 || decoded.length === 0) return null
        if (bound === 'xmlns') return null
        if (bound === 'xml') { if (decoded !== XML_NAMESPACE) return null }
        else if (decoded === XML_NAMESPACE) return null
        changes.push({ prefix: bound, previous: namespaces.get(bound) })
        namespaces.set(bound, decoded)
      }
    }

    const colon = name.indexOf(':')
    const prefix = colon < 0 ? '' : name.slice(0, colon)
    const local = colon < 0 ? name : name.slice(colon + 1)
    if (prefix === 'xmlns') return null
    if (prefix !== '' && !namespaces.has(prefix)) return null
    for (let i = 0; i < attrNames.length; i += 1) {
      const attrName = attrNames[i] as string
      if (attrName === 'xmlns' || attrName.startsWith('xmlns:')) continue
      const attrColon = attrName.indexOf(':')
      if (attrColon < 0) continue
      const attrPrefix = attrName.slice(0, attrColon)
      if (attrPrefix === 'xmlns') return null
      if (attrPrefix !== 'xml' && !namespaces.has(attrPrefix)) return null
    }
    // Two prefixes bound to one address name the same attribute, so the pair is compared by address and local name.
    const expanded = (attrName: string): string => {
      const c = attrName.indexOf(':')
      if (c < 0) return `\u0000${attrName}`
      return `${namespaces.get(attrName.slice(0, c)) ?? ''}\u0000${attrName.slice(c + 1)}`
    }
    for (let i = 0; i < attrNames.length; i += 1) {
      const nameA = attrNames[i] as string
      if (nameA === 'xmlns' || nameA.startsWith('xmlns:')) continue
      const keyA = expanded(nameA)
      for (let j = i + 1; j < attrNames.length; j += 1) {
        const nameB = attrNames[j] as string
        if (nameB === 'xmlns' || nameB.startsWith('xmlns:')) continue
        if (expanded(nameB) === keyA) return null
      }
    }

    const attrs: XmlAttr[] = []
    for (let i = 0; i < attrNames.length; i += 1) {
      const attrName = attrNames[i] as string
      if (attrName === 'xmlns' || attrName.startsWith('xmlns:')) continue
      const attrColon = attrName.indexOf(':')
      const attrPrefix = attrColon < 0 ? '' : attrName.slice(0, attrColon)
      const attrLocal = attrColon < 0 ? attrName : attrName.slice(attrColon + 1)
      attrs.push({
        name: attrName,
        prefix: attrPrefix,
        local: attrLocal,
        ns: attrPrefix === '' ? '' : (namespaces.get(attrPrefix) ?? ''),
        value: attrValues[i] as string,
      })
    }

    const element: XmlElement = {
      name,
      prefix,
      local,
      ns: namespaces.get(prefix) ?? '',
      attrs,
      children: [],
    }
    if (open.length === 0) {
      roots += 1
      if (roots > 1) return null
      root = element
    } else {
      (open[open.length - 1] as XmlElement).children.push(element)
    }
    if (selfClosing) {
      restoreNamespaces(changes, namespaces)
    } else {
      open.push(element)
      declared.push(changes)
    }
  }

  if (open.length > 0 || declared.length > 0 || roots !== 1 || root === null) return null
  return root
}

/** The part as a tree, or null when its bytes cannot be decoded or its markup is not well-formed. */
export const parseXmlPart = (bytes: Uint8Array): XmlElement | null => {
  const decoded = decodeXmlBytes(bytes)
  if (decoded === null) return null
  const start = declarationStart(decoded.text, decoded.encoding)
  if (start < 0) return null
  const root = parseMarkup(decoded.text, start)
  if (root === null) return null
  // `xml:space` and the rest are only well-formed when the xml prefix is the one XML defines; nothing to check
  // further here, the tree already carries the addresses.
  return root
}
