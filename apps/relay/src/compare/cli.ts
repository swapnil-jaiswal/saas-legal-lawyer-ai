// K3b part 2b: the command line of the model comparison (laptop only; never part of the site or the relay bundle).
// Commands: plan, prepare, send, status, collect, recover, report. Run with npx --no-install esbuild ... --platform=node.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { safeError } from '@arzi/core/compare/keyFile'
import { customIdFor, type FetchLike } from './batch'
import {
  acquireLock,
  collectRun,
  newRun,
  planFor,
  prepareOutDir,
  processAlive,
  readKeyFile,
  readRun,
  recoverRun,
  reportRun,
  saveRun,
  sendRun,
  sha256Hex,
  statusRun,
  type RunSettings,
} from './runFile'
import { prepareRun, readPromptsFolder } from './stages'
import { checkRun } from './check'
import { formCommand } from './form'
import { judgeRun, selfTestRun, verdictRun } from './judgeRun'
import type { K7Rule } from '@arzi/core/modelCompare/keyTypes'

export interface CliIo {
  print: (line: string) => void
  now: () => string
  fetch: FetchLike
  pid?: number
  isAlive?: (pid: number) => boolean
  /** The repository root: a --out folder inside it is refused. */
  repoRoot?: string
}

function findRepoRoot(start: string): string {
  let here = resolve(start)
  for (;;) {
    if (existsSync(join(here, '.git'))) return here
    const up = dirname(here)
    if (up === here) return resolve(start)
    here = up
  }
}

function liveKeyHashOf(settings: RunSettings): string {
  const path = settings.liveKeyFile
  if (typeof path !== 'string' || path === '' || !existsSync(path)) return ''
  try {
    return sha256Hex(readFileSync(path, 'utf8').trim())
  } catch {
    return ''
  }
}

function flags(args: string[]): Map<string, string> {
  const map = new Map<string, string>()
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (!arg.startsWith('--')) continue
    const next = args[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      map.set(arg.slice(2), next)
      i++
    } else {
      map.set(arg.slice(2), 'true')
    }
  }
  return map
}

function readSettings(path: string | undefined): RunSettings | null {
  if (path === undefined) return null
  return JSON.parse(readFileSync(path, 'utf8')) as RunSettings
}

function sumsLine(sums: { limitMicroUsd: number; spentMicroUsd: number; estimateMicroUsd: number; totalMicroUsd: number }): string {
  return `limit ${sums.limitMicroUsd} micro-USD | spent ${sums.spentMicroUsd} | estimate ${sums.estimateMicroUsd} | total ${sums.totalMicroUsd}`
}

/** Runs one command; returns 0 when it did its work and 1 when it refused. Never sends from plan, status, recover or report. */
export async function main(argv: string[], io: CliIo): Promise<number> {
  const command = argv[0] ?? ''
  const opts = flags(argv.slice(1))
  const outDir = opts.get('out')
  const print = io.print
  if (outDir === undefined) {
    print('--out <private folder> is needed')
    return 1
  }
  const prepared = prepareOutDir(outDir, io.repoRoot ?? findRepoRoot(process.cwd()))
  if (!prepared.ok) {
    print(prepared.error)
    return 1
  }
  const dir = prepared.dir
  const lock = acquireLock(dir, io.pid ?? process.pid, io.isAlive ?? processAlive)
  if (!lock.ok) {
    print(lock.error)
    return 1
  }
  try {
    return await runCommand(command, opts, dir, io)
  } catch (error) {
    print(safeError(error, ''))
    return 1
  } finally {
    lock.release()
  }
}

async function runCommand(command: string, opts: Map<string, string>, dir: string, io: CliIo): Promise<number> {
  const print = io.print
  switch (command) {
    case 'plan': {
      const settings = readSettings(opts.get('settings'))
      if (settings === null) {
        print('--settings <file> is needed for plan')
        return 1
      }
      const read = readRun(dir)
      if (!read.ok) {
        print(read.error)
        return 1
      }
      const state = read.state ?? newRun(settings)
      const plan = planFor(state, io.now())
      if (!plan.ok) {
        print(`refused: ${plan.reason} | ${sumsLine(plan.sums)}`)
        return 1
      }
      for (const item of plan.items) {
        if (!state.items.some(one => one.id === item.id)) state.items.push(item)
        state.customIds[customIdFor(item.id)] = item.id
      }
      saveRun(dir, state)
      print(`plan: ${plan.items.length} items, highest ${plan.worstCaseMicroUsd} micro-USD`)
      for (const item of plan.items) {
        print(`  ${item.caseId} ${item.section} ${item.side} ${item.model} level ${item.level} highest ${item.highestMicroUsd} id ${item.id}`)
      }
      print(`limit ${state.settings.limitDollars ?? 0} dollars | highest ${plan.worstCaseMicroUsd} micro-USD`)
      print('plan sends nothing')
      return 0
    }
    case 'send': {
      const settings = readSettings(opts.get('settings'))
      const bodiesPath = opts.get('bodies')
      const bodiesMap: Record<string, Record<string, unknown>> = bodiesPath === undefined ? {} : (JSON.parse(readFileSync(bodiesPath, 'utf8')) as Record<string, Record<string, unknown>>)
      const keyPath = opts.get('key-file') ?? ''
      const outcome = await sendRun({
        dir,
        settings,
        fetch: io.fetch,
        now: io.now(),
        keyFile: keyPath,
        liveKeyHash: settings === null ? '' : liveKeyHashOf(settings),
        bodies: item => bodiesMap[item.id],
      })
      if (!outcome.ok) {
        if (outcome.refused === 'plan') print(`refused: ${outcome.result.reason} | ${sumsLine(outcome.result.sums)}`)
        else print(outcome.error + (outcome.sums ? ` | ${sumsLine(outcome.sums)}` : ''))
        return 1
      }
      if (!outcome.sent) {
        print('nothing to send')
        return 0
      }
      print(`sent batch ${outcome.batchId} with ${outcome.itemIds.length} items, highest ${outcome.worstCaseMicroUsd} micro-USD`)
      return 0
    }
    case 'status': {
      const settings = readSettings(opts.get('settings'))
      const outcome = await statusRun({
        dir, fetch: io.fetch, keyFile: opts.get('key-file') ?? '', liveKeyHash: settings === null ? '' : liveKeyHashOf(settings),
      })
      if (!outcome.ok) {
        print(outcome.error)
        return 1
      }
      for (const line of outcome.lines) print(line)
      return 0
    }
    case 'collect': {
      const settings = readSettings(opts.get('settings'))
      const outcome = await collectRun({
        dir, fetch: io.fetch, keyFile: opts.get('key-file') ?? '', liveKeyHash: settings === null ? '' : liveKeyHashOf(settings),
      })
      if (!outcome.ok) {
        print(outcome.error)
        return 1
      }
      for (const id of outcome.stillRunning) print(`${id}: still running`)
      print(`collected ${outcome.collected} answers, cost ${outcome.costMicroUsd} micro-USD, ${outcome.results} in the run file`)
      return 0
    }
    case 'recover': {
      const settings = readSettings(opts.get('settings'))
      const outcome = await recoverRun({
        dir, fetch: io.fetch, keyFile: opts.get('key-file') ?? '', liveKeyHash: settings === null ? '' : liveKeyHashOf(settings),
        batchId: opts.get('batch-id') ?? null,
      })
      for (const line of outcome.lines) print(line)
      if (!outcome.ok) {
        print(outcome.error)
        return 1
      }
      print(outcome.message)
      return 0
    }
    case 'prepare': {
      const stageRaw = opts.get('stage')
      if (stageRaw !== '1' && stageRaw !== '2') {
        print('--stage 1 or 2 is needed for prepare')
        return 1
      }
      const caseId = opts.get('case')
      if (caseId === undefined || caseId === '') {
        print('--case <case id> is needed for prepare')
        return 1
      }
      const settings = readSettings(opts.get('settings'))
      if (settings === null) {
        print('--settings <file> is needed for prepare')
        return 1
      }
      const promptsDir = opts.get('prompts')
      if (promptsDir === undefined || promptsDir === '') {
        print('--prompts <folder> is needed for prepare')
        return 1
      }
      const outcome = prepareRun({
        dir, stage: stageRaw === '1' ? 1 : 2, caseId, settings,
        prompts: readPromptsFolder(promptsDir), now: io.now(), day: opts.get('day'),
      })
      if (!outcome.ok) {
        print(outcome.error)
        return 1
      }
      print(outcome.line)
      for (const warning of outcome.warnings) print(warning)
      if (outcome.file !== '') print(`written to ${outcome.file}`)
      return 0
    }
    case 'check': {
      const outcome = checkRun({ dir })
      if (!outcome.ok) {
        print(outcome.error)
        return 1
      }
      for (const line of outcome.lines) print(line)
      return 0
    }
    case 'form': return formCommand(opts, io)
    case 'report': {
      const outcome = reportRun(dir)
      if (!outcome.ok) {
        print(outcome.error)
        return 1
      }
      for (const line of outcome.text.split('\n')) print(line)
      return 0
    }
    case 'judge': {
      const settings = readSettings(opts.get('settings'))
      const rulePath = opts.get('rule')
      let rule: K7Rule | null = null
      if (rulePath !== undefined && rulePath !== 'true') {
        try {
          rule = JSON.parse(readFileSync(rulePath, 'utf8')) as K7Rule
        } catch {
          print('refused: the rule file is not readable JSON')
          return 1
        }
      }
      const deps = { dir, fetch: io.fetch, now: io.now(), keyFile: opts.get('key-file') ?? '',
        liveKeyHash: settings === null ? '' : liveKeyHashOf(settings), rule }
      const outcome = opts.get('self-test') === 'true' ? await selfTestRun(deps) : await judgeRun(deps)
      if (!outcome.ok) {
        print(outcome.error)
        return 1
      }
      for (const line of outcome.lines) print(line)
      return 0
    }
    case 'verdict': {
      const outcome = verdictRun({ dir })
      if (!outcome.ok) {
        print(outcome.error)
        return 1
      }
      for (const line of outcome.lines) print(line)
      return 0
    }
    default:
      print('commands: plan, prepare, send, status, collect, recover, check, judge, verdict, report')
      return 1
  }
}

/** The key file check alone, for a caller that wants it before other steps (names the file only). */
export function checkKeyForCli(path: string, liveKeyHash: string): boolean {
  return readKeyFile(path, liveKeyHash).ok
}

const invoked = process.argv[1] === undefined ? '' : pathToFileURL(resolve(process.argv[1])).href
const selfPath = typeof fileURLToPath === 'function' ? import.meta.url : ''
if (invoked !== '' && invoked === selfPath) {
  main(process.argv.slice(2), {
    print: line => { process.stdout.write(line + '\n') },
    now: () => new Date().toISOString(),
    fetch: (url, init) => fetch(url, init as RequestInit) as Promise<never>,
  })
    .then(code => { process.exitCode = code })
    .catch(error => { process.stderr.write(safeError(error, '') + '\n'); process.exitCode = 1 })
}
