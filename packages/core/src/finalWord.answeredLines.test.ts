// A reply's changed lines are compared one by one with the lines they were. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const paper = (lines: string[], title = 'COUNTER AFFIDAVIT'): string =>
  [title, '1. The deponent is the clerk of the office.', ...lines, '30. The deponent says nothing more.'].join('\n')
// Every reference finding as [words, line].
const found = (draft: string[], edited: string[], title?: string): [string, string][] =>
  checkFinalWordFull(paper(draft, title), paper(edited, title)).findings.flatMap((one) => (one.kind === 'reference' ? [[one.words, one.line] as [string, string]] : []))
const at = (words: string, line: string): [string, string] => [words, line]

const A = '2. That the contents of para 15 are denied as the land was never acquired.'
const B = '3. That the contents of para 20 are denied as the notice was served.'
const R = '6. That the contents of para 20 of the writ petition are matters of record.'
const N = '7. That the contents of para 22 are not admitted for want of knowledge.'
const RENT = '4. The rent was paid.'
const OWN = '8. As stated in para 2 above, the land was never acquired.'
const swap = (line: string, from: string, to: string): string => line.replace(from, to)

describe('exchanged answers', () => {
  const A20 = swap(A, '15', '20')
  const B15 = swap(B, '20', '15')
  it.each([['COUNTER AFFIDAVIT'], ['REJOINDER']])('are reported on both lines (%s)', (title) => {
    expect(found([A, B], [A20, B15], title)).toEqual([at('para 20', A20), at('para 15', B15)])
  })
  it('are reported for "in reply to"', () => {
    const draft = ['2. That in reply to para 15, the land was never acquired.', '3. That in reply to para 20, the notice was served.']
    const edited = [swap(draft[0]!, '15', '20'), swap(draft[1]!, '20', '15')]
    expect(found(draft, edited)).toEqual([at('para 20', edited[0]!), at('para 15', edited[1]!)])
  })
  it('are reported in Hindi', () => {
    const draft = ['2. यह कि याचिका के पैरा १५ के कथन असत्य हैं क्योंकि भूमि अर्जित नहीं हुई।', '3. यह कि याचिका के पैरा २० के कथन असत्य हैं क्योंकि सूचना दी गई थी।']
    const edited = [swap(draft[0]!, '१५', '२०'), swap(draft[1]!, '२०', '१५')]
    expect(found(draft, edited, 'प्रति शपथपत्र')).toEqual([at('पैरा २०', edited[0]!), at('पैरा १५', edited[1]!)])
  })
  it('are reported beside a named paper, wording kept', () => {
    const edited = [swap(R, '20', '22'), swap(N, '22', '20')]
    expect(found([R, N], edited)).toEqual([at('para 22', edited[0]!), at('para 20', edited[1]!)])
  })
  it('are reported in Hindi record lines', () => {
    const draft = ['6. यह कि याचिका के पैरा २० के कथन अभिलेख का विषय हैं।', '7. यह कि याचिका के पैरा २२ के कथन स्वीकार नहीं हैं।']
    const edited = [swap(draft[0]!, '२०', '२२'), swap(draft[1]!, '२२', '२०')]
    expect(found(draft, edited, 'प्रति शपथपत्र')).toEqual([at('पैरा २२', edited[0]!), at('पैरा २०', edited[1]!)])
  })
  it('are reported when both lines are reworded', () => {
    const edited = ['6. That para 22 of the writ petition is a matter of record only.', '7. That para 20 is not admitted, the deponent having no knowledge.']
    expect(found([R, N], edited)).toEqual([at('para 22', edited[0]!), at('para 20', edited[1]!)])
  })
  it('are reported when one line is reworded', () => {
    const line6 = '6. That para 15 of the writ petition is a matter of record only.'
    const A20b = swap(A, '15', '20')
    expect(found([A, R], [A20b, line6])).toEqual([at('para 20', A20b), at('para 15', line6)])
  })
  it('are reported when the two lines read alike, in a long paper', () => {
    const draft = ['15. The shop is open.', '20. The fee was paid.', '21. That the contents of para 15 are denied.', '22. That the contents of para 20 are denied.']
    const edited = [draft[0]!, draft[1]!, swap(draft[2]!, 'para 15', 'para 20'), swap(draft[3]!, 'para 20', 'para 15')]
    expect(found(draft, edited)).toEqual([at('para 20', edited[2]!), at('para 15', edited[3]!)])
  })
})

describe('a changed number whatever stands elsewhere', () => {
  const A20 = swap(A, '15', '20')
  it('when the line that had the number is deleted', () => {
    expect(found([A, B], [A20])).toEqual([at('para 20', A20)])
    const A22 = swap(A, '15', '22')
    expect(found([A, N], [A22])).toEqual([at('para 22', A22)])
  })
  it('when the other line takes a third number', () => {
    const B21 = swap(B, '20', '21')
    expect(found([A, B], [A20, B21])).toEqual([at('para 20', A20), at('para 21', B21)])
  })
  it('when an own reference takes an answered number and the answer is deleted', () => {
    const edited = '4. As stated in para 15, the shop is open.'
    expect(found([A, '4. As stated in para 3, the shop is open.'], [edited])).toEqual([at('para 15', edited)])
  })
  it('on the changed line only, a reworded line keeping its number', () => {
    const changed = '2. That the contents of para 20 are wholly denied.'
    expect(found([A, R], [changed, '6. That para 20 of the writ petition is a matter of record only.'])).toEqual([at('para 20', changed)])
  })
  it('in a 200-paragraph paper, quickly', () => {
    const lines = Array.from({ length: 200 }, (_, i) => `${i + 2}. That the contents of para ${i + 1} are denied as item w${i} is wrong.`)
    const edited = lines.map((line, i) => (i % 2 ? line.replace('are denied as', 'are wholly denied since') : line))
    edited[99] = `101. That the contents of para 150 are wholly denied since item w99 is wrong.`
    const draftText = paper(lines)
    const editedText = paper(edited)
    const started = performance.now()
    const report = checkFinalWordFull(draftText, editedText)
    console.log(`200 paragraphs: ${Math.round(performance.now() - started)} ms`)
    expect(report.findings.filter((one) => one.kind === 'reference').map((one) => one.line)).toEqual([edited[99]])
  })
})

describe('no finding', () => {
  it('when an answer is deleted and a right own reference is added', () => {
    const shop = '3. The shop is open.'
    expect(found([A, shop, RENT], [shop, '4. The rent was paid as stated in para 3 above.'])).toEqual([])
  })
  it('when a sentence goes and another line names a petition paragraph', () => {
    const two = '2. That the contents of para 15 are denied. Para 15 is vague.'
    expect(found([two, RENT], ['2. That the contents of para 15 are denied.', '4. The rent was paid as admitted in para 8 of the petition.'])).toEqual([])
    expect(found([two, RENT], [two, '4. The rent was paid as admitted in para 32 of the judgment.'])).toEqual([])
  })
  it('for an article of the Constitution added where an answer was deleted', () => {
    const line = '3. यह कि अनुच्छेद २२६ के अधीन कोई अनुतोष देय नहीं है।'
    const hindi = '2. यह कि याचिका के पैरा १५ के कथन असत्य हैं।'
    expect(found([hindi], [line], 'प्रति शपथपत्र')).toEqual([])
  })
  it('for a newly added answer', () => {
    expect(found([A], [A, '3. That the contents of para 16 are denied.'])).toEqual([])
    expect(found([R], [R, '9. That the contents of para 23 are denied as false.'])).toEqual([])
  })
  it.each([[['3. That the contents of para 3 are denied.', '4. That the contents of para 4 are denied.', '5. That the contents of para 5 are denied.']],
    [['3. That para 3 is denied.', '4. That para 4 is denied.', '5. That para 5 is denied.']]])('for a range split into lines', (edited) => {
    expect(found(['3. That the contents of paras 3 to 5 are denied.'], edited)).toEqual([])
  })
  it('for joined lines, English and Hindi', () => {
    expect(found([R, N], ['6. That the contents of paras 20 and 22 of the writ petition are matters of record and are not admitted.'])).toEqual([])
    const draft = ['6. यह कि याचिका के पैरा २० के कथन अभिलेख का विषय हैं।', '7. यह कि याचिका के पैरा २२ के कथन स्वीकार नहीं हैं।']
    expect(found(draft, ['6. यह कि याचिका के पैरा २० एवं २२ के कथन अभिलेख का विषय हैं तथा स्वीकार नहीं हैं।'], 'प्रति शपथपत्र')).toEqual([])
  })
  it('when an answer is deleted and the next line repeats its own number', () => {
    expect(found([A, N], ['7. That in reply to para 22 it is stated that the contents of para 22 are not admitted.'])).toEqual([])
  })
  it('for right own paragraphs after an answer is deleted', () => {
    const shop = '2. The shop is open.'
    const fee = '4. The fee was paid.'
    expect(found([shop, fee, N, OWN], [shop, fee, '8. As stated in paras 2 and 4 above, the land was never acquired and the rent was paid.'])).toEqual([])
  })
})

describe('a changed range or list in a reworded answer', () => {
  it.each([['paras 3 to 5', 'paras 3 to 6'], ['paras 3, 4 and 7', 'paras 3, 4 and 8'], ['para 15', 'para 51']])('%s to %s', (from, to) => {
    const after = `3. That ${to} of the writ petition call for no reply.`
    expect(found([`3. That the contents of ${from} are denied.`], [after])).toEqual([at(to, after)])
  })
})

describe('a number only added beside the one the line keeps', () => {
  const wall = '3. That the contents of para 15 are denied as the boundary wall is old'
  it.each([', as stated in para 2 above.', '. See para 32 of the judgment.', ', as admitted in para 8 of the petition.',
    ', and para 2 of this affidavit is repeated.', ', as also stated in reply to para 20.'])('%s', (tail) => {
    expect(found(['2. The shop is open.', `${wall}.`], ['2. The shop is open.', `${wall}${tail}`])).toEqual([])
  })
  it('is silent in Hindi, also for an article of the Constitution', () => {
    const line = '3. यह कि याचिका के पैरा १५ के कथन असत्य हैं क्योंकि दीवार पुरानी है'
    const draft = ['2. दुकान खुली है।', `${line}।`]
    for (const tail of [' और संविधान के अनुच्छेद १४ का कोई प्रश्न नहीं उठता।', ' जैसा कि उपरोक्त पैरा २ में कहा गया है।']) {
      expect(found(draft, ['2. दुकान खुली है।', `${line}${tail}`], 'प्रति शपथपत्र'), tail).toEqual([])
    }
  })
  it('is silent for a second own paragraph', () => {
    const own = '11. As stated in para 3 above, the land was never acquired.'
    expect(found(['3. The shop is open.', '4. The fee was paid.', own],
      ['3. The shop is open.', '4. The fee was paid.', '11. As stated in paras 3 and 4 above, the land was never acquired and the notice was served.'])).toEqual([])
  })
})

describe('which old line a changed line was', () => {
  const wall = '3. That the contents of para 15 are denied as the boundary wall is old.'
  const notice = '4. That the contents of para 20 are denied as the notice was served.'
  const W15 = '4. That para 15 is wholly denied.'
  const W20 = '5. That para 20 is wholly denied.'
  it('is the one with the same number when the wording ties', () => {
    expect(found([wall, notice], ['3. That a school was opened nearby.', W15, W20])).toEqual([])
    expect(found(['2. The shop is open.', wall, notice], ['2. That para 15 is wholly denied.', '3. That para 20 is wholly denied.'])).toEqual([])
  })
  it('leaves a new answer and a deleted one silent', () => {
    const added = '4. That para 16 is denied as false.'
    // The new line is no changed answer; only the older check for a paragraph this paper does not have names it.
    expect(found([wall, notice], [wall, added, '5. That para 20 is not accepted.'])).toEqual([at('para 16', added)])
    expect(found([wall, notice], [wall, '4. That the contents of para 16 are denied as false.', '5. That para 20 is not accepted.'])).toEqual([])
    expect(found([wall, notice], ['3. That para 20 is wholly denied.'])).toEqual([])
  })
  it('is not the old line that still stands at its own number', () => {
    const bare = (at: number, n: number): string => `${at}. That the contents of para ${n} are denied.`
    const changed = bare(2, 12)
    expect(found([bare(2, 2), bare(7, 7), bare(10, 12)], [changed, bare(10, 12)])).toEqual([at('para 12', changed)])
  })
  it('keeps its old partner through the half of a split line that holds the reference', () => {
    const half = '8. That the contents of para 51 are denied.'
    expect(found(['8. That the contents of para 15 are denied as the land was never acquired by the board.'],
      [half, '8A. The land was never acquired by the board.'])).toEqual([at('para 51', half)])
  })
})

describe('a sub-paragraph whose main number changed', () => {
  it('is reported', () => {
    const after = '2. That para 4(a) is wholly wrong.'
    expect(found(['2. That the contents of para 3(a) are denied as the wall is old.'], [after])).toEqual([at('para 4', after)])
  })
})

describe('a number added inside the answered list', () => {
  const line = (list: string): string => `3. That the contents of ${list} are denied as the wall is old.`
  it.each([['para 15', 'paras 15 and 61'], ['para 15', 'paras 15 to 18'], ['paras 15 and 16', 'paras 15, 16 and 71']])('is reported: %s to %s', (from, to) => {
    expect(found([line(from)], [line(to)])).toEqual([at(to, line(to))])
  })
  it('is reported after "in reply to" and in Hindi', () => {
    const reply = '3. That in reply to paras 15 and 61, the wall is old.'
    expect(found([swap(reply, 'paras 15 and 61', 'para 15')], [reply])).toEqual([at('paras 15 and 61', reply)])
    const hindi = '3. यह कि याचिका के पैरा १५ और ६१ के कथन असत्य हैं।'
    expect(found([swap(hindi, '१५ और ६१', '१५')], [hindi], 'प्रति शपथपत्र')).toEqual([at('पैरा १५ और ६१', hindi)])
  })
})