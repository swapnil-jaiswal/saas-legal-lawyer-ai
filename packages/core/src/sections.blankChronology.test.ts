// A blank chronology row holds nothing: a row with no date chosen, no date written and no event is neither sent by
// the request builder nor counted as a row waiting for confirmation.
import { describe, expect, it } from 'vitest'
import { toPromptMatter } from './sections'
import type { ChronologyEntry, MatterBodyV1 } from './matter'

const entry = (over: Partial<ChronologyEntry>): ChronologyEntry => ({ id: 'c1', date: null, dateText: '', event: '',
  factIds: [], annexureId: null, quote: null, status: 'confirmed', ...over })

const matterOf = (chronology: ChronologyEntry[]): MatterBodyV1 => ({ facts: [], parties: [], chronology,
  annexures: [], interview: [], impugnedOrder: null, reliefSought: '', stay: { sought: false, interimRelief: '' },
  questions: [] } as unknown as MatterBodyV1)

describe('a blank chronology row in a request', () => {
  it('is not sent, while a row holding a date or an event is', () => {
    const matter = matterOf([entry({ id: 'c1' }), entry({ id: 'c2', event: 'A made-up event' }),
      entry({ id: 'c3', date: '2025-04-10' })])
    expect(toPromptMatter(matter).chronology.map((c) => c.id)).toEqual(['c2', 'c3'])
  })
})
