// Every example of the three reviews (fin-opus, fin-fable, fin-ds), in English and Hindi, with the result the brief's
// principle asks for:
// - a paragraph live keeps stays kept unless a cited fact states a range for the same start date with another end year;
// - a paragraph live drops stays dropped except (a) a reference number that looks like a date and stands whole in a
//   cited fact, and (b) a two-digit count after a day and month that is no year; and never when the date has another year;
// - a fact joined to a full end date gives that end year; the same range stated anywhere in a fact counts too;
// - a plain number in a fact is never support for a year.
import { describe, expect, it } from 'vitest'
import { enforceGrounding, statedDates } from './grounding'
import type { SectionOutput } from './matter'

const NOW = '2030-02-01T10:00:00Z'
const ctx = (facts: Map<string, string>) => ({
  sectionId: 'facts' as const, requiresFacts: true, facts,
  knownTokens: new Set(['[[PARTY_1]]', '[[PARTY_2]]']), existingIds: new Set<string>(),
  now: NOW, newId: (() => { let n = 0; return () => `id-${++n}` })(),
})
const out = (text: string): SectionOutput => ({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] })
const draft = (fact: string, text: string) => enforceGrounding(out(text), ctx(new Map([['f1', fact]])))
const UNSUPPORTED = [{ paragraphId: 'p1', reason: 'unsupported_date' }]
const kept = (fact: string, text: string) => draft(fact, text).dropped

describe('opus review 1: "exhibit" does not stop a short-year date being read', () => {
  it('still drops an unsupported date after "exhibit"', () => {
    expect(kept('The letter was sent.', 'The letter is an exhibit. 12.03.21 was the day it was received.'))
      .toEqual(UNSUPPORTED)
  })

  it('still reads the fact date after "exhibit" and keeps the paragraph', () => {
    expect(kept('The letter was marked as an exhibit. 12.03.21 was the day it was received.',
      'The letter was received on 12 March 2021.')).toEqual([])
  })
})

describe('opus review 2: a fact joined to a full end date, or stating the same range', () => {
  it('holds "to 2021" when the fact joins the start date to 31.03.2021', () => {
    expect(kept('The lease ran from 01.04.2019 to 31.03.2021.',
      'The lease ran from 01.04.2019 to 2021 and rent was paid.')).toEqual([])
  })

  it('holds a Hindi "से 2021 तक" when the fact joins the start date to 31.03.2021', () => {
    expect(kept('पट्टा 01.04.2019 से 31.03.2021 तक था।', 'पट्टा 01.04.2019 से 2021 तक था।')).toEqual([])
  })

  it('holds "2018-19" when the same range stands elsewhere in the fact', () => {
    expect(kept('The suit was filed on 01.04.2019. The audited accounts for 2018-19 were annexed.',
      'With the suit filed on 01.04.2019, 2018-19 accounts were annexed.')).toEqual([])
  })

  it('holds "-20" when the fact joins the start date to 31.03.2020', () => {
    expect(kept('The tenancy ran from 01.04.2019 till 31.03.2020.',
      'The tenancy ran for the year 01.04.2019-20.')).toEqual([])
  })

  it('holds a Hindi range against a Hindi full end date', () => {
    expect(kept('पट्टा 01.04.2019 से 31.03.2020 तक था।', 'पट्टा 01.04.2019 से 2020 तक था।')).toEqual([])
  })
})

describe('opus review 3: a plain count in a fact is no year and no support', () => {
  it('keeps a live-kept paragraph against a count of bags (no fact range)', () => {
    expect(kept('The firm supplied 2021 bags from 01.04.2019.',
      'The firm supplied goods from 01.04.2019 to 2021.')).toEqual([])
  })

  it('keeps the flat-number example (no fact range)', () => {
    expect(kept('He took Flat 2021 on 01.04.2019.', 'He took Flat 2021 from 01.04.2019 to 2021.')).toEqual([])
  })

  it('keeps the 25-shops example (two-digit trade-off)', () => {
    expect(kept('The lease of 25 shops began on 01.04.2019.', 'The lease of the shops was for 01.04.2019-25.'))
      .toEqual([])
  })

  it('keeps the "01.04.2019-20 workers" example', () => {
    expect(kept('On 01.04.2019-20 workers came.', 'The 01.04.2019-20 accounts were audited.')).toEqual([])
  })
})

describe('opus review 4: a sum after a spaced dash is no range year', () => {
  it('keeps "01.04.2019 - 50 lakh rupees"', () => {
    expect(kept('He paid Rs. 50 lakh on 01.04.2019.', 'He paid on 01.04.2019 - 50 lakh rupees.')).toEqual([])
  })

  it('keeps "01.04.2019 - 25,000 rupees"', () => {
    expect(kept('He paid Rs. 25,000 on 01.04.2019.', 'He paid on 01.04.2019 - 25,000 rupees.')).toEqual([])
  })
})

describe('fable review 1: a two-digit year after a month is never read as a count', () => {
  it('drops 15 March 21 against a fact of 15 March 2019', () => {
    expect(kept('The notice was served on 15 March 2019.', 'The notice was served on 15 March 21 by post.'))
      .toEqual(UNSUPPORTED)
  })

  it('drops 15 March, 21 against a fact of 15 March 2019', () => {
    expect(kept('The notice was served on 15 March 2019.', 'The notice of 15 March, 21 was served.'))
      .toEqual(UNSUPPORTED)
  })

  it('drops the Hindi short year against another year', () => {
    expect(kept('आदेश १५ मार्च २०१९ को पारित हुआ।', 'आदेश १५ मार्च २१ को पारित हुआ।')).toEqual(UNSUPPORTED)
  })
})

describe('fable review 2: a fact joined to a full end date', () => {
  it('holds "to 2023" when the fact joins 01.04.2021 to 31.03.2023', () => {
    expect(kept('The tenancy ran from 01.04.2021 to 31.03.2023.',
      'The tenancy ran from 01.04.2021 to 2023.')).toEqual([])
  })

  it('holds "from April 2021 to 2023" when the fact joins April 2021 to March 2023', () => {
    expect(kept('The tenancy ran from April 2021 to March 2023.',
      'The tenancy ran from April 2021 to 2023.')).toEqual([])
  })
})

describe('fable review 3: the same range stated elsewhere in the fact', () => {
  it('keeps a both-ends range in brackets', () => {
    expect(kept('The return was filed on 01.04.2022 for the financial year 2022-23.',
      'The return dated 01.04.2022 (2022-23) was filed.')).toEqual([])
  })

  it('keeps a both-ends range after a comma', () => {
    expect(kept('The return was filed on 01.04.2022 for the financial year 2022-23.',
      'The return was filed on 01.04.2022, 2022-23 being the financial year.')).toEqual([])
  })
})

describe('fable review 4: no plain fact number holds an end, and "till/until/through" stay live', () => {
  it('keeps "to 2020" against a case number of 2020 (no fact range)', () => {
    expect(kept('The lease began on 01.04.2019. Writ Petition 1234 of 2020 was filed.',
      'The lease ran from 01.04.2019 to 2020.')).toEqual([])
  })

  it('keeps "-22" against a count of 22 workers (no fact range)', () => {
    expect(kept('The lease began on 01.04.2021. He engaged 22 workers.',
      'The lease ran for 01.04.2021-22.')).toEqual([])
  })

  it.each(['till 2025', 'until 2025', 'through 2025', 'to 2025'])('keeps "from 01.04.2021 %s" as live does', (tail) => {
    expect(kept('The lease began on 01.04.2021.', `The lease ran from 01.04.2021 ${tail}.`)).toEqual([])
  })

  it('keeps a reversed range as live does (no fact range)', () => {
    expect(kept('The lease began on 01.04.2021.', 'The lease ran from 01.04.2021 to 2019.')).toEqual([])
  })
})

describe('ds review 1: a count in a fact is no support for a range end', () => {
  it('keeps "01.04.2019-31" against "31 days" (no fact range)', () => {
    expect(kept('The order of 01.04.2019 gave 31 days to reply.', 'The period 01.04.2019-31 was covered.'))
      .toEqual([])
  })

  it('keeps "01.04.2019-21" against "21 workers" (no fact range)', () => {
    expect(kept('The order of 01.04.2019 gave 21 workers.', 'The period 01.04.2019-21 was covered.'))
      .toEqual([])
  })
})

describe('ds review 2: a dash end after a complete date', () => {
  const fact = 'The lease started on 01.04.2019 and ended in 2020.'
  it('keeps the spaced dash form live keeps', () => {
    expect(kept(fact, 'The lease covered 01.04.2019 - 2020.')).toEqual([])
  })

  it('keeps "to 2020" as live does', () => {
    expect(kept(fact, 'The lease covered 01.04.2019 to 2020.')).toEqual([])
  })

  it('leaves the tight forms dropped, as live drops them (half-read date)', () => {
    expect(kept(fact, 'The lease covered 01.04.2019-2020.')).toEqual(UNSUPPORTED)
    expect(kept(fact, 'The lease covered 01.04.2019–2020.')).toEqual(UNSUPPORTED)
  })
})

describe('a two-digit year after a day and month before a comma, slash or full stop and more digits', () => {
  it('drops the review example against a 2021 fact', () => {
    expect(kept('The tenancy began on 08.03.21 – 2018. Writ Petition 317 of 2023 was filed.',
      'With the suit filed on 8 March, 19, 2029-30, the claim stood.')).toEqual(UNSUPPORTED)
  })

  it('drops "15 March 21, 50,000 rupees" against a 2030 fact', () => {
    expect(kept('The order is dated 15 March 2030. He paid Rs. 50,000 on 15 March 2030.',
      'He paid on 15 March 21, 50,000 rupees.')).toEqual(UNSUPPORTED)
  })

  it('keeps a fact two-digit year before a comma and digits', () => {
    expect(kept('The suit was filed on 22 June 26, 2026-27.', 'The order dated June 2026, 2026-27 was passed.'))
      .toEqual([])
    expect(kept('The order is dated 28 January, 23, 2025-26.', 'The order dated 28-01-2023 was passed.'))
      .toEqual([])
  })
})

describe('the end date joined to a start date is the next date in text order', () => {
  it('drops "to 2023" against a joined "31 March 2021"', () => {
    expect(kept('The lease ran from 01.04.2019 to 31 March 2021.', 'The lease ran from 01.04.2019 to 2023.'))
      .toEqual(UNSUPPORTED)
  })

  it('drops "to 2023" against a joined "31.03.2021"', () => {
    expect(kept('The lease ran from 01.04.2019 to 31.03.2021.', 'The lease ran from 01.04.2019 to 2023.'))
      .toEqual(UNSUPPORTED)
  })

  it('drops "to 2023" against a joined end after "1 April 2019"', () => {
    expect(kept('The lease ran from 1 April 2019 to 31.03.2021.', 'The lease ran from 1 April 2019 to 2023.'))
      .toEqual(UNSUPPORTED)
  })

  it('drops a Hindi "से 2020 तक" against a joined "31 मार्च 2021"', () => {
    expect(kept('पट्टा 01.04.2019 से 31 मार्च 2021 तक था।', 'पट्टा 01.04.2019 से 2020 तक था।'))
      .toEqual(UNSUPPORTED)
  })

  it('keeps the same end in every spelling', () => {
    expect(kept('The lease ran from 01.04.2019 to 31 March 2021.', 'The lease ran from 01.04.2019 to 2021.'))
      .toEqual([])
    expect(kept('पट्टा 01.04.2019 से 31 मार्च 2021 तक था।', 'पट्टा 01.04.2019 से 2021 तक था।')).toEqual([])
  })
})

describe('till, until, through, upto and up to are range words in paragraph and fact', () => {
  const fact = 'The lease ran from 01.04.2019 to 31.03.2021.'
  it.each(['till 2020', 'until 2020', 'through 2020', 'upto 2020', 'up to 2020'])(
    'drops "from 01.04.2019 %s" against a joined end of 2021', (tail) => {
      expect(kept(fact, `The lease ran from 01.04.2019 ${tail}.`)).toEqual(UNSUPPORTED)
    })

  it.each(['till 2021', 'until 2021', 'through 2021', 'upto 2021', 'up to 2021'])(
    'keeps "from 01.04.2019 %s" against a joined end of 2021', (tail) => {
      expect(kept(fact, `The lease ran from 01.04.2019 ${tail}.`)).toEqual([])
    })

  it.each(['till', 'until', 'through', 'upto', 'up to'])('reads "%s" in a fact as a range tail', (word) => {
    expect(kept(`The lease ran from 01.04.2019 ${word} 2020.`, 'The lease ran from 01.04.2019 to 2025.'))
      .toEqual(UNSUPPORTED)
    expect(kept(`The lease ran from 01.04.2019 ${word} 2020.`, 'The lease ran from 01.04.2019 to 2020.'))
      .toEqual([])
  })
})

describe('"2 April 15, 2020" is read as live reads it', () => {
  it('reads 15 April 2020', () => {
    expect(statedDates('The order dated 2 April 15, 2020 was passed.'))
      .toEqual([{ date: { day: 15, month: 4, year: 2020 }, written: 'April 15, 2020' }])
  })

  it('keeps the paragraph when the fact holds 15 April 2020', () => {
    expect(kept('The order is dated 15 April 2020.', 'The order dated 2 April 15, 2020 was passed.')).toEqual([])
  })

  it('drops the paragraph when the fact holds another date', () => {
    expect(kept('The order is dated 2 April 2015.', 'The order dated 2 April 15, 2020 was passed.'))
      .toEqual(UNSUPPORTED)
  })
})

describe('a fact range for the same start date with another end is the one new drop', () => {
  it('drops "01.04.2019-25" against a fact range "01.04.2019-20"', () => {
    expect(kept('For 01.04.2019-20 returns were filed late.', 'For 01.04.2019-25 returns were filed late.'))
      .toEqual(UNSUPPORTED)
  })

  it('drops "से 2025 तक" against a fact "से 2020 तक"', () => {
    expect(kept('पट्टा 01.04.2019 से 2020 तक था।', 'पट्टा 01.04.2019 से 2025 तक था।')).toEqual(UNSUPPORTED)
  })

  it('drops "से 2021 तक" against a fact joined to 31.03.2025', () => {
    expect(kept('पट्टा 01.04.2019 से 31.03.2025 तक था।', 'पट्टा 01.04.2019 से 2021 तक था।')).toEqual(UNSUPPORTED)
  })

  it('drops "to 2021" against a fact range "01.04.2019-20"', () => {
    expect(kept('The lease covered 01.04.2019-20.', 'The lease covered 01.04.2019 to 2021.')).toEqual(UNSUPPORTED)
  })

  it('keeps the same end in another spelling', () => {
    expect(kept('The lease covered 01.04.2019-20.', 'The lease covered 01.04.2019 to 2020.')).toEqual([])
  })

  it('keeps a paragraph whose range the fact states anywhere, though its joined end differs', () => {
    expect(kept('The lease ran from 01.04.2019 to 31.03.2021. The accounts for 2018-19 were audited.',
      'With the suit filed on 01.04.2019, 2018-19 accounts were annexed.')).toEqual([])
    expect(kept('पट्टा 01.04.2019 से 31.03.2025 तक था। वर्ष 2018-19 के लेखे थे।',
      'पट्टा 01.04.2019, 2018-19 के लेखे थे।')).toEqual([])
  })
})

describe('reference number that looks like a date and stands whole in a cited fact', () => {
  it('keeps a letter number the fact holds', () => {
    const text = 'Letter No. 28/36/2020 was issued to the petitioner.'
    expect(kept(text, text)).toEqual([])
  })

  it('keeps Khasra numbers the fact holds', () => {
    const text = 'Khasra Nos. 12/34/56, 14/35/57 were recorded.'
    expect(kept(text, text)).toEqual([])
  })

  it('keeps a four-part letter number whole and reads it whole', () => {
    const text = 'Letter 1/28/36/2020 was issued to the petitioner.'
    expect(statedDates(text)).toEqual([{ date: null, written: '1/28/36/2020' }])
    expect(kept(text, text)).toEqual([])
    expect(kept('Letter 1/28/36/2021 was issued to the petitioner.', text)).toEqual(UNSUPPORTED)
  })

  it('keeps a Hindi letter number the fact holds', () => {
    const text = 'पत्र संख्या 28/36/2020 निर्गत किया गया।'
    expect(kept(text, text)).toEqual([])
  })

  it('still leaves out a different reference number the fact does not hold', () => {
    expect(kept('Letter No. 28/36/2020 was issued to the petitioner.',
      'Letter No. 29/36/2020 was issued to the petitioner.')).toEqual(UNSUPPORTED)
  })

  it('still leaves out a real impossible date no fact holds', () => {
    expect(kept('The order is dated 28.02.2023.', 'The order is dated 31.02.2023.')).toEqual(UNSUPPORTED)
  })
})

describe('a two-digit count after a day and month is no year', () => {
  const fact = 'The order is dated 15 March 2030.'
  it.each([
    'By 15 March, 12 workers had joined the site.',
    'On 15 March 12 workers had joined the site.',
    'At the site on March 15, 12 workers were present.',
    'By 15 March, 12% of the work was done.',
    'On 15 March 12-worker shifts began.',
    'On 15 March, 12 flats were sold.',
    'On 15 March 5 lakh workers were engaged.',
  ])('keeps "%s"', (text) => {
    expect(kept(fact, text)).toEqual([])
  })

  it.each([
    'On 15 March, 12/15 of the site was cleared.',
    'On 15 March, 12, 15 workers were present.',
    'By 15 March, 12.5 lakh workers were engaged.',
  ])('reads "%s" as live does, a comma, slash or full stop before digits never a count', (text) => {
    expect(kept(fact, text)).toEqual(UNSUPPORTED)
  })

  it('reads the count forms as a date with no year', () => {
    for (const text of ['By 15 March, 12% of the work was done.', 'On 15 March 12-worker shifts began.',
      'On 15 March, 12 flats were sold.']) {
      expect({ text, stated: statedDates(text) })
        .toEqual({ text, stated: [{ date: { day: 15, month: 3, year: null }, written: '15 March' }] })
    }
    expect(statedDates('In March, 12 workers were engaged for the repair.'))
      .toEqual([{ date: { day: null, month: 3, year: 2012 }, written: 'March, 12' }])
  })

  it('keeps the year when a comma, slash or full stop comes before more digits', () => {
    for (const text of ['On 15 March, 12/15 of the site was cleared.', 'On 15 March, 12, 15 workers were present.',
      'By 15 March, 12.5 lakh workers were engaged.']) {
      expect({ text, stated: statedDates(text) })
        .toEqual({ text, stated: [{ date: { day: 15, month: 3, year: 2012 }, written: '15 March, 12' }] })
    }
  })

  it('keeps a Hindi two-digit count after a day and month with the date', () => {
    expect(kept('आदेश १५ मार्च २०३० को पारित हुआ।', '१५ मार्च १२ मजदूर आये।')).toEqual([])
  })

  it('still reads a two-digit year after a month when it is no count', () => {
    expect(statedDates('It was passed on 15 March, 12.'))
      .toEqual([{ date: { day: 15, month: 3, year: 2012 }, written: '15 March, 12' }])
    expect(kept('The order is dated 15 March 2012.', 'It was passed on 15 March, 12.')).toEqual([])
    expect(kept('The order is dated 15 March 2030.', 'It was passed on 15 March, 12.')).toEqual(UNSUPPORTED)
    expect(kept('The order is dated 15 March 2012.', 'It was passed on 15 March 2012.')).toEqual([])
    expect(kept('The order is dated 15 March 2030.', 'It was passed on 15 March 2012.')).toEqual(UNSUPPORTED)
  })

  it('refuses a bare two-digit year that differs from the fact, English and Hindi', () => {
    const cases: { fact: string; text: string }[] = [
      { fact: 'The order is dated 15 March 1998.', text: 'It was passed on 15 March,99.' },
      { fact: 'The order is dated 15 March 2030.', text: 'It was passed on 15 March, 12.' },
      { fact: 'The order is dated 13 October 2030.', text: 'It was passed on 13 October 31.' },
      { fact: 'The order is dated 15 March 2030.', text: 'आदेश १५ मार्च ९९ को पारित हुआ।' },
    ]
    for (const { fact: f, text } of cases) {
      expect({ fact: f, text, dropped: kept(f, text) }).toEqual({ fact: f, text, dropped: UNSUPPORTED })
    }
  })
})

describe('a dash before a clause never makes a two-digit year a count', () => {
  it('keeps the fact short year before a spaced em dash and a clause', () => {
    expect(kept('The notice is dated 15 March 21 — the original is annexed.',
      'The notice is dated 15 March 2021.')).toEqual([])
  })

  it('drops a paragraph short year followed by a hyphen and a clause', () => {
    expect(kept('The order is dated 15 March 2019.', 'The order dated 15 March 21 - the original was annexed.'))
      .toEqual(UNSUPPORTED)
  })

  it('reads a range end before a dash and a clause', () => {
    expect(kept('The lease ran from 01.04.2019 to 2021.',
      'The lease ran from 01.04.2019 to 2020 - the original lease is annexed.')).toEqual(UNSUPPORTED)
  })

  it('keeps an attached hyphen before a counted noun a count', () => {
    expect(statedDates('On 15 March 12-worker shifts began.'))
      .toEqual([{ date: { day: 15, month: 3, year: null }, written: '15 March' }])
    expect(kept('The order is dated 15 March 2030.', 'On 15 March 12-worker shifts began.')).toEqual([])
  })

  it('does not count a word between the number and the counted noun', () => {
    expect(statedDates('On 15 March, 12 new workers were hired.'))
      .toEqual([{ date: { day: 15, month: 3, year: 2012 }, written: '15 March, 12' }])
    expect(kept('The order is dated 15 March 2030.', 'On 15 March, 12 new workers were hired.'))
      .toEqual(UNSUPPORTED)
  })
})

describe('a two-digit number after a month alone reads as live does', () => {
  it('keeps a paragraph of March 2012 held by the fact short year', () => {
    expect(kept('In March, 12 flats were sold.', 'In March 2012, 12 flats were sold.')).toEqual([])
  })

  it('drops a month count the fact does not hold, as live does', () => {
    expect(kept('The order is dated 15 March 2030.', 'In March, 12 workers were engaged for the repair.'))
      .toEqual(UNSUPPORTED)
    expect(kept('The order is dated 15 March 2030.', 'In March, 12% of the site was cleared.'))
      .toEqual(UNSUPPORTED)
  })

  it('reads it as a count when the paragraph and the fact share the count and noun', () => {
    expect(kept('The order is dated 15 March 2030. The builder sold 12 flats.', 'In March, 12 flats were sold.'))
      .toEqual([])
    expect(kept('In March, 12 flats were sold.', 'In March, 12 flats were sold.')).toEqual([])
    expect(kept('The order is dated 15 March 2030. The builder sold 13 flats.', 'In March, 12 flats were sold.'))
      .toEqual(UNSUPPORTED)
  })

  it('keeps a fact day-month count readable as live reads it', () => {
    expect(kept('On 15 March 12 flats were sold.', 'On 15 March 2012, 12 flats were sold.')).toEqual([])
  })
})

describe('a half-read or impossible date never swallows a parseable date after it', () => {
  it('keeps a later readable date after an impossible date joined by a dash', () => {
    expect(kept('The earlier order is dated 31.02.2019-15.05.2020.', 'The order dated 15.05.2020 was passed.'))
      .toEqual([])
  })

  it('keeps a later readable date after a half-read joined year', () => {
    expect(kept('The period 01.04.2019-2020-15.05.2020 was noted.', 'The order dated 15.05.2020 was passed.'))
      .toEqual([])
    expect(kept('The entry 31/04/2019/15/05/2020 was made.', 'The order dated 15.05.2020 was passed.'))
      .toEqual([])
  })

  it('reads the later date whole', () => {
    expect(statedDates('The earlier order is dated 31.02.2019-15.05.2020.'))
      .toEqual([{ date: null, written: '31.02.2019' },
        { date: { day: 15, month: 5, year: 2020 }, written: '15.05.2020' }])
  })
})

describe('range words are read in any letter case', () => {
  it('drops a paragraph range whose end differs from a capitalised fact range', () => {
    expect(kept('The lease ran from 01.04.2019 To 2021.', 'The lease ran from 01.04.2019 to 2020.'))
      .toEqual(UNSUPPORTED)
    expect(kept('The lease ran from 01.04.2019 Till 2021.', 'The lease ran from 01.04.2019 Through 2020.'))
      .toEqual(UNSUPPORTED)
    expect(kept('The lease ran from 01.04.2019 Up To 2021.', 'The lease ran from 01.04.2019 UP TO 2020.'))
      .toEqual(UNSUPPORTED)
    expect(kept('The lease ran from 01.04.2019 UPTO 2021.', 'The lease ran from 01.04.2019 Upto 2020.'))
      .toEqual(UNSUPPORTED)
  })

  it('keeps a capitalised paragraph range whose end matches', () => {
    expect(kept('The lease ran from 01.04.2019 to 2021.', 'The lease ran from 01.04.2019 Until 2021.'))
      .toEqual([])
    expect(kept('The lease ran from 01.04.2019 to 2021.', 'The lease ran from 01.04.2019 Up To 2021.'))
      .toEqual([])
  })
})
