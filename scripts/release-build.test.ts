// The real build module is bundled once with esbuild and imported once, so repeated calls in one process share the
// bundle. These tests count the esbuild calls through a wrapped esbuild and never change a repository file.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface BuildOptions { logLevel?: string; metafile?: boolean }
interface SyntheticResult { outputFiles: { text: string }[]; metafile?: { inputs: Record<string, { bytes: number }> } }
interface BuildModule { buildParts: (matter: unknown, template: unknown) => Promise<unknown> | unknown }

const h = vi.hoisted(() => ({
  calls: [] as BuildOptions[],
  next: null as null | ((opts: BuildOptions, real: { build: (o: BuildOptions) => Promise<unknown> }) => Promise<unknown>),
}))

vi.mock('esbuild', async (importOriginal) => {
  const actual = await importOriginal<typeof import('esbuild')>()
  return {
    ...actual,
    build: async (opts: BuildOptions) => {
      h.calls.push(opts)
      if (h.next !== null) return h.next(opts, actual as unknown as { build: (o: BuildOptions) => Promise<unknown> })
      return actual.build(opts as Parameters<typeof actual.build>[0])
    },
  }
})

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const modulePath = join(root, 'scripts/release-build.mjs')
const template = JSON.parse(readFileSync(join(root, 'packages/core/src/templateData/court-default.v1.json'), 'utf8'))
const matter = JSON.parse(readFileSync(join(root, 'samples/matters/clean.json'), 'utf8'))

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'arzi-release-build-'))
  h.calls.length = 0
  h.next = null
  vi.resetModules()
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

async function fresh(): Promise<BuildModule> {
  return (await import(modulePath)) as unknown as BuildModule
}

describe('release-build bundle reuse', () => {
  it('builds the bundle once across two buildParts calls', async () => {
    const mod = await fresh()
    const first = await mod.buildParts(matter, template)
    const second = await mod.buildParts(matter, template)
    expect(h.calls).toHaveLength(1)
    expect(second).toEqual(first)
  }, 120_000)

  it('builds again when a file the bundle was built from changes', async () => {
    const data = join(dir, 'data.txt')
    writeFileSync(data, 'ONE')
    const code = 'import { readFileSync } from "node:fs"\n'
      + 'export function buildParts() { return { "word/document.xml": '
      + '"<w:document><w:body><w:p><w:r><w:t>" + readFileSync(' + JSON.stringify(data) + ', "utf8").trim() '
      + '+ "</w:t></w:r></w:p></w:body></w:document>" } }\n'
    h.next = async (): Promise<SyntheticResult> => ({
      outputFiles: [{ text: code }],
      metafile: { inputs: { [data]: { bytes: 3 } } },
    })
    const mod = await fresh()
    const first = JSON.stringify(await mod.buildParts(matter, template))
    expect(first).toContain('ONE')
    expect(h.calls).toHaveLength(1)
    writeFileSync(data, 'TWO')
    const second = JSON.stringify(await mod.buildParts(matter, template))
    expect(second).toContain('TWO')
    expect(h.calls).toHaveLength(2)
  })

  it('shares one build between two overlapping buildParts calls', async () => {
    const data = join(dir, 'data.txt')
    writeFileSync(data, 'ONE')
    const code = 'export function buildParts() { return { "word/document.xml": "<w:document><w:body><w:p><w:r><w:t>ONE</w:t></w:r></w:p></w:body></w:document>" } }\n'
    h.next = async (): Promise<SyntheticResult> => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      return { outputFiles: [{ text: code }], metafile: { inputs: { [data]: { bytes: 3 } } } }
    }
    const mod = await fresh()
    const results = await Promise.all([mod.buildParts(matter, template), mod.buildParts(matter, template)])
    expect(h.calls).toHaveLength(1)
    expect(results[1]).toEqual(results[0])
  })
})
