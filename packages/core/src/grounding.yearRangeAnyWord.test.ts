// A dash or "to" and two digits after a dated year end a range whatever word follows; only a sure count is no range.
import { expect, it } from 'vitest'
import { enforceGrounding } from './grounding'

const dropped = (fact: string, text: string): string[] => enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] }, {
  sectionId: 'facts', requiresFacts: true, facts: new Map([['f1', fact]]), knownTokens: new Set<string>(),
  existingIds: new Set<string>(), now: '2030-02-01T10:00:00Z', newId: () => 'x',
}).dropped.map((one) => one.reason)

it.each([
  ['The order is dated 12.03.2030.', 'The period 12.03.2030-31 mentioned above.'],
  ['The order is dated 12.03.2030.', 'The period 12.03.2030-32 mentioned in the order.'],
  ['The order is dated 12.03.2030.', 'The time from 12.03.2030 to 32 saw hearings.'],
  ['The order is dated 12.03.2030.', 'The period 12.03.2030-31 glimmers.'],
  ['The order is dated 12.03.2030.', 'The period 12.03.2030-31 of the order.'],
  ['The order is dated 12.03.2030.', 'The period 12.03.2030-31 and 15 more.'],
  ['The period 12.03.2030-31 noted in the order.', 'The period 12.03.2030-2032 is noted.'],
  ['The lease ran 01.04.2019-24.', 'For 01.04.2019-25 rents were paid.'],
  ['The notice is dated 12.03.2020. Ex. 25 is the receipt.', 'The period 12.03.2020-25 is admitted.'],
  ['आदेश दिनांक १२.०३.२०३० का है।', 'अवधि १२.०३.२०३०-३१ हुई।'],
  // No fact holds a 21, and a plural outside the list of counted people and things is not a sure count.
  ['The order is dated 15 March 2020.', 'The order dated 15 March 2020-21 carpenters were engaged.'],
])('refuses, by "%s", "%s"', (fact, text) => {
  expect(dropped(fact, text)).toEqual(['unsupported_date'])
})

it.each([
  ['The period 12.03.2030-31 noted in the order.', 'The period 12.03.2030-2031 is noted.'],
  ['The period 12.03.2030-31 shows payments.', 'The period 12.03.2030-2031 is noted.'],
  ['The period 12.03.2030-31 glimmers.', 'The period 12.03.2030 to 31 is noted.'],
  ['अवधि १२.०३.२०३०-३१ हुई।', 'अवधि १२.०३.२०३०-२०३१ है।'],
  ['For 01.04.2019-20 returns were filed.', 'Returns for 01.04.2019-20 are on record.'],
  ['The period 01.04.2019-20 notices were issued.', 'In the period 01.04.2019-20 the notices issued.'],
  ['The notice is dated 12.03.2020.', 'On 12.03.2020-22 defendants appeared.'],
  ['आदेश दिनांक १२.०३.२०३० का है।', 'आदेश दिनांक १२.०३.२०३०-३१ मजदूर लगे।'],
])('keeps, by "%s", "%s"', (fact, text) => {
  expect(dropped(fact, text)).toEqual([])
})
