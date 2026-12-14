import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index'
import { LANGUAGES, PAGE_SETS, buildSample, loadTemplate, makeSamples, sampleFile } from './samples'
import { readExpectFile } from './expect'

// The samples themselves: one file for every type, page set and language, written by the app's own export code.

const folder = mkdtempSync(join(tmpdir(), 'arzi-wordcheck-samples-'))
afterAll(() => { rmSync(folder, { recursive: true, force: true }) })

const base = loadTemplate()

describe('make-samples', () => {
  it('writes one .docx for every type of document, every page set and both languages', () => {
    makeSamples(folder)
    const names = readdirSync(folder).filter((name) => name.endsWith('.docx'))
    expect(names).toHaveLength(ALL_DEFINITIONS.length * PAGE_SETS.length * LANGUAGES.length)
    for (const definition of ALL_DEFINITIONS) {
      for (const pageSet of PAGE_SETS) {
        for (const language of LANGUAGES) {
          const name = sampleFile(definition.id, pageSet.id, language)
          expect(names).toContain(name)
          const bytes = readFileSync(join(folder, name))
          // A .docx is a ZIP: it starts with PK, and it carries the parts Word needs by name.
          expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b])
          const text = bytes.toString('latin1')
          expect(text).toContain('[Content_Types].xml')
          expect(text).toContain('word/document.xml')
          expect(text).toContain('word/styles.xml')
        }
      }
    }
  }, 120_000)

  it('names every file it wrote in expect.json, with three pages each', () => {
    const stored = readExpectFile(JSON.parse(readFileSync(join(folder, 'expect.json'), 'utf8')))
    expect(stored).not.toBeNull()
    const names = new Set(readdirSync(folder).filter((name) => name.endsWith('.docx')))
    expect(stored?.documents).toHaveLength(names.size)
    for (const doc of stored?.documents ?? []) {
      expect(names.has(doc.file)).toBe(true)
      expect(doc.pages).toHaveLength(3)
      for (const page of doc.pages) {
        expect(page.entries.length).toBeGreaterThan(0)
        for (const entry of page.entries) expect(entry.text.trim()).not.toBe('')
      }
      expect(doc.paper.widthPt).toBeGreaterThan(100)
      expect(doc.margins.leftPt).toBeGreaterThan(doc.margins.rightPt)
      expect(doc.expectedFonts).toContain('Times New Roman')
    }
  })

  it('gives the same bytes for the same input twice', () => {
    const first = buildSample(ALL_DEFINITIONS[0] as (typeof ALL_DEFINITIONS)[number], PAGE_SETS[0] as (typeof PAGE_SETS)[number], 'en', base)
    const second = buildSample(ALL_DEFINITIONS[0] as (typeof ALL_DEFINITIONS)[number], PAGE_SETS[0] as (typeof PAGE_SETS)[number], 'en', base)
    expect(Buffer.from(first.bytes).equals(Buffer.from(second.bytes))).toBe(true)
    expect(first.expect).toEqual(second.expect)
  })

  it('lays each page set over the template, and says so in expect.json', () => {
    const petition = ALL_DEFINITIONS[0]
    if (petition === undefined) throw new Error('no definitions')
    const standard = buildSample(petition, PAGE_SETS[0] as (typeof PAGE_SETS)[number], 'en', base)
    const legal = buildSample(petition, PAGE_SETS[1] as (typeof PAGE_SETS)[number], 'en', base)
    const compact = buildSample(petition, PAGE_SETS[2] as (typeof PAGE_SETS)[number], 'en', base)
    // The standard page is the template's own paper and margins.
    expect(standard.expect.paper.size).toBe('A4')
    expect(standard.expect.margins.leftPt).toBeCloseTo(126, 0)
    expect(standard.expect.body.firstLineIndentPt).toBeCloseTo(36, 0)
    // Legal paper is taller, and the margins are the template's.
    expect(legal.expect.paper.size).toBe('legal')
    expect(legal.expect.paper.heightPt).toBeGreaterThan(1000)
    // Compact narrows the margins, drops the indent, sets 12 point left aligned text and single and a half spacing.
    expect(compact.expect.margins.leftPt).toBeCloseTo(70.9, 0)
    expect(compact.expect.margins.topPt).toBeCloseTo(56.7, 0)
    expect(compact.expect.body.firstLineIndentPt).toBe(0)
    expect(compact.expect.body.fontSizePt).toBe(12)
    expect(compact.expect.body.alignment).toBe('left')
    expect(compact.expect.body.lineSpacingMultiple).toBe(1.5)
  })

  it('writes the paper and the margins into the file itself', () => {
    const petition = ALL_DEFINITIONS[0]
    if (petition === undefined) throw new Error('no definitions')
    const sample = buildSample(petition, PAGE_SETS[0] as (typeof PAGE_SETS)[number], 'en', base)
    const xml = Buffer.from(sample.bytes).toString('latin1')
    // A4 is 11906 by 16838 twips; the margins are 2160, 1440, 2520 and 720 twips (in points: 108, 72, 126 and 36).
    expect(xml).toContain('w:w="11906"')
    expect(xml).toContain('w:h="16838"')
    expect(xml).toContain('w:top="2160"')
    expect(xml).toContain('w:bottom="1440"')
    expect(xml).toContain('w:left="2520"')
    expect(xml).toContain('w:right="720"')
    // The first line indent is 12.7 mm, which is half an inch, and half an inch is 720 twips.
    expect(xml).toContain('w:firstLine="720"')
  })

  it('sets a Hindi file in the Hindi font, with the Hindi language mark', () => {
    const petition = ALL_DEFINITIONS[0]
    if (petition === undefined) throw new Error('no definitions')
    const hindi = buildSample(petition, PAGE_SETS[0] as (typeof PAGE_SETS)[number], 'hi', base)
    const xml = new TextDecoder('utf-8').decode(hindi.bytes)
    expect(xml).toContain('w:cs="Mangal"')
    expect(xml).toContain('w:bidi="hi-IN"')
    expect(hindi.expect.expectedFonts).toEqual(['Times New Roman', 'Mangal'])
    // The words are Hindi, and the numerals stay the Latin ones the draft asked for.
    expect(xml).toMatch(/ज़ोरवन/u)
  })

  it('plans the pages in the order the file prints them', () => {
    const petition = ALL_DEFINITIONS[0]
    if (petition === undefined) throw new Error('no definitions')
    const sample = buildSample(petition, PAGE_SETS[0] as (typeof PAGE_SETS)[number], 'en', base)
    const [first, second, third] = sample.expect.pages
    expect(first?.entries[0]?.text).toBe('INDEX')
    expect(second?.entries[0]?.text).toBe('LIST OF DATES AND EVENTS')
    expect(third?.entries[0]?.text).toBe('MEMO OF PARTIES')
    // No page of the plan ends on a heading: a heading carries keep-with-next, and Word would move it on.
    for (const page of sample.expect.pages) {
      const last = page.entries[page.entries.length - 1]
      expect(last?.kind).not.toBe('heading')
    }
  })
})
