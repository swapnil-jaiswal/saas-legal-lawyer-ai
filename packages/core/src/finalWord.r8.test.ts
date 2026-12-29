// Final Word check additions: swapped values, blanks, changed own references and the draft's kind.
// Every name, case and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')

describe('values that change places on a matched line', () => {
  it('names two dates swapped on the same line', () => {
    const draft = text('1. The loan was given on 12.03.2030 and repaid on 15.06.2031.', '2. The deed was sealed.', '3. The fee was paid.')
    const edited = text('1. The loan was given on 15.06.2031 and repaid on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.')
    const found = checkFinalWordFull(draft, edited).findings
    expect(found.length).toBeGreaterThan(0)
    expect(found.map((one) => one.kind)).toContain('date')
  })
  it('names two sums swapped between A and B on the same line', () => {
    const draft = text('1. The buyer paid Rs. 5,00,000 to A and Rs. 2,00,000 to B.', '2. The deed was sealed.', '3. The fee was paid.')
    const edited = text('1. The buyer paid Rs. 2,00,000 to A and Rs. 5,00,000 to B.', '2. The deed was sealed.', '3. The fee was paid.')
    const found = checkFinalWordFull(draft, edited).findings
    expect(found.length).toBeGreaterThan(0)
    expect(found.map((one) => one.kind)).toContain('amount')
  })
})

describe('blanks in the edited file', () => {
  it.each(['[  ]', '. . . . .'])('reports %s inside a sentence', (blank) => {
    const base = text('1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.')
    const line = `4. The order says ${blank} and no more.`
    expect(checkFinalWordFull(base, text(base, line)).findings).toContainEqual({ kind: 'blank', words: blank, line })
  })
  it.each(['Writ Petition No.: ______', 'Sum claimed: ______', 'Date of order: ____'])('reports the labelled blank %s', (line) => {
    const base = text('1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.')
    const blank = /_{3,}/.exec(line)![0]
    expect(checkFinalWordFull(base, text(base, line)).findings).toContainEqual({ kind: 'blank', words: blank, line })
  })
  it('reports a line of eight dashes as a blank', () => {
    const base = text('1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.')
    const line = '--------'
    expect(checkFinalWordFull(base, text(base, line)).findings).toContainEqual({ kind: 'blank', words: line, line })
  })
  it.each(['Place: ____', 'Date: ____', 'Signature ____', 'Advocate for the Petitioner ________',
    'स्थान: ____', 'दिनांक: ____', 'हस्ताक्षर ____', 'याचिकाकर्ता के अधिवक्ता ____'])('leaves the signing line %s alone', (line) => {
    const base = text('1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.')
    expect(checkFinalWordFull(base, text(base, line)).findings).toEqual([])
  })
})

describe('changed reference to this paper', () => {
  it('names a reference moved from para 4 to para 5 when both paragraphs exist', () => {
    const draft = text('1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.',
      '4. See para 4.', '5. The owner was heard.')
    const edited = draft.replace('See para 4.', 'See para 5.')
    expect(checkFinalWordFull(draft, edited).findings).toEqual([{ kind: 'reference', words: 'para 5', line: '4. See para 5.' }])
  })
})

describe('the draft kind is the paper itself', () => {
  it('names a reference beyond the draft in a writ petition, in English and Hindi', () => {
    const en = text('WRIT PETITION', '1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.',
      '4. The owner was heard.', '5. The order stands.')
    expect(checkFinalWordFull(en, en.replace('5. The order stands.', '5. See paragraphs 1 to 44 of the petition.')).findings)
      .toEqual([{ kind: 'reference', words: 'paragraphs 1 to 44', line: '5. See paragraphs 1 to 44 of the petition.' }])
    const hi = text('WRIT PETITION', '1. दुकान सील की गई।', '2. वसीयत पर हस्ताक्षर हुए।', '3. शुल्क दिया गया।',
      '4. मालिक को सुना गया।', '5. आदेश यथावत है।')
    expect(checkFinalWordFull(hi, hi.replace('5. आदेश यथावत है।', '5. याचिका के पैरा 1 से 44 देखें।')).findings)
      .toEqual([{ kind: 'reference', words: 'पैरा 1 से 44', line: '5. याचिका के पैरा 1 से 44 देखें।' }])
  })
})

describe('a time retyped and a changed reference to another paper', () => {
  it('gives at most one finding when 10.30 a.m. is retyped 10:30 a.m.', () => {
    const draft = text('1. The case was heard at 10.30 a.m. before the Court.', '2. The deed was sealed.', '3. The fee was paid.')
    const edited = draft.replace('10.30 a.m.', '10:30 a.m.')
    expect(checkFinalWordFull(draft, edited).findings.length).toBeLessThanOrEqual(1)
  })
  it('names a changed reference to the written statement as a changed reference', () => {
    const draft = text('1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.',
      '4. The facts in para 4 of the written statement are denied.')
    const edited = draft.replace('para 4 of the written statement', 'para 9 of the written statement')
    expect(checkFinalWordFull(draft, edited).findings).toEqual([
      { kind: 'reference', words: 'para 9', line: '4. The facts in para 9 of the written statement are denied.' },
    ])
  })
})