#!/usr/bin/env node
// make-samples <folder>
//
// Writes one .docx for every type of document, every page set and both languages into <folder>, with expect.json
// beside them, through the app's own export code. Usage: node scripts/wordcheck/make-samples.mjs out/wordcheck
import { loadTs } from './run-ts.mjs'

const main = await loadTs('scripts/wordcheck/main.ts')
process.exitCode = main.makeSamplesMain(process.argv.slice(2))
