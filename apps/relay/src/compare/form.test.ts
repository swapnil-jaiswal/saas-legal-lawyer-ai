// K3e: the `form` command, a dry run of every request of a full comparison. Invented data only; nothing is sent.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { K2_CASES } from '@arzi/core/modelCompare/cases'
import { K5_QUESTIONS } from '@arzi/core/modelCompare/judge'
import type { FetchLike } from './batch'
import { main, type CliIo } from './cli'
import { checkForm, formProblems, MIN_ANSWER_TOKENS } from './form'
import { planSectionNames } from './stages'
import type { RunSettings } from './runFile'
import type { PromptRecord } from '../signatures'

const NOW = '2027-01-02T10:00:00.000Z'
const PROMPT_TEXT = 'SECRET-PROMPT-TEXT-'
const PROMPT_NAMES = ['system.common', 'system.language.hi', 'extract', 'revise', 'revise.changes', 'section.facts',
  'section.grounds', 'section.prayer', 'doc.first_appeal.facts', 'doc.first_appeal.grounds_of_appeal',
  'doc.first_appeal.prayer', 'doc.replication.reply']

function prompts(maxOutputTokens: number): Record<string, PromptRecord> {
  const out: Record<string, PromptRecord> = {}
  for (const name of PROMPT_NAMES) {
    out[name] = { version: 'pv-' + name, text: PROMPT_TEXT + name, tier: 'drafting', maxOutputTokens, toolDescription: 'TD' }
  }
  return out
}

function settingsFor(outputMode: 'json_schema' | 'forced_tool', outputLimitTokens = 4000): RunSettings {
  return {
    host: 'provider.example.test', limitDollars: 17,
    sides: { left: { model: 'm-alpha', level: 'low', promptVersion: 'p1' }, right: { model: 'm-beta', level: 'low', promptVersion: 'p1' } },
    prices: { 'm-alpha': { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 },
      'm-beta': { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 } },
    batchFactor: { num: 1, den: 2 },
    cases: K2_CASES.map((kase) => ({ caseId: kase.id, caseVersion: 'cv-1', repeats: 2,
      sections: planSectionNames(kase).map((section) => ({ section, inputTokens: 100_000, outputLimitTokens: 5_000 })) })),
    language: 'en',
    judge: { model: 'm-judge', level: 'low', inputTokens: 200_000, outputLimitTokens },
    outputMode,
  }
}

function strictSchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: { text: { type: 'string' } },
    required: ['text'],
    additionalProperties: false,
  }
}

function goodBody(): Record<string, unknown> {
  return {
    model: 'm-alpha',
    max_tokens: MIN_ANSWER_TOKENS,
    system: 'S',
    messages: [{ role: 'user', content: 'U' }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: strictSchema() } },
  }
}

function clone(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>
}

describe('form: one planted body per row of the table', () => {
  it('a clean body has no problem', () => {
    expect(formProblems(goodBody(), 'draft')).toEqual([])
    expect(formProblems(goodBody(), 'judge')).toEqual([])
  })

  it('forced tool, sampling, thinking, level, prefilled answer, stream', () => {
    const forced = clone(goodBody())
    forced.tool_choice = { type: 'tool', name: 'arzi_section' }
    expect(formProblems(forced, 'draft')).toEqual(['forced tool: newer models refuse it'])
    const any = clone(goodBody())
    any.tool_choice = { type: 'any' }
    expect(formProblems(any, 'draft')).toEqual(['forced tool: newer models refuse it'])

    for (const key of ['temperature', 'top_p', 'top_k']) {
      const b = clone(goodBody())
      b[key] = 1
      expect(formProblems(b, 'draft')).toEqual(['sampling setting: refused'])
    }

    const thinkOff = clone(goodBody())
    thinkOff.thinking = { type: 'disabled' }
    expect(formProblems(thinkOff, 'draft')).toEqual(['thinking setting: refused'])
    const thinkBudget = clone(goodBody())
    thinkBudget.thinking = { type: 'enabled', budget_tokens: 1024 }
    expect(formProblems(thinkBudget, 'draft')).toEqual(['thinking setting: refused'])

    const noLevel = clone(goodBody())
    ;(noLevel.output_config as Record<string, unknown>).effort = 'max'
    expect(formProblems(noLevel, 'draft')).toEqual(['no level'])
    const gone = clone(goodBody())
    delete (gone.output_config as Record<string, unknown>).effort
    expect(formProblems(gone, 'draft')).toEqual(['no level'])
    const noConfig = clone(goodBody())
    delete noConfig.output_config
    expect(formProblems(noConfig, 'judge')).toEqual(['no level'])

    const prefilled = clone(goodBody())
    prefilled.messages = [{ role: 'user', content: 'U' }, { role: 'assistant', content: 'A' }]
    expect(formProblems(prefilled, 'draft')).toEqual(['prefilled answer: refused'])

    const stream = clone(goodBody())
    stream.stream = true
    expect(formProblems(stream, 'draft')).toEqual(['stream in a batch'])
  })

  it('schema words and open objects', () => {
    const word = clone(goodBody())
    const wf = ((word.output_config as Record<string, unknown>).format as Record<string, unknown>)
    const ws = wf.schema as Record<string, unknown>
    ;(ws.properties as Record<string, Record<string, unknown>>).text!.minLength = 2
    expect(formProblems(word, 'draft')).toEqual(['schema word minLength'])

    const oneOf = clone(goodBody())
    const of = ((oneOf.output_config as Record<string, unknown>).format as Record<string, unknown>)
    const os = of.schema as Record<string, unknown>
    ;(os.properties as Record<string, unknown>).text = { oneOf: [{ type: 'string' }] }
    expect(formProblems(oneOf, 'draft')).toEqual(['schema word oneOf'])

    const noAdditional = clone(goodBody())
    const naf = ((noAdditional.output_config as Record<string, unknown>).format as Record<string, unknown>)
    delete (naf.schema as Record<string, unknown>).additionalProperties
    expect(formProblems(noAdditional, 'draft')).toEqual(['open object in the schema'])

    const notRequired = clone(goodBody())
    const nrf = ((notRequired.output_config as Record<string, unknown>).format as Record<string, unknown>)
    ;(nrf.schema as Record<string, unknown>).required = []
    expect(formProblems(notRequired, 'draft')).toEqual(['open object in the schema'])

    const nested = clone(goodBody())
    const nf = ((nested.output_config as Record<string, unknown>).format as Record<string, unknown>)
    ;(nf.schema as Record<string, unknown>).properties = { list: { type: 'array', items: { type: 'object', properties: { a: { type: 'string' } } } } }
    ;(nf.schema as Record<string, unknown>).required = ['list']
    expect(formProblems(nested, 'draft')).toEqual(['open object in the schema'])
  })

  it('answer limit too small', () => {
    for (const bad of [undefined, 1999, 2000.5, '4000']) {
      const b = clone(goodBody())
      b.max_tokens = bad
      expect(formProblems(b, 'draft')).toEqual(['answer limit too small'])
      expect(formProblems(b, 'judge')).toEqual(['answer limit too small'])
    }
  })
})

describe('form: the full set', () => {
  it('json_schema for both sides and the judge: 0 problems, counts per kind', () => {
    const outcome = checkForm({ settings: settingsFor('json_schema'), prompts: prompts(4000), day: NOW.slice(0, 10) })
    expect(outcome.problems).toBe(0)
    expect(outcome.lines).toEqual([`form: ${outcome.requests} requests, 0 problems`])
    const draftPerSide = K2_CASES.reduce((n, kase) => n + planSectionNames(kase).length * 2, 0)
    const judge = 24 + K2_CASES.length * K5_QUESTIONS.length * 2
    expect(outcome.counts['old side']).toBe(draftPerSide)
    expect(outcome.counts['new side']).toBe(draftPerSide)
    expect(outcome.counts.judge).toBe(judge)
    expect(outcome.requests).toBe(draftPerSide * 2 + judge)
    expect(outcome.byKind.facts).toBeGreaterThan(0)
    expect(outcome.byKind.change).toBeGreaterThan(0)
    expect(outcome.byKind.sectionStage1).toBeGreaterThan(0)
    expect(outcome.byKind.sectionStage2).toBeGreaterThan(0)
  })

  it('forced_tool: every draft request is named, judge clean', () => {
    const outcome = checkForm({ settings: settingsFor('forced_tool'), prompts: prompts(4000), day: NOW.slice(0, 10) })
    expect(outcome.problems).toBeGreaterThan(0)
    const draft = outcome.counts['old side']! + outcome.counts['new side']!
    const lines = outcome.lines.join('\n')
    expect(lines).toContain(`forced tool: newer models refuse it | old side | ${outcome.counts['old side']}`)
    expect(lines).toContain(`forced tool: newer models refuse it | new side | ${outcome.counts['new side']}`)
    expect(outcome.problemCounts['forced tool: newer models refuse it']).toBe(draft)
    expect(lines).not.toContain('judge')
    expect(outcome.lines[outcome.lines.length - 1]).toBe(`form: ${outcome.requests} requests, ${outcome.problems} problems`)
  })

  it('the command exits 0 on a clean form and 1 with a planted small limit, and prints no model name or text', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-form-'))
    const settingsPath = join(dir, 'settings.json')
    writeFileSync(settingsPath, JSON.stringify(settingsFor('json_schema')))
    const promptsDir = join(dir, 'prompts')
    const { mkdirSync } = await import('node:fs')
    mkdirSync(promptsDir)
    for (const [name, record] of Object.entries(prompts(4000))) writeFileSync(join(promptsDir, name + '.json'), JSON.stringify(record))
    const outDir = join(dir, 'answers')
    const lines: string[] = []
    const io: CliIo = { print: (line) => lines.push(line), now: () => NOW, fetch: (async () => { throw new Error('must not send') }) as FetchLike,
      pid: 5002, isAlive: () => false, repoRoot: join(dir, 'repo') }
    const base = ['--settings', settingsPath, '--prompts', promptsDir, '--out', outDir]
    expect(await main(['form', ...base], io)).toBe(0)
    expect(lines[lines.length - 1]).toMatch(/^form: \d+ requests, 0 problems$/)
    expect(lines.join('\n')).not.toContain('m-alpha')
    expect(lines.join('\n')).not.toContain(PROMPT_TEXT)

    lines.length = 0
    writeFileSync(settingsPath, JSON.stringify(settingsFor('json_schema', 1500)))
    for (const [name, record] of Object.entries(prompts(1500))) writeFileSync(join(promptsDir, name + '.json'), JSON.stringify(record))
    expect(await main(['form', ...base], io)).toBe(1)
    expect(lines.join('\n')).toContain('answer limit too small | old side |')
    expect(lines.join('\n')).toContain('answer limit too small | judge |')
    expect(lines.join('\n')).not.toContain('m-judge')
  })
})
