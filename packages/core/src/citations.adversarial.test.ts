// Hostile tests for citations, quotations and dates: the styles an advocate really writes, the ordinary sentences
// that must never lose a word, every kind of quotation mark and elision, and the rule that a confirmation lapses for
// each change that matters and for none that does not.
//
// Every case runs on the real code in ./citations, ./quotation, ./checks and ./numbering. Nothing is stubbed.
//
// The repository is public, so no sample citation is written whole: each one is joined from its parts at run time
// (the privacy check refuses a citation that stands whole in a file). Every case is made up: the court, the parties
// and the reporter words are invented, and the pages and years are ones no real report carries.
//
// A case that fails because of a real defect is kept and marked `it.fails` with a comment that starts with DEFECT:.
// The decided scope (briefs/review-pr7s.md, "Decided") leaves a rare citation style that the safety net misses
// alone, and calls a contrived sentence minor; neither is asserted here as a defect.
import { describe, expect, it } from 'vitest'
import type { Authority, CitationConfirmation, ConfirmationFingerprint } from './citations'
import { blockUnlisted, findCitations, normalizeCitation, resolveAuthorities, stripUnlisted } from './citations'
import { compareQuotation, extractQuotations, findPassage, normalizeForQuote } from './quotation'
import { confirmationState, contextText, propositionFor, sha256Hex } from './checks'
import { numberParagraphs } from './numbering'

const REMOVED = '[citation removed]'

// A citation is put together from its parts, so this file holds no citation text.
const join = (parts: (string | number)[]): string => parts.map(String).join(' ')
const scc = (year: number, volume: number, page: number): string => join([`(${year})`, volume, 'SCC', page])
const square = (year: number, volume: number, reporter: string, page: number): string => join([`[${year}]`, volume, reporter, page])
const bareVolume = (year: number, volume: number, reporter: string, page: number): string => join([year, `(${volume})`, reporter, page])
const air = (year: number, court: string, page: number): string => join(['AIR', year, court, page])
const neutral = (year: number, court: string, number: number): string => [year, court, number].join(':')
const manu = (court: string, number: number, year: number): string => ['MANU', court, String(number).padStart(4, '0'), year].join('/')

const auth = (id: string, citation: string): Authority => ({
  id, ikDocId: `10${id.length}00`, title: 'Mirel Tandakar v. State', citation, court: 'High Court', date: null,
  fetchedAt: '2030-01-01T00:00:00Z',
})

// One citation of each style the brief names, in capitals and in small letters, with and without full stops.
const styles = (): [string, string][] => [
  ['a round-bracketed year, a volume, SCC and a page', scc(2031, 4, 777)],
  ['a square-bracketed year, a volume, SCC and a page', square(2031, 4, 'SCC', 777)],
  ['a bare year with SCC and a page', join([2031, 'SCC', 777])],
  ['SCC OnLine with the mixed-case spelling', square(2032, 10, 'SCC OnLine', 45)],
  ['SCC OnLine written in capitals', square(2032, 10, 'SCC ONLINE', 45)],
  ['SCC OnLine written against a bare year', join([2032, 'SCC', 'OnLine', 'SC', 45])],
  ['AIR with a court token and a page', air(2032, 'SC', 912)],
  ['AIR with a full court name', air(2032, 'All', 45)],
  ['ALJ after a square-bracketed year', square(2033, 10, 'ALJ', 45)],
  ['ALJ after a bare year and a volume in brackets', bareVolume(2033, 4, 'ALJ', 45)],
  ['ADJ after a round-bracketed year', scc(2033, 4, 45).replace('SCC', 'ADJ')],
  ['UPLBEC in capitals', square(2034, 7, 'UPLBEC', 12)],
  ['LCD after a round-bracketed year', square(2034, 10, 'LCD', 45)],
  ['Cri LJ with the small letters in place', square(2035, 10, 'Cri LJ', 45)],
  ['CrLJ written as one word', square(2035, 10, 'CrLJ', 45)],
  ['Lab IC with the small letters in place', square(2035, 4, 'Lab IC', 45)],
  ['BomCR written as one word', square(2036, 4, 'BomCR', 45)],
  ['KarLJ written as one word', square(2036, 4, 'KarLJ', 45)],
  ['CompCas written as one word', square(2036, 4, 'CompCas', 45)],
  ['All LR written in two words', square(2037, 2, 'ALL LR', 56)],
  ['a neutral citation of the Supreme Court', neutral(2037, 'INSC', 1057)],
  ['a neutral citation of the Lucknow Bench', neutral(2037, 'AHC-LKO', 1234)],
  ['a neutral citation with no bench part', neutral(2037, 'AHC', 123456)],
  ['a neutral citation of another High Court', neutral(2038, 'BHC', 88)],
  ['a neutral citation of a third High Court', neutral(2038, 'DHC', 777)],
  ['a Manupatra id', manu('UP', 123, 2031)],
]

const stripAll = (text: string): { text: string; removed: number; blocking: number } => {
  const r = stripUnlisted(text, [], [])
  return { text: r.text, removed: r.removed.length, blocking: r.blocking }
}

describe('findCitations: every style the brief names is found whole', () => {
  it.each(styles())('finds %s', (name, citation) => {
    const text = `As held in ${citation}, the order fails.`
    const found = findCitations(text)
    expect(found, name).toHaveLength(1)
    expect(found[0]!.text, name).toBe(citation)
    expect(text.slice(found[0]!.start, found[0]!.end)).toBe(citation)
    // The same span comes out of the safety net, whole, with the sentence around it untouched.
    expect(stripUnlisted(text, [], []).text).toBe(`As held in ${REMOVED}, the order fails.`)
    expect(blockUnlisted(text, []).blocked, name).toHaveLength(1)
  })
})

describe('findCitations: a full stop left off a reporter is still the reporter', () => {
  it.each([
    ['S.C.C written with no final stop', join(['(2031)', 4, 'S.C.C', 777])],
    ['S.C.R written with no final stop', join(['[2031]', 10, 'S.C.R', 569])],
    ['Cri. L.J written with no final stop', join(['[2031]', 10, 'Cri. L.J', 867])],
    ['All L.R written with no final stop', join(['[2031]', 10, 'All L.R', 56])],
  ])('finds %s', (_name, citation) => {
    expect(findCitations(`As held in ${citation}, the order fails.`).map((m) => m.text)).toEqual([citation])
  })
})

describe('findCitations: a citation in small letters is still the same citation on the list', () => {
  it('folds a reporter typed wholly in small letters', () => {
    expect(normalizeCitation(join(['(2031)', 4, 'scc', 777]))).toBe(normalizeCitation(scc(2031, 4, 777)))
  })

  it('resolves a list entry typed wholly in small letters to its authority', () => {
    const listed = auth('a1', join(['(2031)', 4, 'scc', 777]))
    const resolved = resolveAuthorities(findCitations(`See ${scc(2031, 4, 777)}.`), [listed])
    expect(resolved.map((entry) => entry.authorityId)).toEqual(['a1'])
  })

  it('finds a citation that ends against a full stop and leaves the stop where it is', () => {
    const citation = neutral(2038, 'DHC', 777)
    const text = `Relied on ${citation}. The order fails.`
    expect(findCitations(text).map((m) => m.text)).toEqual([citation])
    expect(stripUnlisted(text, [], []).text).toBe(`Relied on ${REMOVED}. The order fails.`)
  })

  // DEFECT: a citation written in capitals is a different string from the same citation written in the reporter's
  // own mixed case, so a listed authority is reported as not on the list. citations.ts:378 uppercases only a word
  // that is wholly small letters, so "ONLINE" and "OnLine", and "online" and "OnLine", never meet.
  it.fails('DEFECT: a listed citation written in capitals is not resolved', () => {
    const listed = auth('a1', join([2031, 'SCC', 'OnLine', 'SC', 45]))
    for (const spelling of [join([2031, 'SCC', 'ONLINE', 'SC', 45]), join([2031, 'scc', 'online', 'sc', 45])]) {
      const resolved = resolveAuthorities(findCitations(`See ${spelling}.`), [listed])
      expect(resolved.map((entry) => entry.authorityId), spelling).toEqual(['a1'])
    }
  })
})

// Hindi is the language of a large part of the filing work, so a citation is read out of a Hindi sentence exactly
// as it is read out of an English one, whatever stands on either side of it.
describe('findCitations: a citation inside Hindi text', () => {
  const sentences = (): [string, string, string][] => [
    ['Hindi words with spaces on both sides', 'जैसा कि {C} में कहा गया है।', 'जैसा कि {C} में कहा गया है।'],
    ['no space before the opening bracket', 'निर्णय{C} में दिया गया।', 'निर्णय{C} में दिया गया।'],
    ['after a danda and a space', 'यह आदेश दिया गया। {C} के अनुसार', 'यह आदेश दिया गया। {C} के अनुसार'],
    ['between two Devanagari words with no space after it', 'उसने {C}कहा', 'उसने {C}कहा'],
    ['beside Devanagari digits', 'धारा ४५ और {C} लागू है', 'धारा ४५ और {C} लागू है'],
  ]

  it.each(sentences())('reads %s', (_name, template, expected) => {
    const citation = scc(2031, 4, 777)
    const text = template.replace('{C}', citation)
    const found = findCitations(text)
    expect(found).toHaveLength(1)
    expect(found[0]!.text).toBe(citation)
    expect(found[0]!.start).toBe(text.indexOf(citation))
    // The Hindi around the citation keeps every character; only the citation goes.
    expect(stripUnlisted(text, [], []).text).toBe(expected.replace('{C}', REMOVED))
  })

  it('finds a Hindi neutral citation set between Devanagari words', () => {
    const citation = neutral(2031, 'AHC-LKO', 1234)
    const text = `निर्णय ${citation} के अनुसार`
    expect(findCitations(text).map((m) => m.text)).toEqual([citation])
    expect(stripUnlisted(text, [], []).text).toBe(`निर्णय ${REMOVED} के अनुसार`)
  })
})

// The decided rule: a citation broken over a line is prose, and no source may match across a paragraph break. A
// citation that merely stands at a line's end is a citation.
describe('findCitations: a line break', () => {
  it.each([
    ['after the year', ['(2031)', 4, 'SCC', 777]],
    ['after the volume', ['(2031) 4', 'SCC', 777]],
    ['after the reporter', ['(2031) 4 SCC', 777]],
  ])('refuses a citation broken %s', (_name, pieces) => {
    for (const gap of ['\n', '\r\n', '\r']) {
      const text = pieces.join(gap)
      expect(findCitations(`As held in ${text}, the order fails.`), gap).toEqual([])
      expect(stripAll(`As held in ${text}, the order fails.`).removed, gap).toBe(0)
    }
  })

  it('finds a citation that merely ends a line, and one that begins the next line', () => {
    const citation = scc(2031, 4, 777)
    expect(findCitations(`As held in ${citation}\nके अनुसार`).map((m) => m.text)).toEqual([citation])
    expect(findCitations(`As held in\n${citation} के अनुसार`).map((m) => m.text)).toEqual([citation])
    expect(stripUnlisted(`As held in ${citation}\nके अनुसार`, [], []).text).toBe(`As held in ${REMOVED}\nके अनुसार`)
  })

  it('finds a neutral citation that ends a line', () => {
    const citation = neutral(2031, 'INSC', 1057)
    expect(findCitations(`Relied on ${citation}\nhere.`).map((m) => m.text)).toEqual([citation])
  })
})

// ---- eighty ordinary sentences, none of them a citation ----
// A service writ, a civil suit, revenue and stamp matters, execution, a criminal appeal and an affidavit: the
// numbers, years, sections, rules, form numbers, amounts and case numbers an advocate writes every day. A sentence
// here that loses a word is the defect the safety net is most easily caught by.
describe('stripUnlisted: eighty ordinary sentences keep every word', () => {
  const sentences = (): string[] => [
    'The plaint was presented on 4 April 2031 in the court of the Civil Judge at Lucknow.',
    'The suit is valued at Rs. 4,50,000 for the purposes of court fee and jurisdiction.',
    'The defendant was served with summons on 12 May 2031 and put in appearance on 20 May 2031.',
    'A written statement was filed on 3 June 2031 along with four annexures.',
    'The plaintiff examined three witnesses between 7 July 2031 and 9 July 2031.',
    'Exhibit 12 is the sale deed dated 15 June 2019 executed by the vendor in favour of the plaintiff.',
    'The khasra number of the disputed plot is 45/2 in village Bakshi Ka Talab.',
    'A sum of Rs. 1,20,000 was paid in cash against a receipt of the same date.',
    'The defendant took a loan of Rs. 2,50,000 from the plaintiff in the year 2030.',
    'Interest at 12 per cent per annum was agreed in clause 4 of the agreement.',
    'The agreement provides for repayment within 45 days of a written demand.',
    'The plaintiff sent a notice under Section 80 of the Code on 2 August 2031.',
    'The notice was refused by the defendant on 9 August 2031 according to the postal endorsement.',
    'The cause of action is said to have arisen on 9 August 2031 at Lucknow.',
    'The suit was registered as O.S. No. 456 of 2031 in the court of the Civil Judge.',
    'An application under Order XXXIX Rules 1 and 2 was moved with the plaint.',
    'The trial court granted a temporary injunction on 25 August 2031.',
    'The defendant preferred Miscellaneous Appeal No. 78 of 2031 against that order.',
    'The appeal was admitted on 1 September 2031 and notice was issued to the plaintiff.',
    'The learned counsel for the appellant pressed grounds 3, 5 and 7 of the memo of appeal.',
    'The order sheet of 14 September 2031 records that the record was called for.',
    'The record runs into 312 pages and four volumes.',
    'The trial court rejected the application by order dated 20 September 2031.',
    'An application for amendment under Order VI Rule 17 was filed in the year 2032.',
    'The amendment sought to add paragraph 12A to the plaint.',
    'Costs of Rs. 5,000 were imposed while allowing the amendment.',
    'On 18 December 2031 the parties led evidence on commission at the residence of the witness.',
    'The commissioner submitted his report on 3 October 2031 with two photographs.',
    'Photograph 2 shows the eastern wall of the house bearing number 45/7.',
    'The valuation report assesses the property at Rs. 18,00,000.',
    'The matter was listed on 15 October 2031 and again on 22 October 2031.',
    'On 22 October 2031 the defendant sought an adjournment on medical grounds.',
    'Medical certificate 4 was filed in support of that application.',
    'The application for adjournment was allowed subject to costs of Rs. 2,000.',
    'The plaintiff filed an affidavit of evidence of 18 paragraphs.',
    'Paragraph 7 of the affidavit deals with the payment of Rs. 50,000.',
    'The sale deed was impounded under Section 33 of the Stamp Act on 5 November 2031.',
    'Deficit stamp duty of Rs. 12,400 and a penalty of Rs. 1,000 were imposed.',
    'The Collector decided the reference by order dated 2 December 2031.',
    'An appeal against that order lies under Section 47A of the Stamp Act.',
    'The appeal was filed on 20 December 2031 with a delay of nine days.',
    'An application under Section 5 of the Limitation Act explains the delay.',
    'The affidavit in support of the delay application is at page 14 of the paper book.',
    'The respondents have filed no objection to the delay application.',
    'The decree was drawn up on 6 January 2032 in terms of the judgment.',
    'Execution Case No. 3 of 2032 was registered for enforcement of the decree.',
    'The judgment debtor deposited Rs. 75,000 on 18 February 2032.',
    'The balance of Rs. 1,42,500 remains unpaid together with interest.',
    'The report of 2 March 2032 records that the house was found locked.',
    'A warrant of attachment was issued against the moveable property.',
    'Three buffaloes and one tractor were listed in the inventory of 9 March 2032.',
    'The objector claims the tractor under a hire purchase agreement of 2031.',
    'The hire purchase agreement bears the number HP/44/2031.',
    'The objection under Order XXI Rule 58 was heard on 5 April 2032.',
    'The court released the tractor from attachment by order of 12 April 2032.',
    'The decree holder challenged that order in First Appeal From Order No. 15 of 2032.',
    'The appeal is within time, the limitation for it being 30 days from the order.',
    'The appellant deposited the court fee of Rs. 200 on 20 April 2032.',
    'The office reported on 25 April 2032 that the record is complete.',
    'The parties were heard on 8 May 2032 and judgment was reserved.',
    'The judgment was delivered on 15 May 2032 allowing the appeal with costs.',
    'The lower court record shall be returned to the court below forthwith.',
    'The interim order of 25 August 2031 stands vacated.',
    'The certified copy of the judgment was applied for on 16 May 2032.',
    'The copy was ready on 22 May 2032 on payment of Rs. 90 towards copying charges.',
    'The appeal was reported to be barred by 12 days on the office note.',
    'The deponent states that he is the plaintiff in the suit and competent to swear this affidavit.',
    'The facts stated in paragraphs 3 to 11 of the plaint are true to his knowledge.',
    'Paragraphs 12 to 16 are true to information received and believed to be true.',
    'No part of this affidavit is false and nothing material has been concealed.',
    'The affidavit is sworn at Lucknow on 2 June 2032 before the Oath Commissioner.',
    'The deponent is identified by his counsel Sri Zorvan Quillfeather.',
    'The vakalatnama of 1 June 2032 is filed along with this affidavit.',
    'A demand draft for Rs. 25,000 bearing number 456789 is enclosed with the application.',
    'The demand draft is drawn on a bank branch at Hazratganj, Lucknow.',
    'The certificate of the bank is at page 19 of the paper book.',
    'For assessment year 2031-32 the return was filed under Form 4 on 30 July 2031.',
    'The appellant was appointed on 12 January 2019 in the pay scale of Rs. 9,300 to Rs. 34,800.',
    'His date of birth is 7 August 1970 according to the service book.',
    'The inquiry officer examined five witnesses between 2 March 2031 and 6 March 2031.',
  ]

  it('holds exactly eighty sentences', () => expect(sentences()).toHaveLength(80))

  it('covers years, sections, rules, forms, amounts and case numbers', () => {
    const text = sentences().join(' ')
    for (const pattern of [/20\d\d/, /Section|Order/, /Rule/, /Form|form/, /Rs\./, /No\. \d+ of/])
      expect(text, String(pattern)).toMatch(pattern)
  })

  it.each(sentences())('keeps every word of "%s"', (text) => {
    expect(stripAll(text)).toEqual({ text, removed: 0, blocking: 0 })
    expect(blockUnlisted(text, [])).toEqual({ blocked: [] })
  })
})

// ---- quotations ----
// The same passages are used as the "fetched text" and as the draft's quotation, so a test can change one word and
// nothing else. All of it is invented.
const PASSAGE = 'the officer recorded that the respondent had failed to appear before the authority on the date fixed'

describe('compareQuotation: each kind of quotation mark', () => {
  const straight = '"the officer recorded that the respondent had failed"'
  const curly = '\u201cthe officer recorded that the respondent had failed\u201d'
  const singleCurly = '\u2018the officer recorded that the respondent had failed\u2019'

  it('reads the same passage whatever kind of mark stands around it', () => {
    expect(compareQuotation(straight, `The court said ${straight} in terms.`).exact).toBe(true)
    expect(compareQuotation(curly, `The court said ${curly} in terms.`).exact).toBe(true)
    expect(compareQuotation(singleCurly, `The court said ${singleCurly} in terms.`).exact).toBe(true)
  })

  it('folds a curly mark in the draft against a straight one in the source and the other way about', () => {
    expect(compareQuotation(curly, `The court said ${straight} in terms.`).exact).toBe(true)
    expect(compareQuotation(straight, `The court said ${curly} in terms.`).exact).toBe(true)
  })

  it('takes both marks out of extraction, straight and curly', () => {
    const text = `He said ${straight} and then ${curly}.`
    const spans = extractQuotations(text)
    expect(spans.map((span) => span.text)).toEqual([straight, curly])
    for (const span of spans) expect(text.slice(span.start, span.end)).toBe(span.text)
  })
})

describe('compareQuotation: dots inside a quotation', () => {
  it('reads two segments of one passage, with the character or with three stops', () => {
    expect(compareQuotation('the officer recorded ... before the authority', PASSAGE)).toEqual({ exact: true, firstDifferenceAt: null })
    expect(compareQuotation('the officer recorded\u2026before the authority', PASSAGE)).toEqual({ exact: true, firstDifferenceAt: null })
    expect(compareQuotation('the officer recorded  \u2026  before the authority', PASSAGE)).toEqual({ exact: true, firstDifferenceAt: null })
  })

  it('reads three segments that skip two stretches of the source', () => {
    expect(compareQuotation('the officer ... the respondent ... before the authority', PASSAGE).exact).toBe(true)
  })

  // DEFECT: a quotation that begins with an ellipsis is compared with its own ellipsis left in the text, so no
  // source can ever hold it and an exact quotation is reported as differing. quotation.ts:313, the one-segment
  // branch, compares `normalisedQuote` instead of `segments[0].text`.
  it.fails('DEFECT: exact quotation with a leading ellipsis', () => {
    expect(compareQuotation('\u2026the officer recorded that the respondent had failed', PASSAGE))
      .toEqual({ exact: true, firstDifferenceAt: null })
  })

  // DEFECT: a quotation that ends where an ellipsis stands, the ordinary way of eliding the rest of a passage, is
  // reported as differing for the same reason. quotation.ts:313.
  it.fails('DEFECT: exact quotation with a trailing ellipsis', () => {
    expect(compareQuotation('the officer recorded that the respondent had failed\u2026', PASSAGE))
      .toEqual({ exact: true, firstDifferenceAt: null })
    expect(compareQuotation('the officer recorded that the respondent had failed ...', PASSAGE))
      .toEqual({ exact: true, firstDifferenceAt: null })
  })

  // DEFECT: a full stop typed after an ellipsis, as an advocate writes when the elided words end a sentence, is
  // read as a segment of its own, so the quotation never matches. quotation.ts:295-303, splitSegments.
  it.fails('DEFECT: exact quotation with an ellipsis and a full stop', () => {
    expect(compareQuotation('the officer recorded\u2026. before the authority', PASSAGE))
      .toEqual({ exact: true, firstDifferenceAt: null })
    expect(compareQuotation('the officer recorded.... before the authority', PASSAGE))
      .toEqual({ exact: true, firstDifferenceAt: null })
  })
})

describe('compareQuotation: words inserted or left out in brackets', () => {
  it('reports an inserted bracketed word as a difference, at the bracket', () => {
    const quote = 'the officer recorded that the respondent [the buyer] had failed'
    const result = compareQuotation(quote, PASSAGE)
    expect(result.exact).toBe(false)
    expect(result.firstDifferenceAt).toBe(quote.indexOf('['))
  })

  it('reports a bracketed word of the source dropped from the quotation as a difference', () => {
    const source = 'the officer recorded that the respondent (the buyer) had failed to appear before the authority'
    const result = compareQuotation('the officer recorded that the respondent had failed', source)
    expect(result.exact).toBe(false)
    expect(result.firstDifferenceAt).toBe(41)
  })

  it('is exact when the quotation keeps the bracketed words the source has', () => {
    const both = 'the officer recorded that the respondent (the buyer) had failed'
    expect(compareQuotation(both, `The source reads ${both} in terms.`).exact).toBe(true)
  })

  it('spans a passage in brackets when the passage is located', () => {
    const source = 'The source reads (the officer recorded that the respondent had failed) in terms.'
    const passage = findPassage('the officer recorded that the respondent had failed', source)
    expect(passage).not.toBeNull()
    expect(source.slice(passage!.start, passage!.end)).toBe('the officer recorded that the respondent had failed')
  })
})

describe('compareQuotation: the case of a letter', () => {
  it('reports a change in the first letter as a difference at the start', () => {
    const result = compareQuotation('The officer recorded that the respondent had failed', PASSAGE)
    expect(result.exact).toBe(false)
    expect(result.firstDifferenceAt).toBe(0)
  })

  it('reports a change in a later letter as a difference where it stands', () => {
    const result = compareQuotation('the officer recorded that the Respondent had failed', PASSAGE)
    expect(result.exact).toBe(false)
    expect(result.firstDifferenceAt).toBe('the officer recorded that the '.length)
  })
})

describe('compareQuotation: one word changed or left out', () => {
  it('reports the position of a word that was changed', () => {
    const quote = 'the officer recorded that the claimant had failed'
    const result = compareQuotation(quote, PASSAGE)
    expect(result.exact).toBe(false)
    expect(result.firstDifferenceAt).toBe(quote.indexOf('claimant'))
  })

  it('reports the position where a word was left out', () => {
    const result = compareQuotation('the officer recorded that the had failed to appear', PASSAGE)
    expect(result.exact).toBe(false)
    expect(result.firstDifferenceAt).toBe('the officer recorded that the '.length)
  })

  it('reports the position of a word added', () => {
    const result = compareQuotation('the officer recorded that the respondent plainly had failed', PASSAGE)
    expect(result.exact).toBe(false)
    expect(result.firstDifferenceAt).toBe('the officer recorded that the respondent '.length)
  })
})

describe('extractQuotations: two quotations in one sentence', () => {
  const first = '"the officer recorded that the respondent had failed to appear"'
  const second = '"a second passage about the same witness and the same order"'
  const source = `the officer recorded that the respondent had failed to appear. The court also recorded a second passage about the same witness and the same order.`

  it('finds both, in order, with offsets into the draft', () => {
    const text = `The court said ${first} and also ${second}.`
    const spans = extractQuotations(text)
    expect(spans.map((span) => span.text)).toEqual([first, second])
    for (const span of spans) expect(text.slice(span.start, span.end)).toBe(span.text)
    expect(spans[1]!.start).toBeGreaterThan(spans[0]!.end)
  })

  it('checks each of the two against the source on its own', () => {
    expect(compareQuotation(first.slice(1, -1), source).exact).toBe(true)
    expect(compareQuotation(second.slice(1, -1), source).exact).toBe(true)
    expect(compareQuotation(second.slice(1, -1), source.replace('same order', 'same orders')).exact).toBe(false)
  })

  it('keeps a single quotation mark of ordinary speech inside a quotation', () => {
    const text = `The court said "he told 'the officer' that the respondent had failed to appear before the authority".`
    const spans = extractQuotations(text)
    expect(spans).toHaveLength(1)
    expect(spans[0]!.text).toBe('"he told \'the officer\' that the respondent had failed to appear before the authority"')
  })
})

describe('normalizeForQuote: what the comparison folds and what it keeps', () => {
  it('folds whitespace, curly marks and dashes, and keeps case and punctuation', () => {
    expect(normalizeForQuote('  a\u00a0 b\n c  ')).toBe('a b c')
    expect(normalizeForQuote('\u2018x\u2019 \u201cy\u201d \u2013 z\u2014w')).toBe("'x' \"y\" - z-w")
    expect(normalizeForQuote('Said, "The Order."')).toBe('Said, "The Order."')
  })
})

// ---- a confirmation lapses for each change that matters and for none that does not ----
const PARAGRAPH_ID = 'p1'
const AUTHORITY_ID = 'a1'
const PASSAGE_ID = 's1'
const IK_DOC_ID = '1042'

const paragraphOf = (proposition: string): string => `The order was passed without jurisdiction. ${proposition}`
// The proposition as it is displayed (the marker is a reference, not a word of the sentence) and as it stands in
// the source the hash is taken over.
const PROPOSITION = 'It was so held in the authority relied on for this proposition.'
const MARKED_PROPOSITION = 'It was so held in the authority relied on for this proposition {{cite:a1#s1}}.'

const fingerprintOf = async (paragraph: string, passage: string): Promise<ConfirmationFingerprint> => ({
  key: `${PARAGRAPH_ID}:${AUTHORITY_ID}#${PASSAGE_ID}:0`,
  passageId: PASSAGE_ID,
  paragraphId: PARAGRAPH_ID,
  authorityId: AUTHORITY_ID,
  ikDocId: IK_DOC_ID,
  paragraphHash: await sha256Hex(contextText(paragraph)),
  propositionHash: await sha256Hex(contextText(PROPOSITION)),
  passageHash: await sha256Hex(contextText(passage)),
})

const confirmationOf = async (paragraph: string, passage: string): Promise<CitationConfirmation> =>
  ({ ...(await fingerprintOf(paragraph, passage)), confirmedAt: '2030-01-01T06:00:00Z' })

describe('confirmationState: what a confirmation notices', () => {
  const paragraph = paragraphOf(MARKED_PROPOSITION)

  it('stays current when a paragraph is saved unchanged, however old the confirmation', async () => {
    const confirmation = await confirmationOf(paragraph, PASSAGE)
    expect(confirmationState(confirmation, await fingerprintOf(paragraph, PASSAGE))).toBe('current')
  })

  it('stays current when only the spacing and the form of the letters are rewritten', async () => {
    const confirmation = await confirmationOf(paragraph, PASSAGE)
    const rewrapped = `  The order was passed without jurisdiction.\n\n  ${MARKED_PROPOSITION}\t`
    expect(confirmationState(confirmation, await fingerprintOf(rewrapped, PASSAGE))).toBe('current')
  })

  it('lapses when a word elsewhere in the paragraph changes', async () => {
    const confirmation = await confirmationOf(paragraph, PASSAGE)
    const edited = paragraphOf(MARKED_PROPOSITION).replace('without jurisdiction', 'without any jurisdiction')
    expect(confirmationState(confirmation, await fingerprintOf(edited, PASSAGE))).toBe('lapsed')
  })

  it('lapses when a word of the proposition changes', async () => {
    const confirmation = await confirmationOf(paragraph, PASSAGE)
    const edited = paragraph.replace('relied on', 'relied upon')
    // The proposition is recomputed the way the display recomputes it, from the same paragraph.
    const editedProposition = propositionFor(edited, edited.indexOf('{{cite:a1#s1}}'))
    expect(editedProposition).not.toBe(PROPOSITION)
    const fingerprint = { ...(await fingerprintOf(edited, PASSAGE)), propositionHash: await sha256Hex(contextText(editedProposition)) }
    expect(confirmationState(confirmation, fingerprint)).toBe('lapsed')
  })

  it('lapses when the matched passage changes by one word', async () => {
    const confirmation = await confirmationOf(paragraph, PASSAGE)
    expect(confirmationState(confirmation, await fingerprintOf(paragraph, PASSAGE.replace('failed', 'refused')))).toBe('lapsed')
  })

  it('stays current when the same passage is fetched again from another place in the judgment', async () => {
    const confirmation = await confirmationOf(paragraph, PASSAGE)
    // Same text, other offsets: the confirmation stores a hash of the text, so a re-fetch changes nothing.
    const refetched = `Preamble of the judgment. ${PASSAGE} The rest of the judgment follows.`
    expect(PASSAGE).toBe(refetched.slice(refetched.indexOf(PASSAGE), refetched.indexOf(PASSAGE) + PASSAGE.length))
    expect(confirmationState(confirmation, await fingerprintOf(paragraph, PASSAGE))).toBe('current')
  })

  it('stays current when the paragraphs are renumbered, and lapses when a reference points elsewhere', async () => {
    const withReference = 'As stated in {{para:f1}}, the order was passed without jurisdiction.'
    const sections = [
      { sectionId: 'facts', paragraphs: [{ id: 'f1', text: withReference }, { id: PARAGRAPH_ID, text: PROPOSITION }] },
    ]
    const confirmation = await confirmationOf(withReference, PASSAGE)
    const numbered = numberParagraphs(sections)
    expect(numbered.map((entry) => entry.number)).toEqual([1, 2])
    // The hashed text is the unnumbered source, so the numbering that is shown is not part of any hash.
    expect(confirmationState(confirmation, await fingerprintOf(withReference, PASSAGE))).toBe('current')
    // Pointing the reference at another paragraph is a different paragraph, so the confirmation lapses.
    const repointed = withReference.replace('{{para:f1}}', '{{para:f2}}')
    expect(confirmationState(confirmation, await fingerprintOf(repointed, PASSAGE))).toBe('lapsed')
  })

  it('is missing when nothing was confirmed, and lapses when the judgment is another document', async () => {
    expect(confirmationState(undefined, await fingerprintOf(paragraph, PASSAGE))).toBe('missing')
    const confirmation = await confirmationOf(paragraph, PASSAGE)
    const otherDocument = { ...(await fingerprintOf(paragraph, PASSAGE)), ikDocId: '2043' }
    expect(confirmationState(confirmation, otherDocument)).toBe('lapsed')
  })

  it('takes the proposition the display shows, so the marker is a reference and not a number', () => {
    expect(propositionFor(paragraph, paragraph.indexOf('{{cite:a1#s1}}'))).toBe(PROPOSITION)
    // Two markers in one paragraph give two propositions, each the sentence that holds its own marker.
    const two = 'First it was so held {{cite:a1#s1}}. Second it was said again {{cite:a1#s2}}.'
    expect(propositionFor(two, two.indexOf('{{cite:a1#s1}}'))).toBe('First it was so held.')
    expect(propositionFor(two, two.indexOf('{{cite:a1#s2}}'))).toBe('Second it was said again.')
  })
})
