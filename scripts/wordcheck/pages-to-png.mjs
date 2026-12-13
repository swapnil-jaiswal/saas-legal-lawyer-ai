#!/usr/bin/env node
// pages-to-png <folder>
//
// Draws the first three pages of every PDF in <folder>/pdfs as a PNG at 100 dpi, in <folder>/png, with one contact
// sheet for each document. The drawing is done by the Chromium Playwright installed, with the app's own pdfjs.
//
// Usage: node scripts/wordcheck/pages-to-png.mjs out/wordcheck
import { loadTs } from './run-ts.mjs'

const main = await loadTs('scripts/wordcheck/main.ts')
process.exitCode = await main.pagesToPngMain(process.argv.slice(2))
