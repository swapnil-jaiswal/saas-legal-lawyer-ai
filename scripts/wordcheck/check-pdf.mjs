#!/usr/bin/env node
// check-pdf <folder>
//
// Reads every PDF in <folder>/pdfs with the app's pdfjs, compares each one with its record in <folder>/expect.json and
// writes <folder>/report.json. One line per file, PASS or FAIL with the page, the text and the distance in millimetres
// of the first fault. Exit code 1 when any file fails.
//
// Usage: node scripts/wordcheck/check-pdf.mjs out/wordcheck
import { loadTs } from './run-ts.mjs'

const main = await loadTs('scripts/wordcheck/main.ts')
process.exitCode = await main.checkMain(process.argv.slice(2))
