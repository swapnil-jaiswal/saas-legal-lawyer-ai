// Counting test for compareFinalWord: the 60 invented faults, 200 seeded edits on their produced texts in English
// and Hindi, and the clean set. Invented words only; no Math.random.
import { describe, expect, it } from 'vitest'
import { compareFinalWord } from './finalWordDiff'
import { CLEAN_CASES, FAULT_CASES } from './finalWordDiff.cases'

describe('compareFinalWord: the 60 faults counted', () => {
  it('lists 60 of 60 with exactly their expected line, group and reason, at least 55 in check', () => {
    let listed = 0
    let check = 0
    for (const one of FAULT_CASES) {
      const report = compareFinalWord(one.produced, one.word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      const found = report.differences.some((difference) =>
        difference.line === one.expectedLine
        && difference.group === one.expectedGroup
        && difference.reason === one.expectedReason)
      expect(found, one.id).toBe(true)
      if (one.expectedGroup === 'check') check += 1
      listed += 1
    }
    expect(listed).toBe(60)
    expect(check).toBeGreaterThanOrEqual(55)
  })
})

const PAGES = ['Page 2', '- 5 -', '5 of 10', '5 / 10', '7', 'IV', 'पृष्ठ २'] as const

const lineWords = (line: string): string[] => line.split(' ').filter((word) => word !== '')

describe('compareFinalWord: 200 seeded changes on the invented papers', () => {
  it('lists every changed, added, removed, copied and page-line paragraph', () => {
    let seed = 20301
    const next = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 0x100000000
    }
    let done = 0
    const seenLangs = new Set<string>()
    for (let step = 0; step < 200; step += 1) {
      const base = FAULT_CASES[Math.floor(next() * FAULT_CASES.length)]!
      seenLangs.add(base.lang)
      const lines = base.produced.split('\n')
      const kind = step % 5
      if (kind === 0) {
        const at = Math.floor(next() * lines.length)
        const words = lineWords(lines[at]!)
        const wordAt = Math.min(words.length - 1, 1 + Math.floor(next() * Math.max(1, words.length - 1)))
        const replacement = base.lang === 'hi' ? 'बदला' : 'changedword'
        const changedWords = [...words]
        changedWords[wordAt] = words[wordAt] === replacement ? `${replacement}2` : replacement
        const changedLine = changedWords.join(' ')
        const wordLines = [...lines]
        wordLines[at] = changedLine
        const report = compareFinalWord(base.produced, wordLines.join('\n'), base.facts)
        if ('noDraft' in report) throw new Error(`${base.id}#${step}: unexpected noDraft`)
        const found = report.differences.some((one) => one.line === changedLine)
        expect(found, `${base.id}#${step} change one word: ${changedLine}`).toBe(true)
      } else if (kind === 1) {
        const at = Math.floor(next() * (lines.length + 1))
        const addedLine = base.lang === 'hi' ? 'नया जोड़ा गया अनुच्छेद।' : 'The new added invented paragraph.'
        const wordLines = [...lines.slice(0, at), addedLine, ...lines.slice(at)]
        const report = compareFinalWord(base.produced, wordLines.join('\n'), base.facts)
        if ('noDraft' in report) throw new Error(`${base.id}#${step}: unexpected noDraft`)
        const found = report.differences.some((one) => one.line === addedLine && one.change === 'added')
        expect(found, `${base.id}#${step} add a paragraph: ${addedLine}`).toBe(true)
      } else if (kind === 2) {
        const at = Math.floor(next() * lines.length)
        const removedLine = lines[at]!
        const wordLines = [...lines.slice(0, at), ...lines.slice(at + 1)]
        const report = compareFinalWord(base.produced, wordLines.join('\n'), base.facts)
        if ('noDraft' in report) throw new Error(`${base.id}#${step}: unexpected noDraft`)
        const found = report.differences.some((one) => one.line === removedLine)
        expect(found, `${base.id}#${step} remove a paragraph: ${removedLine}`).toBe(true)
      } else if (kind === 3) {
        const at = Math.floor(next() * lines.length)
        const copiedLine = lines[at]!
        const wordLines = [...lines.slice(0, at + 1), copiedLine, ...lines.slice(at + 1)]
        const report = compareFinalWord(base.produced, wordLines.join('\n'), base.facts)
        if ('noDraft' in report) throw new Error(`${base.id}#${step}: unexpected noDraft`)
        const found = report.differences.some((one) =>
          one.line === copiedLine && one.change === 'added' && one.added === copiedLine)
        expect(found, `${base.id}#${step} copy a paragraph: ${copiedLine}`).toBe(true)
      } else {
        const at = Math.floor(next() * (lines.length + 1))
        const pageLine = PAGES[Math.floor(next() * PAGES.length)]!
        const wordLines = [...lines.slice(0, at), pageLine, ...lines.slice(at)]
        const report = compareFinalWord(base.produced, wordLines.join('\n'), base.facts)
        if ('noDraft' in report) throw new Error(`${base.id}#${step}: unexpected noDraft`)
        const found = report.differences.some((one) =>
          one.line === pageLine && one.group === 'page' && one.change === 'added')
        expect(found, `${base.id}#${step} add a page line: ${pageLine}`).toBe(true)
      }
      done += 1
    }
    expect(done).toBe(200)
    expect(seenLangs.has('en')).toBe(true)
    expect(seenLangs.has('hi')).toBe(true)
  })
})

describe('compareFinalWord: the clean set names nothing', () => {
  it('names no check or other change in any CleanCase, and only page lines where page numbers were added', () => {
    for (const one of CLEAN_CASES) {
      const report = compareFinalWord(one.produced, one.word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      expect(report.check, one.id).toBe(0)
      expect(report.other, one.id).toBe(0)
      const hasPageEdit = one.edit === 'page_numbers' || one.edit === 'combined_one'
      if (hasPageEdit) {
        expect(report.differences.length, one.id).toBeGreaterThan(0)
        for (const difference of report.differences) {
          expect(difference.group, one.id).toBe('page')
          expect(difference.reason, one.id).toBe('other')
        }
      } else {
        expect(report.differences, one.id).toEqual([])
      }
      expect(report.page, one.id).toBe(report.differences.filter((one) => one.group === 'page').length)
    }
  })
})
