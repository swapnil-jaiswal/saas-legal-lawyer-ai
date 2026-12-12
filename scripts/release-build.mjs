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

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
import { citeOccurrences, downloadGate } from '@arzi/core/checks'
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

// The citation gate the app shows, from the matter alone. A sample stores the confirmation it was made with; there is
// no session in this run to re-read the judgment, so a stored confirmation counts as current and a marker with no
// confirmation blocks, which is the app's own rule.
function citationGateFor(matter) {
  const paragraphs = paragraphsInForce(matter)
  const occurrences = citeOccurrences(paragraphs)
  const authorities = matter.authorities.map((entry) => entry.authority)
  const confirmed = new Set(matter.confirmations.map((confirmation) => confirmation.key))
  const unlisted = paragraphs.reduce(
    (total, paragraph) => total + stripUnlisted(paragraph.text, authorities, matter.earlierProceedingRefs).blocking, 0)
  const states = new Map()
  const rows = []
  for (const occurrence of occurrences) {
    if (!confirmed.has(occurrence.key)) continue
    if (!authorities.some((authority) => authority.id === occurrence.authorityId)) continue
    states.set(occurrence.key, 'current')
    rows.push({ occurrence, proposition: '', differingFields: [], firstDifferenceAt: null, supportReason: null,
      supportOutcome: 'not_run', passageStatus: 'available', identity: 'found', quotation: 'not_checked',
      support: 'not_checked', laterTreatment: 'not_checked' })
  }
  return downloadGate(rows, states, unlisted, occurrences)
}

export async function buildParts(matter, templateRaw) {
  const catalogue = loadCatalogue([templateRaw])
  const resolved = resolveTemplate(matter.templateId, catalogue, DEFAULT_COURT_TEMPLATE_ID)
  const template = resolved === null ? null : resolved.template
  const usedFallback = resolved === null ? false : resolved.usedFallback
  const parts = {}
  const blocked = []
  let defects = []
  try {
    defects = parseDefectChecklist(DEFECT_CHECKLIST_DATA).checks
  } catch {
    defects = []
  }
  for (const document of DOCUMENTS) {
    const unconfirmed = template === null ? [] : unconfirmedPaths(template)
    const annexures = template === null ? NO_ANNEXURES : checkAnnexures(matter, template, formatNumber)
    const gate = exportGate({ matter, template, unconfirmed, citationGate: citationGateFor(matter),
      annexures, importPending: false, defects, documentId: document })
    if (!gate.canExport) {
      blocked.push(document + ': ' + gate.blockedBy.join(', '))
      continue
    }
    const labels = new Map(numberGroups(numberingInput(matter, document, template))
      .map((entry) => [entry.id, entry.label]))
    const details = matter.caseDetails === undefined ? {} : matter.caseDetails
    const deponent = matter.parties.find((party) => party.role === 'deponent')
    let n = 0
    const document_ = buildCaseDocument({
      matter, document, template, usedFallback, unconfirmed,
      paperSize: template.paper.defaultSize,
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
    const built = buildDocxParts(document_, template)
    parts[document + '/word/document.xml'] = built.get('word/document.xml')
  }
  return { parts, blocked }
}
`

let bundleUrl = null

/** Bundle the entry once and return the imported module. */
async function loadBundle() {
  if (bundleUrl !== null) return import(bundleUrl)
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
  // A temporary file, imported once and removed at once: the module stays loaded, the folder does not.
  const dir = mkdtempSync(join(tmpdir(), 'arzi-release-build-'))
  const file = join(dir, 'release-build.bundle.mjs')
  writeFileSync(file, code)
  try {
    return await import(pathToFileURL(file).href)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * The function the release check calls. Imports the bundle lazily, so a run that never builds a sample pays nothing.
 *
 * @param {unknown} matter parsed sample JSON
 * @param {unknown} template parsed template JSON
 */
export async function buildParts(matter, template) {
  const module = await loadBundle()
  return module.buildParts(matter, template)
}
