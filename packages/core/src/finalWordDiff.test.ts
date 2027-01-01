// Rules of compareFinalWord on the invented set: 60 faults and 1,120 clean Word-style edits.
import { describe, expect, it } from 'vitest'
import { compareFinalWord } from './finalWordDiff'
import type { ConfirmedFacts } from './finalWordDiff'
import { CLEAN_CASES, FAULT_CASES, PAPER_TYPES } from './finalWordDiff.cases'

describe('finalWordDiff.cases: the invented set', () => {
  it('holds 60 faults, one per paper, every paper type, and 1,120 clean cases', () => {
    expect(FAULT_CASES).toHaveLength(60)
    expect(new Set(FAULT_CASES.map((one) => one.produced + one.word)).size).toBe(60)
    expect(new Set(FAULT_CASES.map((one) => one.paperType)).size).toBe(PAPER_TYPES.length)
    expect(CLEAN_CASES).toHaveLength(1120)
    for (const type of PAPER_TYPES) {
      expect(FAULT_CASES.some((one) => one.paperType === type)).toBe(true)
      expect(CLEAN_CASES.some((one) => one.paperType === type)).toBe(true)
    }
    expect(FAULT_CASES.some((one) => one.lang === 'hi')).toBe(true)
    expect(CLEAN_CASES.some((one) => one.lang === 'hi')).toBe(true)
    const counts: Record<string, number> = {}
    for (const one of FAULT_CASES) counts[one.kind] = (counts[one.kind] ?? 0) + 1
    expect(counts).toEqual({ name: 10, section: 10, date: 10, amount: 10, side: 5, not: 5, relief: 5, other: 5 })
  })
})

describe('compareFinalWord: the 60 faults', () => {
  it('lists every fault with its line, its group and its reason', () => {
    let listed = 0
    let check = 0
    for (const one of FAULT_CASES) {
      const report = compareFinalWord(one.produced, one.word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      expect(report.differences, one.id).toHaveLength(1)
      const difference = report.differences[0]!
      expect(difference.line, one.id).toBe(one.expectedLine)
      expect(difference.group, one.id).toBe(one.expectedGroup)
      expect(difference.reason, one.id).toBe(one.expectedReason)
      if (difference.group === 'check') check += 1
      expect(difference.notInFacts, one.id).toBe(true)
      listed += 1
    }
    expect(listed).toBe(60)
    expect(check).toBeGreaterThanOrEqual(55)
  })

  it('lists every Hindi fault in its expected group as well', () => {
    const hindi = FAULT_CASES.filter((one) => one.lang === 'hi')
    expect(hindi.length).toBeGreaterThan(0)
    expect(hindi.some((one) => one.kind === 'name')).toBe(true)
    expect(hindi.some((one) => one.kind === 'other')).toBe(true)
    for (const one of hindi) {
      const report = compareFinalWord(one.produced, one.word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      expect(report.differences.length, one.id).toBe(1)
      expect(report.differences[0]!.group, one.id).toBe(one.expectedGroup)
      expect(report.differences[0]!.reason, one.id).toBe(one.expectedReason)
      expect(report.differences[0]!.line, one.id).toBe(one.expectedLine)
    }
  })

  it('marks a new value that is among the confirmed facts as in facts', () => {
    const one = FAULT_CASES.find((each) => each.kind === 'name')!
    const unknownReport = compareFinalWord(one.produced, one.word, { facts: [] })
    if ('noDraft' in unknownReport) throw new Error('unexpected noDraft')
    expect(unknownReport.differences).toHaveLength(1)
    expect(unknownReport.differences[0]!.notInFacts).toBe(true)
    const added = unknownReport.differences[0]!.added
    const known: ConfirmedFacts = { facts: [`The new value is ${added}.`] }
    const knownReport = compareFinalWord(one.produced, one.word, known)
    if ('noDraft' in knownReport) throw new Error('unexpected noDraft')
    expect(knownReport.differences[0]!.notInFacts).toBe(false)
  })
})

describe('compareFinalWord: the 1,120 clean cases', () => {
  it('finds no difference on any clean Word-style edit', () => {
    let withDifference = 0
    for (const one of CLEAN_CASES) {
      const report = compareFinalWord(one.produced, one.word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      if (report.differences.length > 0) withDifference += 1
      expect(report.differences, one.id).toEqual([])
      expect(report.check, one.id).toBe(0)
      expect(report.other, one.id).toBe(0)
    }
    expect(withDifference).toBe(0)
  })
})

describe('compareFinalWord: no draft text', () => {
  it('returns { noDraft: true } when the app has no produced text', () => {
    const one = FAULT_CASES[0]!
    expect(compareFinalWord('', one.word, one.facts)).toEqual({ noDraft: true })
    expect(compareFinalWord('   \n\t ', one.word, one.facts)).toEqual({ noDraft: true })
  })
})


describe('compareFinalWord: short numeric lines are content, not page numbers', () => {
  it('lists a changed amount alone on a line', () => {
    const report = compareFinalWord('The fee\n100\nwas paid', 'The fee\n200\nwas paid', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'changed', group: 'check', reason: 'amount', gone: '100', added: '200', line: '200',
    })
  })

  it('lists a changed number in its own table cell', () => {
    const report = compareFinalWord('Fees\n100\nCosts\n200', 'Fees\n150\nCosts\n200', { facts: ['100'] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'changed', group: 'check', reason: 'amount', gone: '100', added: '150', line: '150', notInFacts: true,
    })
  })

  it('lists changed short lines and roman numerals', () => {
    const twelve = compareFinalWord('The fee\n12\nwas paid', 'The fee\n13\nwas paid', { facts: [] })
    if ('noDraft' in twelve) throw new Error('unexpected noDraft')
    expect(twelve.differences).toHaveLength(1)
    expect(twelve.differences[0]).toMatchObject({ change: 'changed', gone: '12', added: '13' })
    const roman = compareFinalWord('A\nIV\nB', 'A\nV\nB', { facts: [] })
    if ('noDraft' in roman) throw new Error('unexpected noDraft')
    expect(roman.differences).toHaveLength(1)
    expect(roman.differences[0]).toMatchObject({ change: 'changed', gone: 'IV', added: 'V' })
  })

  it('keeps a lone short line as a draft instead of noDraft', () => {
    const report = compareFinalWord('100', '200', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'changed', gone: '100', added: '200', group: 'check' })
  })

  it('still ignores explicit page lines and the bare number beside them', () => {
    const words = ['A', 'Page 2', '- 3 -', '4', 'पृष्ठ 5', 'B']
    const report = compareFinalWord('A\nB', words.join('\n'), { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toEqual([])
  })
})


describe('compareFinalWord: duplicated and new repeated paragraphs are listed', () => {
  it('lists a new paragraph typed twice', () => {
    const produced = '1. The order was passed.\n2. The fee was kept.'
    const word = `${produced}\nPrayer for costs.\nPrayer for costs.`
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences.length).toBeGreaterThanOrEqual(1)
    expect(report.differences[0]).toMatchObject({ change: 'added', group: 'check', reason: 'name' })
    expect(report.differences[0]!.added).toContain('Prayer for costs.')
  })

  it('lists a duplicated paragraph in the Word file', () => {
    const produced = 'The fee was kept.\nThe order was passed.'
    const word = 'The fee was kept.\nThe fee was kept.\nThe order was passed.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'added', group: 'check' })
    expect(report.differences[0]!.added).toContain('fee was kept.')
  })

  it('lists a repeated first-line word added next to itself', () => {
    const report = compareFinalWord('Alpha\nBeta', 'Alpha\nAlpha\nBeta', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'added', added: 'Alpha' })
  })

  it('still drops a running header repeated elsewhere in the Word file', () => {
    const produced = 'IN THE HIGH COURT\n1. The order was passed.\n2. The fee was kept.\n3. Costs were awarded.\n4. The copy is filed.'
    const word = [
      'IN THE HIGH COURT',
      '1. The order was passed.',
      'IN THE HIGH COURT',
      '2. The fee was kept.',
      '3. Costs were awarded.',
      'IN THE HIGH COURT',
      '4. The copy is filed.',
    ].join('\n')
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toEqual([])
  })
})


describe('compareFinalWord: large texts stay inside memory', () => {
  it('compares two 4,500-word texts that differ throughout', () => {
    const produced = Array.from({ length: 4500 }, (_, i) => `word${i}`).join(' ')
    const word = Array.from({ length: 4500 }, (_, i) => `other${i}`).join(' ')
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences.length).toBeGreaterThan(0)
    const gone = report.differences.flatMap((one) => one.gone.split(' ').filter((part) => part !== ''))
    const added = report.differences.flatMap((one) => one.added.split(' ').filter((part) => part !== ''))
    expect(gone).toHaveLength(4500)
    expect(added).toHaveLength(4500)
  }, 30000)
})


describe('compareFinalWord: Hindi name and ordinary word faults', () => {
  it('puts a changed Hindi name in check as a name', () => {
    const report = compareFinalWord(
      '1. याचिकाकर्ता मीरा कुलकर्णी की दुकान बाज़ार में है।',
      '1. याचिकाकर्ता राधिका मेनन की दुकान बाज़ार में है।',
      { facts: [] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'changed', group: 'check', reason: 'name', gone: 'मीरा कुलकर्णी', added: 'राधिका मेनन',
    })
    expect(report.check).toBe(1)
    expect(report.other).toBe(0)
  })

  it('keeps a changed Hindi ordinary word folded as other', () => {
    const report = compareFinalWord(
      '1. शुल्क खजाने में रखा गया।',
      '1. शुल्क खजाने में धरा गया।',
      { facts: [] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'changed', group: 'other', reason: 'other' })
  })
})


describe('compareFinalWord: confirmed amounts with thousands separators', () => {
  it('matches a confirmed amount when Word drops the comma', () => {
    const report = compareFinalWord(
      'The fee was Rs. 40,000/-.',
      'The fee was Rs. 40000/-.',
      { facts: ['The fee was Rs. 40,000/-.'] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'changed', group: 'check', reason: 'amount',
      gone: '40,000/-.', added: '40000/-.', notInFacts: false,
    })
  })

  it('matches an Indian grouped amount written without commas', () => {
    const report = compareFinalWord(
      'The sum was Rs. 1,20,000/-.',
      'The sum was Rs. 120000/-.',
      { facts: ['Rs. 1,20,000'] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences[0]!.notInFacts).toBe(false)
  })
})


describe('compareFinalWord: removed items and notInFacts', () => {
  it('does not mark a removed confirmed date as not in facts', () => {
    const report = compareFinalWord(
      '1. Order dated 03.01.2030',
      '1. Order dated',
      { facts: ['03.01.2030'] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'removed', group: 'check', reason: 'date', gone: '03.01.2030', added: '', notInFacts: false,
    })
  })
})


describe('compareFinalWord: defensive fact input and Hindi मत', () => {
  it('skips a non-string fact entry instead of throwing', () => {
    const report = compareFinalWord('A b', 'A c', { facts: [undefined as unknown as string] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'changed', gone: 'b', added: 'c' })
  })

  it('treats a changed Hindi opinion word as an ordinary change', () => {
    const report = compareFinalWord('1. मेरा मत यह है।', '1. मेरा विचार यह है।', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'changed', group: 'other', reason: 'other' })
  })
})

describe('compareFinalWord: ordinary Hindi word changes outside the closed list stay folded', () => {
  it('keeps a changed ordinary Hindi word in the other group as reason other', () => {
    const pairs: readonly (readonly [string, string])[] = [
      ['1. आज बैठक हुई।', '1. आज सभा हुई।'],
      ['1. किताब मेज़ पर है।', '1. पुस्तक मेज़ पर है।'],
      ['1. खर्च लिखा गया।', '1. लागत लिखा गया।'],
    ]
    for (const pair of pairs) {
      const report = compareFinalWord(pair[0], pair[1], { facts: [] })
      if ('noDraft' in report) throw new Error('unexpected noDraft')
      expect(report.differences, pair[0]).toHaveLength(1)
      expect(report.differences[0], pair[0]).toMatchObject({
        change: 'changed', group: 'other', reason: 'other',
      })
      expect(report.check, pair[0]).toBe(0)
      expect(report.other, pair[0]).toBe(1)
    }
  })
})

describe('compareFinalWord: a running header that differs from the first line', () => {
  it('drops a court header repeated at page starts in English and Hindi', () => {
    const producedEn = [
      '1. The order was passed.',
      '2. The fee was kept.',
      '3. Costs were awarded.',
      '4. The copy is filed.',
    ].join('\n')
    const wordEn = [
      'IN THE HIGH COURT',
      '1. The order was passed.',
      'IN THE HIGH COURT',
      '2. The fee was kept.',
      '3. Costs were awarded.',
      'IN THE HIGH COURT',
      '4. The copy is filed.',
    ].join('\n')
    const reportEn = compareFinalWord(producedEn, wordEn, { facts: [] })
    if ('noDraft' in reportEn) throw new Error('unexpected noDraft')
    expect(reportEn).toEqual({ differences: [], check: 0, other: 0 })

    const producedHi = [
      '1. आदेश पारित हुआ।',
      '2. शुल्क खजाने में रखा गया।',
      '3. लागत दी गई।',
      '4. प्रति दाखिल की गई।',
    ].join('\n')
    const wordHi = [
      'माननीय उच्च न्यायालय',
      '1. आदेश पारित हुआ।',
      'माननीय उच्च न्यायालय',
      '2. शुल्क खजाने में रखा गया।',
      '3. लागत दी गई।',
      'माननीय उच्च न्यायालय',
      '4. प्रति दाखिल की गई।',
    ].join('\n')
    const reportHi = compareFinalWord(producedHi, wordHi, { facts: [] })
    if ('noDraft' in reportHi) throw new Error('unexpected noDraft')
    expect(reportHi).toEqual({ differences: [], check: 0, other: 0 })
  })
})

describe('compareFinalWord: a confirmed amount written with Rs. joined, a closing dash or paise', () => {
  it('matches Rs.40,000/- written without a space or commas', () => {
    const report = compareFinalWord(
      'The fee was Rs.40,000/-.',
      'The fee was Rs.40000/-.',
      { facts: ['The fee was Rs.40,000/-.'] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'changed', group: 'check', reason: 'amount', gone: 'Rs.40,000/-.', added: 'Rs.40000/-.',
      notInFacts: false,
    })
  })

  it('matches a confirmed amount with paise when Word drops the commas', () => {
    const report = compareFinalWord(
      'The fee was Rs. 1,20,000.50',
      'The fee was Rs. 120000.50',
      { facts: ['Rs. 1,20,000.50'] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'changed', group: 'check', reason: 'amount', notInFacts: false,
    })
  })
})

describe('compareFinalWord: a new paragraph equal to the first line is listed', () => {
  it('lists one extra copy of the first line at the end', () => {
    const produced = 'The fee was kept.\nThe order was passed.'
    const word = `${produced}\nThe fee was kept.`
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'added' })
    expect(report.differences[0]!.added).toContain('The fee was kept.')
  })

  it('lists two extra copies of the first line at the end', () => {
    const produced = 'Prayer for costs.\n1. The order was passed.'
    const word = `${produced}\nPrayer for costs.\nPrayer for costs.`
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences.length).toBeGreaterThanOrEqual(1)
    expect(report.differences.map((one) => one.added).join(' ')).toContain('Prayer for costs.')
  })

  it('lists both extra copies of a numbered first paragraph', () => {
    const produced = '1. First para.\n2. Second para.\n3. Third para.\n4. Fourth para.'
    const word = [
      '1. First para.',
      '2. Second para.',
      '1. First para.',
      '3. Third para.',
      '1. First para.',
      '4. Fourth para.',
    ].join('\n')
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    for (const difference of report.differences) {
      expect(difference).toMatchObject({ change: 'added' })
      expect(difference.added).toContain('First para.')
    }
  })

  it('lists both extra copies of an unnumbered first paragraph', () => {
    const produced = 'A line.\nB line.\nC line.\nD line.'
    const word = 'A line.\nB line.\nA line.\nC line.\nA line.\nD line.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    for (const difference of report.differences) {
      expect(difference).toMatchObject({ change: 'added' })
      expect(difference.added).toContain('A line.')
    }
  })
})

describe('compareFinalWord: an added hunk spanning two lines reports both new lines', () => {
  it('reports a duplicated first line and the new line after it together', () => {
    const produced = 'The fee was kept.\nThe order was passed.'
    const word = 'The fee was kept.\nThe fee was kept.\nMore words here.\nThe order was passed.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    const added = report.differences.map((one) => one.added).join(' ')
    expect(added).toContain('More words here.')
    expect(added).toContain('The fee was kept.')
  })

  it('reports a new line after a repeated first line at the end', () => {
    const produced = 'The fee was kept.\nThe order was passed.'
    const word = 'The fee was kept.\nThe order was passed.\nThe fee was kept.\nMore words here.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    const added = report.differences.map((one) => one.added).join(' ')
    expect(added).toContain('More words here.')
  })
})
