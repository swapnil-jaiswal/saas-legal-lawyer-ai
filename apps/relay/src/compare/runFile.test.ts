// K3b part 2b: the run file, lock, key file and send/status/collect/recover/report steps against a pretend service.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { planRun, type PlanItem } from '@arzi/core/compare/plan'
import { MAY_HAVE_SENT, customIdFor, type FetchLike } from './batch'
import {
  LOCK_FILE,
  RUN_FILE,
  acquireLock,
  collectRun,
  prepareOutDir,
  readRun,
  recoverRun,
  reportRun,
  sendRun,
  sha256Hex,
  statusRun,
  type RunSettings,
} from './runFile'

const HOST = 'provider.example.test'
const KEY = 'compare-test-key-0001'
const NOW = '2027-01-02T10:00:00.000Z'
const PRICE = { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 }

const folder = () => mkdtempSync(join(tmpdir(), 'compare-'))
function keyFile(dir: string, text = KEY, mode = 0o600): string {
  const path = join(dir, 'key.txt')
  writeFileSync(path, text + '\n')
  chmodSync(path, mode)
  return path
}
function settings(over: Partial<RunSettings> = {}): RunSettings {
  return {
    host: HOST,
    limitDollars: 5,
    sides: {
      left: { model: 'm-alpha', level: 'low', promptVersion: 'p1' },
      right: { model: 'm-beta', level: 'low', promptVersion: 'p1' },
    },
    prices: { 'm-alpha': PRICE, 'm-beta': PRICE },
    batchFactor: { num: 1, den: 2 },
    cases: [
      { caseId: 'c1', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 1000, outputLimitTokens: 500 }] },
      { caseId: 'c2', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 1000, outputLimitTokens: 500 }] },
    ],
    ...over,
  }
}
const bodies = (item: PlanItem) => ({ model: item.model, max_tokens: 100 })
/** Any live key hash other than the key file's own: the key file is never the live key. */
const OTHER_HASH = sha256Hex('another-live-key-0002')
const LIVE_HASH_MESSAGE = "The settings must name the live key's hash."

type Answer = { status?: number; body?: unknown; text?: string }
function scripted(answers: Answer[]) {
  const calls: { url: string; init: Record<string, unknown> | undefined }[] = []
  const f: FetchLike = async (url, init) => {
    calls.push({ url, init: init as Record<string, unknown> | undefined })
    const answer = answers.length > 1 ? answers.shift()! : answers[0]!
    const text = answer.text ?? JSON.stringify(answer.body ?? {})
    return { ok: (answer.status ?? 200) < 400, status: answer.status ?? 200, headers: { get: () => null }, text: async () => text }
  }
  return { f, calls }
}
const sentBatch = { ok: true, body: { id: 'batch-1' } }
const endedBatch = (resultsUrl: string) => ({ ok: true, body: { id: 'batch-1', processing_status: 'ended', results_url: resultsUrl } })
const RESULTS_URL = `https://${HOST}/v1/messages/batches/batch-1/results`

function planned(dir: string, s: RunSettings = settings()) {
  const plan = planRun({ ...s, now: NOW })
  if (!plan.ok) throw new Error('plan refused: ' + plan.reason)
  return plan
}
function goodLine(customId: string, model: string, input = 100, output = 40, text = 'secret-answer-text') {
  return JSON.stringify({
    custom_id: customId,
    result: { type: 'succeeded', message: { model, stop_reason: 'end_turn', usage: { input_tokens: input, output_tokens: output }, content: [{ type: 'text', text }] } },
  })
}
const typeLine = (customId: string, type: string) => JSON.stringify({ custom_id: customId, result: { type } })

describe('send', () => {
  it('row 1: planRun first; a refused plan sends nothing and shows both sums', async () => {
    const dir = folder()
    const s = settings({ limitDollars: 1, cases: [{ caseId: 'c1', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 1_000_000, outputLimitTokens: 1_000_000 }] }] })
    const { f, calls } = scripted([sentBatch])
    const out = await sendRun({ dir, settings: s, fetch: f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(out.ok).toBe(false)
    if (out.ok || out.refused !== 'plan') throw new Error('expected a plan refusal')
    expect(out.result.sums.limitMicroUsd).toBe(1_000_000)
    expect(out.result.sums.totalMicroUsd).toBe(3_000_000)
    expect(calls).toHaveLength(0)
    expect(existsSync(join(dir, RUN_FILE))).toBe(false)
  })

  it('row 1: one case only per command', () => {
    const plan = planned(folder())
    expect(new Set(plan.items.map(i => i.caseId))).toEqual(new Set(['c1']))
    expect(plan.items).toHaveLength(2)
  })

  it('row 2: the "about to send" line with item ids and highest cost is on disk before the POST', async () => {
    const dir = folder()
    const s = settings()
    const plan = planned(dir, s)
    let seen: { pendingSend: { itemIds: string[]; highestMicroUsd: number } | null } | null = null
    const f: FetchLike = async () => {
      seen = JSON.parse(readFileSync(join(dir, RUN_FILE), 'utf8')).state
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ id: 'batch-1' }) }
    }
    const out = await sendRun({ dir, settings: s, fetch: f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(out.ok && out.sent).toBe(true)
    expect(seen).not.toBeNull()
    expect(seen!.pendingSend).toEqual({ itemIds: plan.items.map(i => i.id), highestMicroUsd: 2000, at: NOW })
    const after = readRun(dir)
    if (!after.ok || after.state === null) throw new Error('run file missing')
    expect(after.state.pendingSend).toBeNull()
    expect(after.state.ledger).toContainEqual({ kind: 'batch_sent', batchId: 'batch-1', itemIds: plan.items.map(i => i.id), worstCaseMicroUsd: 2000 })
  })

  it('send with bodies for only some of the planned items sends only those and reserves only their cost', async () => {
    const dir = folder()
    const s = settings()
    const plan = planned(dir, s)
    const first = plan.items[0]!
    const { f, calls } = scripted([sentBatch])
    const out = await sendRun({ dir, settings: s, fetch: f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH,
      bodies: item => item.id === first.id ? bodies(item) : undefined })
    expect(out.ok && out.sent).toBe(true)
    if (!out.ok || !out.sent) return
    expect(out.itemIds).toEqual([first.id])
    expect(out.worstCaseMicroUsd).toBe(first.highestMicroUsd)
    const read = readRun(dir)
    if (!read.ok || read.state === null) throw new Error('run file missing')
    expect(read.state.ledger).toContainEqual({ kind: 'batch_sent', batchId: 'batch-1', itemIds: [first.id], worstCaseMicroUsd: first.highestMicroUsd })
    expect(read.state.items.map(one => one.id)).toEqual(plan.items.map(one => one.id))
    const posted = JSON.parse(String(calls[0]?.init?.body ?? '{}')) as { requests: unknown[] }
    expect(posted.requests).toHaveLength(1)
  })

  it('row 3: after a crash or lost answer the next send refuses "A batch may have been sent. Run recover." at its highest cost', async () => {
    const dir = folder()
    const s = settings()
    const lost: FetchLike = async () => { throw new Error('answer lost') }
    const first = await sendRun({ dir, settings: s, fetch: lost, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(first.ok).toBe(false)
    const { f, calls } = scripted([sentBatch])
    const second = await sendRun({ dir, settings: s, fetch: f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(second.ok).toBe(false)
    if (second.ok || second.refused !== 'may_have_sent') throw new Error('expected the may-have-sent refusal')
    expect(second.error).toContain(MAY_HAVE_SENT)
    expect(second.sums?.spentMicroUsd).toBe(2000)
    expect(second.sums?.totalMicroUsd).toBe(Math.max(second.sums?.totalMicroUsd ?? 0, 2000))
    expect(calls).toHaveLength(0)
  })

  it('row 5: the same item planned again is never sent twice', async () => {
    const dir = folder()
    const s = settings()
    const first = await sendRun({ dir, settings: s, fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(first.ok && first.sent).toBe(true)
    const state = readRun(dir)
    if (!state.ok || state.state === null) throw new Error('run file missing')
    const c1Ids = state.state.ledger.flatMap(l => (l.kind === 'batch_sent' ? l.itemIds : []))
    const collected = await collectRun({ dir, fetch: scripted([endedBatch(RESULTS_URL), { text: '' }]).f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    expect(collected.ok).toBe(true)
    const second = await sendRun({ dir, settings: s, fetch: scripted([{ body: { id: 'batch-2' } }]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(second.ok && second.sent).toBe(true)
    if (!second.ok || !second.sent) return
    expect(second.itemIds.some(id => c1Ids.includes(id))).toBe(false)
    expect(second.itemIds.every(id => id.includes('c2'))).toBe(true)
  })

  it('row 6: a long id is sent short and the full id stands in the run file', async () => {
    const dir = folder()
    const longCase = 'case-' + 'z'.repeat(80)
    const s = settings({ cases: [{ caseId: longCase, caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 1000, outputLimitTokens: 500 }] }] })
    const plan = planned(dir, s)
    expect(plan.items[0]!.id.length).toBeGreaterThan(64)
    let bodySent = ''
    const f: FetchLike = async (_url, init) => {
      bodySent = String(init?.body)
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ id: 'batch-1' }) }
    }
    const out = await sendRun({ dir, settings: s, fetch: f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(out.ok && out.sent).toBe(true)
    const request = JSON.parse(bodySent).requests[0]
    expect(request.custom_id).toBe(customIdFor(plan.items[0]!.id))
    expect(request.custom_id.length).toBeLessThanOrEqual(64)
    const state = readRun(dir)
    if (!state.ok || state.state === null) throw new Error('run file missing')
    expect(state.state.items.map(i => i.id)).toContain(plan.items[0]!.id)
  })

  it('row 12: key file missing, readable by others or same as the live key is refused, with the file name only', async () => {
    const cases: { path: string; liveKeyHash: string }[] = []
    const missing = join(folder(), 'no-such-key.txt')
    cases.push({ path: missing, liveKeyHash: OTHER_HASH })
    const wide = keyFile(folder(), KEY, 0o644)
    cases.push({ path: wide, liveKeyHash: OTHER_HASH })
    const same = keyFile(folder(), KEY, 0o600)
    cases.push({ path: same, liveKeyHash: sha256Hex(KEY) })
    for (const one of cases) {
      const dir = folder()
      const { f, calls } = scripted([sentBatch])
      const out = await sendRun({ dir, settings: settings(), fetch: f, now: NOW, keyFile: one.path, liveKeyHash: one.liveKeyHash, bodies })
      expect(out.ok).toBe(false)
      if (out.ok || out.refused !== 'key') throw new Error('expected a key refusal')
      expect(out.error).toContain(one.path)
      expect(out.error).not.toContain(KEY)
      expect(calls).toHaveLength(0)
    }
  })

  it('row 13: a run file broken or changed by hand is refused and nothing is sent', async () => {
    const dir = folder()
    const s = settings()
    const good = planned(dir, s)
    expect(good.items.length).toBe(2)
    const first = await sendRun({ dir, settings: s, fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(first.ok && first.sent).toBe(true)
    writeFileSync(join(dir, RUN_FILE), readFileSync(join(dir, RUN_FILE), 'utf8').replace('"limitDollars":5', '"limitDollars":6'))
    const changed = await sendRun({ dir, settings: s, fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(changed.ok).toBe(false)
    if (!changed.ok) expect(changed.refused).toBe('run_file')
    const brokenDir = folder()
    writeFileSync(join(brokenDir, RUN_FILE), '{not json')
    const broken = await sendRun({ dir: brokenDir, settings: s, fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(broken.ok).toBe(false)
    if (!broken.ok) expect(broken.refused).toBe('run_file')
  })
})

describe('status', () => {
  it('row 7: a batch not ended reads "still running" at once, with no waiting loop', async () => {
    const dir = folder()
    await sendRun({ dir, settings: settings(), fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    const { f, calls } = scripted([{ body: { id: 'batch-1', processing_status: 'in_progress' } }, { body: { id: 'batch-1', processing_status: 'canceling' } }])
    const out = await statusRun({ dir, fetch: f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    expect(out).toEqual({ ok: true, lines: ['batch-1: still running'] })
    expect(calls).toHaveLength(1)
    const canceling = await statusRun({ dir, fetch: f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    expect(canceling).toEqual({ ok: true, lines: ['batch-1: still running'] })
  })
})

describe('collect', () => {
  function sixItems(): RunSettings {
    return settings({ cases: [{ caseId: 'c1', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 1000, outputLimitTokens: 500 }, { section: 's2', inputTokens: 1000, outputLimitTokens: 500 }, { section: 's3', inputTokens: 1000, outputLimitTokens: 500 }] }] })
  }

  it('row 8 and 9: every line by readResult, real cost, zero for errored, canceled and expired, missing not answered, a second run does nothing twice, tokens missing at highest cost', async () => {
    const dir = folder()
    const s = sixItems()
    const plan = planned(dir, s)
    await sendRun({ dir, settings: s, fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(plan.items).toHaveLength(6)
    const short = plan.items.map(i => customIdFor(i.id))
    const lines = [
      goodLine(short[0]!, 'm-alpha', 100, 40),
      typeLine(short[1]!, 'errored'),
      typeLine(short[2]!, 'canceled'),
      typeLine(short[3]!, 'expired'),
      JSON.stringify({ custom_id: short[4]!, result: { type: 'succeeded', message: { model: 'm-alpha', stop_reason: 'end_turn', content: [{ type: 'text', text: 'x' }] } } }),
    ]
    const { f, calls } = scripted([endedBatch(RESULTS_URL), { text: lines.join('\n') }])
    const out = await collectRun({ dir, fetch: f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    if (!out.ok) throw new Error(out.error)
    expect(out.collected).toBe(6)
    const state = readRun(dir)
    if (!state.ok || state.state === null) throw new Error('run file missing')
    const results = plan.items.map(i => state.state!.results[i.id]!)
    expect(results.map(r => r.kind)).toEqual(['good', 'errored', 'canceled', 'expired', 'format_broken', 'format_broken'])
    expect(results[0]!.costMicroUsd).toBe(90)
    expect(results[1]!.costMicroUsd).toBe(0)
    expect(results[2]!.costMicroUsd).toBe(0)
    expect(results[3]!.costMicroUsd).toBe(0)
    expect(results[4]!.costMicroUsd).toBe(1000)
    expect(results[4]!.costBasis).toBe('highest')
    expect(results[5]!.missing).toBe(true)
    expect(results[5]!.counts).toBe(false)
    expect(state.state.ledger).toContainEqual({ kind: 'batch_cost', batchId: 'batch-1', actualMicroUsd: 2090 })
    expect(calls[0]!.url).toBe(`https://${HOST}/v1/messages/batches/batch-1`)
    expect(calls[1]!.url).toBe(RESULTS_URL)
    const again = scripted([sentBatch])
    const second = await collectRun({ dir, fetch: again.f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    if (!second.ok) throw new Error(second.error)
    expect(second.collected).toBe(0)
    expect(again.calls).toHaveLength(0)
    const stateAgain = readRun(dir)
    if (!stateAgain.ok || stateAgain.state === null) throw new Error('run file missing')
    expect(stateAgain.state.ledger.filter(l => l.kind === 'batch_cost')).toHaveLength(1)
  })

  it('row 16: a results_url on another host is refused in collect and the key is never sent there', async () => {
    const dir = folder()
    await sendRun({ dir, settings: sixItems(), fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    const { f, calls } = scripted([endedBatch('https://elsewhere.example.test/results')])
    const out = await collectRun({ dir, fetch: f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    expect(out.ok).toBe(false)
    expect(calls.every(c => c.url.startsWith(`https://${HOST}/`))).toBe(true)
  })

  it('row 15: the report is renderReport and holds no prompt text, no answer text, no key', async () => {
    const dir = folder()
    const s = settings()
    const plan = planned(dir, s)
    await sendRun({ dir, settings: s, fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    const lines = [goodLine(customIdFor(plan.items[0]!.id), 'm-alpha'), typeLine(customIdFor(plan.items[1]!.id), 'errored')]
    const out = await collectRun({ dir, fetch: scripted([endedBatch(RESULTS_URL), { text: lines.join('\n') }]).f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    expect(out.ok).toBe(true)
    const report = reportRun(dir)
    if (!report.ok) throw new Error(report.error)
    expect(report.text.split('\n')[0]).toContain('case | section | language | side')
    expect(report.text).toContain('good')
    expect(report.text).toContain('errored 1')
    expect(report.text).not.toContain('secret-answer-text')
    expect(report.text).not.toContain(KEY)
    expect(readFileSync(join(dir, RUN_FILE), 'utf8')).not.toContain(KEY)
  })
})

describe('recover', () => {
  it('row 4: lists ids with time and number, links one only when exactly one matches, else the person names the id', async () => {
    const dir = folder()
    const s = settings()
    await sendRun({ dir, settings: s, fetch: async () => { throw new Error('lost') }, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    const list = (rows: Array<{ id: string; created_at: string; total: number }>) => JSON.stringify({
      data: rows.map(r => ({ id: r.id, created_at: r.created_at, request_counts: { processing: 0, succeeded: r.total, errored: 0, canceled: 0, expired: 0, total: r.total } })),
    })
    const two = scripted([{ text: list([{ id: 'b-old', created_at: '2027-01-02T09:00:00.000Z', total: 2 }, { id: 'b-one', created_at: '2027-01-02T10:00:20.000Z', total: 2 }]) }])
    const oneMatch = await recoverRun({ dir, fetch: two.f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    expect(oneMatch.ok).toBe(true)
    if (oneMatch.ok) expect(oneMatch.linked).toBe('b-one')
    expect(oneMatch.lines.join('\n')).toContain('b-one')
    expect(oneMatch.lines.join('\n')).toContain('2027-01-02T10:00:20.000Z')
    expect(oneMatch.lines.join('\n')).toContain('2')
    const state = readRun(dir)
    if (!state.ok || state.state === null) throw new Error('run file missing')
    expect(state.state.pendingSend).toBeNull()
    expect(state.state.ledger).toContainEqual({ kind: 'batch_sent', batchId: 'b-one', itemIds: state.state.ledger[0] && state.state.ledger[0].kind === 'batch_sent' ? state.state.ledger[0].itemIds : [], worstCaseMicroUsd: 2000 })

    const dir2 = folder()
    await sendRun({ dir: dir2, settings: s, fetch: async () => { throw new Error('lost') }, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    const ambiguous = scripted([{ text: list([{ id: 'b-a', created_at: '2027-01-02T10:00:10.000Z', total: 2 }, { id: 'b-b', created_at: '2027-01-02T10:00:40.000Z', total: 2 }]) }])
    const need = await recoverRun({ dir: dir2, fetch: ambiguous.f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    expect(need.ok).toBe(false)
    if (!need.ok) expect(need.needId).toBe(true)
    const named = scripted([{ text: list([{ id: 'b-a', created_at: '2027-01-02T10:00:10.000Z', total: 2 }, { id: 'b-b', created_at: '2027-01-02T10:00:40.000Z', total: 2 }]) }])
    const picked = await recoverRun({ dir: dir2, fetch: named.f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, batchId: 'b-b' })
    expect(picked.ok).toBe(true)
    if (picked.ok) expect(picked.linked).toBe('b-b')
  })
})

describe('the real size of what is sent', () => {
  it('row 1: a body whose max_tokens is missing, not a whole number or above the limit refuses the whole send before the key is read and before anything is written', async () => {
    const dir = folder()
    const s = settings()
    const noKey = join(folder(), 'no-such-key.txt')
    const bad: { body: (item: PlanItem) => Record<string, unknown>; says: string[] }[] = [
      { body: item => ({ model: item.model }), says: ['c1', 's1', '500'] },
      { body: item => ({ model: item.model, max_tokens: 1.5 }), says: ['c1', 's1', '1.5', '500'] },
      { body: item => ({ model: item.model, max_tokens: '200' }), says: ['c1', 's1', '200', '500'] },
      { body: item => ({ model: item.model, max_tokens: 501 }), says: ['c1', 's1', '501', '500'] },
    ]
    for (const one of bad) {
      const { f, calls } = scripted([sentBatch])
      // one item has a good body, the other a bad one: the whole send is refused
      const out = await sendRun({ dir, settings: s, fetch: f, now: NOW, keyFile: noKey, liveKeyHash: OTHER_HASH,
        bodies: item => item.side === 'left' ? { model: item.model, max_tokens: 100 } : one.body(item) })
      expect(out.ok).toBe(false)
      if (out.ok || out.refused !== 'body') throw new Error('expected a body refusal')
      for (const text of one.says) expect(out.error).toContain(text)
      expect(out.error).not.toMatch(/key/i)
      expect(out.error).not.toContain('\n')
      expect(calls).toHaveLength(0)
      expect(existsSync(join(dir, RUN_FILE))).toBe(false)
    }
  })

  it('row 2: a body whose JSON bytes are larger than its item inputTokens is refused the same way', async () => {
    const dir = folder()
    const s = settings({ cases: [{ caseId: 'c1', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 40, outputLimitTokens: 500 }] }] })
    const body = (item: PlanItem) => ({ model: item.model, max_tokens: 100, pad: 'x'.repeat(40) })
    const bytes = Buffer.byteLength(JSON.stringify(body({ model: 'm-alpha', max_tokens: 100, pad: 'x'.repeat(40) } as unknown as PlanItem)), 'utf8')
    expect(bytes).toBeGreaterThan(40)
    const { f, calls } = scripted([sentBatch])
    const out = await sendRun({ dir, settings: s, fetch: f, now: NOW, keyFile: join(folder(), 'no-such-key.txt'), liveKeyHash: OTHER_HASH, bodies: body })
    expect(out.ok).toBe(false)
    if (out.ok || out.refused !== 'body') throw new Error('expected a body refusal')
    expect(out.error).toContain('c1')
    expect(out.error).toContain('s1')
    expect(out.error).toContain(String(bytes))
    expect(out.error).toContain('40')
    expect(calls).toHaveLength(0)
    expect(existsSync(join(dir, RUN_FILE))).toBe(false)
  })

  it('row 3: a body whose model differs from its item model is refused, naming case and section', async () => {
    const dir = folder()
    const { f, calls } = scripted([sentBatch])
    const out = await sendRun({ dir, settings: settings(), fetch: f, now: NOW, keyFile: join(folder(), 'no-such-key.txt'), liveKeyHash: OTHER_HASH,
      bodies: item => ({ model: item.model === 'm-alpha' ? 'm-gamma' : item.model, max_tokens: 100 }) })
    expect(out.ok).toBe(false)
    if (out.ok || out.refused !== 'body') throw new Error('expected a body refusal')
    expect(out.error).toContain('c1')
    expect(out.error).toContain('s1')
    expect(calls).toHaveLength(0)
    expect(existsSync(join(dir, RUN_FILE))).toBe(false)
  })

  it('row 4: exactly equal numbers are sent', async () => {
    const dir = folder()
    const s = settings({ cases: [{ caseId: 'c1', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 200, outputLimitTokens: 500 }] }] })
    const sized = (item: PlanItem) => {
      const base = { model: item.model, max_tokens: 500, pad: '' }
      const baseBytes = Buffer.byteLength(JSON.stringify(base), 'utf8')
      return { ...base, pad: 'x'.repeat(200 - baseBytes) }
    }
    const body = sized({ model: 'm-alpha' } as PlanItem)
    expect(Buffer.byteLength(JSON.stringify(body), 'utf8')).toBe(200)
    expect(body.max_tokens).toBe(500)
    const out = await sendRun({ dir, settings: s, fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies: sized })
    expect(out.ok && out.sent).toBe(true)
  })

  it('row 6: a missing or empty live key hash refuses send, collect, status and recover with the exact message', async () => {
    const s = settings()
    for (const liveKeyHash of ['', '   ']) {
      const dir = folder()
      const sent = await sendRun({ dir, settings: s, fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash, bodies })
      expect(sent).toEqual({ ok: false, refused: 'key', error: LIVE_HASH_MESSAGE })
      expect(existsSync(join(dir, RUN_FILE))).toBe(false)

      const dir2 = folder()
      const good = await sendRun({ dir: dir2, settings: s, fetch: scripted([sentBatch]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
      expect(good.ok && good.sent).toBe(true)
      const st = await statusRun({ dir: dir2, fetch: scripted([sentBatch]).f, keyFile: keyFile(folder()), liveKeyHash })
      expect(st).toEqual({ ok: false, error: LIVE_HASH_MESSAGE })
      const co = await collectRun({ dir: dir2, fetch: scripted([sentBatch]).f, keyFile: keyFile(folder()), liveKeyHash })
      expect(co).toEqual({ ok: false, error: LIVE_HASH_MESSAGE })

      const dir3 = folder()
      await sendRun({ dir: dir3, settings: s, fetch: async () => { throw new Error('lost') }, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
      const re = await recoverRun({ dir: dir3, fetch: scripted([sentBatch]).f, keyFile: keyFile(folder()), liveKeyHash })
      expect(re.ok).toBe(false)
      if (!re.ok) {
        expect(re.error).toBe(LIVE_HASH_MESSAGE)
        expect(re.needId).toBeUndefined()
      }
    }
  })
})

describe('lock and out folder', () => {
  it('row 14: two commands at once: the second refuses; a lock left by a dead process is named with how to remove it', () => {
    const dir = folder()
    const first = acquireLock(dir, 100, () => true)
    expect(first.ok).toBe(true)
    const second = acquireLock(dir, 200, () => true)
    expect(second.ok).toBe(false)
    if (!second.ok) expect(second.error).toContain('another command')
    if (first.ok) first.release()
    const third = acquireLock(dir, 300, () => true)
    expect(third.ok).toBe(true)
    if (third.ok) third.release()
    writeFileSync(join(dir, LOCK_FILE), JSON.stringify({ pid: 999 }))
    const dead = acquireLock(dir, 400, () => false)
    expect(dead.ok).toBe(false)
    if (!dead.ok) {
      expect(dead.error).toContain(join(dir, LOCK_FILE))
      expect(dead.error).toContain('rm ')
    }
  })

  it('out folder: private (mode 700) and a folder inside the repository is refused', () => {
    const root = folder()
    mkdirSync(join(root, 'app'))
    const inside = prepareOutDir(join(root, 'app', 'answers'), root)
    expect(inside.ok).toBe(false)
    const outside = join(folder(), 'answers')
    const made = prepareOutDir(outside, root)
    expect(made.ok).toBe(true)
    const mode = statSync(outside).mode
    expect(mode & 0o777).toBe(0o700)
  })
})

describe('fx290: the 17 dollar stop with missing lines, and recover with booked batches', () => {
  const CASE_COST = 8_000_000
  const ITEM_HIGHEST = 4_000_000
  const threeCases = () => settings({
    limitDollars: 17,
    cases: [
      { caseId: 'c1', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 4_000_000, outputLimitTokens: 2_000_000 }] },
      { caseId: 'c2', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 4_000_000, outputLimitTokens: 2_000_000 }] },
      { caseId: 'c3', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 4_000_000, outputLimitTokens: 2_000_000 }] },
    ],
  })
  const resultsUrlFor = (batchId: string) => `https://${HOST}/v1/messages/batches/${batchId}/results`
  const endedFor = (batchId: string) => ({ body: { id: batchId, processing_status: 'ended', results_url: resultsUrlFor(batchId) } })
  const trySend = (dir: string, s: RunSettings, batchId: string) =>
    sendRun({ dir, settings: s, fetch: scripted([{ body: { id: batchId } }]).f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
  async function sendThenCollect(dir: string, s: RunSettings, batchId: string, makeLines: (items: PlanItem[]) => string[]) {
    const sent = await trySend(dir, s, batchId)
    if (!sent.ok || !sent.sent) throw new Error('send failed: ' + JSON.stringify(sent))
    const read = readRun(dir)
    if (!read.ok || read.state === null) throw new Error('run file missing')
    const line = read.state.ledger.find(one => one.kind === 'batch_sent' && one.batchId === batchId)
    if (line === undefined || line.kind !== 'batch_sent') throw new Error('no batch line')
    const items = line.itemIds.map(id => read.state!.items.find(one => one.id === id)!)
    const text = makeLines(items).join('\n')
    const collected = await collectRun({ dir, fetch: scripted([endedFor(batchId), { text }]).f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    if (!collected.ok) throw new Error(collected.error)
    return { collected, items }
  }

  it('row 1: all lines present -> the third case is refused', async () => {
    const dir = folder()
    const s = threeCases()
    const full = (items: PlanItem[]) => items.map(item => goodLine(customIdFor(item.id), item.model, 4_000_000, 2_000_000))
    const one = await sendThenCollect(dir, s, 'b-1', full)
    expect(one.collected.costMicroUsd).toBe(CASE_COST)
    const two = await sendThenCollect(dir, s, 'b-2', full)
    expect(two.collected.costMicroUsd).toBe(CASE_COST)
    const thirdScript = scripted([{ body: { id: 'b-3' } }])
    const third = await sendRun({ dir, settings: s, fetch: thirdScript.f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(third.ok).toBe(false)
    if (third.ok || third.refused !== 'plan') throw new Error('expected a plan refusal')
    expect(third.result.reason).toBe('over_limit')
    expect(thirdScript.calls).toHaveLength(0)
    const state = readRun(dir)
    if (!state.ok || state.state === null) throw new Error('run file missing')
    expect(state.state.ledger.filter(line => line.kind === 'batch_sent')).toHaveLength(2)
  })

  it('row 2 and 5: one line missing in each batch -> booked at its highest cost, the third is refused, collect twice books nothing twice', async () => {
    const dir = folder()
    const s = threeCases()
    const half = (items: PlanItem[]) => items.filter(item => item.side === 'left').map(item => goodLine(customIdFor(item.id), item.model, 4_000_000, 2_000_000))
    const one = await sendThenCollect(dir, s, 'b-1', half)
    expect(one.collected.costMicroUsd).toBe(CASE_COST)
    const missing = one.items.find(item => item.side === 'right')!
    const afterOne = readRun(dir)
    if (!afterOne.ok || afterOne.state === null) throw new Error('run file missing')
    expect(afterOne.state.results[missing.id]!.missing).toBe(true)
    expect(afterOne.state.results[missing.id]!.costMicroUsd).toBe(ITEM_HIGHEST)
    expect(afterOne.state.results[missing.id]!.costBasis).toBe('highest')
    expect(afterOne.state.ledger).toContainEqual({ kind: 'batch_cost', batchId: 'b-1', actualMicroUsd: CASE_COST })

    const againScript = scripted([endedFor('b-1'), { text: '' }])
    const again = await collectRun({ dir, fetch: againScript.f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    if (!again.ok) throw new Error(again.error)
    expect(again.collected).toBe(0)
    expect(againScript.calls).toHaveLength(0)
    const afterAgain = readRun(dir)
    if (!afterAgain.ok || afterAgain.state === null) throw new Error('run file missing')
    expect(afterAgain.state.ledger.filter(line => line.kind === 'batch_cost')).toHaveLength(1)
    expect(afterAgain.state.ledger.filter(line => line.kind === 'batch_cost' && line.actualMicroUsd === CASE_COST)).toHaveLength(1)

    const two = await sendThenCollect(dir, s, 'b-2', half)
    expect(two.collected.costMicroUsd).toBe(CASE_COST)
    const thirdScript = scripted([{ body: { id: 'b-3' } }])
    const third = await sendRun({ dir, settings: s, fetch: thirdScript.f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(third.ok).toBe(false)
    if (third.ok || third.refused !== 'plan') throw new Error('expected a plan refusal')
    expect(third.result.reason).toBe('over_limit')
    expect(thirdScript.calls).toHaveLength(0)
  })

  it('row 3: all lines unreadable -> all items at their highest cost, the third is refused', async () => {
    const dir = folder()
    const s = threeCases()
    const unreadable = (items: PlanItem[]) => items.map((item, index) => index === 0
      ? 'not json at all'
      : JSON.stringify({ custom_id: customIdFor(item.id), result: 'broken' }))
    const one = await sendThenCollect(dir, s, 'b-1', unreadable)
    expect(one.collected.costMicroUsd).toBe(CASE_COST)
    const afterOne = readRun(dir)
    if (!afterOne.ok || afterOne.state === null) throw new Error('run file missing')
    for (const item of one.items) {
      expect(afterOne.state.results[item.id]!.costMicroUsd).toBe(ITEM_HIGHEST)
      expect(afterOne.state.results[item.id]!.costBasis).toBe('highest')
    }
    const two = await sendThenCollect(dir, s, 'b-2', unreadable)
    expect(two.collected.costMicroUsd).toBe(CASE_COST)
    const thirdScript = scripted([{ body: { id: 'b-3' } }])
    const third = await sendRun({ dir, settings: s, fetch: thirdScript.f, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(third.ok).toBe(false)
    if (third.ok || third.refused !== 'plan') throw new Error('expected a plan refusal')
    expect(third.result.reason).toBe('over_limit')
    expect(thirdScript.calls).toHaveLength(0)
  })

  it('row 4: a line that says the request failed and was not charged books 0, as today', async () => {
    const dir = folder()
    const s = threeCases()
    const failed = (items: PlanItem[]) => items.map(item => typeLine(customIdFor(item.id), 'errored'))
    for (const batchId of ['b-1', 'b-2', 'b-3']) {
      const run = await sendThenCollect(dir, s, batchId, failed)
      expect(run.collected.costMicroUsd).toBe(0)
      for (const item of run.items) {
        const state = readRun(dir)
        if (!state.ok || state.state === null) throw new Error('run file missing')
        expect(state.state.results[item.id]!.costMicroUsd).toBe(0)
      }
    }
    const state = readRun(dir)
    if (!state.ok || state.state === null) throw new Error('run file missing')
    expect(state.state.ledger.filter(line => line.kind === 'batch_cost').map(line => line.kind === 'batch_cost' ? line.actualMicroUsd : -1)).toEqual([0, 0, 0])
  })

  const serviceList = (rows: Array<{ id: string; created_at: string; total: number }>) => JSON.stringify({
    data: rows.map(r => ({ id: r.id, created_at: r.created_at, request_counts: { processing: 0, succeeded: r.total, errored: 0, canceled: 0, expired: 0, total: r.total } })),
  })
  async function bookedThenLost(): Promise<{ dir: string; oldId: string }> {
    const dir = folder()
    const s = settings()
    const oldId = 'b-old'
    const first = await trySend(dir, s, oldId)
    if (!first.ok || !first.sent) throw new Error('first send failed')
    const read = readRun(dir)
    if (!read.ok || read.state === null) throw new Error('run file missing')
    const line = read.state.ledger.find(one => one.kind === 'batch_sent' && one.batchId === oldId)
    if (line === undefined || line.kind !== 'batch_sent') throw new Error('no old batch line')
    const byId = new Map(read.state.items.map(one => [one.id, one]))
    const lines = line.itemIds.map(id => goodLine(customIdFor(id), byId.get(id)!.model, 100, 40))
    const collected = await collectRun({ dir, fetch: scripted([endedFor(oldId), { text: lines.join('\n') }]).f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    if (!collected.ok) throw new Error(collected.error)
    const lost: FetchLike = async () => { throw new Error('answer lost') }
    const second = await sendRun({ dir, settings: s, fetch: lost, now: NOW, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, bodies })
    expect(second.ok).toBe(false)
    return { dir, oldId }
  }

  it('row 6: lost POST, one old booked batch and the new one listed with the same number of requests -> the new one is linked', async () => {
    const { dir, oldId } = await bookedThenLost()
    const listed = scripted([{ text: serviceList([
      { id: oldId, created_at: '2027-01-02T10:00:10.000Z', total: 2 },
      { id: 'b-new', created_at: '2027-01-02T10:00:20.000Z', total: 2 },
    ]) }])
    const out = await recoverRun({ dir, fetch: listed.f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    expect(out.ok).toBe(true)
    if (!out.ok) throw new Error(out.error)
    expect(out.linked).toBe('b-new')
    expect(out.lines.join('\n')).not.toContain(oldId)
    const state = readRun(dir)
    if (!state.ok || state.state === null) throw new Error('run file missing')
    expect(state.state.pendingSend).toBeNull()
    expect(state.state.ledger).toContainEqual(expect.objectContaining({ kind: 'batch_sent', batchId: 'b-new' }))
    expect(state.state.ledger.filter(line => line.kind === 'batch_sent').map(line => line.batchId)).toEqual([oldId, 'b-new'])
  })

  it('row 7: lost POST, only the booked batch is listed -> nothing is linked and the message asks for the id', async () => {
    const { dir, oldId } = await bookedThenLost()
    const listed = scripted([{ text: serviceList([{ id: oldId, created_at: '2027-01-02T10:00:10.000Z', total: 2 }]) }])
    const out = await recoverRun({ dir, fetch: listed.f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH })
    expect(out.ok).toBe(false)
    if (out.ok) throw new Error('expected a refusal')
    expect(out.needId).toBe(true)
    expect(out.error).toContain('--batch-id')
    expect(out.lines.join('\n')).not.toContain(oldId)
    const state = readRun(dir)
    if (!state.ok || state.state === null) throw new Error('run file missing')
    expect(state.state.pendingSend).not.toBeNull()
    expect(state.state.ledger.filter(line => line.kind === 'batch_sent').map(line => line.batchId)).toEqual([oldId])
  })

  it('row 8: a typed id of a booked batch -> refused with its own message, the run file is unchanged', async () => {
    const { dir, oldId } = await bookedThenLost()
    const before = readFileSync(join(dir, RUN_FILE), 'utf8')
    const listed = scripted([{ text: serviceList([
      { id: oldId, created_at: '2027-01-02T10:00:10.000Z', total: 2 },
      { id: 'b-new', created_at: '2027-01-02T10:00:20.000Z', total: 2 },
    ]) }])
    const out = await recoverRun({ dir, fetch: listed.f, keyFile: keyFile(folder()), liveKeyHash: OTHER_HASH, batchId: oldId })
    expect(out.ok).toBe(false)
    if (out.ok) throw new Error('expected a refusal')
    expect(out.error).toContain(oldId)
    expect(out.error).toContain('already booked')
    expect(out.error).not.toContain('no batch')
    expect(readFileSync(join(dir, RUN_FILE), 'utf8')).toBe(before)
    const state = readRun(dir)
    if (!state.ok || state.state === null) throw new Error('run file missing')
    expect(state.state.pendingSend).not.toBeNull()
    expect(state.state.ledger.filter(line => line.kind === 'batch_sent').map(line => line.batchId)).toEqual([oldId])
  })
})
