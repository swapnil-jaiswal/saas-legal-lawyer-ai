#!/usr/bin/env node
/**
 * Builds one app, or skips it at stage 0 when its entry point does not exist yet.
 *
 * Usage: node scripts/build-app.mjs web|relay
 *
 * Stage 0 owns the scaffolding only. apps/web/src/main.tsx and
 * apps/relay/src/index.ts belong to the wiring pieces, so the build prints a
 * notice and exits 0 instead of failing. Setting ARZI_REQUIRE_BUNDLES=1 turns
 * that notice into a failure, so a stage that ships an entry cannot silently
 * skip its bundle; CI leaves it unset until the surface stage wires them.
 */

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const APPS = {
  web: {
    workspace: '@arzi/web',
    entry: 'apps/web/src/main.tsx',
  },
  relay: {
    workspace: '@arzi/relay',
    entry: 'apps/relay/src/index.ts',
  },
}

const app = process.argv[2]

if (!app || !Object.hasOwn(APPS, app)) {
  console.error('usage: node scripts/build-app.mjs web|relay')
  process.exit(2)
}

const { workspace, entry } = APPS[app]

if (!existsSync(join(repoRoot, entry))) {
  if (process.env.ARZI_REQUIRE_BUNDLES === '1') {
    console.error(`MISSING ${app} entry`)
    process.exit(1)
  }
  console.log(`SKIPPED ${app} bundle: entry absent (stage 0)`)
  process.exit(0)
}

const result = spawnSync('npm', ['run', 'build', '-w', workspace], {
  cwd: repoRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

if (result.error) {
  console.error(`build of ${app} failed: ${result.error.message}`)
  process.exit(1)
}

process.exit(result.status ?? 1)
