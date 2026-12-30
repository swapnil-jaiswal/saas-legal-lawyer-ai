// A party stand-in mark: put back only on save, from the request's own map, and only as a double-bracketed mark in
// another case or with spaces inside the brackets; on screen a mark still in double brackets is a hidden name.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { findPrintedTokens, type MaskMap } from './masking'
import { canonicalPartyMarks, hiddenPartyMarks, settlePartyMarks } from './partyMarks'

const MAP: MaskMap = { entries: [
  { original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' },
  { original: 'Mirel Tandakar', token: '[[PARTY_2]]' },
] }

describe('settlePartyMarks on save', () => {
  it.each([
    ['exact token', '[[PARTY_2]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['another case', '[[party_2]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['spaces inside the brackets', '[[ PARTY_2 ]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['spaces around the underscore', '[[PARTY_ 2]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['a Devanagari digit', '[[PARTY_२]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['Devanagari digits, another case and spaces', '[[ party_ २ ]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['Arabic-Indic digits', '[[PARTY_٢]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['fullwidth digits', '[[PARTY_２]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['a narrow no-break space', '[[PARTY\u202f_2]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['a zero-width space before the closing brackets', '[[PARTY_2\u200b]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['a line break after the opening brackets', '[[\nPARTY_2]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['a doubled underscore', '[[PARTY__2]] paid the fee.', 'Mirel Tandakar paid the fee.'],
  ])('puts back a double-bracketed mark in %s', (_why, text, expected) => {
    expect(settlePartyMarks(text, MAP)).toBe(expected)
  })

  it.each([
    ['a bare mark', 'the third party_1 claimed the fee.'],
    ['an underscore-joined word', 'my_party_1 claimed the fee.'],
    ['ordinary words', 'Party 2 of the agreement claimed the fee.'],
    ['a mark with one bracket', '[PARTY_2] claimed the fee.'],
    ['a number no party has', '[[PARTY_9]] claimed the fee.'],
  ])('leaves %s exactly as written', (_why, text) => {
    expect(settlePartyMarks(text, MAP)).toBe(text)
  })
})

describe('saving settles only what the shared reading reads as one whole party mark', () => {
  // Paired marks of two digits are built from parts so the literal is never written as a token value.
  const mark = (n: number): string => ['[[', 'PARTY_', String(n), ']]'].join('')
  const WIDE: MaskMap = { entries: [
    { original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' },
    { original: 'Mirel Tandakar', token: '[[PARTY_2]]' },
    { original: 'Vessa Cranesmith', token: mark(10) },
    { original: 'Dorphin Halebrook', token: mark(12) },
  ] }
  it.each([
    ['two numbers split by a space', '[[PARTY 1 2]] x'],
    ['two numbers split by a no-break space', '[[PARTY 1\u00a02]] x'],
    ['two numbers split by a line break', '[[PARTY 1\n2]] x'],
    ['two numbers split by a zero-width space', '[[PARTY 1\u200b2]] x'],
    ['two numbers forming ten', '[[PARTY 1 0]] x'],
    ['two numbers forming one', '[[PARTY 0 1]] x'],
    ['PARTY split by a space, capitals', '[[PA RTY 2]] x'],
    ['PARTY split by a space, underscore', '[[PA RTY_2]] x'],
    ['PARTY split by a zero-width space, capitals', '[[PAR\u200bTY 2]] x'],
    ['fullwidth PARTY, capitals', '[[ＰＡＲＴＹ 2]] x'],
    ['spaces between every letter, underscore', '[[P A R T Y _ 2]] x'],
  ])('leaves %s exactly as written on save and before the checks', (_why, text) => {
    expect(settlePartyMarks(text, WIDE)).toBe(text)
    expect(canonicalPartyMarks(text, WIDE)).toBe(text)
  })
})

describe('canonicalPartyMarks before the checks', () => {
  it('writes a variant mark as the token the map holds, never the name', () => {
    expect(canonicalPartyMarks('[[ party_2 ]] paid the fee.', MAP)).toBe('[[PARTY_2]] paid the fee.')
    expect(canonicalPartyMarks('[[PARTY_२]] paid the fee.', MAP)).toBe('[[PARTY_2]] paid the fee.')
    expect(canonicalPartyMarks('[[PARTY_٢]] paid the fee.', MAP)).toBe('[[PARTY_2]] paid the fee.')
    expect(canonicalPartyMarks('[[PARTY_２]] paid the fee.', MAP)).toBe('[[PARTY_2]] paid the fee.')
  })
  it('leaves bare words and unknown numbers as written', () => {
    expect(canonicalPartyMarks('party_2 and [[PARTY_9]] paid.', MAP)).toBe('party_2 and [[PARTY_9]] paid.')
  })
})

describe('hiddenPartyMarks on screen', () => {
  const label = (n: string): string => `Hidden name ${n}`
  it.each([
    ['an exact mark', '[[PARTY_3]] paid.', 'Hidden name 3 paid.'],
    ['another case', '[[party_3]] paid.', 'Hidden name 3 paid.'],
    ['spaces inside the brackets', '[[ PARTY_3 ]] paid.', 'Hidden name 3 paid.'],
    ['Devanagari digits, another case and spaces', '[[ party_३ ]] paid.', 'Hidden name 3 paid.'],
    ['Arabic-Indic digits', '[[PARTY_٣]] paid.', 'Hidden name 3 paid.'],
    ['fullwidth digits', '[[PARTY_３]] paid.', 'Hidden name 3 paid.'],
    ['a narrow no-break space', '[[PARTY\u202f_3]] paid.', 'Hidden name 3 paid.'],
    ['a zero-width space before the closing brackets', '[[PARTY_3\u200b]] paid.', 'Hidden name 3 paid.'],
    ['a line break after the opening brackets', '[[\nPARTY_3]] paid.', 'Hidden name 3 paid.'],
    ['a doubled underscore', '[[PARTY__3]] paid.', 'Hidden name 3 paid.'],
    ['a single-bracketed mark', '[PARTY_3] paid.', 'Hidden name 3 paid.'],
    ['a bare mark with no brackets', 'PARTY_3 paid.', 'Hidden name 3 paid.'],
  ])('shows %s as the hidden name, never raw code', (_why, text, expected) => {
    expect(hiddenPartyMarks(text, label)).toBe(expected)
  })
  it('leaves words that are not a mark as written', () => {
    expect(hiddenPartyMarks('the parties_3 claim and Party 3 paid.', label)).toBe('the parties_3 claim and Party 3 paid.')
  })
})

describe('a capitals mark without an underscore inside double brackets', () => {
  const label = (n: string): string => `Hidden name ${n}`
  it.each([
    ['PARTY with a space', 'The petitioner [[PARTY 1]] filed it.', 'The petitioner Hidden name 1 filed it.', 'The petitioner Zorvan Quillfeather filed it.'],
    ['PARTY with nothing', 'The petitioner [[PARTY1]] filed it.', 'The petitioner Hidden name 1 filed it.', 'The petitioner Zorvan Quillfeather filed it.'],
    ['RESPONDENT with a space', 'The side [[RESPONDENT 2]] replied.', 'The side Hidden name 2 replied.', 'The side [[RESPONDENT 2]] replied.'],
    ['RESPONDENT with nothing', 'The side [[RESPONDENT2]] replied.', 'The side Hidden name 2 replied.', 'The side [[RESPONDENT2]] replied.'],
    ['RESPONDENT underscore', 'The side [[RESPONDENT_2]] replied.', 'The side Hidden name 2 replied.', 'The side [[RESPONDENT_2]] replied.'],
  ])('reads %s as a mark on screen, at the gate and on save', (_why, text, hidden, settled) => {
    expect(hiddenPartyMarks(text, label)).toBe(hidden)
    expect(findPrintedTokens(text)).toEqual([text.match(/\[\[[^\]]+\]\]/)?.[0] ?? ''])
    expect(settlePartyMarks(text, MAP)).toBe(settled)
  })
  it('leaves mixed case words in double brackets alone', () => {
    for (const text of ['[[Party 1]] filed.', '[[Respondent 1]] replied.', '[[Party1]] filed.', '[[Respondent1]] replied.'])
      expect(hiddenPartyMarks(text, label)).toBe(text)
    expect(findPrintedTokens('[[Party 1]] filed.')).toEqual([])
    expect(settlePartyMarks('[[Party 1]] filed.', MAP)).toBe('[[Party 1]] filed.')
  })
  it('never settles a mark inside a longer bracket, a RESPONDENT or a number followed by a letter', () => {
    for (const text of ['[[Note: PARTY_1]] x', '[[Note: PARTY 1]] x', '[[RESPONDENT_1]] x', '[[PARTY_1st]] x', '[[PARTY_1A]] x', '[[PARTY 1A]] x'])
      expect(settlePartyMarks(text, MAP)).toBe(text)
  })
  it('reads a number followed by a letter as no mark on screen', () => {
    for (const text of ['[[PARTY_1st]] x', '[[PARTY_1A]] x', '[[Party_1st respondent]] x', '[[PARTY 1A]] x'])
      expect(hiddenPartyMarks(text, label)).toBe(text)
  })
  it('reads up to five underscores and no more as a mark', () => {
    expect(hiddenPartyMarks(`[[PARTY${'_'.repeat(5)}1]] x`, label)).toBe('Hidden name 1 x')
    expect(hiddenPartyMarks(`[[PARTY${'_'.repeat(6)}1]] x`, label)).toBe(`[[PARTY${'_'.repeat(6)}1]] x`)
  })
})

describe('one shared reading of a mark', () => {
  const label = (n: string): string => `Hidden name ${n}`
  it.each([
    ['tag space', '[[PARTY_1\u{E0020}]] x'],
    ['Arabic letter mark', '[[PARTY_1\u061C]] x'],
    ['braille blank', '[[PARTY_1\u2800]] x'],
    ['Hangul filler', '[[PARTY_1\u115F]] x'],
    ['variation selector', '[[PARTY_1\u{E0100}]] x'],
  ])('reads a mark with an invisible character (%s) as one mark', (_why, text) => {
    expect(hiddenPartyMarks(text, label)).toBe('Hidden name 1 x')
    expect(settlePartyMarks(text, MAP)).toBe('Zorvan Quillfeather x')
  })
  it('reads a bare mark with a soft hyphen as one mark', () => {
    expect(hiddenPartyMarks('PARTY_\u00AD1 x', label)).toBe('Hidden name 1 x')
  })
  it('leaves ordinary text in single brackets as written', () => {
    for (const text of ['The reply of [Respondent 1] is filed.', 'The reply of [Party 1] is filed.'])
      expect(hiddenPartyMarks(text, label)).toBe(text)
  })
  it('leaves an underscore-joined word as written', () => {
    expect(hiddenPartyMarks('my_party_1 paid the fee.', label)).toBe('my_party_1 paid the fee.')
  })
  it('reads fullwidth brackets as one mark', () => {
    expect(hiddenPartyMarks('［［PARTY_1］］ x', label)).toBe('Hidden name 1 x')
    expect(settlePartyMarks('［［PARTY_1］］ x', MAP)).toBe('Zorvan Quillfeather x')
  })
})

// Every shape of the rx47 review, read through the screen, the export gate and save-time settling.
describe('rx47 shapes: hidden on screen, found by the gate and settled on save', () => {
  const label = (n: string): string => `Hidden name ${n}`
  const rows: [string, string, string, string[], string][] = [
    ['point 1: a mark inside a longer double-bracket span', '[[Note: PARTY_1]]',
      '[[Note: Hidden name 1]]', ['PARTY_1]]'], '[[Note: PARTY_1]]'],
    ['point 1: a mark inside a longer single-bracket span', '[see PARTY_1]',
      '[see Hidden name 1]', ['PARTY_1]'], '[see PARTY_1]'],
    ['point 2: ordinary words in double brackets', '[[Respondent 1]] filed.',
      '[[Respondent 1]] filed.', [], '[[Respondent 1]] filed.'],
    ['point 2: ordinary words in spaced double brackets', '[[ Party 1 ]] appeared.',
      '[[ Party 1 ]] appeared.', [], '[[ Party 1 ]] appeared.'],
    ['point 3: zero-width sign between underscores, double brackets', '[[PARTY_\u200b_1]]',
      'Hidden name 1', ['[[PARTY_\u200b_1]]'], 'Zorvan Quillfeather'],
    ['point 3: space between underscores, double brackets', '[[PARTY_ _1]]',
      'Hidden name 1', ['[[PARTY_ _1]]'], 'Zorvan Quillfeather'],
    ['point 3: zero-width sign between underscores, single brackets', '[PARTY_\u200b_1] paid.',
      'Hidden name 1 paid.', ['[PARTY_\u200b_1]'], '[PARTY_\u200b_1] paid.'],
    ['point 3: zero-width sign between underscores, bare', 'PARTY_\u200b_1',
      'Hidden name 1', ['PARTY_\u200b_1'], 'PARTY_\u200b_1'],
    ['point 4: fullwidth underscore, bare', 'PARTY＿1',
      'Hidden name 1', ['PARTY＿1'], 'PARTY＿1'],
    ['point 4: fullwidth underscore, double brackets', '[[PARTY＿1]]',
      'Hidden name 1', ['[[PARTY＿1]]'], 'Zorvan Quillfeather'],
    ['point 4: invisible sign inside the word, bare', 'PAR\u200bTY_1 paid.',
      'Hidden name 1 paid.', ['PAR\u200bTY_1'], 'PAR\u200bTY_1 paid.'],
    ['point 4: invisible sign inside the word, double brackets', '[[PAR\u200bTY_1]]',
      'Hidden name 1', ['[[PAR\u200bTY_1]]'], 'Zorvan Quillfeather'],
    ['point 4: closing brackets split by an invisible sign', '[[PARTY_1]\u200b] paid.',
      'Hidden name 1 paid.', ['[[PARTY_1]\u200b]'], 'Zorvan Quillfeather paid.'],
    ['point 4: opening brackets split by an invisible sign', '[\u200b[PARTY_1]] paid.',
      'Hidden name 1 paid.', ['[\u200b[PARTY_1]]'], 'Zorvan Quillfeather paid.'],
  ]
  it.each(rows)('reads %s the same in all three', (_why, text, hidden, tokens, settled) => {
    expect(hiddenPartyMarks(text, label)).toBe(hidden)
    expect(findPrintedTokens(text)).toEqual(tokens)
    expect(settlePartyMarks(text, MAP)).toBe(settled)
  })
})
