// Two digits after "to" and "of the" are a count of people, not a year; a range in four-digit years still holds.
import { expect, it } from 'vitest'
import { enforceGrounding } from './grounding'

const run = (paragraph: string, fact: string) => enforceGrounding({ sectionId: 's', paragraphs: [{ id: 'p1', factIds: ['f1'],
  text: paragraph }], questions: [] } as never,
{ facts: new Map([['f1', fact]]), knownTokens: new Set<string>(),
  existingIds: new Set(['p1']), now: '2030-01-01T00:00:00Z', newId: () => 'x', requiresFacts: true,
  section: { id: 's', requiresFacts: true } } as never)

it('"to 22 of the workmen" is a count, not the year 2022', () => {
  const out = run('The notice was served on 5 May 2020 to 22 of the workmen.', 'The notice was served on 5 May 2020.')
  expect(out.paragraphs).toHaveLength(1)
})

it('"to 22 of them" is a count too, not a range that the fact must state', () => {
  const out = run('The notice was served on 5 May 2020 to 22 of them.', 'The notice was served on 5 May 2020.')
  expect(out.paragraphs).toHaveLength(1)
})

it('"5 May 2020 to 22 May 2020" is still a date range the fact must hold', () => {
  const out = run('The notice was served on 5 May 2020 to 22 May 2020.', 'The notice was served on 5 May 2020 to 22 May 2020.')
  expect(out.paragraphs).toHaveLength(1)
})

it('"2020-21 of the lease" is still a year range, held by a fact that states it', () => {
  const out = run('The lease ran from 5 May 2020-21 of the lease.', 'The lease ran from 5 May 2020-21.')
  expect(out.paragraphs).toHaveLength(1)
})
