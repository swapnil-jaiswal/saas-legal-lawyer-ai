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
    expect(report.differences[0]).toMatchObject({ change: 'added', group: 'check', added: 'The fee was kept.' })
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


describe('compareFinalWord: ordinary Hindi word changes are folded as other', () => {
  it('keeps changed ordinary Hindi words out of the check list', () => {
    const pairs: readonly (readonly [string, string])[] = [
      ['1. अदालत में सुनवाई गया।', '1. अदालत में सुनवायी गया।'],
      ['1. उसने कहा गया।', '1. उसने बोला गया।'],
      ['1. यह दस्तावेज़ पढ़ा गया।', '1. यह कागज़ पढ़ा गया।'],
      ['1. नियम के अनुसार है।', '1. नियम के मुताबिक है।'],
      ['1. न्यायालय के समक्ष रखा।', '1. न्यायालय के सामने रखा।'],
    ];
    for (const one of pairs) {
      const report = compareFinalWord(one[0], one[1], { facts: [] })
      if ('noDraft' in report) throw new Error('unexpected noDraft')
      expect(report.differences, one[0]).toHaveLength(1)
      expect(report.differences[0], one[0]).toMatchObject({ change: 'changed', group: 'other', reason: 'other' })
      expect(report.check, one[0]).toBe(0)
      expect(report.other, one[0]).toBe(1)
    }
  })

  it('keeps an ordinary Hindi word change folded for every paper type', () => {
    for (const type of PAPER_TYPES) {
      const produced = `1. ${type} के अनुसार सुनवाई गया।`
      const word = `1. ${type} के अनुसार सुनवायी गया।`
      const report = compareFinalWord(produced, word, { facts: [] })
      if ('noDraft' in report) throw new Error('unexpected noDraft')
      expect(report.differences.length, type).toBeGreaterThanOrEqual(1)
      for (const difference of report.differences) {
        expect(difference.group, `${type} ${difference.gone}/${difference.added}`).toBe('other')
        expect(difference.reason, type).toBe('other')
      }
    }
  })
})

describe('compareFinalWord: a running header that differs from the first line', () => {
  it('drops a running header repeated at each page start for every paper type and in Hindi', () => {
    for (const type of PAPER_TYPES) {
      for (const lang of ['en', 'hi'] as const) {
        const header = lang === 'hi' ? 'माननीय उच्च न्यायालय' : 'IN THE HIGH COURT'
        const body = lang === 'hi'
          ? [`1. ${type} का आदेश पारित हुआ।`, '2. शुल्क खजाने में रखा गया।', '3. आवेदन खारिज किया गया।', '4. प्रति दाखिल की गई।']
          : [`1. ${type} order was passed.`, '2. The fee was kept.', '3. Costs were awarded.', '4. The copy is filed.']
        const produced = body.join('\n')
        const word = [header, body[0], header, body[1], body[2], header, body[3]].join('\n')
        const report = compareFinalWord(produced, word, { facts: [] })
        if ('noDraft' in report) throw new Error('unexpected noDraft')
        expect(report.differences, `${type}-${lang}`).toEqual([])
        expect(report.check, `${type}-${lang}`).toBe(0)
        expect(report.other, `${type}-${lang}`).toBe(0)
      }
    }
  })
})

describe('compareFinalWord: amounts equal by value in the confirmed facts', () => {
  it('matches a confirmed amount written with Rs. joined and a closing dash', () => {
    const report = compareFinalWord(
      'The fee was Rs.40,000/-.',
      'The fee was Rs.40000/-.',
      { facts: ['The fee was Rs.40,000/-.'] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'changed', group: 'check', reason: 'amount' })
    expect(report.differences[0]!.notInFacts).toBe(false)
  })

  it('matches a confirmed amount carrying paise when Word drops the commas', () => {
    const report = compareFinalWord(
      'The fee was Rs. 1,20,000.50',
      'The fee was Rs. 120000.50',
      { facts: ['Rs. 1,20,000.50'] },
    )
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]!.notInFacts).toBe(false)
  })

  it('keeps a changed amount of the same value in ordinary sentences across paper types', () => {
    for (const type of PAPER_TYPES) {
      const produced = `1. ${type} fee was Rs.12,500/-.`
      const word = `1. ${type} fee was Rs.12500/-.`
      const report = compareFinalWord(produced, word, { facts: [produced] })
      if ('noDraft' in report) throw new Error('unexpected noDraft')
      for (const difference of report.differences) {
        expect(difference.notInFacts, type).toBe(false)
      }
    }
  })
})

describe('compareFinalWord: a new paragraph equal to the first line is listed', () => {
  it('lists a new paragraph equal to the first line at the end for every paper type', () => {
    for (const type of PAPER_TYPES) {
      for (const lang of ['en', 'hi'] as const) {
        const first = lang === 'hi' ? `1. ${type} का शुल्क रखा गया।` : `1. ${type} fee was kept.`
        const second = lang === 'hi' ? '2. आदेश पारित हुआ।' : '2. The order was passed.'
        const produced = `${first}\n${second}`
        const word = `${first}\n${second}\n${first}`
        const report = compareFinalWord(produced, word, { facts: [] })
        if ('noDraft' in report) throw new Error('unexpected noDraft')
        expect(report.differences.length, `${type}-${lang}`).toBeGreaterThanOrEqual(1)
        expect(report.differences[0]).toMatchObject({ change: 'added' })
        expect(report.differences[0]!.added, `${type}-${lang}`).toContain(first.replace(/^1\.\s*/, ''))
      }
    }
  })

  it('lists the two copies of a repeated first line at the end', () => {
    const produced = 'Prayer for costs.\n1. The order was passed.'
    const word = `${produced}\nPrayer for costs.\nPrayer for costs.`
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences.length).toBeGreaterThanOrEqual(1)
    const added = report.differences.map((one) => one.added).join(' ')
    expect(added).toContain('Prayer for costs.')
  })
})

describe('compareFinalWord: a paragraph duplicated in the Word file is listed', () => {
  it('lists a numbered paragraph duplicated in the middle of the Word file', () => {
    const produced = '1. First para.\n2. Second para.\n3. Third para.'
    const word = '1. First para.\n2. Second para.\n1. First para.\n3. Third para.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'added', added: 'First para.' })
  })

  it('lists an unnumbered preface line duplicated in the middle of the Word file', () => {
    const produced = 'Preface line.\n1. Alpha beta.\n2. Gamma delta.'
    const word = 'Preface line.\n1. Alpha beta.\nPreface line.\n2. Gamma delta.'
    const report = compareFinalWord(produced, word, { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'added', added: 'Preface line.' })
  })
})

describe('compareFinalWord: a changed single Hindi name or place is a name', () => {
  it('puts a changed one-word Hindi name in check as a name', () => {
    const report = compareFinalWord('1. राम ने कहा।', '1. श्याम ने कहा।', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'changed', group: 'check', reason: 'name' })
    expect(report.check).toBe(1)
    expect(report.other).toBe(0)
  })

  it('puts a changed Hindi place name in check as a name', () => {
    const report = compareFinalWord('1. दुकान इंदौर में है।', '1. दुकान उज्जैन में है।', { facts: [] })
    if ('noDraft' in report) throw new Error('unexpected noDraft')
    expect(report.differences).toHaveLength(1)
    expect(report.differences[0]).toMatchObject({ change: 'changed', group: 'check', reason: 'name' })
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
