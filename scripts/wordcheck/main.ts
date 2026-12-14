// The three commands behind make-samples.mjs, check-pdf.mjs and pages-to-png.mjs.
//
// One folder holds the whole run: the .docx files and expect.json (make-samples), then pdfs/ (word-to-pdf.ps1),
// then report.json (check-pdf) and png/ (pages-to-png). Nothing is written outside the folder given on the command
// line, and every step reads only what the step before it wrote.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { checkDocument, describe } from './check'
import type { DocCheck } from './check'
import { readExpectFile } from './expect'
import type { ExpectFile } from './expect'
import { readPdf } from './pdf'
import { makeSamples } from './samples'

export const REPORT_KIND = 'arzi-wordcheck-report'
export const REPORT_VERSION = 1

/** The folder a command works in: the first argument, or the current folder. */
export function folderOf(argv: readonly string[]): string {
  const first = argv.find((arg) => !arg.startsWith('-'))
  return resolve(first ?? '.')
}

const out = (line: string): void => { process.stdout.write(`${line}\n`) }

/** make-samples <folder>: one .docx for every type, page set and language, and expect.json. */
export function makeSamplesMain(argv: readonly string[]): number {
  const dir = folderOf(argv)
  try {
    const file = makeSamples(dir, out)
    out(`make-samples: ${file.documents.length} files in ${dir}`)
    return 0
  } catch (error) {
    out(`make-samples: stopped: ${error instanceof Error ? error.message : 'unknown failure'}`)
    return 1
  }
}

interface ReportDocument { file: string; status: 'PASS' | 'FAIL'; pages: number; failed: number;
  findings: DocCheck['findings'] }

export interface Report {
  kind: typeof REPORT_KIND
  version: typeof REPORT_VERSION
  generatedAt: string
  passed: number
  failed: number
  documents: readonly ReportDocument[]
  missing: readonly string[]
  unexpected: readonly string[]
}

const failedReport = (file: string, message: string): DocCheck => ({
  file, status: 'FAIL', pages: 0, failed: 1,
  findings: [{ level: 'fail', code: 'unreadable', page: null, text: '', distanceMm: null, message }],
})

/** check-pdf <folder>: every PDF in <folder>/pdfs, against the expectation of the same name in expect.json. */
export async function checkMain(argv: readonly string[]): Promise<number> {
  const dir = folderOf(argv)
  const expectPath = join(dir, 'expect.json')
  const pdfDir = join(dir, 'pdfs')
  if (!existsSync(expectPath)) {
    out(`check-pdf: stopped: ${expectPath} is not there. Run make-samples first.`)
    return 2
  }
  if (!existsSync(pdfDir)) {
    out(`check-pdf: stopped: ${pdfDir} is not there. Run word-to-pdf.ps1 first.`)
    return 2
  }
  let expect: ExpectFile | null
  try {
    expect = readExpectFile(JSON.parse(readFileSync(expectPath, 'utf8')))
  } catch {
    expect = null
  }
  if (expect === null) {
    out('check-pdf: stopped: expect.json cannot be read. Run make-samples again.')
    return 2
  }
  const found = new Set(readdirSync(pdfDir).filter((name) => name.toLowerCase().endsWith('.pdf')).map((name) => basename(name, '.pdf')))
  const checks: DocCheck[] = []
  const missing: string[] = []
  for (const doc of expect.documents) {
    if (!found.has(basename(doc.file, '.docx'))) { missing.push(doc.file); continue }
    const pdfPath = join(pdfDir, `${basename(doc.file, '.docx')}.pdf`)
    const read = await readPdf(pdfPath)
    if (!read.ok) {
      const message = read.reason === 'password' ? 'this PDF asks for a password and was not read'
        : read.reason === 'unreadable' ? 'this PDF could not be read' : 'this PDF is damaged and could not be opened'
      checks.push(failedReport(`${basename(doc.file, '.docx')}.pdf`, message))
      continue
    }
    checks.push(checkDocument(read.pdf, doc))
    out(describe(checks[checks.length - 1] as DocCheck))
  }
  const expected = new Set(expect.documents.map((doc) => basename(doc.file, '.docx')))
  const unexpected = [...found].filter((name) => !expected.has(name)).sort()
  for (const name of missing) out(`FAIL ${name}: no PDF was made from this sample (run word-to-pdf.ps1)`)
  for (const name of unexpected) out(`FAIL ${name}.pdf: there is no sample of this name in expect.json`)

  const passed = checks.filter((check) => check.status === 'PASS').length
  const failedCount = checks.length - passed + missing.length + unexpected.length
  const report: Report = {
    kind: REPORT_KIND, version: REPORT_VERSION, generatedAt: new Date().toISOString(),
    passed, failed: failedCount,
    documents: checks.map((check) => ({ file: check.file, status: check.status, pages: check.pages,
      failed: check.failed, findings: check.findings })),
    missing, unexpected,
  }
  writeFileSync(join(dir, 'report.json'), `${JSON.stringify(report, null, 1)}\n`)
  out(`check-pdf: ${String(passed)} passed, ${String(failedCount)} failed. report.json is in ${dir}`)
  return failedCount === 0 ? 0 : 1
}

/** pages-to-png <folder>: the first three pages of every PDF as a PNG at 100 dpi, and one contact sheet each. */
export async function pagesToPngMain(argv: readonly string[]): Promise<number> {
  const dir = folderOf(argv)
  const pdfDir = join(dir, 'pdfs')
  if (!existsSync(pdfDir)) {
    out(`pages-to-png: stopped: ${pdfDir} is not there. Run word-to-pdf.ps1 first.`)
    return 2
  }
  const pngDir = join(dir, 'png')
  mkdirSync(pngDir, { recursive: true })
  const { openRenderer } = await import('./png')
  const names = readdirSync(pdfDir).filter((name) => name.toLowerCase().endsWith('.pdf')).sort()
  let made = 0
  const failed: string[] = []
  const renderer = await openRenderer()
  try {
    for (const name of names) {
      const stem = basename(name, '.pdf')
      try {
        const pages = await renderer.render(join(pdfDir, name))
        pages.forEach((bytes, at) => {
          writeFileSync(join(pngDir, `${stem}-page-${String(at + 1)}.png`), bytes)
        })
        writeFileSync(join(pngDir, `${stem}-contact.png`), await renderer.sheet(pages))
        made += pages.length
        out(`pages-to-png: ${stem}: ${String(pages.length)} page${pages.length === 1 ? '' : 's'} and a contact sheet`)
      } catch (error) {
        failed.push(name)
        out(`pages-to-png: ${name}: stopped: ${error instanceof Error ? error.message : 'unknown failure'}`)
      }
    }
  } finally {
    await renderer.close()
  }
  out(`pages-to-png: ${String(made)} pages in ${pngDir}, ${String(failed.length)} files failed`)
  return failed.length === 0 ? 0 : 1
}
