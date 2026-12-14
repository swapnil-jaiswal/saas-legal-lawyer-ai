// S1-2 PAGES, own tests: the hard cases the planner's test does not reach. Invented text only.
import { describe, expect, it } from 'vitest'
import { describeRefs, documentFromParagraphs, looksLikeLegacyHindi, orderPageText, pageStatus, unreadRefs }
  from './pageText'
import { SCANNED_MIN_CHARS } from './contract'
import type { PdfTextItem, ReadDocument } from './contract'

const item = (str: string, x: number, y: number, width = str.length * 5, height = 10): PdfTextItem =>
  ({ str, x, y, width, height })

const columnPage = (title: string | null): PdfTextItem[] => {
  const items: PdfTextItem[] = []
  for (let i = 0; i < 4; i++) {
    items.push(item(`left ${i}`, 40, 700 - i * 14, 200), item(`right ${i}`, 330, 700 - i * 14, 200))
  }
  if (title !== null) items.push(item(title, 40, 760, 470))
  return items
}

describe('orderPageText, more pages', () => {
  it('reads a title that runs across both columns first, then each column', () => {
    const text = orderPageText(columnPage('Judgment title'))
    expect(text.split('\n')).toEqual([
      'Judgment title', 'left 0', 'left 1', 'left 2', 'left 3', 'right 0', 'right 1', 'right 2', 'right 3',
    ])
  })

  it('does not split a single column page when only a few lines sit wide apart', () => {
    const items: PdfTextItem[] = []
    for (let i = 0; i < 6; i++) {
      items.push(item(`left ${i}`, 40, 700 - i * 14, 100))
      if (i < 2) items.push(item(`note ${i}`, 300, 700 - i * 14, 50))
    }
    expect(orderPageText(items)).toBe(
      ['left 0 note 0', 'left 1 note 1', 'left 2', 'left 3', 'left 4', 'left 5'].join('\n'))
  })

  it('keeps runs that sit against each other as one word', () => {
    expect(orderPageText([item('Hel', 0, 700, 15), item('lo', 15, 700, 10)])).toBe('Hello')
  })

  it('never puts two spaces where a run already carried one', () => {
    expect(orderPageText([item('first', 0, 700, 25), item(' word', 25, 700, 25)])).toBe('first word')
  })

  it('puts items of one line left to right whatever their height and keeps a small y difference as one line', () => {
    const text = orderPageText([item('b', 50, 702, 5, 10), item('a', 0, 700, 5, 10)])
    expect(text).toBe('a b')
  })

  it('drops an item with no place on the page instead of guessing', () => {
    const text = orderPageText([item('lost', Number.NaN, Number.NaN), item('kept', 0, 700)])
    expect(text).toBe('kept')
  })

  it('never joins a hyphen across the gutter of two columns', () => {
    const items = [item('body text', 40, 700, 200), item('second line', 40, 686, 200),
      item('means of con-', 40, 672, 200), item('tent here', 330, 700, 200),
      item('more words', 330, 686, 200), item('third here', 330, 672, 200)]
    const text = orderPageText(items)
    expect(text).toContain('con-\ntent')
    expect(text).not.toContain('content')
  })

  it('gives an empty string for items that are only white space and returns to the top of the page', () => {
    expect(orderPageText([item('   ', 0, 700), item('\n', 50, 700)])).toBe('')
    expect(orderPageText([item('footer', 40, 40), item('body', 40, 700)])).toBe('body\nfooter')
  })
})

describe('pageStatus, more pages', () => {
  it('calls a page of exactly the minimum number of letters read and one letter less scanned', () => {
    expect(pageStatus('a'.repeat(SCANNED_MIN_CHARS))).toBe('read')
    expect(pageStatus('a'.repeat(SCANNED_MIN_CHARS - 1))).toBe('scanned')
  })

  it('calls a long page of numbers, dots and dashes scanned', () => {
    expect(pageStatus('1.2. 3.4.5. ---- 6.7.8.9. ---- 10.11. 12.13. ---- 14.15.16.17.18.19.20.'))
      .toBe('scanned')
  })

  it('reads a table page that carries enough words beside its numbers', () => {
    const words = 'Amount awarded to the petitioner by the trial court with costs of the suit. '
    expect(pageStatus(words + '1,00,000 25000 1990 2021 45 67 89 100 120 140 ')).toBe('read')
  })

  it('reads English with semicolons, a court heading and numbers, and never flags it as an old font', () => {
    const text = 'The trial court dismissed the suit; the appeal was filed in time. See the record of 1990 and '
      + 'paragraph 14; the offence of forgery was not proved. The affidavit of the clerk was exhibited.'
    expect(pageStatus(text)).toBe('read')
  })

  it('never calls Devanagari unreadable, even beside Latin case numbers', () => {
    expect(pageStatus('याचिकाकर्ता ने रिट याचिका संख्या 1234/2019 प्रस्तुत की और अंतरिम राहत मांगी।'))
      .toBe('read')
  })

  it('calls a page typed in an old Hindi font unreadable, however long it is', () => {
    const legacy = 'bl U;k;ky; esa nk;j fd;k x;k ;kph i= ds vk/kkj ij ;g vkns\'k ikfjr fd;k tkrk gSA '
    expect(pageStatus(legacy.repeat(3))).toBe('unreadable')
  })

  it('treats a missing or empty text as nothing read', () => {
    expect(pageStatus('')).toBe('scanned')
    expect(pageStatus(undefined as unknown as string)).toBe('scanned')
  })
})

describe('looksLikeLegacyHindi, more text', () => {
  it('never flags an English heading or a page of English with punctuation', () => {
    expect(looksLikeLegacyHindi('IN THE HIGH COURT OF JUDICATURE AT ALLAHABAD LUCKNOW BENCH')).toBe(false)
    expect(looksLikeLegacyHindi('He filed the affidavit; the offence was not proved, i.e. no case; '
      + 'the finding of fact stands. See the order of 1990; the review of 1991; 12.03.2021.')).toBe(false)
  })

  it('never flags a short line or an empty text', () => {
    expect(looksLikeLegacyHindi('vkosnd us')).toBe(false)
    expect(looksLikeLegacyHindi('')).toBe(false)
    expect(looksLikeLegacyHindi('   ')).toBe(false)
  })

  it('finds a second page of old font Hindi', () => {
    expect(looksLikeLegacyHindi('bl U;k;ky; esa nk;j fd;k x;k ;kph i= ds vk/kkj ij ;g vkns\'k ikfjr fd;k '
      + 'tkrk gSA')).toBe(true)
  })

  it('never flags English words that are full of f and k', () => {
    expect(looksLikeLegacyHindi('The officer filed a further affidavit of forfeiture and the takings were '
      + 'kept back for the working of the fund.')).toBe(false)
  })
})

describe('documentFromParagraphs, more files', () => {
  it('numbers paragraphs over the non-empty ones only and keeps the words as typed', () => {
    const doc = documentFromParagraphs('reply.txt', 'text', ['one', '', '  ', 'two  words', '\t', 'three'])
    expect(doc.pages.map((page) => page.ref)).toEqual([
      { kind: 'para', n: 1 }, { kind: 'para', n: 2 }, { kind: 'para', n: 3 }])
    expect(doc.pages[1]?.text).toBe('two  words')
    expect(doc.source).toBe('text')
  })

  it('gives a document with no pages for no paragraphs', () => {
    expect(documentFromParagraphs('empty.docx', 'docx', [])).toEqual({ name: 'empty.docx', source: 'docx', pages: [] })
    expect(documentFromParagraphs('empty.docx', 'docx', ['', ' ']).pages).toEqual([])
  })

  it('keeps a very short paragraph and drops the text of one in an old font', () => {
    const doc = documentFromParagraphs('a.docx', 'docx', ['Ok.', ';g ifj.kke gS rFkk ;g vkns\'k fd;k tkrk gS fd'])
    expect(doc.pages[0]).toEqual({ ref: { kind: 'para', n: 1 }, status: 'read', text: 'Ok.' })
    expect(doc.pages[1]).toEqual({ ref: { kind: 'para', n: 2 }, status: 'unreadable', text: '' })
  })
})

describe('unreadRefs and describeRefs, more cases', () => {
  it('lists nothing when every page was read', () => {
    const doc: ReadDocument = { name: 'y.pdf', source: 'pdf', pages: [1, 2].map((n) => ({
      ref: { kind: 'page' as const, n }, status: 'read' as const, text: 'words' })) }
    expect(unreadRefs(doc)).toEqual([])
  })

  it('lists paragraphs not read beside pages not read, each as they stand', () => {
    const doc = documentFromParagraphs('z.txt', 'text', ['first', ';g ifj.kke gS rFkk ;g vkns\'k fd;k tkrk gS fd'])
    expect(unreadRefs(doc)).toEqual([{ kind: 'para', n: 2 }])
  })

  it('names pages first and then paragraphs, each with its own word', () => {
    expect(describeRefs([
      { kind: 'para', n: 3 }, { kind: 'page', n: 9 }, { kind: 'page', n: 4 }, { kind: 'para', n: 2 },
    ])).toBe('pages 4 and 9, paras 2 and 3')
    expect(describeRefs([{ kind: 'para', n: 2 }, { kind: 'page', n: 7 }])).toBe('page 7, para 2')
  })

  it('names one ref once, however often it is given', () => {
    expect(describeRefs([{ kind: 'page', n: 4 }, { kind: 'page', n: 4 }])).toBe('page 4')
  })

  it('drops a ref that is not a place on a document', () => {
    expect(describeRefs([{ kind: 'page', n: 0 }, { kind: 'page', n: 1.5 }, { kind: 'page', n: Number.NaN }]))
      .toBe('')
    expect(describeRefs([{ kind: 'sideways', n: 4 } as never, { kind: 'page', n: 2 }])).toBe('page 2')
  })
})
