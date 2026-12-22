// A tab open on an older build reads and saves a new paper without carriedFrom, a field it does not know. A carried row
// must still wait for the advocate then: it never prints as confirmed.
import { expect, it } from 'vitest'
import { emptyMatter, readMatterBody } from './matterOps'
import { carryFacts } from './newPaperFacts'
import { chronologyPrints } from './printedTexts'
import type { ChronologyEntry } from './matter'

const row = (id: string, quote: string | null): ChronologyEntry => ({ id, date: '2030-05-01', dateText: '01.05.2030', event: 'The shop was sealed.',
  factIds: [], annexureId: null, quote, status: 'confirmed' })
const carried = () => carryFacts({ source: { ...emptyMatter(), chronology: [row('typed', null), row('read', 'sealed')] },
  picks: { facts: false, chronology: true } } as Parameters<typeof carryFacts>[0]).chronology
const savedByOldTab = (rows: ChronologyEntry[]) => rows.map(({ carriedFrom: _dropped, ...rest }) => rest)

it('a carried row waits for confirmation in this build and after a save by an older tab', () => {
  expect(carried().map(chronologyPrints)).toEqual([false, false])
  expect(savedByOldTab(carried()).map(chronologyPrints)).toEqual([false, false])
})
it('prints once the advocate confirms it, whichever tab saved before', () => {
  expect(savedByOldTab(carried()).map((one) => chronologyPrints({ ...one, status: 'confirmed' }))).toEqual([true, true])
})
