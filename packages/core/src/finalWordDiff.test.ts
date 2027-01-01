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
  it('finds no check or other difference on any clean Word-style edit, and only page lines where page numbers were added', () => {
    let withDifference = 0
    for (const one of CLEAN_CASES) {
      const report = compareFinalWord(one.produced, one.word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      if (report.differences.length > 0) withDifference += 1
      expect(report.check, one.id).toBe(0)
      expect(report.other, one.id).toBe(0)
      const hasPageEdit = one.edit === 'page_numbers' || one.edit === 'combined_one'
      if (hasPageEdit) {
        expect(report.differences.length, one.id).toBeGreaterThan(0)
        for (const difference of report.differences) {
          expect(difference.group, one.id).toBe('page')
          expect(difference.reason, one.id).toBe('other')
        }
      } else {
        expect(report.differences, one.id).toEqual([])
      }
      expect(report.page, one.id).toBe(report.differences.filter((one) => one.group === 'page').length)
    }
    expect(withDifference).toBe(CLEAN_CASES.filter((one) => one.edit === 'page_numbers' || one.edit === 'combined_one').length)
  })
})

describe('compareFinalWord: no draft text', () => {
  it('returns { noDraft: true } when the app has no produced text', () => {
    const one = FAULT_CASES[0]!
    expect(compareFinalWord('', one.word, one.facts)).toEqual({ noDraft: true })
    expect(compareFinalWord('   \n\t ', one.word, one.facts)).toEqual({ noDraft: true })
  })
})


describe('compareFinalWord: short numeric lines are listed in group page', () => {
  it('lists a changed short line as removed and added page lines', () => {
    const report = compareFinalWord('The fee\n100\nwas paid', 'The fee\n200\nwas paid', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    expect(report.differences).toMatchObject([
      { change: 'removed', group: 'page', reason: 'other', gone: '100', added: '', line: '100' },
      { change: 'added', group: 'page', reason: 'other', gone: '', added: '200', line: '200' },
    ])
    expect(report.page).toBe(2)
    expect(report.check).toBe(0)
    expect(report.other).toBe(0)
  })

  it('lists a changed number in its own table cell as page lines', () => {
    const report = compareFinalWord('Fees\n100\nCosts\n200', 'Fees\n150\nCosts\n200', { facts: ['100'] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    expect(report.differences).toMatchObject([
      { change: 'removed', group: 'page', gone: '100', added: '', line: '100' },
      { change: 'added', group: 'page', gone: '', added: '150', line: '150' },
    ])
    expect(report.page).toBe(2)
  })

  it('lists changed short lines and roman numerals in group page', () => {
    const twelve = compareFinalWord('The fee\n12\nwas paid', 'The fee\n13\nwas paid', { facts: [] })
    if ('noDraft' in twelve) throw new Error('unexpected noDraft')
    expect(twelve.differences).toHaveLength(2)
    expect(twelve.differences).toMatchObject([
      { change: 'removed', group: 'page', gone: '12', added: '', line: '12' },
      { change: 'added', group: 'page', gone: '', added: '13', line: '13' },
    ])
    const roman = compareFinalWord('A\nIV\nB', 'A\nV\nB', { facts: [] })
    if ('noDraft' in roman) throw new Error('unexpected noDraft')
    expect(roman.differences).toHaveLength(2)
    expect(roman.differences).toMatchObject([
      { change: 'removed', group: 'page', gone: 'IV', added: '', line: 'IV' },
      { change: 'added', group: 'page', gone: '', added: 'V', line: 'V' },
    ])
  })

  it('keeps a lone short line as a draft and lists it in group page instead of noDraft', () => {
    const report = compareFinalWord('100', '200', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    expect(report.differences).toMatchObject([
      { change: 'removed', group: 'page', gone: '100', added: '', line: '100' },
      { change: 'added', group: 'page', gone: '', added: '200', line: '200' },
    ])
  })

  it('lists explicit page lines and the bare number beside them in group page', () => {
    const pages = ['Page 2', '- 3 -', '4', 'पृष्ठ 5']
    const report = compareFinalWord('A\nB', ['A', ...pages, 'B'].join('\n'), { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(pages.length)
    for (let i = 0; i < pages.length; i += 1) {
      expect(report.differences[i]).toMatchObject({
        change: 'added', group: 'page', reason: 'other', added: pages[i], line: pages[i],
      })
    }
    expect(report.page).toBe(pages.length)
  })
})


describe('compareFinalWord: duplicated and new repeated paragraphs are listed', () => {
  it('lists a new paragraph typed twice in the other group when no case name matches', () => {
    const produced = '1. The order was passed.\n2. The fee was kept.'
    const word = `${produced}\nPrayer for costs.\nPrayer for costs.`
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences.length).toBeGreaterThanOrEqual(1)
    expect(report.differences[0]).toMatchObject({ change: 'added', group: 'other', reason: 'other' })
    expect(report.differences[0]!.added).toContain('Prayer for costs.')
  })

  it('lists a duplicated paragraph in the Word file', () => {
    const produced = 'The fee was kept.\nThe order was passed.'
    const word = 'The fee was kept.\nThe fee was kept.\nThe order was passed.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'added', group: 'other', reason: 'other' })
    expect(report.differences[0]!.added).toContain('fee was kept.')
  })

  it('lists a repeated first-line word added next to itself', () => {
    const report = compareFinalWord('Alpha\nBeta', 'Alpha\nAlpha\nBeta', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'added', added: 'Alpha' })
  })

  it('lists a copied paragraph equal to another paragraph in the Word file', () => {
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
    expect(report.differences).toHaveLength(2)
    for (const difference of report.differences) {
      expect(difference).toMatchObject({ change: 'added' })
      expect(difference.added).toContain('IN THE HIGH COURT')
    }
  })

  it('lists a copied paragraph equal to a middle paragraph and a removed copy', () => {
    const added = compareFinalWord('A line.\nB line.\nC line.', 'A line.\nB line.\nB line.\nC line.', { facts: [] })
    if ('noDraft' in added) throw new Error('unexpected noDraft')
    expect(added.differences).toHaveLength(1)
    expect(added.differences[0]).toMatchObject({ change: 'added' })
    expect(added.differences[0]!.added).toContain('B line.')
    const removed = compareFinalWord('A line.\nB line.\nB line.\nC line.', 'A line.\nB line.\nC line.', { facts: [] })
    if ('noDraft' in removed) throw new Error('unexpected noDraft')
    expect(removed.differences).toHaveLength(1)
    expect(removed.differences[0]).toMatchObject({ change: 'removed' })
    expect(removed.differences[0]!.gone.split(' ').sort()).toEqual(['B', 'line.'])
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
  it('puts a changed Hindi name in check as a name when it is in the case list', () => {
    const report = compareFinalWord(
      '1. याचिकाकर्ता मीरा कुलकर्णी की दुकान बाज़ार में है।',
      '1. याचिकाकर्ता राधिका मेनन की दुकान बाज़ार में है।',
      { facts: [], names: ['मीरा कुलकर्णी'] },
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

describe('compareFinalWord: a court heading repeated at page starts is listed', () => {
  it('lists a court heading repeated at page starts in English and Hindi', () => {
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
    expect(reportEn.differences).toHaveLength(3)
    for (const difference of reportEn.differences) {
      expect(difference).toMatchObject({ change: 'added' })
      expect(difference.added).toContain('IN THE HIGH COURT')
    }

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
    expect(reportHi.differences).toHaveLength(3)
    for (const difference of reportHi.differences) {
      expect(difference).toMatchObject({ change: 'added' })
      expect(difference.added).toContain('माननीय उच्च न्यायालय')
    }
  })
})

describe('compareFinalWord: name only from the case list, no word list or capital rule', () => {
  it('puts a changed capitalised word in the other group when it is not a case name', () => {
    const report = compareFinalWord('1. Ravi Kumar signed.', '1. Rohan Mehta signed.', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    expect(report.differences).toMatchObject([
      { change: 'removed', group: 'other', reason: 'other', gone: '1. Ravi Kumar signed.', added: '', line: '1. Ravi Kumar signed.' },
      { change: 'added', group: 'other', reason: 'other', gone: '', added: '1. Rohan Mehta signed.', line: '1. Rohan Mehta signed.' },
    ])
    expect(report.check).toBe(0)
    expect(report.other).toBe(2)
  })

  it('puts a changed word in check as a name when it is in the case list', () => {
    const report = compareFinalWord('1. Ravi Kumar signed.', '1. Rohan Mehta signed.', { facts: [], names: ['Ravi Kumar', 'R. Kumar'] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    expect(report.differences[0]).toMatchObject({ change: 'removed', group: 'check', reason: 'name', gone: '1. Ravi Kumar signed.' })
    expect(report.differences[1]).toMatchObject({ change: 'added', group: 'other', reason: 'other', added: '1. Rohan Mehta signed.' })
  })

  it('puts a changed single Hindi word in check as a name only when the case list holds it', () => {
    const listed = compareFinalWord('1. राम ने कहा।', '1. श्याम ने कहा।', { facts: [], names: ['राम'] })
    if ('noDraft' in listed) throw new Error('unexpected noDraft')
    expect(listed.differences).toHaveLength(1)
    expect(listed.differences[0]).toMatchObject({ change: 'changed', group: 'check', reason: 'name' })
    const unlisted = compareFinalWord('1. राम ने कहा।', '1. श्याम ने कहा।', { facts: [] })
    if ('noDraft' in unlisted) throw new Error('unexpected noDraft')
    expect(unlisted.differences).toHaveLength(1)
    expect(unlisted.differences[0]).toMatchObject({ change: 'changed', group: 'other', reason: 'other' })
  })

  it('puts every word not a case name in the other group', () => {
    for (const [produced, word] of [
      ['1. आज बैठक हुई।', '1. आज सभा हुई।'],
      ['1. The order was passed.', '1. The order was carried.'],
      ['1. The High Court recorded it.', '1. The district forum recorded it.'],
    ] as const) {
      const report = compareFinalWord(produced, word, { facts: [] })
      if ('noDraft' in report) throw new Error('unexpected noDraft')
      expect(report.differences[0], produced).toMatchObject({ group: 'other', reason: 'other' })
    }
  })
})

describe('compareFinalWord: quotes and dashes are equal only inside the comparison', () => {
  it('shows the smart quotes of the Word line as the file has them', () => {
    const report = compareFinalWord(
      'The clerk wrote "sealed" on it.',
      'The clerk wrote \u201Csealed\u201D on the copy.',
      { facts: [] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'changed', gone: 'it.', added: 'the copy.',
      line: 'The clerk wrote \u201Csealed\u201D on the copy.',
    })
  })

  it('shows the smart quotes of an added line as the file has them', () => {
    const report = compareFinalWord(
      'The order was passed.',
      'The order was passed.\nThe clerk wrote \u201Csealed\u201D on it.',
      { facts: [] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'added', added: 'The clerk wrote \u201Csealed\u201D on it.',
    })
  })

  it('shows a smart-quoted removed word as the draft has it', () => {
    const report = compareFinalWord(
      'The clerk wrote \u201Csealed\u201D on it.',
      'The clerk wrote on it.',
      { facts: [] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'removed', gone: '\u201Csealed\u201D',
    })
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

describe('compareFinalWord: an added run of two paragraphs reports each new paragraph', () => {
  it('reports a duplicated first line and the new line after it as two added paragraphs', () => {
    const produced = 'The fee was kept.\nThe order was passed.'
    const word = 'The fee was kept.\nThe fee was kept.\nMore words here.\nThe order was passed.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    expect(report.differences).toMatchObject([
      { change: 'added', group: 'other', added: 'The fee was kept.', line: 'The fee was kept.' },
      { change: 'added', group: 'other', added: 'More words here.', line: 'More words here.' },
    ])
  })

  it('reports a new line after a repeated first line at the end as two added paragraphs', () => {
    const produced = 'The fee was kept.\nThe order was passed.'
    const word = 'The fee was kept.\nThe order was passed.\nThe fee was kept.\nMore words here.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    expect(report.differences).toMatchObject([
      { change: 'added', group: 'other', added: 'The fee was kept.', line: 'The fee was kept.' },
      { change: 'added', group: 'other', added: 'More words here.', line: 'More words here.' },
    ])
  })
})

describe('compareFinalWord: a body paragraph shaped like a page line is listed in group page', () => {
  it('lists an added page-shaped paragraph in English and Hindi', () => {
    const cases = [
      { produced: '1. The order was passed.', word: '1. The order was passed.\nPage 2', added: 'Page 2' },
      { produced: '1. The order was passed.', word: '1. The order was passed.\n- 5', added: '- 5' },
      { produced: '1. The order was passed.', word: '1. The order was passed.\n5 of 10', added: '5 of 10' },
      { produced: '1. The order was passed.\nPage 2', word: '1. The order was passed.\n5\nPage 2', added: '5' },
      { produced: '1. आदेश पारित हुआ।', word: '1. आदेश पारित हुआ।\nपृष्ठ २', added: 'पृष्ठ २' },
      { produced: '1. आदेश पारित हुआ।', word: '1. आदेश पारित हुआ।\n- ५', added: '- ५' },
      { produced: '1. आदेश पारित हुआ।', word: '1. आदेश पारित हुआ।\n५ / १०', added: '५ / १०' },
      { produced: '1. आदेश पारित हुआ।\nपृष्ठ २', word: '1. आदेश पारित हुआ।\n५\nपृष्ठ २', added: '५' },
    ] as const
    for (const one of cases) {
      const report = compareFinalWord(one.produced, one.word, { facts: [] })
      if ('noDraft' in report) throw new Error('unexpected noDraft')
      expect(report.differences, one.added).toHaveLength(1)
      expect(report.differences[0], one.added).toMatchObject({
        change: 'added', group: 'page', added: one.added, line: one.added,
      })
      expect(report.page, one.added).toBe(1)
      expect(report.check, one.added).toBe(0)
      expect(report.other, one.added).toBe(0)
    }
  })

  it('lists an added paragraph that is only the same page line in Hindi digits', () => {
    const report = compareFinalWord('1. आदेश पारित हुआ।', '1. आदेश पारित हुआ।\n२', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]!.group).toBe('page')
    expect(report.differences[0]!.added).toBe('२')
    expect(report.differences[0]!.line).toBe('२')
  })
})

describe('compareFinalWord: a copied paragraph is one added difference quoting itself', () => {
  it('quotes the copied paragraph alone and not the unchanged line before it', () => {
    const produced = 'A line.\nB line.\nC line.\nD line.'
    const word = 'A line.\nB line.\nC line.\nA line.\nD line.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]!.change).toBe('added')
    expect(report.differences[0]!.added).toBe('A line.')
    expect(report.differences[0]!.line).toBe('A line.')
    const hindi = compareFinalWord(
      'एक पंक्ति।\nदो पंक्ति।\nतीन पंक्ति।\nचार पंक्ति।',
      'एक पंक्ति।\nदो पंक्ति।\nतीन पंक्ति।\nएक पंक्ति।\nचार पंक्ति।',
      { facts: [] },
    )
    if ('noDraft' in hindi) throw new Error('unexpected noDraft')
    expect(hindi.differences).toHaveLength(1)
    expect(hindi.differences[0]!.added).toBe('एक पंक्ति।')
    expect(hindi.differences[0]!.line).toBe('एक पंक्ति।')
  })

  it('lists two copied numbered paragraphs as two added differences of one paragraph each', () => {
    const produced = '1. First para.\n2. Second para.\n3. Third para.\n4. Fourth para.'
    const word = '1. First para.\n2. Second para.\n1. First para.\n3. Third para.\n1. First para.\n4. Fourth para.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    for (const difference of report.differences) {
      expect(difference.change).toBe('added')
      expect(difference.added).toBe('1. First para.')
      expect(difference.line).toBe('1. First para.')
    }
    const hindi = compareFinalWord(
      '1. पहला पैरा।\n2. दूसरा पैरा।\n3. तीसरा पैरा।\n4. चौथा पैरा।',
      '1. पहला पैरा।\n2. दूसरा पैरा।\n1. पहला पैरा।\n3. तीसरा पैरा।\n1. पहला पैरा।\n4. चौथा पैरा।',
      { facts: [] },
    )
    if ('noDraft' in hindi) throw new Error('unexpected noDraft')
    expect(hindi.differences).toHaveLength(2)
    for (const difference of hindi.differences) {
      expect(difference.added).toBe('1. पहला पैरा।')
      expect(difference.line).toBe('1. पहला पैरा।')
    }
  })

  it('lists two copied unnumbered paragraphs each as its own added difference', () => {
    const produced = 'A line.\nB line.\nC line.\nD line.'
    const word = 'A line.\nB line.\nA line.\nC line.\nA line.\nD line.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(2)
    for (const difference of report.differences) {
      expect(difference.change).toBe('added')
      expect(difference.added).toBe('A line.')
      expect(difference.line).toBe('A line.')
    }
    const hindi = compareFinalWord(
      'एक पंक्ति।\nदो पंक्ति।\nतीन पंक्ति।\nचार पंक्ति।',
      'एक पंक्ति।\nदो पंक्ति।\nएक पंक्ति।\nतीन पंक्ति।\nएक पंक्ति।\nचार पंक्ति।',
      { facts: [] },
    )
    if ('noDraft' in hindi) throw new Error('unexpected noDraft')
    expect(hindi.differences).toHaveLength(2)
    for (const difference of hindi.differences) {
      expect(difference.change).toBe('added')
      expect(difference.added).toBe('एक पंक्ति।')
      expect(difference.line).toBe('एक पंक्ति।')
    }
  })
})

describe('compareFinalWord: the shown line is the raw paragraph of the file', () => {
  it('shows a line with two numbered paragraphs exactly as the file has it', () => {
    const report = compareFinalWord(
      '1. Alpha beta. 2. Gamma delta.',
      '1. Alpha beta. 2. Gamma theta.',
      { facts: [] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({
      change: 'changed', group: 'other', reason: 'other', gone: 'delta.', added: 'theta.',
    })
    expect(report.differences[0]!.line).toBe('1. Alpha beta. 2. Gamma theta.')
    const hindi = compareFinalWord(
      '1. अल्फा बीटा। 2. गामा डेल्टा।',
      '1. अल्फा बीटा। 2. गामा थीटा।',
      { facts: [] },
    )
    if ('noDraft' in hindi) throw new Error('unexpected noDraft')
    expect(hindi.differences).toHaveLength(1)
    expect(hindi.differences[0]!.line).toBe('1. अल्फा बीटा। 2. गामा थीटा।')
    expect(hindi.differences[0]!.gone).toBe('डेल्टा।')
    expect(hindi.differences[0]!.added).toBe('थीटा।')
  })

  it('shows the whole line holding the added words and never strips a typed label', () => {
    const report = compareFinalWord('1. The order was passed.', '5 1. The order was passed.', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'added', added: '5 1.' })
    expect(report.differences[0]!.line).toBe('5 1. The order was passed.')
    const hindi = compareFinalWord('1. आदेश पारित हुआ।', '5 1. आदेश पारित हुआ।', { facts: [] })
    if ('noDraft' in hindi) throw new Error('unexpected noDraft')
    expect(hindi.differences).toHaveLength(1)
    expect(hindi.differences[0]!.added).toBe('5 1.')
    expect(hindi.differences[0]!.line).toBe('5 1. आदेश पारित हुआ।')
  })
})

describe('compareFinalWord: a split, a join, renumbering and smart quotes name nothing', () => {
  it('names nothing for a split of a paragraph into two lines and the join back', () => {
    const pairs = [
      ['1. Alpha beta gamma delta.', '1. Alpha beta\ngamma delta.'],
      ['1. अल्फा बीटा गामा डेल्टा।', '1. अल्फा बीटा\nगामा डेल्टा।'],
      ['1. Alpha beta\ngamma delta.', '1. Alpha beta gamma delta.'],
      ['1. अल्फा बीटा\nगामा डेल्टा।', '1. अल्फा बीटा गामा डेल्टा।'],
    ] as const
    for (const [produced, word] of pairs) {
      const report = compareFinalWord(produced, word, { facts: [] })
      if ('noDraft' in report) throw new Error('unexpected noDraft')
      expect(report.differences, produced).toEqual([])
    }
  })

  it('names nothing for renumbering in English and Hindi', () => {
    const pairs = [
      ['1. Alpha beta.\n2. Gamma delta.', '12. Alpha beta.\n13. Gamma delta.'],
      ['१. अल्फा बीटा।\n२. गामा डेल्टा।', '१२. अल्फा बीटा।\n१३. गामा डेल्टा।'],
    ] as const
    for (const [produced, word] of pairs) {
      const report = compareFinalWord(produced, word, { facts: [] })
      if ('noDraft' in report) throw new Error('unexpected noDraft')
      expect(report.differences, produced).toEqual([])
    }
  })

  it('names nothing for smart quotes and keeps the file quotes in the shown words', () => {
    for (const [produced, word] of [
      ['The clerk wrote "sealed" on it.', 'The clerk wrote \u201Csealed\u201D on it.'],
      ['क्लर्क ने "सील" लिखा।', 'क्लर्क ने \u201Cसील\u201D लिखा।'],
    ] as const) {
      const report = compareFinalWord(produced, word, { facts: [] })
      if ('noDraft' in report) throw new Error('unexpected noDraft')
      expect(report.differences, produced).toEqual([])
    }
    const changed = compareFinalWord(
      'The clerk wrote "sealed" on it.',
      'The clerk wrote \u201Csealed\u201D on the copy.',
      { facts: [] },
    )
    if ('noDraft' in changed) throw new Error('unexpected noDraft')
    expect(changed.differences).toHaveLength(1)
    expect(changed.differences[0]!.line).toBe('The clerk wrote \u201Csealed\u201D on the copy.')
  })
})
