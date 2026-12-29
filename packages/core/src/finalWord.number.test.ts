// The 'number' kind of checkFinalWordFull: figures that no citation, date or amount holds. Every name, case and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')
const DRAFT = text('1. The shop was sealed on 12.03.2030.', '2. The petitioner paid Rs. 5,00,000/- as the fee.',
  '3. The rule is in Section 302 of the code.', '4. The owner was not heard.')
const DRAFT_HI = text('१. दुकान १२.०३.२०३० को सील की गई।', '२. याचिकाकर्ता ने रु. ५,००,०००/- फ़ीस दी।',
  '३. नियम धारा 302 में है।', '४. मालिक की बात नहीं सुनी गई।')

describe('a changed date or amount is named', () => {
  it.each([
    ['He was absent from 2 to 5 March 2030.', 'He was absent from 3 to 5 March 2030.'],
    ['The fees were Rs. 1,00,000 and 2,00,000.', 'The fees were Rs. 1,00,000 and 3,00,000.'],
    ['A sum of 5,00,000 was paid.', 'A sum of 6,00,000 was paid.'],
    ['1. An offence under Section 302 IPC.\n2. The shop is shut.', '1. An offence under Section 304 IPC.\n2. The shop is shut.'],
  ])('%s -> %s', (draft, edited) => {
    expect(checkFinalWordFull(draft, edited).findings).not.toEqual([])
  })
})

describe('a number is named when the file gains or loses it', () => {
  it('names a section number that changed, in English', () => {
    const findings = checkFinalWordFull(DRAFT, DRAFT.replace('Section 302', 'Section 304')).findings
    expect(findings).toEqual([
      { kind: 'number', change: 'gone', words: '302', line: '3. The rule is in Section 302 of the code.', elsewhere: false },
      { kind: 'number', change: 'added', words: '304', line: '3. The rule is in Section 304 of the code.', elsewhere: false },
    ])
  })
  it('names a section number that changed, in Hindi', () => {
    const findings = checkFinalWordFull(DRAFT_HI, DRAFT_HI.replace('302', '304')).findings
    expect(findings.map((one) => [one.kind, 'change' in one ? one.change : ''])).toEqual([['number', 'gone'], ['number', 'added']])
  })
})

describe('a Hindi amount is named as the file writes it', () => {
  it('keeps the Devanagari digits of a changed amount', () => {
    const findings = checkFinalWordFull('1. शुल्क रु. ५,००,०००/- दिया गया।', '1. शुल्क रु. ६,००,०००/- दिया गया।').findings
    expect(findings.map((one) => one.words)).toEqual(['रु. ५,००,०००/-', 'रु. ६,००,०००/-'])
  })
})

describe('a paragraph that only moved, or was renumbered, gives no finding', () => {
  it.each([
    ['English moved', DRAFT, text('2. The petitioner paid Rs. 5,00,000/- as the fee.', '1. The shop was sealed on 12.03.2030.',
      '3. The rule is in Section 302 of the code.', '4. The owner was not heard.')],
    ['English renumbered', DRAFT, text('5. The shop was sealed on 12.03.2030.', '6. The petitioner paid Rs. 5,00,000/- as the fee.',
      '7. The rule is in Section 302 of the code.', '8. The owner was not heard.')],
    ['Hindi moved', DRAFT_HI, text('२. याचिकाकर्ता ने रु. ५,००,०००/- फ़ीस दी।', '१. दुकान १२.०३.२०३० को सील की गई।',
      '३. नियम धारा 302 में है।', '४. मालिक की बात नहीं सुनी गई।')],
    ['Hindi renumbered', DRAFT_HI, text('५. दुकान १२.०३.२०३० को सील की गई।', '६. याचिकाकर्ता ने रु. ५,००,०००/- फ़ीस दी।',
      '७. नियम धारा 302 में है।', '८. मालिक की बात नहीं सुनी गई।')],
  ])('%s', (_name, draft, edited) => {
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })
})

describe('one value written in two ways gives no finding', () => {
  it.each([
    ['English', 'The shop was sealed on 12.03.2030.', 'The shop was sealed on 12 March 2030.'],
    ['English sum', 'He paid Rs. 5,00,000/- in all.', 'He paid Rs 5 lakh in all.'],
    ['Hindi', 'दुकान १२.०३.२०३० को सील की गई।', 'दुकान १२ मार्च २०३० को सील की गई।'],
  ])('%s', (_name, draft, edited) => {
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })
})

describe('one changed date gives only its date findings', () => {
  it('in English', () => {
    const findings = checkFinalWordFull(DRAFT, DRAFT.replace('12.03.2030', '13.03.2030')).findings
    expect(findings.length).toBeGreaterThan(0)
    expect(findings.every((one) => one.kind === 'date')).toBe(true)
  })
  it('in Hindi', () => {
    const findings = checkFinalWordFull(DRAFT_HI, DRAFT_HI.replace('१२.०३.२०३०', '१३.०३.२०३०')).findings
    expect(findings.length).toBeGreaterThan(0)
    expect(findings.every((one) => one.kind === 'date')).toBe(true)
  })
})

describe('a renumbered sub-paragraph gives no finding', () => {
  it.each([
    ['3.1 The shop.\n3.2 The fee.', '3.1 The shop.\n3.2 New words.\n3.3 The fee.'],
    ['(1) The shop.\n(2) The fee.', '(1) The shop.\n(2) New words.\n(3) The fee.'],
    ['३.१ दुकान।\n३.२ शुल्क।', '३.१ दुकान।\n३.२ नई बात।\n३.३ शुल्क।'],
  ])('%s', (draft, edited) => {
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })
  it('still names a changed measure at the start of a line', () => {
    expect(checkFinalWordFull('2.5 acres were sold.', '3.5 acres were sold.').findings).toHaveLength(2)
  })
})

describe('a number that stands alone on its line or in a table cell is still read', () => {
  it.each([
    ['an amount cell', 'Item\n5000\nTotal', 'Item\n6000\nTotal'],
    ['a list number', 'The list\n12\nEnd', 'The list\n13\nEnd'],
    ['a licence number', 'Licence\n12A\nEnd', 'Licence\n12B\nEnd'],
  ])('%s that changed is named', (_name, draft, edited) => {
    expect(checkFinalWordFull(draft, edited).findings).toHaveLength(2)
  })
})

describe('a Hindi month written with a nukta is folded the same way when located', () => {
  it('gives only the date findings for १२ फ़रवरी २०३० to १३ फ़रवरी २०३०', () => {
    const draft = '१. दुकान १२ फ़रवरी २०३० को सील की गई।'
    const edited = '१. दुकान १३ फ़रवरी २०३० को सील की गई।'
    const findings = checkFinalWordFull(draft, edited).findings
    expect(findings.map((one) => [one.kind, 'change' in one ? one.change : ''])).toEqual([['date', 'gone'], ['date', 'added']])
    expect(findings[0]!.words).toContain('\u093C')
  })
})