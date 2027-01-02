// K3c: the whole comparison as a dry run through the real commands, for all six invented cases, with a pretend batch
// service that answers each request with a well-formed structured answer of its own output format. No network.
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionFor } from '@arzi/core/buildDocument'
import { itemId, type PriceSpec } from '@arzi/core/compare/plan'
import { K2_CASES } from '@arzi/core/modelCompare/cases'
import type { FetchLike, FetchResponse } from './batch'
import { customIdFor } from './batch'
import { main, type CliIo } from './cli'
import { readRun, type RunSettings, type RunState } from './runFile'
import { EXTRACT_SECTION, caseOf, planSectionNames } from './stages'
import type { PromptRecord } from '../signatures'

const HOST = 'provider.example.test'
const KEY = 'compare-fake-key-0001'
const NOW = '2027-01-02T10:00:00.000Z'
const MAYA_PROMPT = 'SECRET-PROMPT-TEXT-'
const ANSWER = 'INVENTED-ANSWER-TEXT'
const PRICE: PriceSpec = { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 }
const PROMPT_NAMES = ['system.common', 'system.language.hi', 'extract', 'revise', 'revise.changes', 'section.facts',
  'section.grounds', 'section.prayer', 'doc.first_appeal.facts', 'doc.first_appeal.grounds_of_appeal',
  'doc.first_appeal.prayer', 'doc.replication.reply']

/** The live relay's own key file, with an invented text that is never the key file used for sending. */
function liveKeyFile(dir: string): string {
  const path = join(dir, 'live-key.txt')
  writeFileSync(path, 'live-relay-key-other-0002\n')
  chmodSync(path, 0o600)
  return path
}

function promptsFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'compare-walk-prompts-'))
  for (const name of PROMPT_NAMES) {
    const record: PromptRecord = { version: 'pv-' + name, text: MAYA_PROMPT + name, tier: 'drafting', maxOutputTokens: 700, toolDescription: 'TD' }
    writeFileSync(join(dir, name + '.json'), JSON.stringify(record))
  }
  return dir
}

function settingsFor(limitDollars: number, tokens: (caseId: string, section: string) => { inputTokens: number; outputLimitTokens: number }, liveKeyFile?: string): RunSettings {
  return {
    host: HOST, limitDollars, ...(liveKeyFile === undefined ? {} : { liveKeyFile }),
    sides: { left: { model: 'm-alpha', level: 'low', promptVersion: 'p1' }, right: { model: 'm-beta', level: 'low', promptVersion: 'p1' } },
    prices: { 'm-alpha': PRICE, 'm-beta': PRICE }, batchFactor: { num: 1, den: 2 },
    cases: K2_CASES.map((kase) => ({
      caseId: kase.id, caseVersion: 'cv-1', repeats: 2,
      sections: planSectionNames(kase).map((section) => ({ section, ...tokens(kase.id, section) })),
    })),
    language: 'en',
  }
}

/** One well-formed answer value for the given strict output schema. */
function fakeValue(schema: Record<string, unknown>): unknown {
  const type = schema.type
  if (Array.isArray(type)) return type[0] === 'string' ? ANSWER : null
  if (type === 'string') return Array.isArray(schema.enum) ? String(schema.enum[0]) : ANSWER
  if (type === 'array') return [fakeValue(schema.items as Record<string, unknown>)]
  if (type === 'object') {
    const props = schema.properties as Record<string, Record<string, unknown>>
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(props)) out[key] = fakeValue(value)
    return out
  }
  return ANSWER
}

function schemaOf(params: Record<string, unknown>): Record<string, unknown> {
  const format = (params.output_config as { format?: { schema?: Record<string, unknown> } } | undefined)?.format
  if (format?.schema !== undefined) return format.schema
  const tools = params.tools as { input_schema?: Record<string, unknown> }[] | undefined
  if (Array.isArray(tools) && tools[0]?.input_schema !== undefined) return tools[0].input_schema
  throw new Error('request has no output schema')
}

interface Posted { custom_id: string; params: Record<string, unknown> }
interface Pretend {
  fetch: FetchLike
  batches: Map<string, { id: string; createdAt: string; requests: Posted[] }>
  posted: Posted[]
  calls: string[]
  /** When true the next POST reaches the service and then the answer is lost. */
  loseNextAnswer: boolean
}

function pretendService(): Pretend {
  const batches = new Map<string, { id: string; createdAt: string; requests: Posted[] }>()
  const posted: Posted[] = []
  const calls: string[] = []
  let seq = 0
  let clock = 0
  const base = `https://${HOST}/v1/messages/batches`
  const respond = (status: number, body: unknown): FetchResponse => {
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    return { ok: status < 400, status, headers: { get: () => null }, text: async () => text }
  }
  const service: Pretend = {
    loseNextAnswer: false,
    batches, posted, calls,
    fetch: async (url, init) => {
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${url}`)
      if (method === 'POST' && url === base) {
        const body = JSON.parse(init!.body ?? '{}') as { requests: Posted[] }
        if (service.loseNextAnswer) {
          service.loseNextAnswer = false
          // The service received and kept the batch; the answer never reached the caller.
          seq += 1
          clock += 1000
          batches.set(`batch-${seq}`, { id: `batch-${seq}`, createdAt: new Date(Date.parse(NOW) + clock).toISOString(), requests: body.requests })
          posted.push(...body.requests)
          throw new Error('answer lost')
        }
        seq += 1
        clock += 1000
        const id = `batch-${seq}`
        batches.set(id, { id, createdAt: new Date(Date.parse(NOW) + clock).toISOString(), requests: body.requests })
        posted.push(...body.requests)
        return respond(200, { id })
      }
      if (method === 'GET' && url.startsWith(base + '/') && url.endsWith('/results')) {
        const id = decodeURIComponent(url.slice(base.length + 1, -'/results'.length))
        const batch = batches.get(id)
        if (batch === undefined) return respond(404, { error: 'no batch' })
        const lines = batch.requests.map((request) => {
          const model = String(request.params.model ?? '')
          const answer = JSON.stringify(fakeValue(schemaOf(request.params)))
          return JSON.stringify({
            custom_id: request.custom_id,
            result: { type: 'succeeded', message: { model, stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 40 }, content: [{ type: 'text', text: answer }] } },
          })
        })
        return respond(200, lines.join('\n') + '\n')
      }
      if (method === 'GET' && url.startsWith(base + '/')) {
        const id = decodeURIComponent(url.slice(base.length + 1))
        const batch = batches.get(id)
        if (batch === undefined) return respond(404, { error: 'no batch' })
        return respond(200, { id: batch.id, processing_status: 'ended', results_url: `${base}/${batch.id}/results` })
      }
      if (method === 'GET' && url === `${base}?limit=100`) {
        return respond(200, { data: [...batches.values()].map((batch) => ({ id: batch.id, created_at: batch.createdAt, request_counts: { total: batch.requests.length } })) })
      }
      return respond(404, { error: 'unknown url' })
    },
  }
  return service
}

interface Walk {
  lines: string[]
  rounds: { caseId: string; language: string; counts: number[] }[]
  dir: string
  service: Pretend
  settings: RunSettings
}

async function command(io: CliIo, lines: string[], args: string[]): Promise<number> {
  const code = await main(args, { ...io, print: (line) => lines.push(line) })
  return code
}

async function walkAll(service: Pretend, promptsDir: string, dir: string, settingsPath: string, outDir: string, io: CliIo, lines: string[]): Promise<Walk['rounds']> {
  const rounds: Walk['rounds'] = []
  for (const kase of K2_CASES) {
    const counts: number[] = []
    const base = ['--settings', settingsPath, '--prompts', promptsDir, '--out', outDir]
    expect(await command(io, lines, ['prepare', '--stage', '1', '--case', kase.id, ...base])).toBe(0)
    const file1 = join(outDir, `prepared-stage1-${kase.id}.json`)
    expect(existsSync(file1)).toBe(true)
    counts.push(Object.keys(JSON.parse(readFileSync(file1, 'utf8')) as Record<string, unknown>).length)
    expect(await command(io, lines, ['send', '--settings', settingsPath, '--key-file', join(dir, 'key.txt'), '--bodies', file1, '--out', outDir])).toBe(0)
    expect(await command(io, lines, ['collect', '--settings', settingsPath, '--key-file', join(dir, 'key.txt'), '--out', outDir])).toBe(0)
    for (let round = 0; round < 8; round++) {
      expect(await command(io, lines, ['prepare', '--stage', '2', '--case', kase.id, ...base])).toBe(0)
      const file2 = join(outDir, `prepared-stage2-${kase.id}.json`)
      if (!existsSync(file2)) break
      const bodies = JSON.parse(readFileSync(file2, 'utf8')) as Record<string, unknown>
      const count = Object.keys(bodies).length
      if (count === 0) break
      counts.push(count)
      expect(await command(io, lines, ['send', '--settings', settingsPath, '--key-file', join(dir, 'key.txt'), '--bodies', file2, '--out', outDir])).toBe(0)
      expect(await command(io, lines, ['collect', '--settings', settingsPath, '--key-file', join(dir, 'key.txt'), '--out', outDir])).toBe(0)
    }
    rounds.push({ caseId: kase.id, language: kase.language, counts })
  }
  return rounds
}

function expectedIds(settings: RunSettings): string[] {
  const ids: string[] = []
  for (const spec of settings.cases ?? []) {
    for (const section of spec.sections) {
      for (let repeat = 1; repeat <= (spec.repeats ?? 1); repeat++) {
        for (const side of ['left', 'right'] as const) {
          ids.push(itemId({
            caseId: spec.caseId, section: section.section,
            model: settings.sides![side]!.model!, level: settings.sides![side]!.level!, promptVersion: settings.sides![side]!.promptVersion!,
            caseVersion: spec.caseVersion, side, repeat,
          }))
        }
      }
    }
  }
  return ids
}

describe('the whole comparison as a dry run, all six cases, real commands, pretend service', () => {
  it('prepare 1, send, collect, prepare 2, send, collect until nothing waits, report', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-walk-'))
    const promptsDir = promptsFolder()
    const keyPath = join(dir, 'key.txt')
    writeFileSync(keyPath, KEY + '\n')
    chmodSync(keyPath, 0o600)
    const settings = settingsFor(17, () => ({ inputTokens: 100_000, outputLimitTokens: 5_000 }), liveKeyFile(dir))
    const settingsPath = join(dir, 'settings.json')
    writeFileSync(settingsPath, JSON.stringify(settings))
    const outDir = join(dir, 'answers')
    const service = pretendService()
    const lines: string[] = []
    const io: CliIo = { print: () => {}, now: () => NOW, fetch: service.fetch, pid: 4242, isAlive: () => false, repoRoot: join(dir, 'repo') }

    const rounds = await walkAll(service, promptsDir, dir, settingsPath, outDir, io, lines)
    expect(await command(io, lines, ['report', '--out', outDir])).toBe(0)

    const read = readRun(outDir)
    if (!read.ok || read.state === null) throw new Error('no run file')
    const state: RunState = read.state
    const expected = expectedIds(settings).sort()

    // every planned item has exactly one good result; none is sent twice
    expect(state.items.map((item) => item.id).sort()).toEqual(expected)
    for (const id of expected) expect(state.results[id]?.kind).toBe('good')
    expect(Object.keys(state.results).sort()).toEqual(expected)
    const postedIds = service.posted.map((one) => one.custom_id)
    expect(new Set(postedIds).size).toBe(postedIds.length)
    expect(postedIds.slice().sort()).toEqual(expected.map(customIdFor).sort())

    // the money: reserved and real sums in the run file equal the sums over the items; $17 is never passed
    const reserved = state.ledger.flatMap((line) => line.kind === 'batch_sent' ? [line.worstCaseMicroUsd] : []).reduce((a, b) => a + b, 0)
    const real = state.ledger.flatMap((line) => line.kind === 'batch_cost' ? [line.actualMicroUsd] : []).reduce((a, b) => a + b, 0)
    expect(reserved).toBe(state.items.reduce((sum, item) => sum + item.highestMicroUsd, 0))
    expect(real).toBe(Object.values(state.results).reduce((sum, result) => sum + result.costMicroUsd, 0))
    expect(reserved).toBeLessThanOrEqual(17_000_000)
    expect(real).toBeLessThanOrEqual(17_000_000)
    for (const line of state.ledger) {
      if (line.kind !== 'batch_sent') continue
      const batch = service.batches.get(line.batchId)!
      expect(line.itemIds.length).toBe(batch.requests.length)
      const byCustom = new Map(state.items.map((item) => [customIdFor(item.id), item]))
      const sum = batch.requests.reduce((acc, request) => acc + byCustom.get(request.custom_id)!.highestMicroUsd, 0)
      expect(line.worstCaseMicroUsd).toBe(sum)
    }
    // every send stayed under the limit at the time (worst case lines, in ledger order)
    const worstById = new Map(state.ledger.flatMap((line) => line.kind === 'batch_sent' ? [[line.batchId, line.worstCaseMicroUsd] as const] : []))
    let spentSoFar = 0
    for (const line of state.ledger) {
      if (line.kind === 'batch_sent') {
        spentSoFar += line.worstCaseMicroUsd
        expect(spentSoFar).toBeLessThanOrEqual(17_000_000)
      } else {
        spentSoFar = spentSoFar - (worstById.get(line.batchId) ?? 0) + line.actualMicroUsd
      }
    }

    // both sides in stage 2: the same saved earlier sections, byte for byte
    const byCustom = new Map(state.items.map((item) => [customIdFor(item.id), item]))
    const postedByKey = new Map<string, { side: string; messages: string; body: string }[]>()
    let stage2Pairs = 0
    for (const request of service.posted) {
      const item = byCustom.get(request.custom_id)!
      const kase = caseOf(item.caseId)!
      const def = definitionFor(kase.docTypeId)!
      let ctx: readonly string[] = []
      if (item.section !== EXTRACT_SECTION && !item.section.startsWith('change.')) ctx = def.sections.find((one) => one.key === item.section)?.contextFrom ?? []
      if (item.section.startsWith('change.')) {
        const change = kase.key.changes.find((one) => one.id === item.section.slice('change.'.length))!
        const named = change.section
        const toKey = def.sections.find((one) => one.source === 'model' && (one.key === named.toLowerCase() || one.title.toLowerCase() === named.trim().toLowerCase()))?.key
        ctx = def.sections.find((one) => one.key === toKey)?.contextFrom ?? []
      }
      if (ctx.length === 0) continue
      const messages = JSON.stringify(request.params.messages)
      const messageText = (JSON.parse(messages) as { content: string }[]).map((one) => one.content).join('\n')
      for (const needed of ctx) {
        const oldItem = state.items.find((one) => one.caseId === item.caseId && one.side === 'left' && one.section === needed && one.repeat === 1)
        const text = oldItem === undefined ? undefined : state.results[oldItem.id]?.text ?? undefined
        expect(typeof text).toBe('string')
        expect(messageText).toContain(JSON.stringify(text))
      }
      const key = `${item.caseId}|${item.section}|${item.repeat}`
      const list = postedByKey.get(key) ?? []
      list.push({ side: item.side, messages, body: JSON.stringify(request.params) })
      postedByKey.set(key, list)
    }
    for (const list of postedByKey.values()) {
      expect(list.map((one) => one.side).sort()).toEqual(['left', 'right'])
      expect(list[0]!.messages).toBe(list[1]!.messages)
      stage2Pairs += 1
    }
    expect(stage2Pairs).toBeGreaterThan(0)

    // everything printed, and the report: no prompt text, no draft text, no party name, no key
    const all = lines.join('\n')
    expect(all).toContain('prepared stage 1')
    expect(all).toContain('prepared stage 2')
    expect(all).toContain('TOTAL')
    expect(all).not.toContain(MAYA_PROMPT)
    expect(all).not.toContain(ANSWER)
    expect(all).not.toContain(KEY)
    for (const kase of K2_CASES) {
      for (const party of kase.matter.parties) {
        const name = (party as { name?: string }).name ?? ''
        if (name !== '') expect(all).not.toContain(name)
      }
    }

    // the table, when a file is named (numbers only)
    const largestBytes = new Map<string, number>()
    const largestMax = new Map<string, number>()
    for (const request of service.posted) {
      const item = byCustom.get(request.custom_id)!
      const bytes = Buffer.byteLength(JSON.stringify(request.params), 'utf8')
      const maxTokens = Number(request.params.max_tokens)
      // the settings' sizes cover every real body sent
      expect(bytes).toBeLessThanOrEqual(item.inputTokens)
      expect(Number.isInteger(maxTokens)).toBe(true)
      expect(maxTokens).toBeLessThanOrEqual(item.outputLimitTokens)
      largestBytes.set(item.section, Math.max(largestBytes.get(item.section) ?? 0, bytes))
      largestMax.set(item.section, Math.max(largestMax.get(item.section) ?? 0, maxTokens))
    }
    const sections = [...new Set([...largestBytes.keys(), ...largestMax.keys()])].sort()
    const sizeLines = sections.map((section) => `${section}: largest input bytes ${largestBytes.get(section) ?? 0}, max_tokens ${largestMax.get(section) ?? 0}`)
    process.stdout.write('largest input bytes and max_tokens per section\n' + sizeLines.join('\n') + '\n')
    if (process.env.GF592_TABLE !== undefined) {
      const table: string[] = ['case | language | requests in each round | rounds']
      for (const round of rounds) {
        table.push(`${round.caseId} | ${round.language} | ${round.counts.join(', ')} | ${round.counts.length}`)
      }
      table.push('largest request in bytes per section')
      for (const section of sections) table.push(`${section} | ${largestBytes.get(section) ?? 0}`)
      table.push('largest max_tokens per section')
      for (const section of sections) table.push(`${section} | ${largestMax.get(section) ?? 0}`)
      writeFileSync(process.env.GF592_TABLE, table.join('\n') + '\n')
    }
  })

  it('a limit too small for stage 2: the send is refused and nothing goes out', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-walk-limit-'))
    const promptsDir = promptsFolder()
    const keyPath = join(dir, 'key.txt')
    writeFileSync(keyPath, KEY + '\n')
    chmodSync(keyPath, 0o600)
    const settings = settingsFor(1, (caseId, section) =>
      caseId === 'k2-01-writ-stay' && section === 'grounds' ? { inputTokens: 1_000_000, outputLimitTokens: 5_000 } : { inputTokens: 40_000, outputLimitTokens: 5_000 }, liveKeyFile(dir))
    const settingsPath = join(dir, 'settings.json')
    writeFileSync(settingsPath, JSON.stringify(settings))
    const outDir = join(dir, 'answers')
    const service = pretendService()
    const lines: string[] = []
    const io: CliIo = { print: () => {}, now: () => NOW, fetch: service.fetch, pid: 4243, isAlive: () => false, repoRoot: join(dir, 'repo') }
    const base = ['--settings', settingsPath, '--prompts', promptsDir, '--out', outDir]
    const key = ['--settings', settingsPath, '--key-file', keyPath, '--out', outDir]

    expect(await command(io, lines, ['prepare', '--stage', '1', '--case', 'k2-01-writ-stay', ...base])).toBe(0)
    const file1 = join(outDir, 'prepared-stage1-k2-01-writ-stay.json')
    expect(await command(io, lines, ['send', '--key-file', keyPath, '--bodies', file1, '--settings', settingsPath, '--out', outDir])).toBe(0)
    expect(await command(io, lines, ['collect', ...key])).toBe(0)
    expect(await command(io, lines, ['prepare', '--stage', '2', '--case', 'k2-01-writ-stay', ...base])).toBe(0)
    const file2 = join(outDir, 'prepared-stage2-k2-01-writ-stay.json')
    expect(Object.keys(JSON.parse(readFileSync(file2, 'utf8')) as Record<string, unknown>).length).toBeGreaterThan(0)
    const postedBefore = service.posted.length
    const batchesBefore = service.batches.size
    expect(await command(io, lines, ['send', '--key-file', keyPath, '--bodies', file2, '--settings', settingsPath, '--out', outDir])).toBe(1)
    expect(lines.join('\n')).toContain('over_limit')
    expect(service.posted.length).toBe(postedBefore)
    expect(service.batches.size).toBe(batchesBefore)
    const read = readRun(outDir)
    if (!read.ok || read.state === null) throw new Error('no run file')
    expect(read.state.pendingSend).toBeNull()
    expect(read.state.ledger.filter((line) => line.kind === 'batch_sent').length).toBe(1)
    expect(read.state.ledger.some((line) => line.kind === 'batch_sent' && line.itemIds.some((id) => id.includes('|grounds|')))).toBe(false)
  })

  it('stopped between send and collect, then started again: recover finds the batch; nothing is sent twice', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-walk-recover-'))
    const promptsDir = promptsFolder()
    const keyPath = join(dir, 'key.txt')
    writeFileSync(keyPath, KEY + '\n')
    chmodSync(keyPath, 0o600)
    const settings = settingsFor(17, () => ({ inputTokens: 50_000, outputLimitTokens: 5_000 }), liveKeyFile(dir))
    const settingsPath = join(dir, 'settings.json')
    writeFileSync(settingsPath, JSON.stringify(settings))
    const outDir = join(dir, 'answers')
    const service = pretendService()
    const lines: string[] = []
    const io: CliIo = { print: () => {}, now: () => NOW, fetch: service.fetch, pid: 4244, isAlive: () => false, repoRoot: join(dir, 'repo') }
    const base = ['--settings', settingsPath, '--prompts', promptsDir, '--out', outDir]
    const key = ['--settings', settingsPath, '--key-file', keyPath, '--out', outDir]
    const caseId = 'k2-01-writ-stay'

    expect(await command(io, lines, ['prepare', '--stage', '1', '--case', caseId, ...base])).toBe(0)
    const file1 = join(outDir, `prepared-stage1-${caseId}.json`)
    service.loseNextAnswer = true
    expect(await command(io, lines, ['send', '--key-file', keyPath, '--bodies', file1, '--settings', settingsPath, '--out', outDir])).toBe(1)
    expect(lines.join('\n')).toContain('A batch may have been sent. Run recover.')
    // a send before recover refuses, nothing more goes out
    expect(await command(io, lines, ['send', '--key-file', keyPath, '--bodies', file1, '--settings', settingsPath, '--out', outDir])).toBe(1)
    expect(service.posted.length).toBe(12)
    // recover finds the one batch
    expect(await command(io, lines, ['recover', ...key])).toBe(0)
    expect(lines.join('\n')).toContain('linked batch batch-1')
    // collect picks it up; a fresh prepare 2, send and collect goes on without sending stage 1 again
    expect(await command(io, lines, ['collect', ...key])).toBe(0)
    for (let round = 0; round < 8; round++) {
      expect(await command(io, lines, ['prepare', '--stage', '2', '--case', caseId, ...base])).toBe(0)
      const file2 = join(outDir, `prepared-stage2-${caseId}.json`)
      if (!existsSync(file2)) break
      if (Object.keys(JSON.parse(readFileSync(file2, 'utf8')) as Record<string, unknown>).length === 0) break
      expect(await command(io, lines, ['send', '--key-file', keyPath, '--bodies', file2, '--settings', settingsPath, '--out', outDir])).toBe(0)
      expect(await command(io, lines, ['collect', ...key])).toBe(0)
    }
    const postedIds = service.posted.map((one) => one.custom_id)
    expect(new Set(postedIds).size).toBe(postedIds.length)
    expect(postedIds.length).toBe(24)
    const read = readRun(outDir)
    if (!read.ok || read.state === null) throw new Error('no run file')
    expect(read.state.pendingSend).toBeNull()
    expect(read.state.ledger.filter((line) => line.kind === 'batch_sent').length).toBe(3)
    for (const value of Object.values(read.state.results)) expect(value.kind).toBe('good')
  })

})
