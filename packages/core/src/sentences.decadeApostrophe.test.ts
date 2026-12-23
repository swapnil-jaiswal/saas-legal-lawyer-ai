// A single mark before two digits and an s is a decade, not a quotation; a quotation that starts with digits still opens.
import { expect, it } from 'vitest'
import { propositionFor } from './checks'

it("a decade apostrophe does not join the previous sentence to the cited one", () => {
  const text = "In the '90s no licence was needed. The sellers' duty was to disclose {{cite:a1#p1}}."
  expect(propositionFor(text, text.indexOf('{{'))).toBe("The sellers' duty was to disclose.")
})

it("a curly right mark before a decade ('’90s') does not open a quotation either", () => {
  const text = "The clerk said ’90s records were lost. The sellers' duty was to disclose {{cite:a1#p1}}."
  expect(propositionFor(text, text.indexOf('{{'))).toBe("The sellers' duty was to disclose.")
})

it("a quotation that truly begins with digits still opens, so its stop does not end the sentence", () => {
  const text = "The rule read '90 days had passed. Then the sellers' duty was to disclose {{cite:a1#p1}}."
  expect(propositionFor(text, text.indexOf('{{'))).toBe("The rule read '90 days had passed. Then the sellers' duty was to disclose.")
})
