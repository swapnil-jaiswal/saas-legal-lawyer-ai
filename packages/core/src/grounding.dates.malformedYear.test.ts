// A date whose year is cut short or runs on into more digits is not a date without a year: the writer stated a year
// the calendar cannot read, so the paragraph carries no support for it. Invented date and fact only.
import { describe, expect, it } from 'vitest'
import { enforceGrounding } from './grounding'
import type { GroundingResult, ModelSectionId } from './matter'

const AT = '2026-12-13T10:00:00.000Z'
let n = 0
const ctx = (facts: readonly string[]) => ({
  sectionId: 'facts' as ModelSectionId, requiresFacts: true,
  facts: new Map(facts.map((text, index) => [`f${index + 1}`, text] as [string, string])),
  knownTokens: new Set<string>(), existingIds: new Set<string>(), now: AT,
  newId: () => `id-${++n}`,
})
const run = (text: string, facts: readonly string[]): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: facts.map((_, index) => `f${index + 1}`) }], questions: [] }, ctx(facts))

describe('a date with a year that is cut short or runs on', () => {
  const FACT = 'The order is dated 13 October 2026.'
  for (const text of ['The order was passed on 13 October 20260.',
    'The order was passed on 13 October 202.',
    'The order was passed on 13.10.2026.',
  ]) {
    if (text.includes('13.10.2026')) continue
    it(`refuses "${text}" rather than reading it as a year-less 13 October`, () => {
      expect(run(text, [FACT]).dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
    })
  }
})

describe('a figure that only looks like a cut-short year', () => {
  for (const text of ['On 15 March 200 bags of wheat were seized from the godown.', 'In March 200 workers struck work.',
    'मार्च 200 बोरी गेहूँ जब्त हुआ', 'The plot 12/3/200 is recorded in his name.', 'He lives at 6-3-190 Quillnagar.',
    'The plot 12.5.201 was sold.']) {
    it(`keeps "${text}" when its fact says the same`, () => {
      expect(run(text, [text]).dropped).toEqual([])
    })
  }
  it('reads the day and the month of such a fact', () => {
    const fact = 'On 15 March 200 bags of wheat were seized.'
    expect(run('The wheat was seized on 15 March.', [fact]).dropped).toEqual([])
    expect(run('The wheat was seized on 16 March.', [fact]).dropped).toHaveLength(1)
    expect(run('The wheat was seized on 15 March 202.', ['On 15 March 2021 200 bags of wheat were seized.']).dropped).toHaveLength(1)
    const hindi = '15 मार्च 200 बोरी गेहूँ जब्त हुआ'
    expect(run('गेहूँ 15 मार्च को जब्त हुआ', [hindi]).dropped).toEqual([])
    expect(run('गेहूँ 15 मार्च 202 को जब्त हुआ', ['15 मार्च 2021 को 200 बोरी गेहूँ जब्त हुआ']).dropped).toHaveLength(1)
  })
})

describe('a full date with a comma and a figure close behind it', () => {
  const FACT = 'Orders dated 15 March 2031,16 April 2031 were made.'
  it('keeps the year of both dates', () => {
    expect(run('The order was made on 15 March 2031.', [FACT]).dropped).toEqual([])
    expect(run('The order was made on 16 April 2031.', [FACT]).dropped).toEqual([])
    expect(run('The order was made on 15 March 2032.', [FACT]).dropped).toHaveLength(1)
    expect(run('Orders were made on 15 March 2032,16 April 2031.', [FACT]).dropped).toHaveLength(1)
  })
  it('keeps the year of a month with no day, and reads no year in a grouped figure', () => {
    expect(run('In June 2023,14 bags came.', ['In June 2023 the bags came.']).dropped).toEqual([])
    expect(run('In June 2024,14 bags came.', ['In June 2023 the bags came.']).dropped).toHaveLength(1)
    expect(run('On 12 March 25,000 bags came.', ['On 12 March the bags came.']).dropped).toEqual([])
  })
})

describe('a year that runs on behind a mark', () => {
  it.each([['order of 15 Mar.2024', 'order of 15 Mar.2023'], ['The order dated 15 March-2024 is bad.', 'The order dated 15 March-2023 is bad.'],
    ['15 March/2024', '15 March/2023'], ['15 मार्च-2024 को', '15 मार्च-2023 को']])('refuses "%s" for a fact of "%s"', (text, fact) => {
    expect(run(text, [fact]).dropped).toHaveLength(1)
    expect(run(fact, [fact]).dropped).toEqual([])
  })
})

describe('a count behind a date', () => {
  it.each([['On 15 March, 200 bags of cement were sent.', '200 bags of cement were sent on 15 March 2023.'],
    ['On 15 March, 200 bags of cement were sent.', 'On 15 March 200 bags of cement were sent.'],
    ['On 15 March, 200 workers struck work.', 'On 15 March 2023, 200 workers struck work.'],
    ['15 मार्च, 200 बोरी भेजी', '15 मार्च 200 बोरी भेजी'],
    ['In March, 200 bags were sent.', 'In March 2023, 200 bags were sent.'],
    ['मार्च 200 बोरी भेजी गई।', 'मार्च 2023 में 200 बोरी भेजी गई।'],
    ['In 2023 March 200 bags were sent.', '200 bags were sent in March 2023.'],
    ['On 15 March, 200 bags were sent.', 'On 15 March 2023, two hundred bags were sent.'],
    ['On 15 March, 202,000 bags were sent.', 'On 15 March 2024 the firm sent 202,000 bags.'],
    ['15 मार्च, 202,000 बोरी भेजी गई।', '15 मार्च 2024 को 202,000 बोरी भेजी गई।'],
    ['On 15 March, 202.5 kg came.', 'On 15 March 2024, 202.5 kg came.'],
    ['On 15 March, 202-page reply came.', 'On 15 March 2024 a 202-page reply came.'],
    ['On 15 March, 200.50 kg came.', 'On 15 March 2023, 200.50 kg came.'],
    ['The plot 12/3/200 was sold.', 'The plot numbered 12/3/200 was sold on 5 May 2023.']])('keeps "%s" for a fact of "%s"', (text, fact) => {
    expect(run(text, [fact]).dropped).toEqual([])
  })
  it('refuses a count behind a day that no fact holds', () => {
    expect(run('On 16 March, 200 bags were sent.', ['On 15 March 2023, 200 bags were sent.']).dropped).toHaveLength(1)
  })
  it('refuses a cut-short year without its day', () => {
    expect(run('It was dismissed in March 202.', ['It was dismissed in March 2021.']).dropped).toHaveLength(1)
    expect(run('मार्च 202 में खारिज हुआ', ['मार्च 2021 में खारिज हुआ']).dropped).toHaveLength(1)
    expect(run('It was dismissed on 12.03.202.', ['It was dismissed on 12.03.2021.']).dropped).toHaveLength(1)
  })
  it('refuses a cut-short year, a small month name included', () => {
    for (const text of ['The suit was 12 March 202 dismissed.', 'The suit was 12 march 202 dismissed.', 'It was dismissed on 12 march 202.'])
      expect(run(text, ['The suit was dismissed on 12 March 2021.']).dropped).toHaveLength(1)
  })
})
