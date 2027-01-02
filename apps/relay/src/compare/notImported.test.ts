// K3b part 2b: the comparison folder of the relay is for the laptop runs only. Nothing outside apps/relay/src/compare
// imports it, and nothing in the relay imports the core comparison pieces (plan, collect, keyFile, report) outside it.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..', '..', '..')
const HERE = join('apps', 'relay', 'src', 'compare')
const filesUnder = (dir: string): string[] => {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return []
  }
  return names.flatMap((name) => {
    if (name === 'node_modules' || name === 'dist') return []
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}

describe('the relay comparison stays apart', () => {
  it('no file outside apps/relay/src/compare imports it', () => {
    const places = [join(ROOT, 'apps', 'web', 'src'), join(ROOT, 'apps', 'relay', 'src'), join(ROOT, 'packages', 'core', 'src')]
    const outside = places.flatMap(filesUnder).filter((file) => !file.includes(HERE) && !file.includes(`${join('src', 'compare')}`))
    const importing = outside
      .filter((file) => {
        const text = readFileSync(file, 'utf8')
        if (/from\s+['"]@arzi\/core\/(?:compare|modelCompare)\//.test(text)) return true
        return file.includes(join('apps', 'relay', 'src')) && /from\s+['"](?:\.\/|\.\.\/)+compare\//.test(text)
      })
      .map((file) => relative(ROOT, file))
    expect(importing).toEqual([])
  })

  it('the relay bundle, read from its entry, reaches nothing of compare', () => {
    // Follows relative imports (also re-exports) from apps/relay/src/index.ts; anything in compare/ fails.
    const src = join(ROOT, 'apps', 'relay', 'src')
    const resolveLocal = (from: string, spec: string): string => {
      const base = join(from, '..', spec).replace(/\.(ts|tsx|js)$/, '')
      for (const candidate of [base + '.ts', base + '.tsx', join(base, 'index.ts')]) {
        try {
          if (statSync(candidate).isFile()) return candidate
        } catch { /* not there */ }
      }
      return ''
    }
    const seen = new Set<string>()
    const queue = [join(src, 'index.ts')]
    const reached: string[] = []
    while (queue.length > 0) {
      const file = queue.shift()!
      if (seen.has(file)) continue
      seen.add(file)
      if (file.startsWith(join(src, 'compare') + '/')) reached.push(relative(ROOT, file))
      const text = readFileSync(file, 'utf8')
      for (const match of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
        const next = resolveLocal(file, match[1]!)
        if (next !== '') queue.push(next)
      }
    }
    expect(seen.size).toBeGreaterThan(1)
    expect(reached).toEqual([])
  })

  it('the relay entry does not mention the comparison folders', () => {
    expect(readFileSync(join(ROOT, 'apps', 'relay', 'src', 'index.ts'), 'utf8')).not.toMatch(/compare|modelCompare/)
    expect(readFileSync(join(ROOT, 'packages', 'core', 'package.json'), 'utf8')).not.toMatch(/compare/)
  })
})
