// The projects in vitest.config.ts keep the timed speed tests to one file at a time and leave the rest in core.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { matchesGlob } from 'node:path'
import config from '../vitest.config'

interface Project {
  test: { name: string; include?: string[]; exclude?: string[]; fileParallelism?: boolean }
}

const projects = (config as unknown as { test: { projects: Project[] } }).test.projects
const project = (name: string): Project => projects.find((one) => one.test.name === name)!
const inProject = (name: string, file: string): boolean => {
  const { include = [], exclude = [] } = project(name).test
  return include.some((glob) => matchesGlob(file, glob)) && !exclude.some((glob) => matchesGlob(file, glob))
}

const testFiles = readdirSync('packages/core/src', { recursive: true })
  .map((entry) => `packages/core/src/${String(entry)}`)
  .filter((file) => file.endsWith('.test.ts'))

const fileWith = (title: string): string => {
  const hits = testFiles.filter((file) => readFileSync(file, 'utf8').includes(title))
  expect(hits, title).toHaveLength(1)
  return hits[0]!
}

const TIMED: readonly [string, string][] = [
  ['decides 200 people in 200,000 characters under 300 ms', 'toBeLessThan(300)'],
  ['cuts a 50,000-character paragraph in under 200 ms', 'toBeLessThan(200)'],
  ['builds the sentence index once for 782 markers in 50,000 characters', 'toBeLessThan(500)'],
  ['checks a nine-thousand word notice for fourteen parties in under a hundred milliseconds', 'toBeLessThan(100)'],
  ['reads a pasted numeric schedule in under 50 ms', 'toBeLessThan(50)'],
  ['finishes a record of 5,000 entries under 500 ms', 'toBeLessThan(500)'],
  ['stays quick with five hundred drafts, and still answers exactly', 'toBeLessThan(500)'],
  ['answers quickly for a long run of spaces (%#)', 'toBeLessThan(500)'],
  ['keeps the number before words that only look like one, and takes long runs of spaces in its stride', 'toBeLessThan(500)'],
  ['indexes near the 1.6.1 time', 'toBeLessThan(500)'],
]

describe('the vitest projects for speed tests', () => {
  it('runs every timed speed test in core-speed, one file at a time, and not in core', () => {
    expect(project('core-speed').test.fileParallelism).toBe(false)
    const wrong: string[] = []
    for (const [title, limit] of TIMED) {
      const file = fileWith(title)
      expect(readFileSync(file, 'utf8'), title).toContain(limit)
      if (!inProject('core-speed', file) || inProject('core', file)) wrong.push(`${title} (${file})`)
    }
    expect(wrong).toEqual([])
  })

  it('keeps the 200-seeded determinism tests in the core project, out of core-speed', () => {
    const seeded = [
      'puts back the same labels, places and paragraphs before and after the one matcher',
      'puts back the same detail gaps, notes, gate, contradictions and masked text after the checks got cheaper',
    ]
    for (const title of seeded) {
      const file = fileWith(title)
      expect(inProject('core', file), title).toBe(true)
      expect(inProject('core-speed', file), title).toBe(false)
    }
  })

  it('keeps the timed caseNameForms tests in core-speed, out of core', () => {
    const titles = [
      'finds 200 people in 200,000 characters under 300 ms',
      'finds 20,000 hits in 200,000 characters without a full stop under 1 s',
      'hides 200 people sharing Rao in 200,000 characters under 500 ms',
      'gives 10,000 sentences for one word on ask under 500 ms',
    ]
    for (const title of titles) {
      const file = fileWith(title)
      expect(inProject('core-speed', file), title).toBe(true)
      expect(inProject('core', file), title).toBe(false)
    }
  })

  it('runs every *.speed.test.ts file under packages/core/src in core-speed, out of core', () => {
    const speedFiles = testFiles.filter((file) => file.endsWith('.speed.test.ts'))
    expect(speedFiles.length, 'core speed files').toBeGreaterThan(0)
    const wrong: string[] = []
    for (const file of speedFiles) {
      if (!inProject('core-speed', file) || inProject('core', file)) wrong.push(file)
    }
    expect(wrong).toEqual([])
  })

  it('routes a new *.speed.test.ts file to core-speed with the same glob', () => {
    const probe = 'packages/core/src/zzProbe.speed.test.ts'
    expect(inProject('core-speed', probe)).toBe(true)
    expect(inProject('core', probe)).toBe(false)
  })
})
