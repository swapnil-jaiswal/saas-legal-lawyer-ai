// S1-10 RESULT VIEW: my own tests, beside the planner's, for the hard cases the brief names and for what I tried to
// break. `t` records the params it was given and returns the key and its params, so a test can name both the word and
// the numbers that went into it. Invented names and text only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { READING_NOTE_MARK } from '@arzi/core/reading/contract'
import type { PointHeading, ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import { readingNoteText } from '@arzi/core/reading/readingResult'
import { readingResultWords } from '@arzi/core/i18n-areas/reading_result'
import type { ReadingResultViewProps } from '../../contractReading'
import { UiLangProvider } from '../../i18n/language'
import { ReadingResultView, describePlaces } from './ReadingResultView'

type Params = Readonly<Record<string, string | number>> | undefined
const calls: { key: string; params: Params }[] = []
const t = (key: string, params?: Params): string => {
  calls.push({ key, params })
  return params === undefined ? key : `${key} ${JSON.stringify(params)}`
}
const paramsOf = (key: string): Params => calls.filter((call) => call.key === key).at(-1)?.params

const point = (heading: PointHeading, text: string, n = 3, quote = 'The suit is decreed with costs') =>
  ({ heading, text, ref: { kind: 'page' as const, n }, quote })

const summary = (o: Partial<ReadingResult> = {}): ReadingResult => ({ task: 'summary', question: null, lookedAt: null,
  unread: [{ kind: 'page', n: 4 }, { kind: 'page', n: 9 }], points: [point('order', 'Suit decreed.')],
  notFound: [{ heading: 'findings', text: 'Invented finding.', ref: { kind: 'page', n: 2 },
    quote: 'not on the page at all' }], ...o })

const record = (o: Partial<ReadingRecord> = {}): ReadingRecord => ({ id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f',
  name: 'judgment.pdf', createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 },
  results: [summary()], ...o })

const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({ t, record: record(), warnAt: 3,
  busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...o })

describe('the catalogue', () => {
  it('names every heading a point can carry, in both languages', () => {
    const headings: PointHeading[] = ['facts', 'issues', 'findings', 'order', 'admitted', 'denied', 'unanswered',
      'contradiction', 'missing_document', 'citation_to_check', 'answer']
    for (const heading of headings) {
      const word = readingResultWords[`reading_result.heading.${heading}`]
      expect(word, heading).toBeDefined()
      expect(word?.en.length ?? 0, heading).toBeGreaterThan(0)
      expect(word?.hi.length ?? 0, heading).toBeGreaterThan(0)
    }
  })

  it('keeps the two words the browser test reads, and writes no dash and no ", and " in either language', () => {
    expect(readingResultWords['reading_result.points']?.en).toBe('Points')
    expect(readingResultWords['reading_result.not_found']?.en).toBe('Not found in the document')
    for (const [key, word] of Object.entries(readingResultWords)) {
      for (const lang of ['en', 'hi'] as const) {
        expect(word[lang] ?? '', key).not.toMatch(/[—–]/)
        expect(word[lang] ?? '', key).not.toMatch(/, and /)
        expect(word[lang] ?? '', key).not.toMatch(/^\s|\s$/)
      }
    }
  })

  it('writes its Hindi in Devanagari, never in Latin letters', () => {
    for (const [key, word] of Object.entries(readingResultWords))
      expect(word.hi ?? '', key).toMatch(/[\u0900-\u097F]/)
  })

  it('says the note is made by AI and must be checked', () => {
    expect(readingResultWords['reading_result.ai_note']?.en).toMatch(/AI/)
    expect(readingResultWords['reading_result.ai_note']?.en).toMatch(/check/i)
  })
})

describe('places', () => {
  it('names one place once, in the singular, even when it is given twice', () => {
    expect(describePlaces(t, [{ kind: 'page', n: 5 }, { kind: 'page', n: 5 }])).toContain('reading_result.place.page_one')
    expect(describePlaces(t, [{ kind: 'para', n: 5 }])).toContain('reading_result.place.para_one')
  })

  it('puts many places in order and joins the last two with the catalogue word', () => {
    expect(describePlaces(t, [{ kind: 'page', n: 9 }, { kind: 'page', n: 4 }, { kind: 'page', n: 12 }]))
      .toBe('reading_result.place.page_many {"numbers":"4, 9 reading_result.and 12"}')
  })

  it('names pages and paragraphs with their own words when a list has both', () => {
    const said = describePlaces(t, [{ kind: 'page', n: 4 }, { kind: 'para', n: 12 }])
    expect(said).toContain('reading_result.place.page_one')
    expect(said).toContain('reading_result.place.para_one')
    expect(said).toContain('reading_result.and')
  })

  it('names the unread pages in order and once, and nothing when none is unread', () => {
    expect(describePlaces(t, [])).toBe('')
    render(<ReadingResultView {...props({ record: record({ results: [summary({ unread: [{ kind: 'page', n: 9 },
      { kind: 'page', n: 4 }, { kind: 'page', n: 9 }] })] }) })} />)
    expect(paramsOf('reading_result.unread')).toEqual({ numbers: '4 reading_result.and 9' })
  })

  it('names no unread line when every page was read', () => {
    render(<ReadingResultView {...props({ record: record({ results: [summary({ unread: [] })] }) })} />)
    expect(screen.queryByText(/reading_result\.unread/)).toBeNull()
  })
})

describe('the two lists', () => {
  it('keeps every point of a mixed heading list out of the good region when it failed the check', () => {
    render(<ReadingResultView {...props({ record: record({ results: [summary()] }) })} />)
    const good = screen.getByRole('region', { name: 'reading_result.points' })
    const bad = screen.getByRole('region', { name: 'reading_result.not_found' })
    expect(good.textContent).not.toContain('Invented finding.')
    expect(bad.textContent).not.toContain('Suit decreed.')
    // The meaning is carried by words, never by colour: each list has its own heading in the page.
    expect(within(good).getByText('reading_result.points').tagName).toMatch(/^H[1-6]$/)
    expect(within(bad).getByText('reading_result.not_found').tagName).toMatch(/^H[1-6]$/)
  })

  it('gives the place and the quote of a good point, grouped under its heading', () => {
    const results = [summary({ points: [point('order', 'Suit decreed.'), point('facts', 'A suit was filed.', 2),
      point('order', 'Costs awarded.', 5)] })]
    render(<ReadingResultView {...props({ record: record({ results }) })} />)
    const good = screen.getByRole('region', { name: 'reading_result.points' })
    expect(within(good).getByText('reading_result.heading.facts')).toBeTruthy()
    expect(within(good).getAllByText('reading_result.heading.order')).toHaveLength(1)
    expect(good.textContent).toContain('The suit is decreed with costs')
    expect(good.textContent).toContain('reading_result.place.page_one {"n":5}')
  })

  it('prints the headings in the catalogue order, not in the order the model sent them', () => {
    const results = [summary({ points: [point('order', 'Suit decreed.'), point('facts', 'A suit was filed.', 2)] })]
    render(<ReadingResultView {...props({ record: record({ results }) })} />)
    const good = screen.getByRole('region', { name: 'reading_result.points' })
    const text = good.textContent ?? ''
    expect(text.indexOf('reading_result.heading.facts')).toBeLessThan(text.indexOf('reading_result.heading.order'))
  })

  it('shows the list apart even when every point failed the check', () => {
    const results = [summary({ points: [] })]
    render(<ReadingResultView {...props({ record: record({ results }) })} />)
    const good = screen.getByRole('region', { name: 'reading_result.points' })
    const bad = screen.getByRole('region', { name: 'reading_result.not_found' })
    expect(good.textContent).toContain('reading_result.no_points')
    expect(bad.textContent).toContain('Invented finding.')
  })

  it('shows a follow-up result with its question and its looked at pages', () => {
    const followUp: ReadingResult = { task: 'followup', question: 'Was rent paid?',
      lookedAt: [{ kind: 'page', n: 4 }, { kind: 'page', n: 9 }], unread: [], points: [point('answer', 'Rent was paid.')],
      notFound: [] }
    render(<ReadingResultView {...props({ record: record({ results: [summary(), followUp] }) })} />)
    expect(screen.getByText(/Was rent paid\?/)).toBeTruthy()
    expect(paramsOf('reading_result.looked_at')).toEqual({ places: 'reading_result.place.page_many {"numbers":"4 ' +
      'reading_result.and 9"}' })
  })

  it('shows no looked at line when the whole document was read', () => {
    render(<ReadingResultView {...props()} />)
    expect(screen.queryByText(/reading_result\.looked_at/)).toBeNull()
  })
})

describe('every result in the record', () => {
  it('gives each result its own good list and its own name, a follow-up by its question', () => {
    const followUp: ReadingResult = { task: 'followup', question: 'Was rent paid?', lookedAt: null, unread: [],
      points: [point('answer', 'Rent was paid.', 6, 'Rent was paid in April')],
      notFound: [{ heading: 'answer', text: 'Invented answer.', ref: { kind: 'page', n: 2 }, quote: 'not there' }] }
    render(<ReadingResultView {...props({ record: record({ results: [summary(), followUp] }) })} />)
    expect(screen.getAllByRole('region', { name: 'reading_result.points' })).toHaveLength(2)
    const groups = screen.getAllByRole('region')
    expect(groups.some((group) => (group.getAttribute('aria-label') ?? '').includes('Was rent paid?'))).toBe(true)
    expect(screen.getByText('reading_result.heading.answer')).toBeTruthy()
    expect(screen.getAllByRole('region', { name: 'reading_result.not_found' })).toHaveLength(2)
  })
})

describe('the follow-up box', () => {
  it('says how many are left and warns in a live region only when few are left', () => {
    const { rerender } = render(<ReadingResultView {...props()} />)
    expect(paramsOf('reading_result.left')).toEqual({ count: 15 })
    expect(screen.queryByRole('status')).toBeNull()
    rerender(<ReadingResultView {...props({ record: record({ followUps: { used: 12, limit: 15 } }) })} />)
    expect(screen.getByRole('status').textContent).toContain('reading_result.few_left')
    expect(paramsOf('reading_result.few_left')).toEqual({ count: 3 })
  })

  it('at none: a plain sentence, no live region and a disabled button', () => {
    render(<ReadingResultView {...props({ record: record({ followUps: { used: 15, limit: 15 } }) })} />)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByText('reading_result.no_left')).toBeTruthy()
    expect(screen.queryByText(/reading_result\.left/)).toBeNull()
    expect((screen.getByRole('button', { name: 'reading_result.ask' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByLabelText('reading_result.question') as HTMLTextAreaElement).disabled).toBe(true)
  })

  it('never asks a blank question, and trims what it asks', async () => {
    const onAsk = vi.fn()
    render(<ReadingResultView {...props({ onAsk })} />)
    const ask = screen.getByRole('button', { name: 'reading_result.ask' }) as HTMLButtonElement
    const box = screen.getByLabelText('reading_result.question')
    expect(ask.disabled).toBe(true)
    await userEvent.type(box, '   ')
    expect(ask.disabled).toBe(true)
    await userEvent.click(ask)
    expect(onAsk).not.toHaveBeenCalled()
    await userEvent.clear(box)
    await userEvent.type(box, '  Was rent paid?  ')
    await userEvent.click(ask)
    expect(onAsk).toHaveBeenCalledWith('Was rent paid?', '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f')
    expect((screen.getByLabelText('reading_result.question') as HTMLTextAreaElement).value).toBe('')
  })

  it('asks nothing and copies nothing while the document is being read', () => {
    render(<ReadingResultView {...props({ busy: true })} />)
    expect(screen.getByText('reading_result.busy')).toBeTruthy()
    for (const name of ['reading_result.ask', 'reading_result.copy', 'reading_result.download'])
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled, name).toBe(true)
  })

  it('fails closed on a damaged count: no questions left rather than an open box', async () => {
    const onAsk = vi.fn()
    const broken = { used: Number.NaN, limit: Number.NaN } as { used: number; limit: number }
    render(<ReadingResultView {...props({ onAsk, record: record({ followUps: broken }) })} />)
    expect(screen.getByText('reading_result.no_left')).toBeTruthy()
    await userEvent.type(screen.getByLabelText('reading_result.question'), 'Was rent paid?')
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.ask' }))
    expect(onAsk).not.toHaveBeenCalled()
  })
})

describe('copy and download', () => {
  it('copies exactly the text the Word note holds: one writer, the mark first, not found kept apart', async () => {
    const onCopy = vi.fn()
    const followUp: ReadingResult = { task: 'followup', question: 'Was rent paid?', lookedAt: [{ kind: 'page', n: 4 }],
      unread: [], points: [point('answer', 'Rent was paid.')], notFound: [] }
    const first = summary()
    render(<ReadingResultView {...props({ onCopy, record: record({ results: [first, followUp] }) })} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.copy' }))
    const text = String(onCopy.mock.calls[0]?.[0])
    // The copy is the note itself, not a second rendering of it: the Word download builds the same text.
    expect(text).toBe(readingNoteText(record().name, first, 'en'))
    const lines = text.split('\n')
    expect(lines[0]).toBe(READING_NOTE_MARK)
    expect(lines[1]).toBe(`Document: ${record().name}`)
    expect(text).toContain('Suit decreed.')
    expect(text).toContain('The suit is decreed with costs')
    // A point that failed the check stands after its own heading, never among the good points of its result.
    expect(text.indexOf('Not found in the document')).toBeGreaterThan(text.indexOf('Suit decreed.'))
    expect(text.indexOf('Invented finding.')).toBeGreaterThan(text.indexOf('Not found in the document'))
  })

  it('writes the note headings in the interface language, and the same text goes to Copy', async () => {
    const onCopy = vi.fn()
    const first = summary()
    render(<ReadingResultView {...props({ onCopy, record: record({ results: [first] }) })} />,
      { wrapper: ({ children }) => <UiLangProvider value="hi">{children}</UiLangProvider> })
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.copy' }))
    const text = String(onCopy.mock.calls[0]?.[0])
    expect(text).toBe(readingNoteText(record().name, first, 'hi'))
    // The heading of the point is the catalogue's Hindi word for it.
    expect(text).toContain(readingResultWords['reading_result.heading.order']?.hi ?? '')
    expect(text).toContain(readingResultWords['reading_result.not_found']?.hi ?? '')
    expect(text).not.toContain(readingResultWords['reading_result.heading.order']?.en ?? '')
  })

  it('downloads the summary or review, not a follow-up answer', async () => {
    const onDownload = vi.fn()
    const followUp: ReadingResult = { task: 'followup', question: 'Was rent paid?', lookedAt: null, unread: [],
      points: [], notFound: [] }
    const first = summary()
    render(<ReadingResultView {...props({ onDownload, record: record({ results: [first, followUp] }) })} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.download' }))
    expect(onDownload).toHaveBeenCalledWith(first)
  })

  it('has nothing to copy or download when the record holds no result', () => {
    render(<ReadingResultView {...props({ record: record({ results: [] }) })} />)
    expect((screen.getByRole('button', { name: 'reading_result.copy' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'reading_result.download' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
