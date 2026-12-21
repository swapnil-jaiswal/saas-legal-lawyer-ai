// Nagar, Date and Gautam are names of people as well as ordinary words. The words around them decide, and when they
// say nothing the name is offered. Every person here is invented.
import { describe, expect, it } from 'vitest'
import { suggestLowercaseNames, suggestNames } from './masking'

const offered = (text: string): string[] => suggestNames(text)

describe('a person named Nagar, Date or Gautam is offered as a possible name', () => {
  it.each([
    ['Ramesh Nagar filed the application.', 'Ramesh Nagar'],
    ['The notice was served on Ramesh Nagar yesterday.', 'Ramesh Nagar'],
    ['the affidavit of Ramesh Nagar is false', 'Ramesh Nagar'],
    ['Shri Ashok Nagar was present.', 'Ashok Nagar'],
    ['son of Vijay Nagar, aged 40', 'Vijay Nagar'],
    ['S/o Indira Nagar', 'S/o Indira Nagar'],
    ['Ramesh Kumar Nagar appeared.', 'Ramesh Kumar Nagar'],
    ['R. K. Nagar appeared.', 'R. K. Nagar'],
    ['Sunita Date met the officer.', 'Sunita Date'],
    ['paid to Sunita Date in cash', 'Sunita Date'],
    ['Smt Sunita Date', 'Sunita Date'],
    ['Gautam Kelvar signed the deed.', 'Gautam Kelvar'],
    ['Ramesh Gautam signed the deed.', 'Ramesh Gautam'],
    ['RAMESH NAGAR appeared', 'RAMESH NAGAR'],
  ])('offers the name in "%s"', (text, name) => {
    expect(offered(text)).toContain(name)
  })

  it.each([['signed by ramesh nagar', 'ramesh nagar'], ['s/o gautam kelvar', 'gautam kelvar']])(
    'offers the small-letter name in "%s"', (text, name) => {
      expect(suggestLowercaseNames(text)).toContain(name)
    })
})

describe('a place or a date stays an ordinary word', () => {
  it.each(['He lives in Gomti Nagar.', 'Gomti Nagar', 'Indira Nagar, Lucknow', 'Ashok Nagar police station',
    'at Ramesh Nagar', 'resident of Vijay Nagar', 'r/o 12/4, Ashok Nagar', 'House No. 7, Vijay Nagar, Kanpur',
    'Gautam Buddh Nagar', 'District Gautam Budh Nagar', 'Kanpur Nagar', 'Nagar Nigam', 'Ashok Nagar Colony',
    'the date of filing', 'Date: 12.03.2026', 'Filing Date', 'Next Date of hearing', 'Signature Date', 'Hearing Date 5 May',
    'Place Date', 'Assistant Engineer Date', 'Kelvar\nDate', 'Kelvar Date: 5 May', 'Date of Birth',
  ])('offers nothing in "%s"', (text) => {
    expect(offered(text)).toEqual([])
  })

  // A capitalised address word before the locality is offered with its first word, as before this change; Nagar is
  // never taken in as a surname there.
  it.each(['R/o Ashok Nagar', 'Mohalla Vijay Nagar', 'Near Ashok Nagar'])('takes no Nagar into a name in "%s"', (text) => {
    expect(offered(text).filter((name) => /nagar/iu.test(name))).toEqual([])
  })

  it.each(['r/o gomti nagar', 'r/o ramesh nagar', 'gautam buddh nagar'])('offers nothing small in "%s"', (text) => {
    expect(suggestLowercaseNames(text)).toEqual([])
  })
})
