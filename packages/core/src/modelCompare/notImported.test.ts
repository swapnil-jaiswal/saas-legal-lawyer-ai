// The model comparison folder is for the comparison runs only: nothing in the web app, the relay or the rest of core
// imports it, and the package index does not export it. Read from the files themselves.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..', '..', '..')
const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  if (name === 'node_modules' || name === 'dist') return []
  const path = join(dir, name)
  return statSync(path).isDirectory() ? filesUnder(path) : /\.(ts|tsx)$/.test(name) ? [path] : []
})

describe('model comparison stays apart', () => {
  it('no file outside packages/core/src/modelCompare imports it', () => {
    const places = ['apps/web/src', 'apps/relay/src', 'packages/core/src'].map((p) => join(ROOT, p))
    const outside = places.flatMap(filesUnder).filter((file) => !file.includes(`${join('src', 'modelCompare')}`))
    const importing = outside.filter((file) => /modelCompare/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(ROOT, file))
    expect(importing).toEqual([])
  })

  it('the package does not export it', () => {
    const pkg = readFileSync(join(ROOT, 'packages', 'core', 'package.json'), 'utf8')
    expect(pkg).not.toMatch(/modelCompare/)
  })
})
