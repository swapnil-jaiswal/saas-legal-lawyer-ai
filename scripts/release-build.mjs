#!/usr/bin/env node
/**
 * The real export steps, bundled for the release check.
 *
 * The release check runs under plain Node, but the export code is TypeScript with `@arzi/core/*` imports. This module
 * closes that gap with esbuild, which Vite already installs: it bundles one small entry (`ENTRY` below) that binds the
 * same functions `apps/web/src/app/exportDeps.ts` binds, and hands the bundle back to the caller. Nothing here starts
 * a browser, saves a file or calls the relay.
 *
 * The entry exports `buildParts(matter, template)`:
 *   - `template` is the parsed template JSON as given on the command line, handed to `loadCatalogue` unchanged, so a
 *     change to the template data is exactly what the check sees.
 *   - for each document kind (`petition`, `stay`) the sample goes through the real gate (`exportGate`) and, when the
 *     gate allows it, through `buildCaseDocument` and `buildDocxParts`.
 *   - `{ parts: { 'petition/word/document.xml': xml, 'stay/word/document.xml': xml }, blocked: [...] }` comes back. A
 *     kind the gate blocks contributes no part and one reason line instead, so a blocked sample stores nothing.
 *
 * The ids and the clock are fixed (`NOW`, `nextId`), so two runs of the same input give the same bytes.
 */

import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * The one entry the bundle is built from. It mirrors apps/web/src/app/exportDeps.ts step by step, without the browser
 * parts (no Blob, no anchor click, no zip), and mirrors useExport.ts for the values the file prints.
 */
const ENTRY = `
import { exportGate } from '@arzi/core/exportGate'
import { buildCaseDocument } from '@arzi/core/buildDocument'
import { resolveExportRefs } from '@arzi/core/exportRefs'
import { buildPart } from '@arzi/core/parts'
import { buildIndexPlan } from '@arzi/core/indexPlan'
import { checkAnnexures } from '@arzi/core/annexures'
import { loadCatalogue, resolveTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate'
import { parseDefectChecklist } from '@arzi/core/defects'
import { formatNumber, numberGroups } from '@arzi/core/numbering'
import { numberingInput, revisionInForce } from '@arzi/core/sections'
import { DEFAULT_COURT_TEMPLATE_ID, DEFECT_CHECKLIST_DATA } from '@arzi/core/templateData'
import { citeOccurrences, confirmationState, contextText, downloadGate, propositionFor, sha256Hex } from '@arzi/core/checks'
import { stripUnlisted } from '@arzi/core/citations'
import { buildDocxParts } from './apps/web/src/export/docxXml'

const NOW = '2099-01-02T10:00:00.000Z'
const DOCUMENTS = ['petition', 'stay']
const NO_ANNEXURES = { items: [], complete: true }

// Every paragraph the file would print, in section order: the revision in force of each drafted section.
function paragraphsInForce(matter) {
  const out = []
  for (const key of Object.keys(matter.sections).sort()) {
    const revision = revisionInForce(matter.sections[key])
    if (revision === null) continue
    for (const paragraph of revision.paragraphs) out.push(paragraph)
  }
  return out
}

// The citation gate the app shows, from the matter and the offline passages: each marked citation is fingerprinted
// the way useAuthorities fingerprints it (the paragraph, the sentence that states the proposition, and the passage
// text the mark's offsets select, all hashed as contextText leaves them) and the stored confirmation is put through
// the app's own confirmationState. A fault in the sample itself is reported as \`invalid\` and fails the run, and the
// gate then reports the same citation as blocking, which is what the app would do. Every stored confirmation is
// checked, including one no paragraph cites: an orphan is a fault, because nothing on screen would validate it. Every
// mark is checked too, so one whose start or end lies outside its passage, or whose text is not the text it was made
// against, fails even when no paragraph refers to it.
async function citationGateFor(matter, fixtures) {
  const paragraphs = paragraphsInForce(matter)
  const paragraphById = new Map(paragraphs.map((paragraph) => [paragraph.id, paragraph]))
  const occurrences = citeOccurrences(paragraphs)
  const authorityById = new Map(matter.authorities.map((entry) => [entry.authority.id, entry]))
  const authorities = matter.authorities.map((entry) => entry.authority)
  const unlisted = paragraphs.reduce(
    (total, paragraph) => total + stripUnlisted(paragraph.text, authorities, matter.earlierProceedingRefs).blocking, 0)
  const states = new Map()
  const rows = []
  const invalid = []
  const report = (reason) => { if (invalid.indexOf(reason) === -1) invalid.push(reason) }
  const fixtureFor = (key) => Object.prototype.hasOwnProperty.call(fixtures, key) ? fixtures[key] : null
  // Every mark the sample keeps is checked, not only the ones a paragraph cites: the offsets must lie inside the
  // passage, and the text they select must still be the text the mark was made against. A stale mark belongs to no
  // row of the gate, so checking the occurrences alone would leave it in the sample for ever.
  const marks = new Map()
  for (const entry of matter.authorities) {
    const authorityId = entry.authority.id
    for (const mark of entry.passages ?? []) {
      const inside = authorityId + '#' + mark.id
      const text = fixtureFor(inside)
      if (text === null) { marks.set(inside, { status: 'lookup_failed' }); continue }
      const start = mark.start
      const end = mark.end
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > text.length || start >= end) {
        marks.set(inside, { status: 'out_of_range' })
        report('the marked passage ' + inside + ' covers ' + start + ' to ' + end + ' of a passage of ' + text.length + ' characters')
        continue
      }
      const hash = await sha256Hex(contextText(text.slice(start, end)))
      if (hash !== mark.sha256) {
        marks.set(inside, { status: 'changed' })
        report('the text the mark ' + inside + ' covers no longer matches the digest kept for it')
        continue
      }
      marks.set(inside, { status: 'available', hash })
    }
  }
  const occurrenceKeys = new Map()
  for (const occurrence of occurrences) occurrenceKeys.set(occurrence.key, true)
  // A stored confirmation that no paragraph cites is an orphan: nothing on screen would ever validate it, so the
  // sample's own data does not hold together and the run fails, whatever fingerprint it carries.
  for (const stored of matter.confirmations ?? []) {
    if (occurrenceKeys.has(stored.key) !== true) {
      report('the stored confirmation for ' + stored.key + ' matches no citation in the paragraphs in force')
    }
  }
  for (const occurrence of occurrences) {
    const entry = authorityById.get(occurrence.authorityId)
    const paragraph = paragraphById.get(occurrence.paragraphId)
    // An occurrence with no paragraph or no authority stays out of the rows, so the gate blocks it as missing.
    if (entry === undefined || paragraph === undefined) continue
    const inside = occurrence.authorityId + '#' + occurrence.passageId
    const mark = entry.passages.find((candidate) => candidate.id === occurrence.passageId)
    const checked = marks.get(inside)
    const stored = matter.confirmations.find((candidate) => candidate.key === occurrence.key)
    const proposition = propositionFor(paragraph.text, occurrence.start)
    const [paragraphHash, propositionHash] = await Promise.all([
      sha256Hex(contextText(paragraph.text)),
      sha256Hex(contextText(proposition)),
    ])
    let passageHash = stored === undefined ? '' : stored.passageHash
    let passageStatus = 'available'
    if (mark === undefined || checked === undefined) {
      passageStatus = 'not_found'
      report('the passage ' + inside + ' of ' + occurrence.key + ' is not marked in the judgment any more')
    } else if (checked.status === 'lookup_failed') {
      passageStatus = 'lookup_failed'
      report('no offline passage text is kept for ' + inside + ', so ' + occurrence.key + ' cannot be checked')
    } else if (checked.status !== 'available') {
      // The mark itself is already reported; the gate still has to refuse the citation it stands for.
      passageStatus = 'changed'
    } else {
      passageHash = checked.hash
    }
    const state = confirmationState(stored, { key: occurrence.key, passageId: occurrence.passageId,
      paragraphId: paragraph.id, authorityId: occurrence.authorityId, ikDocId: entry.authority.ikDocId,
      paragraphHash, propositionHash, passageHash })
    states.set(occurrence.key, state)
    if (state !== 'current') {
      report('the stored confirmation for ' + occurrence.key + ' is ' + state + ' against the draft as it stands')
    }
    rows.push({ occurrence, proposition, differingFields: [], firstDifferenceAt: null, supportReason: null,
      supportOutcome: 'not_run', passageStatus, identity: entry.identity === 'found' ? 'found' : 'not_checked',
      quotation: 'not_checked', support: 'not_checked', laterTreatment: 'not_checked' })
  }
  return { gate: downloadGate(rows, states, unlisted, occurrences), invalid }
}

export async function buildParts(matter, templateRaw, fixtures) {
  const catalogue = loadCatalogue([templateRaw])
  const resolved = resolveTemplate(matter.templateId, catalogue, DEFAULT_COURT_TEMPLATE_ID)
  const template = resolved === null ? null : resolved.template
  const usedFallback = resolved === null ? false : resolved.usedFallback
  const parts = {}
  const blocked = []
  const invalid = []
  let defects = []
  try {
    defects = parseDefectChecklist(DEFECT_CHECKLIST_DATA).checks
  } catch {
    defects = []
  }
  const citations = await citationGateFor(matter, fixtures === undefined ? {} : fixtures)
  invalid.push(...citations.invalid)
  for (const document of DOCUMENTS) {
    const unconfirmed = template === null ? [] : unconfirmedPaths(template)
    const annexures = template === null ? NO_ANNEXURES : checkAnnexures(matter, template, formatNumber)
    const gate = exportGate({ matter, template, unconfirmed, citationGate: citations.gate,
      annexures, importPending: false, defects, documentId: document })
    if (!gate.canExport) {
      blocked.push(document + ': ' + gate.blockedBy.join(', '))
      continue
    }
    const labels = new Map(numberGroups(numberingInput(matter, document, template))
      .map((entry) => [entry.id, entry.label]))
    const details = matter.caseDetails === undefined ? {} : matter.caseDetails
    const deponent = matter.parties.filter((party) => party.role === 'deponent')
      .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0]
    let n = 0
    const document_ = buildCaseDocument({
      matter, document, template, usedFallback, unconfirmed,
      // A sample that stores no paper size keeps docxXml's A4 fallback, never the template's new-document default.
      paperSize: matter.paperSize,
      title: 'Sample',
      labels,
      values: {
        advocateName: details.advocateName === undefined ? null : details.advocateName,
        advocateEnrolment: details.advocateEnrolment === undefined ? null : details.advocateEnrolment,
        place: details.place === undefined ? null : details.place,
        date: null,
        caseNumber: details.caseNumber === undefined ? null : details.caseNumber,
        deponent: details.deponent === undefined ? (deponent === undefined ? null : deponent.name) : details.deponent,
      },
      now: NOW,
      newId: () => { n += 1; return 'sample-' + n },
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
    // Every part of the package is compared, not only the document: a font lives in styles, a setting in settings,
    // a page field in the relationships, a header and a footer in their own parts, and each of them prints.
    const built = buildDocxParts(document_, template)
    const entries = built instanceof Map ? [...built.entries()] : Object.entries(built)
    for (const [name, xml] of entries) parts[document + '/' + name] = xml
  }
  return { parts, blocked, invalid }
}
`

/**
 * One bundle record: the inputs esbuild built it from, the digest of those input files and of the entry source, the
 * imported module, and the shared promise while the build is still running.
 *
 * @type {{ inputs: string[] | null, signature: string | null, module: Promise<unknown> | null, promise: Promise<unknown> } | null}
 */
let bundleRecord = null

/**
 * The passage text each sample's confirmation was made against, kept here because the release check has no network
 * and no session: the app reads the judgment from Indian Kanoon and keeps only the offsets and the digest, so the
 * offline stand-in is this small invented fixture. Every word and every id is made up, as every sample is. A
 * confirmation whose passage is missing from this map cannot be checked offline, and the sample fails rather than
 * passing on trust.
 */
export const PASSAGE_FIXTURES = {
  'au1#ps1': 'A licence is stopped only by a reasoned order of the authority.',
}

/**
 * The digest of the inputs a bundle was built from: the entry source and the contents of every file esbuild read.
 * A missing input counts as changed, so the next call builds again.
 *
 * @param {string[]} inputs
 * @returns {string}
 */
function bundleSignature(inputs) {
  const hash = createHash('sha256')
  hash.update(ENTRY)
  hash.update('\0')
  for (const file of [...inputs].sort()) {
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
 * Bundle the entry once and return the imported module. The bundle is reused only while every file it was built from
 * still has the same contents; a changed source file builds and imports a new bundle for the next call. Overlapping
 * calls share one in-flight build, so two checks in the same process never each run esbuild.
 */
async function loadBundle() {
  if (bundleRecord !== null) {
    if (bundleRecord.inputs === null || bundleRecord.module === null) return bundleRecord.promise
    if (bundleSignature(bundleRecord.inputs) === bundleRecord.signature) return bundleRecord.module
  }
  /** @type {{ inputs: string[] | null, signature: string | null, module: Promise<unknown> | null, promise: Promise<unknown> }} */
  const record = { inputs: null, signature: null, module: null, promise: Promise.resolve() }
  record.promise = (async () => {
    try {
      const esbuild = await import('esbuild')
      const corePrefix = '@arzi/core/'
      const result = await esbuild.build({
        stdin: { contents: ENTRY, resolveDir: repoRoot, sourcefile: 'release-build-entry.ts', loader: 'ts' },
        bundle: true,
        write: false,
        format: 'esm',
        platform: 'node',
        target: 'node22',
        logLevel: 'silent',
        metafile: true,
        // `@arzi/core/*` is the workspace package: its source file per subpath, never a build output.
        plugins: [{
          name: 'arzi-core',
          setup(build) {
            build.onResolve({ filter: /^@arzi\/core\// }, (args) => {
              const name = args.path.slice(corePrefix.length)
              return { path: join(repoRoot, 'packages/core/src', `${name}.ts`) }
            })
          },
        }],
      })
      const code = result.outputFiles?.[0]?.text ?? ''
      if (code === '') throw new Error('release-build: esbuild returned no bundle')
      const inputs = Object.keys(result.metafile?.inputs ?? {}).map((file) => resolve(repoRoot, file))
      const signature = bundleSignature(inputs)
      // A temporary file, imported once and removed at once: the module stays loaded, the folder does not.
      const dir = mkdtempSync(join(tmpdir(), 'arzi-release-build-'))
      const file = join(dir, 'release-build.bundle.mjs')
      writeFileSync(file, code)
      try {
        record.inputs = inputs
        record.signature = signature
        record.module = import(pathToFileURL(file).href)
        return await record.module
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    } catch (error) {
      if (bundleRecord === record) bundleRecord = null
      throw error
    }
  })()
  bundleRecord = record
  return record.promise
}

/**
 * The function the release check calls. Imports the bundle lazily, so a run that never builds a sample pays nothing.
 *
 * @param {unknown} matter parsed sample JSON
 * @param {unknown} template parsed template JSON
 * @param {Record<string, string>} [fixtures] the offline passage text, keyed by `<authorityId>#<passageId>`
 */
export async function buildParts(matter, template, fixtures = PASSAGE_FIXTURES) {
  const module = await loadBundle()
  return module.buildParts(matter, template, fixtures)
}
