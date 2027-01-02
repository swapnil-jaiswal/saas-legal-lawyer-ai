import { describe, expect, it } from 'vitest'
import { itemId, planRun, reusable, spentSoFar } from './plan'
import type { CaseSpec, ItemKey, LedgerLine, PlanInput, PlanResult, PriceSpec } from './plan'

// Invented data only.
const NOW = '2027-01-02T10:00:00.000Z'
const FACTOR = { num: 1, den: 2 }
const PRICE_A: PriceSpec = { inputMicroUsdPerMillion: 3_700_000, outputMicroUsdPerMillion: 9_100_000 }
const PRICE_B: PriceSpec = { inputMicroUsdPerMillion: 1_900_000, outputMicroUsdPerMillion: 7_300_000 }
const PRICES: Record<string, PriceSpec> = { 'model-a-1': PRICE_A, 'model-b-2': PRICE_B }
const SIDES = {
  left: { model: 'model-a-1', level: 'level-1', promptVersion: 'prompt-v1' },
  right: { model: 'model-b-2', level: 'level-2', promptVersion: 'prompt-v1' },
}
const CASE_ONE: CaseSpec = {
  caseId: 'case-1',
  caseVersion: 'case-v1',
  repeats: 1,
  sections: [
    { section: 'section-1', inputTokens: 1000, outputLimitTokens: 1000 },
    { section: 'section-2', inputTokens: 2000, outputLimitTokens: 500 },
  ],
}
const CASE_TWO: CaseSpec = {
  caseId: 'case-2',
  caseVersion: 'case-v1',
  repeats: 1,
  sections: [{ section: 'section-1', inputTokens: 4000, outputLimitTokens: 1000 }],
}
// Highest cost with the batch factor 1/2: case-1 left 6400 + 5975, right 4600 + 3725 = 20_700; case-2 = 11_950 + 7450 = 19_400.
const CASE_ONE_WORST = 20_700
const CASE_TWO_WORST = 19_400

const base = (extra: Partial<PlanInput> = {}): PlanInput => ({
  now: NOW,
  limitDollars: 5,
  sides: SIDES,
  prices: PRICES,
  batchFactor: FACTOR,
  cases: [CASE_ONE, CASE_TWO],
  ledgerLines: [],
  ...extra,
})

const mustPlan = (result: PlanResult) => {
  if (!result.ok) throw new Error(`expected a plan, refused: ${result.reason}`)
  return result
}

describe('K3a money stop and plan', () => {
  it('refuses to start without a spending limit between 0 and 17 whole dollars', () => {
    for (const limitDollars of [undefined, null]) {
      const missing = planRun(base({ limitDollars }))
      expect(missing.ok).toBe(false)
      expect(missing).toMatchObject({ reason: 'limit_missing', sums: { limitMicroUsd: 0 } })
    }
    for (const limitDollars of [0, -3, 18, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const refused = planRun(base({ limitDollars }))
      expect(refused.ok).toBe(false)
      expect(refused).toMatchObject({ reason: 'limit_out_of_range' })
    }
    for (const limitDollars of [1, 17]) expect(planRun(base({ limitDollars })).ok).toBe(true)
  })

  it('stops before sending when the estimate plus what is already spent is above the limit, and says both sums', () => {
    const spentLine: LedgerLine[] = [
      { kind: 'batch_sent', batchId: 'batch-0', itemIds: ['prior-item'], worstCaseMicroUsd: 1_990_000 },
      { kind: 'batch_cost', batchId: 'batch-0', actualMicroUsd: 1_980_000 },
    ]
    const refused = planRun(base({ limitDollars: 2, ledgerLines: spentLine }))
    expect(refused.ok).toBe(false)
    if (refused.ok) return
    expect(refused.reason).toBe('over_limit')
    expect(refused.sums).toEqual({
      limitMicroUsd: 2_000_000,
      spentMicroUsd: 1_980_000,
      estimateMicroUsd: CASE_ONE_WORST,
      totalMicroUsd: 1_980_000 + CASE_ONE_WORST,
    })
    // Exactly at the limit is still allowed.
    const atLimit: LedgerLine[] = [
      { kind: 'batch_sent', batchId: 'batch-0', itemIds: ['prior-item'], worstCaseMicroUsd: 2_000_000 },
      { kind: 'batch_cost', batchId: 'batch-0', actualMicroUsd: 2_000_000 - CASE_ONE_WORST },
    ]
    const allowed = mustPlan(planRun(base({ limitDollars: 2, ledgerLines: atLimit })))
    expect(allowed.worstCaseMicroUsd).toBe(CASE_ONE_WORST)
  })

  it('counts a sent batch with no known cost at its highest possible cost until the real cost is known', () => {
    const firstId = mustPlan(planRun(base())).items.map(i => i.id)
    const known: LedgerLine[] = [
      { kind: 'batch_sent', batchId: 'batch-0', itemIds: ['prior-item'], worstCaseMicroUsd: 5_000 },
      { kind: 'batch_cost', batchId: 'batch-0', actualMicroUsd: 4_321 },
    ]
    const sent: LedgerLine = { kind: 'batch_sent', batchId: 'batch-1', itemIds: firstId, worstCaseMicroUsd: CASE_ONE_WORST }
    expect(spentSoFar([...known, sent])).toBe(4_321 + CASE_ONE_WORST)
    // While the cost is unknown the plan counts the whole highest cost and plans nothing more.
    const pending = planRun(base({ limitDollars: 1, ledgerLines: [...known, sent] }))
    expect(pending).toEqual({
      ok: false,
      reason: 'batch_outstanding',
      sums: { limitMicroUsd: 1_000_000, spentMicroUsd: 4_321 + CASE_ONE_WORST, estimateMicroUsd: 0, totalMicroUsd: 4_321 + CASE_ONE_WORST },
    })
    // Once the real cost is known it replaces the highest possible cost.
    const real: LedgerLine = { kind: 'batch_cost', batchId: 'batch-1', actualMicroUsd: 6_789 }
    expect(spentSoFar([...known, sent, real])).toBe(4_321 + 6_789)
    // A real cost above the highest possible cost is still the cost that counts.
    const higher: LedgerLine = { kind: 'batch_cost', batchId: 'batch-1', actualMicroUsd: 9_999 }
    expect(spentSoFar([...known, sent, higher])).toBe(4_321 + 9_999)
  })

  it('sends nothing twice after a crash: every item has a fixed id', () => {
    const first = mustPlan(planRun(base()))
    const ids = first.items.map(i => i.id)
    expect(ids).toHaveLength(4)
    expect(new Set(ids).size).toBe(4)
    expect(ids).toEqual(first.items.map(i => itemId({
      caseId: i.caseId, section: i.section, model: i.model, level: i.level, promptVersion: i.promptVersion,
      caseVersion: i.caseVersion, side: i.side, repeat: i.repeat,
    })))
    // The same input gives the same ids, whatever order the key parts are written in.
    expect(mustPlan(planRun(base())).items.map(i => i.id)).toEqual(ids)
    const key: ItemKey = {
      caseId: 'case-1', section: 'section-1', model: 'model-a-1', level: 'level-1', promptVersion: 'prompt-v1',
      caseVersion: 'case-v1', side: 'left', repeat: 1,
    }
    const fixed = itemId(key)
    expect(fixed).toBe(itemId({
      repeat: key.repeat, side: key.side, caseVersion: key.caseVersion, promptVersion: key.promptVersion,
      level: key.level, model: key.model, section: key.section, caseId: key.caseId,
    }))
    const changes: Partial<ItemKey>[] = [
      { caseId: 'case-2' }, { section: 'section-2' }, { model: 'model-b-2' }, { level: 'level-2' },
      { promptVersion: 'prompt-v2' }, { caseVersion: 'case-v2' }, { side: 'right' }, { repeat: 2 },
    ]
    for (const change of changes) expect(itemId({ ...key, ...change })).not.toBe(fixed)
    // Started again after a crash: the batch already in the ledger is not planned a second time.
    const after = mustPlan(planRun(base({
      ledgerLines: [
        { kind: 'batch_sent', batchId: 'batch-1', itemIds: ids, worstCaseMicroUsd: CASE_ONE_WORST },
        { kind: 'batch_cost', batchId: 'batch-1', actualMicroUsd: 10_000 },
      ],
    })))
    expect(after.items.map(i => i.caseId)).toEqual(['case-2', 'case-2'])
    expect(after.items.map(i => i.id).filter(id => ids.includes(id))).toEqual([])
    // A crash after part of the case was sent plans only what is still missing of that case.
    const partial = mustPlan(planRun(base({
      ledgerLines: [
        { kind: 'batch_sent', batchId: 'batch-1', itemIds: ids.slice(0, 1), worstCaseMicroUsd: 6_400 },
        { kind: 'batch_cost', batchId: 'batch-1', actualMicroUsd: 6_400 },
      ],
    })))
    expect(partial.items.map(i => i.id)).toEqual(ids.slice(1))
    // Everything already sent: nothing to plan.
    const caseTwoIds = mustPlan(planRun(base({ cases: [CASE_TWO], ledgerLines: [
      { kind: 'batch_sent', batchId: 'batch-1', itemIds: ids, worstCaseMicroUsd: CASE_ONE_WORST },
      { kind: 'batch_cost', batchId: 'batch-1', actualMicroUsd: 10_000 },
    ] }))).items.map(i => i.id)
    const done = mustPlan(planRun(base({ ledgerLines: [
      { kind: 'batch_sent', batchId: 'batch-1', itemIds: ids, worstCaseMicroUsd: CASE_ONE_WORST },
      { kind: 'batch_cost', batchId: 'batch-1', actualMicroUsd: 10_000 },
      { kind: 'batch_sent', batchId: 'batch-2', itemIds: caseTwoIds, worstCaseMicroUsd: CASE_TWO_WORST },
      { kind: 'batch_cost', batchId: 'batch-2', actualMicroUsd: 9_000 },
    ] })))
    expect(done.items).toEqual([])
    expect(done.worstCaseMicroUsd).toBe(0)
  })

  it('plans one case only on the first run, then stops with the measured cost; the rest needs a second command', () => {
    const first = mustPlan(planRun(base()))
    expect(first.plannedAt).toBe(NOW)
    expect(first.items).toHaveLength(4) // two sections, two sides, one repeat
    expect(first.items.every(i => i.caseId === 'case-1')).toBe(true)
    expect(first.items.map(i => i.highestMicroUsd)).toEqual([6_400, 4_600, 5_975, 3_725])
    expect(first.worstCaseMicroUsd).toBe(CASE_ONE_WORST)
    const sent: LedgerLine = { kind: 'batch_sent', batchId: 'batch-1', itemIds: first.items.map(i => i.id), worstCaseMicroUsd: first.worstCaseMicroUsd }
    // Sent, cost not yet measured: the run stops here; the next case needs a second command.
    expect(planRun(base({ ledgerLines: [sent] }))).toMatchObject({ ok: false, reason: 'batch_outstanding' })
    // Measured cost recorded: the second command plans the next case only, never the first again.
    const measured: LedgerLine = { kind: 'batch_cost', batchId: 'batch-1', actualMicroUsd: 11_111 }
    const second = mustPlan(planRun(base({ ledgerLines: [sent, measured] })))
    expect(second.items.map(i => i.caseId)).toEqual(['case-2', 'case-2'])
    expect(second.worstCaseMicroUsd).toBe(CASE_TWO_WORST)
    expect(spentSoFar([sent, measured])).toBe(11_111)
  })

  it('does not reuse a stored old side with another model, level, prompt version or case version', () => {
    const stored = { model: 'model-a-1', level: 'level-1', promptVersion: 'prompt-v1', caseVersion: 'case-v1' }
    expect(reusable(stored, { ...stored })).toBe(true)
    expect(reusable(stored, { ...stored, model: 'model-b-2' })).toBe(false)
    expect(reusable(stored, { ...stored, level: 'level-2' })).toBe(false)
    expect(reusable(stored, { ...stored, promptVersion: 'prompt-v2' })).toBe(false)
    expect(reusable(stored, { ...stored, caseVersion: 'case-v2' })).toBe(false)
    expect(reusable(null, stored)).toBe(false)
    expect(reusable(undefined, stored)).toBe(false)
    expect(reusable(stored, null)).toBe(false)
    expect(reusable({ ...stored, level: '' }, stored)).toBe(false)
  })

  it('refuses when a level is not given: both sides name their level', () => {
    const noLeftLevel: PlanInput = base({ sides: { left: { model: 'model-a-1', promptVersion: 'prompt-v1' }, right: SIDES.right } })
    expect(planRun(noLeftLevel)).toMatchObject({ ok: false, reason: 'level_missing' })
    const noRightLevel: PlanInput = base({ sides: { left: SIDES.left, right: { model: 'model-b-2', level: '', promptVersion: 'prompt-v1' } } })
    expect(planRun(noRightLevel)).toMatchObject({ ok: false, reason: 'level_missing' })
    expect(planRun(base({ sides: { left: SIDES.left } }))).toMatchObject({ ok: false, reason: 'level_missing' })
    expect(planRun(base({ sides: null }))).toMatchObject({ ok: false, reason: 'level_missing' })
  })

  it('refuses when a price is missing', () => {
    expect(planRun(base({ prices: null }))).toMatchObject({ ok: false, reason: 'price_missing' })
    expect(planRun(base({ prices: { 'model-a-1': PRICE_A } }))).toMatchObject({ ok: false, reason: 'price_missing' })
    expect(planRun(base({ prices: { ...PRICES, 'model-b-2': { inputMicroUsdPerMillion: 1_900_000 } } })))
      .toMatchObject({ ok: false, reason: 'price_missing' })
    expect(planRun(base({ prices: { ...PRICES, 'model-a-1': { outputMicroUsdPerMillion: 9_100_000 } } })))
      .toMatchObject({ ok: false, reason: 'price_missing' })
    expect(planRun(base({ prices: { ...PRICES, 'model-b-2': { inputMicroUsdPerMillion: -1, outputMicroUsdPerMillion: 7_300_000 } } })))
      .toMatchObject({ ok: false, reason: 'price_missing' })
  })

  it('rounds an item highest cost up to a whole micro-dollar with the batch factor given', () => {
    const odd: CaseSpec = { caseId: 'case-3', caseVersion: 'case-v1', sections: [{ section: 'section-1', inputTokens: 333, outputLimitTokens: 0 }] }
    // left: 333 * 3_700_000 / 1e6 = 1232.1, at factor 1/2 = 616.05 -> 617. right: 632.7 / 2 = 316.35 -> 317.
    const plan = mustPlan(planRun(base({ cases: [odd] })))
    expect(plan.items.map(i => i.highestMicroUsd)).toEqual([617, 317])
    expect(plan.worstCaseMicroUsd).toBe(934)
    expect(Number.isInteger(plan.worstCaseMicroUsd)).toBe(true)
    // The factor is an input: a factor of 1/1 costs twice as much as the half-price factor for the same item.
    const full = mustPlan(planRun(base({ cases: [CASE_ONE], batchFactor: { num: 1, den: 1 } })))
    expect(full.worstCaseMicroUsd).toBe(CASE_ONE_WORST * 2)
  })
})
