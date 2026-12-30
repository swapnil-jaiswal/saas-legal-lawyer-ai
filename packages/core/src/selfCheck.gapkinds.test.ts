// The one core list of citations whose support check did not pass: every mix of two kinds, each named with its count.
import { describe, expect, it } from 'vitest'
import { citationGapKinds } from './selfCheck'
import type { CitationCheck, SupportGapKind } from './citations'

const ORDER: readonly SupportGapKind[] = ['does_not_support', 'unclear', 'not_checked']

const check = (key: string, kind: SupportGapKind | 'supports'): CitationCheck => ({
  occurrence: { key, paragraphId: key.split(':')[0] ?? 'p1', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 },
  proposition: 'A point.',
  identity: 'found', quotation: 'exact', laterTreatment: 'not_checked',
  support: kind === 'supports' ? 'supported' : kind === 'does_not_support' ? 'unsupported' : 'not_checked',
  supportOutcome: kind === 'supports' ? 'supports' : kind === 'not_checked' ? 'not_run' : kind,
  differingFields: [], firstDifferenceAt: null, supportReason: null, passageStatus: 'available',
})

const keyOf = (kind: SupportGapKind, n = 0): string => `p-${kind}-${n}:plain:0`

const PAIRS: [SupportGapKind, SupportGapKind][] = [
  ['does_not_support', 'unclear'],
  ['does_not_support', 'not_checked'],
  ['unclear', 'not_checked'],
]

describe('citationGapKinds', () => {
  it.each(PAIRS)('names each of %s and %s with its own count', (first, second) => {
    const checks = [check(keyOf(first, 0), first), check(keyOf(second, 0), second), check(keyOf(second, 1), second)]
    const gaps = citationGapKinds(checks, () => true)
    const counts: Partial<Record<SupportGapKind, number>> = { [first]: 1, [second]: 2 }
    const expected = ORDER.filter((kind) => counts[kind] !== undefined)
      .map((kind) => ({ kind, count: counts[kind] }))
    expect(gaps.map((gap) => ({ kind: gap.kind, count: gap.count }))).toEqual(expected)
    for (const gap of gaps) expect(gap.keys).toHaveLength(gap.count)
  })

  it('is empty when every citation either passed the check or stands on no one’s word', () => {
    const checks = [check('p1:plain:0', 'supports'), check('p2:plain:0', 'does_not_support')]
    expect(citationGapKinds(checks, (one) => one.occurrence.key === 'p1:plain:0')).toEqual([])
  })

  it('includes a plain citation confirmed by hand through the covered rule as not checked', () => {
    const manual = check('g-1:plain:0', 'not_checked')
    expect(citationGapKinds([manual], (one) => one.occurrence.key === 'g-1:plain:0'))
      .toEqual([{ kind: 'not_checked', count: 1, keys: ['g-1:plain:0'] }])
  })
})
