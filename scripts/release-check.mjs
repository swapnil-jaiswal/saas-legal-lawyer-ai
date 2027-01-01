#!/usr/bin/env node
/**
 * Release check for the Arzi repository.
 *
 * A release must not change the generated Word XML by accident. This check builds every sample matter twice through
 * the real export steps (scripts/release-build.mjs), compares the two runs (the build has to be deterministic) and
 * compares every part of the package (the document, the styles, the settings, the header, the footer, the
 * relationships, the content types) with the copy stored for that sample. Nothing inside a run is trimmed: a space a
 * run preserves is compared, character for character, with the stored one.
 *
 * Usage:
 *   node scripts/release-check.mjs --build <module> --template <file> \
 *     --samples <dir> --expected <dir> [--update]
 *
 * The build functions are injected as a module path. The module exports `buildParts(matter, template)`, sync or async,
 * returning either a map of part name to XML, or `{ parts, blocked, invalid }` where `blocked` names the reasons the
 * export gate gave for a document kind it refused, and `invalid` names the ways the sample's own data does not hold
 * together (a stored confirmation that no longer matches the draft, a passage that is not marked). A refused kind
 * stores nothing and is reported, never compared. An invalid reason always fails the run.
 *
 * The sample set is counted, not assumed: a name in `required-samples.txt` with no matter, a matter that the list does
 * not name, and stored XML that belongs to no matter are each reported as a problem, and a problem always fails.
 *
 * Stored XML lives in `<expected>/<sample>/<part>`, one file per part, pretty-printed one element per line, so the
 * difference of a release reads like a normal text diff in a pull request. The stored form is reversible: a space at
 * either end of a run is written as `·`, and a literal dot, a backslash or the letters of an escape are written with a
 * backslash (`\·`, `\\`, `\t`, `\n`, `\r`), so no two different texts have one stored form.
 *
 * The readable form is not the whole story: the exact bytes count too. Each sample stores `sha256.txt`, one line per
 * part with the SHA-256 of the bytes the package would hold, and every part's XML declaration and encoding are checked
 * against those bytes. Two texts that read alike on screen are still two files when their bytes differ.
 *
 * The required sample set is fixed below (`REQUIRED_SAMPLES`), with `required-samples.txt` as its readable copy; the
 * two must agree, and `--update` never changes either, so deleting the list cannot shrink the release check.
 *
 * Exit code 0 when nothing changed, 1 otherwise. A run that passes prints "release-check: ok".
 */

import { createHash } from 'node:crypto'
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const USAGE =
  'usage: node scripts/release-check.mjs --build <module> --template <file> --samples <dir> --expected <dir> [--update]\n'

/** The most differing lines one failing sample prints. */
const MAX_DIFF_LINES = 20

/** The file inside a sample's stored folder that holds the digest of each part. */
export const DIGEST_FILE = 'sha256.txt'

/**
 * The samples a release must keep. This is the set itself, not a copy of it: the file `required-samples.txt` beside
 * the matters is its readable copy, the two must agree, and neither `--update` nor deleting the list can make the
 * check smaller. The folder is the one `npm run release-check` uses; a folder of its own samples keeps its own list.
 */
export const REQUIRED_SAMPLES = Object.freeze(['clean', 'full', 'missing-annexure', 'unknown-template'])

/** The repository this script lives in, so the fixed set above can be tied to its own samples folder. */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRootSamples = join(repoRoot, 'samples', 'matters')
const repoRootExpected = join(repoRoot, 'samples', 'matters', 'expected')

/**
 * The fixed set that applies to a run, or null for a folder of somebody's own samples. The repository's samples
 * folder and its stored copy are the release's own, and the run that compares them must hold every required sample.
 *
 * @param {string} samplesDir
 * @param {string} expectedDir
 * @returns {readonly string[] | null}
 */
export function requiredSetFor(samplesDir, expectedDir) {
  const samples = resolve(samplesDir)
  const expected = resolve(expectedDir)
  return samples === repoRootSamples || expected === repoRootExpected ? REQUIRED_SAMPLES : null
}

/**
 * Split one XML string into open, close and text events in document order, so two documents can be compared position
 * by position. The reader is small on purpose: it only needs the shape a Word part uses, and it never rewrites the
 * text it reads.
 *
 * @param {string} xml
 * @returns {{ kind: 'open' | 'close' | 'text', name: string, attrs: Record<string, string>, text: string }[]}
 */
export function xmlEvents(xml) {
  const events = []
  const stack = []
  const source = String(xml)
  // Every text token is kept as it stands, spaces and all: a space a run preserves is as much a part of the file as
  // the words beside it, so only an empty token is not an event.
  /** @param {string} raw */
  const addText = (raw) => {
    if (raw === '') return
    events.push({ kind: 'text', name: stack.length > 0 ? stack[stack.length - 1] : '', attrs: {}, text: raw })
  }
  let i = 0
  while (i < source.length) {
    const lt = source.indexOf('<', i)
    if (lt === -1) {
      addText(source.slice(i))
      break
    }
    if (lt > i) addText(source.slice(i, lt))
    const gt = tagEnd(source, lt)
    if (gt === -1) {
      addText(source.slice(lt))
      break
    }
    const raw = source.slice(lt, gt + 1)
    i = gt + 1
    if (raw.startsWith('<?')) continue
    if (raw.startsWith('<![CDATA[')) {
      addText(raw.slice(9, raw.endsWith(']]>') ? -3 : -1))
      continue
    }
    if (raw.startsWith('<!')) continue
    if (raw.startsWith('</')) {
      const name = raw.slice(2, -1).trim()
      if (stack.length > 0 && stack[stack.length - 1] === name) stack.pop()
      events.push({ kind: 'close', name, attrs: {}, text: '' })
      continue
    }
    const inner = raw.slice(1, raw.endsWith('/>') ? -2 : -1)
    const name = (/^\s*([^\s/>]+)/.exec(inner) ?? [])[1] ?? ''
    /** @type {Record<string, string>} */
    const attrs = {}
    const attribute = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    let match = attribute.exec(inner)
    while (match) {
      attrs[match[1]] = match[2] !== undefined ? match[2] : match[3]
      match = attribute.exec(inner)
    }
    events.push({ kind: 'open', name, attrs, text: '' })
    if (!raw.endsWith('/>')) stack.push(name)
  }
  return events
}

/**
 * The index of the `>` that closes the tag starting at `start`, skipping any `>` inside an attribute value.
 *
 * @param {string} source
 * @param {number} start
 * @returns {number}
 */
function tagEnd(source, start) {
  let quote = ''
  for (let i = start + 1; i < source.length; i += 1) {
    const char = source[i]
    if (quote) {
      if (char === quote) quote = ''
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '>') return i
  }
  return -1
}

/**
 * The text of one run as a stored file shows it, so that reading the file back gives the same text and no two texts
 * share one stored form.
 *
 * Three characters carry a meaning in the stored form, so each is written with a backslash wherever it stands: a
 * backslash is `\\`, a literal middle dot is `\·`, and a tab, a line break or a carriage return are `\t`, `\n` and
 * `\r`. A space at either end of the text is written as a dot, because trailing-space clean-up and a diff of two lines
 * both lose a space that stands there. A space inside the text stands as itself. Every other character stands as
 * itself, so a page of plain prose reads as it always did.
 *
 * @param {string} text
 * @returns {string}
 */
export function visibleText(text) {
  const source = [...String(text)]
  const isEdgeSpace = (char) => char === ' ' || char === '\t' || char === '\n' || char === '\r' || char === '\f'
    || char === '\v'
  let head = 0
  while (head < source.length && isEdgeSpace(source[head])) head += 1
  let tail = source.length
  while (tail > head && isEdgeSpace(source[tail - 1])) tail -= 1
  /** @param {string} char */
  const show = (char) => {
    if (char === '\\') return '\\\\'
    if (char === '\u00b7') return '\\\u00b7'
    if (char === '\t') return '\\t'
    if (char === '\n') return '\\n'
    if (char === '\r') return '\\r'
    if (char === '\f') return '\\f'
    if (char === '\v') return '\\v'
    return char
  }
  return source
    .map((char, index) => (index < head || index >= tail) && char === ' ' ? '\u00b7' : show(char))
    .join('')
}

/**
 * The text one stored line stands for: the inverse of `visibleText`. A stored file whose line cannot be read back is
 * a hand-edited file, so an unknown escape is an error rather than a guess.
 *
 * @param {string} stored
 * @returns {string}
 */
export function textFromStored(stored) {
  const source = [...String(stored)]
  let text = ''
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]
    if (char === '\\') {
      const next = source[i + 1]
      if (next === undefined) throw new Error('release-check: a stored text ends with a backslash')
      i += 1
      if (next === '\u00b7') text += '\u00b7'
      else if (next === 't') text += '\t'
      else if (next === 'n') text += '\n'
      else if (next === 'r') text += '\r'
      else if (next === 'f') text += '\f'
      else if (next === 'v') text += '\v'
      else if (next === '\\') text += '\\'
      else throw new Error(`release-check: a stored text holds the escape \\${next}`)
      continue
    }
    text += char === '\u00b7' ? ' ' : char
  }
  return text
}

/** The bytes a part holds in the package: the UTF-8 encoding of its text. */
function partBytes(xml) {
  return Buffer.from(String(xml), 'utf8')
}

/** The SHA-256 of the bytes a part holds, as the stored digest file records it. */
function partDigest(xml) {
  return createHash('sha256').update(partBytes(xml)).digest('hex')
}

/**
 * Every way a part's own bytes and declaration do not hold together. The declaration has to name the encoding the
 * bytes are in, and the bytes have to be that encoding and decode back to the same text; a part that says UTF-16 over
 * UTF-8 bytes is a file no reader accepts, and a text that does not survive its own bytes is not the file the package
 * would hold. A part with no declaration is legal XML, so nothing is claimed and nothing is checked.
 *
 * @param {string} part
 * @param {string} xml
 * @returns {string[]}
 */
export function partProblems(part, xml) {
  const source = String(xml)
  const problems = []
  const bytes = partBytes(source)
  let utf8 = null
  try {
    utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    problems.push(`${part} is not valid UTF-8`)
  }
  // A lone surrogate, or any other text whose bytes do not read back as the same text, is not a part that can be
  // written and read again: it would print something else.
  if (utf8 !== null && utf8 !== source) problems.push(`${part} does not read back as the text it holds`)
  if (source.startsWith('\ufeff')) problems.push(`${part} starts with a byte-order mark, which its declaration does not cover`)
  const declaration = /^<\?xml(\s[^?]*)?\?>/.exec(source)
  if (declaration === null) {
    // A declaration anywhere but the first character is not a declaration a reader accepts.
    if (source.includes('<?xml')) problems.push(`${part} holds an XML declaration that is not its first characters`)
    return problems
  }
  /** @type {Record<string, string>} */
  const attributes = {}
  for (const match of (declaration[1] ?? '').matchAll(/([A-Za-z][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attributes[match[1]] = match[2] !== undefined ? match[2] : match[3]
  }
  if (attributes.version !== '1.0') problems.push(`${part} declares version ${attributes.version ?? '(none)'}`)
  for (const name of Object.keys(attributes)) {
    if (name !== 'version' && name !== 'encoding' && name !== 'standalone') {
      problems.push(`${part} puts ${name} in its XML declaration`)
    }
  }
  if (attributes.standalone !== undefined && attributes.standalone !== 'yes' && attributes.standalone !== 'no') {
    problems.push(`${part} declares standalone=${attributes.standalone}`)
  }
  if (attributes.encoding === undefined) {
    problems.push(`${part} declares no encoding`)
    return problems
  }
  const label = attributes.encoding.trim().toLowerCase()
  /** @type {string} */
  let asDeclared
  try {
    asDeclared = new TextDecoder(label, { fatal: true }).decode(bytes)
  } catch (error) {
    problems.push(`${part} declares encoding ${attributes.encoding}, which its bytes are not (${error.message})`)
    return problems
  }
  if (asDeclared !== source) {
    problems.push(`${part} declares encoding ${attributes.encoding}, and its bytes do not decode as that encoding`)
  }
  return problems
}

/**
 * Pretty-print one XML part: one element per line, indented by nesting depth, text kept on its own line (escaped
 * text stays escaped, and a space at either end of a run stays visible as a dot). The output is stable, so
 * pretty-printing twice gives the same string, and a stored copy is written in this form so a difference shows as
 * one changed line per element.
 *
 * Nothing inside a run is trimmed: a run of one space and a run of two are two different lines. The only text left
 * out is the whitespace an element holds *beside* its child elements (`<Types>\n  <Default .../>`), which no reader
 * of a Word package prints and which would otherwise put one blank line between every element.
 *
 * @param {string} xml
 * @returns {string}
 */
export function prettyXml(xml) {
  const source = String(xml)
  /** @type {{ kind: 'markup' | 'text', depth: number, body: string, frame: number }[]} */
  const items = []
  /** @type {{ id: number, elementChild: boolean }[]} */
  const frames = []
  /** @type {Map<number, { id: number, elementChild: boolean }>} */
  const frameById = new Map()
  let nextId = 1
  let depth = 0
  let i = 0
  const pushMarkup = (body) => {
    items.push({ kind: 'markup', depth: Math.max(depth, 0), body, frame: 0 })
  }
  const pushText = (body) => {
    if (body === '') return
    const top = frames[frames.length - 1]
    items.push({ kind: 'text', depth: Math.max(depth, 0), body, frame: top === undefined ? -1 : top.id })
  }
  while (i < source.length) {
    const lt = source.indexOf('<', i)
    if (lt === -1) {
      pushText(source.slice(i))
      break
    }
    if (lt > i) pushText(source.slice(i, lt))
    const gt = tagEnd(source, lt)
    if (gt === -1) {
      pushText(source.slice(lt))
      break
    }
    const raw = source.slice(lt, gt + 1)
    i = gt + 1
    const closing = raw.startsWith('</')
    if (closing) {
      depth = Math.max(depth - 1, 0)
      frames.pop()
    }
    pushMarkup(raw.trim())
    const selfClosing = raw.endsWith('/>') || raw.startsWith('<?') || raw.startsWith('<!')
    if (!closing && !raw.startsWith('<?') && !raw.startsWith('<!')) {
      // Any child element, self-closing or not, means this element holds elements beside its text.
      const parent = frames[frames.length - 1]
      if (parent !== undefined) parent.elementChild = true
    }
    if (!closing && !selfClosing) {
      const frame = { id: nextId, elementChild: false }
      nextId += 1
      frames.push(frame)
      frameById.set(frame.id, frame)
      depth += 1
    }
  }
  const significant = items.filter((item) => {
    if (item.kind === 'markup') return true
    if (item.body.trim() !== '') return true
    const frame = frameById.get(item.frame)
    // Whitespace outside every element, or beside an element's child elements, is not printed by Word; whitespace
    // that is a run's whole text is.
    return frame !== undefined && !frame.elementChild
  })
  return significant
    .map((item) => `${'  '.repeat(item.depth)}${item.kind === 'text' ? visibleText(item.body) : item.body}`)
    .join('\n')
}

/**
 * Every place where two XML strings differ, as element and attribute names. A text change is reported against the
 * element that holds the text and has no attribute. A repeated difference is reported once.
 *
 * @param {string} before
 * @param {string} after
 * @returns {{ element: string, attribute: string | null }[]}
 */
export function diffXml(before, after) {
  const left = xmlEvents(before)
  const right = xmlEvents(after)
  /** @type {{ element: string, attribute: string | null }[]} */
  const changes = []
  const seen = new Set()
  /**
   * @param {string} element
   * @param {string | null} attribute
   */
  const report = (element, attribute) => {
    const name = element || '(unnamed)'
    const key = `${name}\u0000${attribute === null ? '' : attribute}`
    if (seen.has(key)) return
    seen.add(key)
    changes.push({ element: name, attribute })
  }
  const total = Math.max(left.length, right.length)
  for (let i = 0; i < total; i += 1) {
    const a = left[i]
    const b = right[i]
    if (!a) {
      report(b.name, null)
      continue
    }
    if (!b) {
      report(a.name, null)
      continue
    }
    if (a.kind !== b.kind || a.name !== b.name) {
      report(a.kind === 'text' ? '(text)' : a.name, null)
      continue
    }
    if (a.kind === 'open') {
      const keys = [...new Set([...Object.keys(a.attrs), ...Object.keys(b.attrs)])].sort()
      for (const key of keys) {
        if (a.attrs[key] !== b.attrs[key]) report(a.name, key)
      }
      continue
    }
    if (a.kind === 'text' && a.text !== b.text) report(a.name, null)
  }
  return changes
}

/**
 * The first differing lines of two stored parts, at most `limit` of them. Both sides are already in the stored form
 * (prettyXml), so the lines are compared as they stand. Lines that stand in the same place are paired, so a changed
 * margin reads as one `-` line and one `+` line rather than two unrelated blocks.
 *
 * @param {string} before
 * @param {string} after
 * @param {number} limit
 * @returns {{ rows: { sign: '-' | '+', text: string }[], omitted: number }}
 */
export function changedLines(before, after, limit = MAX_DIFF_LINES) {
  const a = String(before) === '' ? [] : String(before).split('\n')
  const b = String(after) === '' ? [] : String(after).split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1
    endB -= 1
  }
  const midA = a.slice(start, endA)
  const midB = b.slice(start, endB)
  /** @type {{ sign: '-' | '+', text: string }[]} */
  const rows = []
  let differing = 0
  const total = Math.max(midA.length, midB.length)
  for (let i = 0; i < total; i += 1) {
    const before_ = midA[i]
    const after_ = midB[i]
    if (before_ === after_) continue
    if (before_ !== undefined) differing += 1
    if (after_ !== undefined) differing += 1
    if (rows.length < limit && before_ !== undefined) rows.push({ sign: '-', text: before_ })
    if (rows.length < limit && after_ !== undefined) rows.push({ sign: '+', text: after_ })
  }
  return { rows, omitted: Math.max(differing - rows.length, 0) }
}

/** The name of the outermost element of a part, used when a whole part moves. */
function rootName(xml) {
  const open = xmlEvents(xml).find((event) => event.kind === 'open')
  return open ? open.name : '(part)'
}

/** A part name is a relative path under the sample's folder, so each segment is checked before it is joined. */
function partFile(dir, part) {
  const segments = String(part).split('/')
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..' || !/^[A-Za-z0-9._[\]-]+$/.test(segment)) {
      throw new Error(`release-check: unsafe part name ${part}`)
    }
  }
  // The file keeps the part's own name, `word/document.xml` and `_rels/.rels` alike, so a stored part is found by the
  // name the package uses and never by a name this script made up.
  return join(dir, ...segments)
}

/** Read the stored XML of one sample: part name to XML, empty when the sample has no stored file. */
function readStored(dir) {
  /** @type {Record<string, string>} */
  const parts = {}
  if (!existsSync(dir)) return parts
  const walk = (current, prefix) => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry)
      if (statSync(full).isDirectory()) {
        walk(full, prefix === '' ? entry : `${prefix}/${entry}`)
        continue
      }
      // The digest file sits beside the parts, not among them, and is read on its own.
      if (prefix === '' && entry === DIGEST_FILE) continue
      const part = prefix === '' ? entry : `${prefix}/${entry}`
      const body = readFileSync(full, 'utf8')
      // One newline ends the file; everything before it, spaces included, is the stored part.
      parts[part] = body.endsWith('\n') ? body.slice(0, -1) : body
    }
  }
  walk(dir, '')
  return parts
}

/**
 * Read the digests a sample stored: part name to SHA-256 of the bytes that part holds. A stored part with no digest
 * cannot be vouched for, so a sample whose digest file is missing or unreadable keeps every part unmatched and the
 * comparison reports it.
 *
 * @param {string} dir
 * @returns {{ digests: Record<string, string>, problems: string[] }}
 */
function readDigests(dir) {
  /** @type {Record<string, string>} */
  const digests = {}
  const problems = []
  const file = join(dir, DIGEST_FILE)
  if (!existsSync(file)) return { digests, problems }
  const lines = readFileSync(file, 'utf8').split('\n')
  for (const line of lines) {
    if (line === '') continue
    const match = /^([0-9a-f]{64}) {2}(\S.*)$/.exec(line)
    if (match === null) {
      problems.push(`a stored digest line in ${file} does not read as "<sha256>  <part>": ${JSON.stringify(line)}`)
      continue
    }
    if (Object.prototype.hasOwnProperty.call(digests, match[2])) problems.push(`the part ${match[2]} has two stored digests`)
    digests[match[2]] = match[1]
  }
  return { digests, problems }
}

/**
 * Write the current XML of one sample, its digest file and drop a stored part that no longer exists. Nothing stored
 * for no parts. The digest file is written beside the parts, one line per part, so a change to a byte shows as one
 * changed line.
 *
 * @param {string} dir
 * @param {Record<string, string>} parts
 * @param {Record<string, string>} digests
 */
function storeSample(dir, parts, digests) {
  if (Object.keys(parts).length === 0) {
    rmSync(dir, { recursive: true, force: true })
    return
  }
  const keep = new Set()
  for (const [part, xml] of Object.entries(parts)) {
    const file = partFile(dir, part)
    keep.add(file)
    mkdirSync(dirname(file), { recursive: true })
    // `parts` is already in the stored form, so it is written as it stands: printing it again would nest one
    // indentation inside another and lose nothing but make the file unreadable.
    writeFileSync(file, `${xml}\n`)
  }
  const digestFile = join(dir, DIGEST_FILE)
  keep.add(digestFile)
  const lines = Object.keys(parts).sort().map((part) => `${digests[part]}  ${part}`)
  writeFileSync(digestFile, `${lines.join('\n')}\n`)
  if (!existsSync(dir)) return
  const walk = (current) => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry)
      if (statSync(full).isDirectory()) {
        walk(full)
        try {
          rmdirSync(full)
        } catch {
          // Not empty: another part is stored below it.
        }
        continue
      }
      if (!keep.has(full)) rmSync(full, { force: true })
    }
  }
  walk(dir)
}

/**
 * Compare two maps of part name to XML and report every difference, with the first changed lines of each part. The
 * readable forms are compared first, then the digests of the bytes behind them: a part whose bytes moved while its
 * readable form stayed the same is a change too, and a part with no stored digest cannot be vouched for.
 *
 * @param {Record<string, string>} stored
 * @param {Record<string, string>} current
 * @param {Record<string, string>} [storedDigests]
 * @param {Record<string, string>} [currentDigests]
 */
function diffParts(stored, current, storedDigests = {}, currentDigests = {}) {
  const parts = [...new Set([
    ...Object.keys(stored), ...Object.keys(current), ...Object.keys(storedDigests), ...Object.keys(currentDigests),
  ])].sort()
  /** @type {{ part: string, element: string, attribute: string | null }[]} */
  const changes = []
  /** @type {{ part: string, modified: { sign: '-' | '+', text: string }[], omitted: number }[]} */
  const diffs = []
  for (const part of parts) {
    const before = stored[part]
    const after = current[part]
    if (before === undefined && after === undefined) {
      // A stored digest for a part that is not stored: the digest names a file nobody can read.
      changes.push({ part, element: '(no stored part)', attribute: null })
      continue
    }
    if (before === undefined) {
      changes.push({ part, element: rootName(after), attribute: null })
      diffs.push({ part, modified: changedLines('', after).rows, omitted: 0 })
      continue
    }
    if (after === undefined) {
      changes.push({ part, element: rootName(before), attribute: null })
      diffs.push({ part, modified: changedLines(before, '').rows, omitted: 0 })
      continue
    }
    // Both sides are in the stored form, so a difference of one space, one attribute or one element is a difference.
    if (before !== after) {
      const found = diffXml(before, after)
      for (const change of found) changes.push({ part, ...change })
      // A difference outside the elements, such as the declaration, is a difference all the same.
      if (found.length === 0) changes.push({ part, element: '(outside the elements)', attribute: null })
      const { rows, omitted: dropped } = changedLines(before, after)
      if (rows.length > 0) diffs.push({ part, modified: rows, omitted: dropped })
      continue
    }
    // The readable forms agree; the bytes behind them still have to agree, and each side has to carry its digest.
    if (storedDigests[part] === currentDigests[part]) continue
    changes.push({ part, element: rootName(after), attribute: null })
    diffs.push({
      part,
      modified: [
        { sign: '-', text: `sha256 ${storedDigests[part] ?? '(none)'}  ${part}` },
        { sign: '+', text: `sha256 ${currentDigests[part] ?? '(none)'}  ${part}` },
      ],
      omitted: 0,
    })
  }
  return { changes, diffs }
}

/**
 * The files a module reads when it is imported: its own file and every file a relative import names, followed
 * recursively, so a change in a helper is a change in the module that imports it.
 *
 * @param {string} entry absolute path
 * @returns {Set<string>}
 */
function moduleFiles(entry) {
  /** @type {Set<string>} */
  const seen = new Set()
  /** @type {string[]} */
  const queue = [entry]
  while (queue.length > 0) {
    const file = queue.pop()
    if (file === undefined || seen.has(file)) continue
    seen.add(file)
    let source
    try {
      source = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    /** @type {RegExpExecArray | null} */
    let match
    const patterns = [
      /\b(?:import|export)\s+(?:[^'"`;]*?\bfrom\s+)?['"]([^'"]+)['"]/g,
      /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    ]
    for (const pattern of patterns) {
      while ((match = pattern.exec(source)) !== null) {
        const specifier = match[1]
        if (specifier === undefined) continue
        const target = resolveDependency(file, specifier)
        if (target !== null && !seen.has(target)) queue.push(target)
      }
    }
  }
  return seen
}

/**
 * Resolve a relative or absolute import specifier to a file, trying the extensions Node and TypeScript use.
 *
 * @param {string} fromFile
 * @param {string} specifier
 * @returns {string | null}
 */
function resolveDependency(fromFile, specifier) {
  if (!specifier.startsWith('.') && !specifier.startsWith('/') && !specifier.startsWith('file:')) return null
  const target = specifier.startsWith('file:') ? fileURLToPath(specifier) : resolve(dirname(fromFile), specifier)
  const candidates = [
    target, `${target}.mjs`, `${target}.js`, `${target}.cjs`, `${target}.ts`, `${target}.json`,
    join(target, 'index.mjs'), join(target, 'index.js'), join(target, 'index.ts'),
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

/**
 * One digest over the contents of every file in the set; a change of one file changes the digest.
 *
 * @param {Set<string>} files
 * @returns {string}
 */
function moduleDigest(files) {
  const hash = createHash('sha256')
  for (const file of [...files].sort()) {
    hash.update(file)
    hash.update('\0')
    try {
      hash.update(readFileSync(file))
    } catch {
      hash.update('(missing)')
    }
    hash.update('\0')
  }
  return hash.digest('hex')
}

/**
 * Rewrite every relative import that names a file in the graph to the copy's file URL, so the copied graph reloads
 * every changed dependency under a URL Node has not cached.
 *
 * @param {string} source
 * @param {string} fromFile
 * @param {Map<string, string>} copies original path to copied path
 * @returns {string}
 */
function rewriteGraphImports(source, fromFile, copies) {
  const pattern = /\b((?:import|export)\s+(?:[^'"`;]*?\bfrom\s+)?|import\s*\(\s*)['"]([^'"]+)['"]/g
  return source.replace(pattern, (whole, prefix, specifier) => {
    const dependency = resolveDependency(fromFile, specifier)
    const copy = dependency === null ? undefined : copies.get(dependency)
    if (copy === undefined) return whole
    return `${prefix}${JSON.stringify(pathToFileURL(copy).href)}`
  })
}

/**
 * Import a fresh copy of the module graph under a fresh URL. A plain module with no relative imports is imported
 * directly with a new query, so its own path (and any `import.meta.url` it reads) stays the real file. A graph with
 * relative imports is copied to a temporary folder with each relative import pointed at its copy, because Node caches
 * an imported file under its own URL and would otherwise hand back the old helper.
 *
 * @param {string} absolute
 * @param {Set<string>} files
 * @param {number} count
 * @returns {Promise<Record<string, unknown>>}
 */
async function importFresh(absolute, files, count) {
  if (files.size <= 1) {
    return /** @type {Promise<Record<string, unknown>>} */ (import(`${pathToFileURL(absolute).href}?release-check=${count}`))
  }
  const dir = mkdtempSync(join(tmpdir(), 'arzi-release-check-'))
  try {
    const modules = join(repoRoot, 'node_modules')
    if (existsSync(modules)) {
      try {
        symlinkSync(modules, join(dir, 'node_modules'), 'dir')
      } catch {
        // A missing link only matters for a bare import; the copied graph still loads node builtins.
      }
    }
    /** @type {Map<string, string>} */
    const copies = new Map()
    let index = 0
    for (const file of [...files].sort()) {
      index += 1
      copies.set(file, join(dir, `${index}${file.endsWith('.json') ? '.json' : '.mjs'}`))
    }
    for (const [file, copy] of copies) {
      const source = readFileSync(file, 'utf8')
      writeFileSync(copy, file.endsWith('.json') ? source : rewriteGraphImports(source, file, copies))
    }
    const entryCopy = copies.get(absolute)
    if (entryCopy === undefined) throw new Error(`release-check: could not copy ${absolute}`)
    const loaded = await import(pathToFileURL(entryCopy).href)
    return /** @type {Record<string, unknown>} */ (loaded)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Import the injected build module once for the same contents, so repeated checks reuse the module and its own
 * caches. The contents are the module file and every file it imports, so a rewritten module or a rewritten helper is
 * imported again and a check never compares against stale output.
 *
 * @param {string} path
 */
let importCount = 0
const buildImports = new Map()
async function importBuild(path) {
  const absolute = resolve(path)
  const files = moduleFiles(absolute)
  const digest = moduleDigest(files)
  const cached = buildImports.get(absolute)
  if (cached !== undefined && cached.digest === digest) return cached.module
  importCount += 1
  const module = importFresh(absolute, files, importCount)
  const entry = { digest, module }
  buildImports.set(absolute, entry)
  try {
    return await module
  } catch (error) {
    if (buildImports.get(absolute) === entry) buildImports.delete(absolute)
    throw error
  }
}

/**
 * One call of buildParts, normalised to `{ parts, blocked }`. A module that returns a map of part name to XML is read
 * as parts with nothing blocked, so a small test module stays a plain object.
 */
async function buildOnce(buildParts, matter, template) {
  const result = await buildParts(matter, template)
  /** @type {Record<string, string>} */
  const parts = {}
  /** @type {string[]} */
  let blocked = []
  /** @type {string[]} */
  let invalid = []
  if (result instanceof Map) {
    for (const [name, xml] of result.entries()) parts[String(name)] = String(xml)
    return { parts, blocked, invalid }
  }
  if (result !== null && typeof result === 'object' && Array.isArray(result.blocked)) {
    blocked = result.blocked.map((reason) => String(reason))
    // A reason the build gives for the sample's own data not holding together, as against a document kind the gate
    // refuses: this is always a failure, never a quiet report.
    if (Array.isArray(result.invalid)) invalid = result.invalid.map((reason) => String(reason))
    const raw = result.parts instanceof Map ? [...result.parts.entries()] : Object.entries(result.parts ?? {})
    for (const [name, xml] of raw) parts[String(name)] = String(xml)
    return { parts, blocked, invalid }
  }
  for (const [name, xml] of Object.entries(result ?? {})) parts[String(name)] = String(xml)
  return { parts, blocked, invalid }
}

/**
 * The sample names the folder holds, checked against the folder itself: a file listed as required must have its
 * matter, a matter must be listed when a list exists, and stored XML must belong to a matter that is still there.
 * A sample set that quietly lost an input keeps passing unless it is counted, so every gap is a problem.
 *
 * The required set (`REQUIRED_SAMPLES`) is the set itself, not a copy: for the repository's own samples the run must
 * hold every name in it, and `required-samples.txt` must name exactly those and no others. A folder of somebody's own
 * samples keeps its own list, and the fixed set does not apply to it.
 *
 * @param {{ samplesDir: string, expectedDir: string, names: string[], required?: readonly string[] | null }} o
 * @returns {string[]}
 */
function sampleProblems(o) {
  const problems = []
  const listFile = join(o.samplesDir, 'required-samples.txt')
  const required = o.required === undefined ? requiredSetFor(o.samplesDir, o.expectedDir) : o.required
  const set = new Set(o.names)
  if (required !== null && required !== undefined) {
    for (const name of required) {
      if (!set.has(name)) problems.push(`the required sample ${name} has no ${name}.json in ${o.samplesDir}`)
    }
  }
  if (existsSync(listFile)) {
    const listed = readFileSync(listFile, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'))
    for (const name of listed) {
      if (!set.has(name)) problems.push(`the required sample ${name} has no ${name}.json in ${o.samplesDir}`)
    }
    for (const name of o.names) {
      if (!listed.includes(name)) problems.push(`the sample ${name} is not in required-samples.txt in ${o.samplesDir}`)
    }
    if (required !== null && required !== undefined) {
      // The readable copy has to name the fixed set and nothing beside it: a shortened list would otherwise shrink
      // the check on the next reader's machine.
      for (const name of required) {
        if (!listed.includes(name)) problems.push(`required-samples.txt in ${o.samplesDir} does not name the required sample ${name}`)
      }
      for (const name of listed) {
        if (!required.includes(name)) problems.push(`required-samples.txt in ${o.samplesDir} names ${name}, which the check does not require`)
      }
    }
  } else if (required !== null && required !== undefined) {
    problems.push(`the readable copy of the required set, required-samples.txt, is missing from ${o.samplesDir}`)
  }
  if (existsSync(o.expectedDir)) {
    const names = new Set(o.names)
    for (const entry of readdirSync(o.expectedDir)) {
      if (!statSync(join(o.expectedDir, entry)).isDirectory()) continue
      if (!names.has(entry)) problems.push(`stored XML for ${entry} has no ${entry}.json in ${o.samplesDir}`)
    }
  }
  return problems
}

/**
 * Build every sample twice, compare the two runs and compare with the stored XML. With `update`, the current XML is
 * stored instead and the sample counts as ok. A sample the gate blocks stores nothing: its reasons are reported, and
 * stored XML that the sample no longer produces is a change like any other.
 *
 * @param {{ build: string, template: string, samples: string, expected: string, update?: boolean }} options
 * @returns {Promise<{ ok: boolean, problems: string[], samples: { name: string, deterministic: boolean,
 *   missing: boolean, blocked?: string[], invalid?: string[], changes: { part: string, element: string,
 *   attribute: string | null }[], diffs?: { part: string, modified: { sign: '-' | '+', text: string }[],
 *   omitted: number }[] }[] }>}
 */
export async function runReleaseCheck(options) {
  const { build, template, samples, expected } = options ?? {}
  const paths = { build, template, samples, expected }
  for (const [key, value] of Object.entries(paths)) {
    if (typeof value !== 'string' || value === '') throw new Error(`release-check needs a ${key} path`)
  }
  const templateData = JSON.parse(readFileSync(template, 'utf8'))
  const buildModule = await importBuild(build)
  const buildParts = buildModule.buildParts
  if (typeof buildParts !== 'function') throw new Error('release-check: the build module does not export buildParts')

  const names = readdirSync(samples)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort()
  // A folder with no sample passes nothing: say so rather than print ok over an empty comparison.
  if (names.length === 0) throw new Error(`release-check: no sample matters in ${samples}`)

  const problems = sampleProblems({ samplesDir: samples, expectedDir: expected, names })

  /** @type {{ ok: boolean, problems: string[], samples: { name: string, deterministic: boolean,
   *   missing: boolean, blocked?: string[], invalid?: string[], changes: { part: string, element: string,
   *   attribute: string | null }[], diffs?: { part: string, modified: { sign: '-' | '+', text: string }[],
   *   omitted: number }[] }[] }} */
  const report = { ok: problems.length === 0, problems, samples: [] }
  for (const name of names) {
    const matter = JSON.parse(readFileSync(join(samples, `${name}.json`), 'utf8'))
    const first = await buildOnce(buildParts, matter, templateData)
    const second = await buildOnce(buildParts, matter, templateData)
    const deterministic =
      JSON.stringify(first.parts) === JSON.stringify(second.parts) &&
      JSON.stringify(first.blocked) === JSON.stringify(second.blocked) &&
      JSON.stringify(first.invalid) === JSON.stringify(second.invalid)

    /** @param {Partial<{ missing: boolean, changes: unknown[], diffs: unknown[], invalid: string[] }>} extra */
    const entry = (extra = {}) => {
      const { invalid: extraInvalid = [], ...rest } = extra
      const sample = { name, deterministic, missing: false, changes: [], ...rest }
      // An empty list of differences is left out, so a passing sample keeps the report shape it always had.
      if (Array.isArray(sample.diffs) && sample.diffs.length === 0) delete sample.diffs
      if (first.blocked.length > 0) sample.blocked = first.blocked
      const invalid = [...first.invalid, ...extraInvalid]
      if (invalid.length > 0) sample.invalid = invalid
      report.samples.push(sample)
      if (!deterministic) report.ok = false
      // The sample's own data does not hold together: the file it would produce is not the one it says it is.
      if (invalid.length > 0) report.ok = false
      // A template the app cannot read blocks every sample: that is a broken template file, never a quiet pass.
      if (first.blocked.some((reason) => reason.includes('template_invalid'))) report.ok = false
      return sample
    }

    const storedDir = join(expected, name)
    const stored = readStored(storedDir)
    const storedDigestFile = readDigests(storedDir)
    /** @type {Record<string, string>} */
    const current = {}
    /** @type {Record<string, string>} */
    const currentDigests = {}
    /** @type {string[]} */
    const partInvalid = []
    // The stored copy is pretty-printed, so the current XML is put in the same form before the two are compared. Every
    // part is also checked against its own bytes and declaration, and its bytes are digested, because the readable
    // form cannot show a byte that reads alike.
    for (const [part, xml] of Object.entries(first.parts)) {
      partInvalid.push(...partProblems(part, xml))
      current[part] = prettyXml(xml)
      currentDigests[part] = partDigest(xml)
    }
    // A fault in the stored digest file is a finding about the stored copy, not about the output, so --update repairs
    // it rather than being refused by it.
    const invalid = [...storedDigestFile.problems, ...partInvalid]
    const hasParts = Object.keys(current).length > 0

    if (options.update) {
      // A part whose bytes or declaration are wrong is never stored: the check fails and the old copy stays, so a
      // broken release cannot be blessed by running --update once.
      if (partInvalid.length > 0) {
        entry({ invalid: partInvalid })
        continue
      }
      // A sample set that is already refused stores nothing either: what --update writes is the next run's truth.
      if (problems.length === 0) storeSample(storedDir, current, currentDigests)
      entry()
      continue
    }

    if (!hasParts) {
      // Nothing builds, so nothing is stored: the reasons are the report, not a failure.
      if (Object.keys(stored).length > 0 || Object.keys(storedDigestFile.digests).length > 0) {
        const { changes, diffs } = diffParts(stored, {}, storedDigestFile.digests, {})
        entry({ changes, diffs, invalid })
        report.ok = false
      } else {
        entry({ invalid })
      }
      continue
    }

    if (Object.keys(stored).length === 0 || Object.keys(storedDigestFile.digests).length === 0) {
      entry({ missing: true, invalid })
      report.ok = false
      continue
    }

    const { changes, diffs } = diffParts(stored, current, storedDigestFile.digests, currentDigests)
    entry({ changes, diffs, invalid })
    if (changes.length > 0) report.ok = false
  }
  return report
}

/** Read the command line. */
function parseArgs(argv) {
  const args = { update: false }
  const keys = { '--build': 'build', '--template': 'template', '--samples': 'samples', '--expected': 'expected' }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    if (flag === '--update') {
      args.update = true
      continue
    }
    const key = keys[flag]
    if (!key) throw new Error(`release-check: unknown argument ${flag}`)
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) throw new Error(`release-check: ${flag} needs a path`)
    args[key] = value
    i += 1
  }
  return args
}

/**
 * Print a report: the sample, the part and element that moved, then the first differing lines so the change can be
 * read where it happens. At most MAX_DIFF_LINES lines are printed for one sample.
 */
function printReport(report) {
  for (const problem of report.problems ?? []) console.log(`${problem}`)
  for (const sample of report.samples) {
    for (const reason of sample.blocked ?? []) {
      console.log(`${sample.name}: blocked by the gate (${reason}), nothing stored`)
    }
    for (const reason of sample.invalid ?? []) {
      console.log(`${sample.name}: the sample's own data does not hold (${reason})`)
    }
    if (sample.missing) console.log(`${sample.name}: no stored XML, run with --update once and review it`)
    if (!sample.deterministic) console.log(`${sample.name}: two runs gave different XML`)
    for (const change of sample.changes) {
      const where = change.attribute === null ? `element ${change.element}` : `attribute ${change.attribute} on ${change.element}`
      console.log(`${sample.name}: ${change.part} changed, ${where}`)
    }
    let printed = 0
    for (const diff of sample.diffs ?? []) {
      if (printed >= MAX_DIFF_LINES) break
      console.log(`${sample.name}: ${diff.part} first differing lines`)
      for (const row of diff.modified) {
        if (printed >= MAX_DIFF_LINES) break
        console.log(`  ${row.sign} ${row.text}`)
        printed += 1
      }
      if (diff.omitted > 0) console.log(`  ... ${diff.omitted} more differing lines in ${diff.part}`)
    }
  }
  if (report.ok) console.log('release-check: ok')
}

async function main(argv) {
  let args
  try {
    args = parseArgs(argv)
  } catch (error) {
    process.stderr.write(`${error.message}\n${USAGE}`)
    process.exitCode = 1
    return
  }
  if (!args.build || !args.template || !args.samples || !args.expected) {
    process.stderr.write(USAGE)
    process.exitCode = 1
    return
  }
  let report
  try {
    report = await runReleaseCheck(args)
  } catch (error) {
    process.stderr.write(`release-check: ${error.message}\n`)
    process.exitCode = 1
    return
  }
  printReport(report)
  process.exitCode = report.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main(process.argv.slice(2))
}
