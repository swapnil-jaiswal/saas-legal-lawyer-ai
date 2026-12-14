// The bench lives in scripts/testbench and must never reach the app: not the live relay entry, not any file of
// apps/ or packages/, not the site this repository builds. This test is what proves it, so the word is looked for
// in the places it would leak rather than assumed absent.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const WORD = ['test', 'bench'].join('').toLowerCase()

/** Folders that are build output, dependencies or another repository's metadata. */
const SKIP_FOLDERS = new Set(['node_modules', 'dist', '.wrangler', '.git', 'coverage', 'playwright-report', 'test-results'])

/** Extensions whose bytes are not text; the word cannot live in them. */
const BINARY = new Set(['.png', '.jpg', '.jpeg', '.gif', '.ico', '.woff', '.woff2', '.avif', '.webp', '.pdf', '.zip', '.docx'])

const walk = (folder: string, found: string[] = []): string[] => {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (SKIP_FOLDERS.has(entry.name)) continue
    const path = join(folder, entry.name)
    if (entry.isDirectory()) walk(path, found)
    else if (entry.isFile() && !BINARY.has(extname(entry.name).toLowerCase())) found.push(path)
  }
  return found
}

const filesWithWord = (folder: string): string[] => {
  if (!existsSync(folder)) return []
  const hits: string[] = []
  for (const path of walk(folder)) {
    let text
    try {
      text = readFileSync(path, 'utf8')
    } catch {
      continue
    }
    if (text.includes('\u0000')) continue
    if (text.toLowerCase().includes(WORD)) hits.push(path.slice(ROOT.length + 1))
  }
  return hits
}

describe('the bench stays outside the app', () => {
  it('no file of apps/ or packages/ mentions it', () => {
    expect(filesWithWord(join(ROOT, 'apps'))).toEqual([])
    expect(filesWithWord(join(ROOT, 'packages'))).toEqual([])
  })

  it('the live relay entry imports only its own sources and the shared package', () => {
    const entry = readFileSync(join(ROOT, 'apps', 'relay', 'src', 'index.ts'), 'utf8')
    const specifiers = Array.from(entry.matchAll(/from\s+'([^']+)'/g), (match) => match[1])
      .filter((specifier): specifier is string => typeof specifier === 'string')
    expect(specifiers.length).toBeGreaterThan(0)
    for (const specifier of specifiers) {
      const own = specifier.startsWith('./') || specifier.startsWith('@arzi/')
      expect(own, `${specifier} is outside the relay`).toBe(true)
    }
  })

  it('the built site, when one is present, mentions it nowhere', () => {
    const dist = join(ROOT, 'apps', 'web', 'dist')
    if (!existsSync(dist)) return
    expect(statSync(dist).isDirectory()).toBe(true)
    expect(filesWithWord(dist)).toEqual([])
  })
})
