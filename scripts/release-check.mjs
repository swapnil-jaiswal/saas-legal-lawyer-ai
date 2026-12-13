#!/usr/bin/env node
/**
 * Release check for the Arzi repository.
 *
 * A release must not change the generated Word XML by accident. This check builds every sample matter twice through
 * the real export steps (scripts/release-build.mjs), compares the two runs (the build has to be deterministic) and
 * compares `word/document.xml` with the copy stored for that sample.
 *
 * Usage:
 *   node scripts/release-check.mjs --build <module> --template <file> \
 *     --samples <dir> --expected <dir> [--update]
 *
 * The build functions are injected as a module path. The module exports `buildParts(matter, template)`, sync or async,
 * returning either a map of part name to XML, or `{ parts, blocked }` where `blocked` names the reasons the export gate
 * gave for a document kind it refused. A refused kind stores nothing and is reported, never compared.
 *
 * Stored XML lives in `<expected>/<sample>/<part>.xml`, one file per part, pretty-printed one element per line, so the
 * difference of a release reads like a normal text diff in a pull request.
 *
 * Exit code 0 when nothing changed, 1 otherwise. A run that passes prints "release-check: ok".
 */

import {
  existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const USAGE =
  'usage: node scripts/release-check.mjs --build <module> --template <file> --samples <dir> --expected <dir> [--update]\n'

/** The most differing lines one failing sample prints. */
const MAX_DIFF_LINES = 20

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
  /** @param {string} raw */
  const addText = (raw) => {
    if (!raw.trim()) return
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
 * Pretty-print one XML part: one element per line, indented by nesting depth, text kept on its own line (escaped
 * text stays escaped). The output is stable, so pretty-printing twice gives the same string, and a stored copy is
 * written in this form so a difference shows as one changed line per element.
 *
 * @param {string} xml
 * @returns {string}
 */
export function prettyXml(xml) {
  const source = String(xml)
  const lines = []
  let depth = 0
  let i = 0
  const push = (line) => {
    if (line.trim() === '') return
    lines.push(`${'  '.repeat(Math.max(depth, 0))}${line.trim()}`)
  }
  while (i < source.length) {
    const lt = source.indexOf('<', i)
    if (lt === -1) {
      push(source.slice(i))
      break
    }
    if (lt > i) push(source.slice(i, lt))
    const gt = tagEnd(source, lt)
    if (gt === -1) {
      push(source.slice(lt))
      break
    }
    const raw = source.slice(lt, gt + 1)
    i = gt + 1
    const closing = raw.startsWith('</')
    if (closing) depth = Math.max(depth - 1, 0)
    push(raw)
    const selfClosing = raw.endsWith('/>') || raw.startsWith('<?') || raw.startsWith('<!')
    if (!closing && !selfClosing) depth += 1
  }
  return lines.join('\n')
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
 * The first differing lines of two XML strings, pretty-printed, at most `limit` of them. Lines that stand in the same
 * place are paired, so a changed margin reads as one `-` line and one `+` line rather than two unrelated blocks.
 *
 * @param {string} before
 * @param {string} after
 * @param {number} limit
 * @returns {{ rows: { sign: '-' | '+', text: string }[], omitted: number }}
 */
export function changedLines(before, after, limit = MAX_DIFF_LINES) {
  const a = prettyXml(before).split('\n')
  const b = prettyXml(after).split('\n')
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
  const name = part.endsWith('.xml') ? part : `${part}.xml`
  return join(dir, ...name.split('/'))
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
      if (!entry.endsWith('.xml')) continue
      const part = prefix === '' ? entry : `${prefix}/${entry}`
      parts[part] = readFileSync(full, 'utf8')
    }
  }
  walk(dir, '')
  return parts
}

/** Write the current XML of one sample and drop a stored part that no longer exists. Nothing stored for no parts. */
function storeSample(dir, parts) {
  if (Object.keys(parts).length === 0) {
    rmSync(dir, { recursive: true, force: true })
    return
  }
  const keep = new Set()
  for (const [part, xml] of Object.entries(parts)) {
    const file = partFile(dir, part)
    keep.add(file)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, `${prettyXml(xml).trimEnd()}\n`)
  }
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

/** Compare two maps of part name to XML and report every difference, with the first changed lines of each part. */
function diffParts(stored, current) {
  const parts = [...new Set([...Object.keys(stored), ...Object.keys(current)])].sort()
  /** @type {{ part: string, element: string, attribute: string | null }[]} */
  const changes = []
  /** @type {{ part: string, modified: { sign: '-' | '+', text: string }[], omitted: number }[]} */
  const diffs = []
  for (const part of parts) {
    const before = stored[part]
    const after = current[part]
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
    if (before.trimEnd() === after.trimEnd()) continue
    for (const change of diffXml(before, after)) changes.push({ part, ...change })
    const { rows, omitted } = changedLines(before, after)
    if (rows.length > 0) diffs.push({ part, modified: rows, omitted })
  }
  return { changes, diffs }
}

/**
 * Import the injected build module without the module cache, so a test that rewrites the module on disk sees the new
 * functions.
 *
 * @param {string} path
 */
let importCount = 0
async function importBuild(path) {
  importCount += 1
  const url = `${pathToFileURL(resolve(path)).href}?release-check=${importCount}`
  return import(url)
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
  if (result instanceof Map) {
    for (const [name, xml] of result.entries()) parts[String(name)] = String(xml)
    return { parts, blocked }
  }
  if (result !== null && typeof result === 'object' && Array.isArray(result.blocked)) {
    blocked = result.blocked.map((reason) => String(reason))
    const raw = result.parts instanceof Map ? [...result.parts.entries()] : Object.entries(result.parts ?? {})
    for (const [name, xml] of raw) parts[String(name)] = String(xml)
    return { parts, blocked }
  }
  for (const [name, xml] of Object.entries(result ?? {})) parts[String(name)] = String(xml)
  return { parts, blocked }
}

/**
 * Build every sample twice, compare the two runs and compare with the stored XML. With `update`, the current XML is
 * stored instead and the sample counts as ok. A sample the gate blocks stores nothing: its reasons are reported, and
 * stored XML that the sample no longer produces is a change like any other.
 *
 * @param {{ build: string, template: string, samples: string, expected: string, update?: boolean }} options
 * @returns {Promise<{ ok: boolean, samples: { name: string, deterministic: boolean, missing: boolean,
 *   blocked?: string[], changes: { part: string, element: string, attribute: string | null }[],
 *   diffs?: { part: string, modified: { sign: '-' | '+', text: string }[], omitted: number }[] }[] }>}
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

  /** @type {{ ok: boolean, samples: { name: string, deterministic: boolean, missing: boolean,
   *   blocked?: string[], changes: { part: string, element: string, attribute: string | null }[],
   *   diffs?: { part: string, modified: { sign: '-' | '+', text: string }[], omitted: number }[] }[] }} */
  const report = { ok: true, samples: [] }
  for (const name of names) {
    const matter = JSON.parse(readFileSync(join(samples, `${name}.json`), 'utf8'))
    const first = await buildOnce(buildParts, matter, templateData)
    const second = await buildOnce(buildParts, matter, templateData)
    const deterministic =
      JSON.stringify(first.parts) === JSON.stringify(second.parts) &&
      JSON.stringify(first.blocked) === JSON.stringify(second.blocked)

    /** @param {Partial<{ missing: boolean, changes: unknown[], diffs: unknown[] }>} extra */
    const entry = (extra = {}) => {
      const sample = { name, deterministic, missing: false, changes: [], ...extra }
      // An empty list of differences is left out, so a passing sample keeps the report shape it always had.
      if (Array.isArray(sample.diffs) && sample.diffs.length === 0) delete sample.diffs
      if (first.blocked.length > 0) sample.blocked = first.blocked
      report.samples.push(sample)
      if (!deterministic) report.ok = false
      // A template the app cannot read blocks every sample: that is a broken template file, never a quiet pass.
      if (first.blocked.some((reason) => reason.includes('template_invalid'))) report.ok = false
      return sample
    }

    const storedDir = join(expected, name)
    const stored = readStored(storedDir)
    // The stored copy is pretty-printed, so the current XML is put in the same form before the two are compared.
    /** @type {Record<string, string>} */
    const current = {}
    for (const [part, xml] of Object.entries(first.parts)) current[part] = prettyXml(xml)
    const hasParts = Object.keys(current).length > 0

    if (options.update) {
      storeSample(storedDir, current)
      entry()
      continue
    }

    if (!hasParts) {
      // Nothing builds, so nothing is stored: the reasons are the report, not a failure.
      if (Object.keys(stored).length > 0) {
        const { changes, diffs } = diffParts(stored, {})
        entry({ changes, diffs })
        report.ok = false
      } else {
        entry()
      }
      continue
    }

    if (Object.keys(stored).length === 0) {
      entry({ missing: true })
      report.ok = false
      continue
    }

    const { changes, diffs } = diffParts(stored, current)
    entry({ changes, diffs })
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
  for (const sample of report.samples) {
    for (const reason of sample.blocked ?? []) {
      console.log(`${sample.name}: blocked by the gate (${reason}), nothing stored`)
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
