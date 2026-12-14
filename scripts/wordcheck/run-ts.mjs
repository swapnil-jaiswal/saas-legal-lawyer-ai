#!/usr/bin/env node
/**
 * Run one TypeScript module of this folder under plain Node.
 *
 * The check programs are TypeScript because they use the app's own export code, which is TypeScript with
 * `@arzi/core/*` imports. Node 22 cannot load it as it stands: its resolver wants file extensions and knows nothing
 * of the workspace package. `scripts/release-build.mjs` already closes that gap with esbuild, which Vite installs, so
 * the same trick is used here and no package is added.
 *
 * The bundle is written inside `node_modules/.cache/wordcheck`, imported once and removed at once: a bare import
 * inside the bundle (`pdfjs-dist`, `playwright`) then resolves from the repository's own node_modules, and the
 * folder is one a reinstall may delete. The module stays loaded after its file is gone.
 */
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const cacheDir = join(repoRoot, 'node_modules', '.cache', 'wordcheck')
const CORE_PREFIX = '@arzi/core/'

/** Bundle `entry` (a path from the repository root) and return its exports. */
export async function loadTs(entry) {
  const esbuild = await import('esbuild')
  const name = entry.replace(/[^A-Za-z0-9]+/g, '_')
  const file = join(cacheDir, `${name}.bundle.mjs`)
  mkdirSync(cacheDir, { recursive: true })
  const result = await esbuild.build({
    entryPoints: [join(repoRoot, entry)],
    outfile: file,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    logLevel: 'silent',
    // The packages that must load from node_modules as they ship, not be rewritten by the bundler: pdfjs and the
    // browser, and esbuild itself, which the picture step asks for to build its page script.
    external: ['pdfjs-dist', 'pdfjs-dist/*', 'playwright', '@playwright/test', 'esbuild'],
    plugins: [{
      name: 'arzi-core',
      setup(build) {
        // `@arzi/core/*` is the workspace package: its source file per subpath, never a build output. A subpath that
        // names a folder (`doctypes`) is the folder's own index.ts.
        build.onResolve({ filter: /^@arzi\/core\// }, (args) => {
          const base = join(repoRoot, 'packages/core/src', args.path.slice(CORE_PREFIX.length))
          return { path: existsSync(`${base}.ts`) ? `${base}.ts` : join(base, 'index.ts') }
        })
      },
    }],
  })
  const errors = result.errors ?? []
  if (errors.length > 0) {
    rmSync(file, { force: true })
    throw new Error(`wordcheck: could not bundle ${entry}: ${errors.map((e) => e.text).join('; ')}`)
  }
  try {
    return await import(pathToFileURL(file).href)
  } finally {
    rmSync(file, { force: true })
  }
}

/** The arguments after the command name, or a plain usage line and exit code 2. */
export function argsOrUsage(usage) {
  const args = process.argv.slice(2)
  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    console.error(usage)
    process.exit(2)
  }
  return args
}
