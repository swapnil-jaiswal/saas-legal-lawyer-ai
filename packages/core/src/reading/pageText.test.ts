// S1-2 PAGES: must turn green. Invented text only.
import { describe, expect, it } from 'vitest'
import { describeRefs, documentFromParagraphs, looksLikeLegacyHindi, orderPageText, pageStatus, unreadRefs }
  from './pageText'
import type { PdfTextItem, ReadDocument } from './contract'

const item = (str: string, x: number, y: number, width = str.length * 5): PdfTextItem => ({ str, x, y, width, height: 10 })

describe('orderPageText', () => {
  it('reads top to bottom and left to right, whatever the order of the items', () => {
    const items = [item('second line', 50, 680), item('First', 50, 700), item('line', 80, 700)]
    expect(orderPageText(items)).toBe('First line\nsecond line')
  })
  it('joins a word broken by a hyphen at the end of a line before a lower case letter', () => {
    expect(orderPageText([item('the respon-', 50, 700), item('dent filed it', 50, 686)])).toBe('the respondent filed it')
  })
  it('keeps a hyphen before a capital or a digit', () => {
    expect(orderPageText([item('Annexure P-', 50, 700), item('3 is the order', 50, 686)])).toBe('Annexure P-\n3 is the order')
  })
  it('reads a page of two columns column by column when a clear gutter splits the lines', () => {
    const items: PdfTextItem[] = []
    for (let i = 0; i < 6; i++) {
      items.push(item(`left ${i}`, 40, 700 - i * 14, 200), item(`right ${i}`, 330, 700 - i * 14, 200))
    }
    const text = orderPageText(items)
    expect(text.indexOf('left 5')).toBeLessThan(text.indexOf('right 0'))
  })
  it('keeps a short last line of the left column in the left column at the height of right column text', () => {
    const items: PdfTextItem[] = []
    for (let i = 0; i < 6; i++) {
      items.push(item(`left ${i}`, 50, 700 - i * 14, i === 5 ? 30 : 200),
        item(`right ${i}`, 330, 700 - i * 14, 200))
    }
    expect(orderPageText(items).split('\n')).toEqual([
      'left 0', 'left 1', 'left 2', 'left 3', 'left 4', 'left 5',
      'right 0', 'right 1', 'right 2', 'right 3', 'right 4', 'right 5',
    ])
  })
  it('keeps a table row of four cells below two-column text whole and reads it in page order', () => {
    const items: PdfTextItem[] = []
    for (let i = 0; i < 6; i++) {
      items.push(item(`left ${i}`, 40, 700 - i * 14, 200), item(`right ${i}`, 340, 700 - i * 14, 200))
    }
    for (let i = 0; i < 3; i++) {
      const y = 600 - i * 14
      items.push(item('cell one', 40, y, 20), item('cell two', 80, y, 120),
        item('cell three', 320, y, 60), item('cell four', 440, y, 50))
    }
    expect(orderPageText(items).split('\n')).toEqual([
      'left 0', 'left 1', 'left 2', 'left 3', 'left 4', 'left 5',
      'right 0', 'right 1', 'right 2', 'right 3', 'right 4', 'right 5',
      'cell one cell two cell three cell four',
      'cell one cell two cell three cell four',
      'cell one cell two cell three cell four',
    ])
  })
  it('keeps a court title above two-column text whole when its right part does not start at the right column', () => {
    const items: PdfTextItem[] = []
    for (let i = 0; i < 3; i++) {
      items.push(item(`left ${i}`, 40, 680 - i * 14, 200), item(`right ${i}`, 440, 680 - i * 14, 200))
    }
    items.push(item('IN THE HIGH COURT OF JUDICATURE', 40, 740, 290), item('AT LUCKNOW', 500, 740, 60))
    expect(orderPageText(items).split('\n')).toEqual([
      'IN THE HIGH COURT OF JUDICATURE AT LUCKNOW', 'left 0', 'left 1', 'left 2', 'right 0', 'right 1', 'right 2',
    ])
  })
  it('gives an empty string for no items and ignores items of white space only', () => {
    expect(orderPageText([])).toBe('')
    expect(orderPageText([item('   ', 50, 700), item('Word', 50, 680)])).toBe('Word')
  })
})

describe('pageStatus', () => {
  it('marks a page with almost no text as scanned, never as read', () => {
    expect(pageStatus('')).toBe('scanned')
    expect(pageStatus('  12  ')).toBe('scanned')
    expect(pageStatus('Page 4 of 9 .......... ---- ////')).toBe('scanned')
  })
  it('reads a page of ordinary English or Unicode Hindi', () => {
    expect(pageStatus('The petitioner Ramesh Kumarlal filed a writ petition before this court in the year 2019.')).toBe('read')
    expect(pageStatus('याचिकाकर्ता ने इस न्यायालय के समक्ष रिट याचिका प्रस्तुत की और अंतरिम राहत की मांग की।')).toBe('read')
  })
  it('marks text in an old non Unicode Hindi font as unreadable', () => {
    expect(pageStatus(';kfpdkdrkZ us bl U;k;ky; ds le{k fjV ;kfpdk izLrqr dh vkSj varfje jkgr dh ekax dhA')).toBe('unreadable')
  })
})

describe('looksLikeLegacyHindi', () => {
  it('finds the letter patterns of old Hindi fonts', () => {
    expect(looksLikeLegacyHindi('vkosnd us U;k;ky; esa vkosnu fd;k ¼vuqyXud&1½ rFkk ;g dgk fd')).toBe(true)
  })
  it('does not flag English, numbers, Devanagari or a short mixed line', () => {
    expect(looksLikeLegacyHindi('The applicant moved the court under Article 226 for a direction.')).toBe(false)
    expect(looksLikeLegacyHindi('आवेदक ने न्यायालय में आवेदन किया')).toBe(false)
    expect(looksLikeLegacyHindi('12.03.2021 ... 14.05.2022')).toBe(false)
  })
})

describe('documentFromParagraphs', () => {
  it('makes one para unit per non-empty paragraph, numbered over the non-empty ones', () => {
    const doc = documentFromParagraphs('reply.docx', 'docx', ['First para.', '', '   ', 'Second para.'])
    expect(doc).toEqual({ name: 'reply.docx', source: 'docx', pages: [
      { ref: { kind: 'para', n: 1 }, status: 'read', text: 'First para.' },
      { ref: { kind: 'para', n: 2 }, status: 'read', text: 'Second para.' },
    ] })
  })
  it('marks a paragraph in an old Hindi font as unreadable with empty text', () => {
    const doc = documentFromParagraphs('a.txt', 'text', ['vkosnd us U;k;ky; esa vkosnu fd;k rFkk ;g dgk fd vkns\'k xyr gS'])
    expect(doc.pages[0]).toEqual({ ref: { kind: 'para', n: 1 }, status: 'unreadable', text: '' })
  })
  it('keeps short paragraphs as read: a paragraph is never scanned', () => {
    expect(documentFromParagraphs('a.txt', 'text', ['Yes.']).pages[0]?.status).toBe('read')
  })
})

describe('unreadRefs and describeRefs', () => {
  const doc: ReadDocument = { name: 'x.pdf', source: 'pdf', pages: [1, 2, 3, 4, 5].map((n) => ({
    ref: { kind: 'page' as const, n }, status: n === 2 ? 'scanned' as const : n === 5 ? 'unreadable' as const : 'read' as const,
    text: n === 2 || n === 5 ? '' : 'text' })) }
  it('lists the pages not read in order', () => {
    expect(unreadRefs(doc)).toEqual([{ kind: 'page', n: 2 }, { kind: 'page', n: 5 }])
  })
  it('says them in plain words', () => {
    expect(describeRefs([])).toBe('')
    expect(describeRefs([{ kind: 'page', n: 4 }])).toBe('page 4')
    expect(describeRefs([{ kind: 'page', n: 4 }, { kind: 'page', n: 9 }])).toBe('pages 4 and 9')
    expect(describeRefs([{ kind: 'page', n: 4 }, { kind: 'page', n: 9 }, { kind: 'page', n: 12 }])).toBe('pages 4, 9 and 12')
    expect(describeRefs([{ kind: 'para', n: 3 }])).toBe('para 3')
  })
})

describe('a line that ends at a written hyphen', () => {
  const two = (a: string, b: string): string => orderPageText([item(a, 50, 700), item(b, 50, 686)])

  it('keeps the hyphen of a word written with one', () => {
    const cases: [string, string, string][] = [
      ['his cross-', 'examination was closed', 'his cross-examination was closed'],
      ['Cross-', 'objections were filed', 'Cross-objections were filed'],
      ['the sister-in-', 'law of the deceased', 'the sister-in-law of the deceased'],
      ['the sister-', 'in-law of the deceased', 'the sister-in-law of the deceased'],
      ['her examination-in-', 'chief', 'her examination-in-chief'],
      ['a non-', 'bailable warrant', 'a non-bailable warrant'],
      ['the self-', 'acquired property', 'the self-acquired property'],
      ['the co-', 'accused was', 'the co-accused was'],
      ['an ex-', 'parte order', 'an ex-parte order'],
      ['under sub-', 'section (2)', 'under sub-section (2)'],
      ['vis-a-', 'vis the State', 'vis-a-vis the State'],
    ]
    for (const [a, b, want] of cases) expect(two(a, b)).toBe(want)
  })

  it('keeps the hyphen of other written compounds in legal drafting', () => {
    const cases: [string, string, string][] = [
      ['a cross-', 'reference in the plaint', 'a cross-reference in the plaint'],
      ['a self-', 'made claim', 'a self-made claim'],
      ['the non-', 'applicant was heard', 'the non-applicant was heard'],
      ['in sub-', 'paragraph (2)', 'in sub-paragraph (2)'],
      ['the sub-', 'tenant paid rent', 'the sub-tenant paid rent'],
      ['a para-', 'wise reply', 'a para-wise reply'],
      ['an element-', 'wise breakdown', 'an element-wise breakdown'],
      ['the counter-', 'affidavit was filed', 'the counter-affidavit was filed'],
      ['the court-', 'fee was paid', 'the court-fee was paid'],
      ['one e-', 'filing portal', 'one e-filing portal'],
      ['a well-', 'settled rule', 'a well-settled rule'],
      ['the above-', 'named petitioner', 'the above-named petitioner'],
      ['the above-', 'mentioned facts', 'the above-mentioned facts'],
      ['two e-', 'filings were made', 'two e-filings were made'],
      ['an e-', 'stamped paper', 'an e-stamped paper'],
      ['an e-', 'signed copy', 'an e-signed copy'],
      ['an e-', 'signature was scanned', 'an e-signature was scanned'],
      ['the Non-', 'Compliance report', 'the Non-Compliance report'],
      ['the section-', 'wise list', 'the section-wise list'],
      ['a post-', 'dated cheque', 'a post-dated cheque'],
      ['an issue-', 'wise finding', 'an issue-wise finding'],
      ['a party-', 'wise count', 'a party-wise count'],
      ['a self-', 'serving statement', 'a self-serving statement'],
      ['the co-', 'petitioner objected', 'the co-petitioner objected'],
      ['the co-', 'respondent replied', 'the co-respondent replied'],
      ['the vis-', 'a-vis test passed', 'the vis-a-vis test passed'],
    ]
    for (const [a, b, want] of cases) expect(two(a, b)).toBe(want)
  })

  it('still joins a word that the line really broke', () => {
    const cases: [string, string, string][] = [
      ['the peti-', 'tioner', 'the petitioner'],
      ['the respon-', 'dent filed it', 'the respondent filed it'],
      ['an affi-', 'davit was sworn', 'an affidavit was sworn'],
      ['this pre-', 'dated the suit', 'this predated the suit'],
      ['was sub-', 'mitted', 'was submitted'],
      ['a cross-', 'ing', 'a crossing'],
      ['cross-exam-', 'ination', 'cross-examination'],
      ['the sec-', 'tion', 'the section'],
      ['was pro-', 'duced', 'was produced'],
      ['the Mexi-', 'co accused', 'the Mexico accused'],
      ['none-', 'theless', 'nonetheless'],
    ]
    for (const [a, b, want] of cases) expect(two(a, b)).toBe(want)
  })
})
