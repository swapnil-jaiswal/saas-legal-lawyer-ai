// K3b part 2b: the command line of the comparison. `plan` needs no key, sends nothing and prints a run.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { FetchLike } from './batch'
import { main } from './cli'

const SETTINGS = {
  host: 'provider.example.test',
  limitDollars: 3,
  sides: {
    left: { model: 'm-alpha', level: 'low', promptVersion: 'p1' },
    right: { model: 'm-beta', level: 'low', promptVersion: 'p1' },
  },
  prices: {
    'm-alpha': { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 },
    'm-beta': { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 },
  },
  batchFactor: { num: 1, den: 2 },
  cases: [{ caseId: 'c1', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 1000, outputLimitTokens: 500 }] }],
  language: 'en',
}

describe('the command line', () => {
  it('plan needs no key and sends nothing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-cli-'))
    const settingsPath = join(dir, 'settings.json')
    writeFileSync(settingsPath, JSON.stringify(SETTINGS))
    const out = join(dir, 'answers')
    const lines: string[] = []
    let fetched = 0
    const fetch: FetchLike = async () => { fetched++; throw new Error('must not be called') }
    const code = await main(['plan', '--settings', settingsPath, '--out', out], {
      print: line => lines.push(line),
      now: () => '2027-01-02T10:00:00.000Z',
      fetch,
      repoRoot: join(dir, 'repo'),
    })
    expect(code).toBe(0)
    expect(fetched).toBe(0)
    const text = lines.join('\n')
    expect(text).toContain('plan: 2 items')
    expect(text).toContain('m-alpha')
    expect(text).not.toMatch(/key/i)
  })

  it('a refused plan prints both sums and sends nothing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-cli-'))
    const settingsPath = join(dir, 'settings.json')
    writeFileSync(settingsPath, JSON.stringify({ ...SETTINGS, limitDollars: 1, cases: [{ caseId: 'c1', caseVersion: 'v1', sections: [{ section: 's1', inputTokens: 1_000_000, outputLimitTokens: 1_000_000 }] }] }))
    const lines: string[] = []
    let fetched = 0
    const code = await main(['plan', '--settings', settingsPath, '--out', join(dir, 'answers')], {
      print: line => lines.push(line),
      now: () => '2027-01-02T10:00:00.000Z',
      fetch: async () => { fetched++; throw new Error('must not be called') },
      repoRoot: join(dir, 'repo'),
    })
    expect(code).toBe(1)
    expect(fetched).toBe(0)
    const text = lines.join('\n')
    expect(text).toContain('over_limit')
    expect(text).toContain('1000000')
    expect(text).toContain('3000000')
  })
})
