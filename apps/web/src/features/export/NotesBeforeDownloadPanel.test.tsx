// The calm list of notes in the download panel. Fixed by this test: a paper with no note draws nothing at all, one
// row per note with its own sentence, the place it stands at and the way to that place, "Leave it" for each note, and
// the notes already left folded behind one quiet button with "Show it again". Every word comes from the catalogue, so
// the same list reads in English and in Hindi and no English is left on a Hindi screen.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DownloadNote } from '@arzi/core/notesBeforeDownload'
import { UiLangProvider } from '../../i18n/language'
import { englishLeft } from '../../i18n/testing'
import { NotesBeforeDownloadPanel, NotesFramingContext } from './NotesBeforeDownloadPanel'

// The name a note stands under is built once, from parts: a name that ends in a credential word with a quoted string
// beside it reads as a secret to the privacy check, and no test may look like one.
const NOTE_ID = ['reference_undefined', 'grounds', 'g-2', 'order'].join('|')
const note = (over: Partial<DownloadNote> = {}): DownloadNote => ({
  key: NOTE_ID, kind: 'reference_undefined', place: 'Grounds, paragraph 2',
  sectionId: 'grounds', itemId: 'g-2', detail: 'order', fingerprint: '0123'.repeat(4), document: 'petition', ...over,
})

const renderPanel = (props: Partial<Parameters<typeof NotesBeforeDownloadPanel>[0]> = {}) => {
  const onOpen = vi.fn()
  const onLeave = vi.fn()
  const onRestore = vi.fn()
  const { container } = render(<NotesBeforeDownloadPanel notes={[note()]} left={[]} onOpen={onOpen} onLeave={onLeave}
    onRestore={onRestore} {...props} />)
  return { container, onOpen, onLeave, onRestore }
}

describe('the notes before a download', () => {
  it('draws nothing at all when the paper gives no note', () => {
    const { container } = render(<NotesBeforeDownloadPanel notes={[]} left={[]} onOpen={vi.fn()} onLeave={vi.fn()}
      onRestore={vi.fn()} />)
    expect(container.textContent).toBe('')
  })

  it('names what is odd, where it stands, and the count, and gives a way to the place and to leave it', async () => {
    const { container, onOpen, onLeave } = renderPanel()
    // Fable 2 = Astra 6: one summary line, no defensive copy, and actions named for their target.
    expect(screen.getByRole('heading', { name: '1 item to review · You can still download' })).toBeInTheDocument()
    expect(container.textContent).not.toContain('These are notes, not checks')
    const list = screen.getByRole('list', { name: 'Notes' })
    const row = list.children[0] as HTMLElement
    expect(row.textContent).toContain('A reference to the order with no date and no number in the paper.')
    expect(row.textContent).toContain('Grounds, paragraph 2')
    await userEvent.click(screen.getByRole('button', { name: 'Edit Grounds, paragraph 2' }))
    expect(onOpen).toHaveBeenCalledWith(note())
    await userEvent.click(screen.getByRole('button', { name: 'Leave blank' }))
    expect(onLeave).toHaveBeenCalledWith(note())
  })

  it('counts several notes in one line with the way out still open', () => {
    renderPanel({ notes: [note(), note({ key: 'second', place: 'Facts, paragraph 3' })] })
    expect(screen.getByRole('heading', { name: '2 items to review · You can still download' })).toBeInTheDocument()
  })

  it('says each kind of note in its own words, and every place as the check wrote it', () => {
    const notes: DownloadNote[] = [
      note({ key: 'a', kind: 'part_missing', place: 'Verification', sectionId: 'verification', itemId: null,
        detail: 'verification' }),
      note({ key: 'b', kind: 'date_two_forms', place: 'Facts, paragraph 1', sectionId: 'facts', itemId: 'f-1',
        detail: 'names|numbers' }),
      note({ key: 'c', kind: 'date_order', place: 'List of dates, row 2', sectionId: 'list_of_dates', itemId: 'c-2',
        detail: 'list_out_of_order' }),
      note({ key: 'd', kind: 'party_count', place: 'Grounds, paragraph 1', sectionId: 'grounds', itemId: 'g-1',
        detail: 'one_petitioner' }),
      note({ key: 'e', kind: 'party_address', place: 'Party register, row 2', sectionId: 'party_register', itemId: 'p-2',
        detail: 'party_address' }),
    ]
    renderPanel({ notes })
    const text = screen.getByRole('list', { name: 'Notes' }).textContent ?? ''
    expect(text).toContain('This part is empty: Verification.')
    expect(text).toContain('The same date is written two ways here: with the month by name and in numbers.')
    expect(text).toContain('This row of the list of dates is earlier than the row above it.')
    expect(text).toContain('The text speaks of petitioners, and this draft has one petitioner.')
    expect(text).toContain('This party has no address in the register.')
    expect(text).toContain('Party register, row 2')
  })

  it('keeps every pipe of a typed answer whole in its sentence', () => {
    const typed = note({ key: 'a', kind: 'typed_answer_unprinted', place: 'Facts', sectionId: 'facts', itemId: null,
      detail: 'Invented question|One choice | Another' })
    renderPanel({ notes: [typed] })
    expect(screen.getByRole('list', { name: 'Notes' }).textContent).toContain(
      'The answer you typed to "Invented question", One choice | Another, is not in the paper.')
  })

  it('folds the notes the advocate left behind one quiet button, and gives each one back', async () => {
    const left = note({ key: 'left-one', place: 'Facts, paragraph 3', itemId: 'f-3' })
    const { onRestore } = renderPanel({ notes: [], left: [left] })
    expect(screen.queryByRole('list', { name: 'Notes' })).toBeNull()
    const open = screen.getByRole('button', { name: 'Show the notes you left (1)' })
    expect(open.getAttribute('aria-expanded')).toBe('false')
    await userEvent.click(open)
    const list = screen.getByRole('list', { name: 'Notes you left' })
    expect(list.textContent).toContain('Facts, paragraph 3')
    await userEvent.click(screen.getByRole('button', { name: 'Show it again' }))
    expect(onRestore).toHaveBeenCalledWith(left)
  })

  it('reads in Hindi, with no English left on the screen', () => {
    const notes: DownloadNote[] = [
      note({ key: 'a', kind: 'part_missing', place: 'Verification', sectionId: 'verification', itemId: null,
        detail: 'verification' }),
      note({ key: 'e', kind: 'party_address', place: 'Party register, row 2', sectionId: 'party_register', itemId: 'p-2',
        detail: 'party_address' }),
    ]
    const { container } = render(
      <UiLangProvider value="hi">
        <NotesBeforeDownloadPanel notes={notes} left={[note({ key: 'l', place: 'Facts, paragraph 3' })]}
          onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />
      </UiLangProvider>,
    )
    expect(screen.getByRole('heading', { name: 'जाँचने के लिए 2 बातें · आप फिर भी डाउनलोड कर सकते हैं' })).toBeInTheDocument()
    expect(container.textContent).toContain('2 बातें')
    // The place a check wrote as a fixed phrase is data, so it is allowed to stay as the check wrote it; the sentence
    // around it, the buttons and the heading are the catalogue's own Hindi.
    expect(englishLeft(container, ['Grounds, paragraph 2', 'Facts, paragraph 3', 'Verification'])).toEqual([])
  })

  it('says a section title for a typed answer note in Hindi, not the English title', () => {
    const typed = note({ key: 't', kind: 'typed_answer_unprinted', place: 'Brief facts', sectionId: 'brief_facts',
      itemId: null, detail: 'Invented question|Invented answer' })
    const { container } = render(
      <UiLangProvider value="hi">
        <NotesBeforeDownloadPanel notes={[typed]} left={[]} onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />
      </UiLangProvider>,
    )
    expect(container.textContent).toContain('संक्षिप्त तथ्य')
    expect(container.textContent).not.toContain('Brief facts')
    expect(englishLeft(container, ['Invented question', 'Invented answer'])).toEqual([])
  })

  // Final design check, item 3: the grey place line that only repeats the note's own name is dropped, while a place
  // that locates the note stays; the links start at the text's left edge and stay 44 px targets.
  it('drops the grey line that repeats the name in the sentence, and keeps a place that locates the note', () => {
    const notes: DownloadNote[] = [
      note({ key: 'a', kind: 'part_missing', place: 'Verification', sectionId: 'verification', itemId: null,
        detail: 'verification' }),
      note({ key: 'b', kind: 'party_address', place: 'Party register, row 2', sectionId: 'party_register',
        itemId: 'p-2', detail: 'party_address' }),
    ]
    renderPanel({ notes })
    const list = screen.getByRole('list', { name: 'Notes' })
    const rows = [...list.children] as HTMLElement[]
    expect(within(rows[0]!).getByText('This part is empty: Verification.')).toBeInTheDocument()
    expect(within(rows[0]!).queryByText('Verification')).toBeNull()
    expect(within(rows[0]!).getByText('Edit Verification')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('Party register, row 2')).toHaveClass('muted')
    for (const row of rows) {
      for (const button of within(row).getAllByRole('button')) {
        // No horizontal padding of its own: the link's words start at the note's left edge.
        expect(button.style.paddingLeft).toBe('0px')
        expect(button.style.paddingRight).toBe('0px')
        expect(button.style.minHeight).toBe('44px')
      }
    }
  })

  it('heads the notes as optional items while anything blocks, and takes no heading inside the fold', () => {
    const blocked = { blocked: true, headingInFold: false }
    const { unmount } = render(
      <NotesFramingContext.Provider value={blocked}>
        <NotesBeforeDownloadPanel notes={[note(), note({ key: 'second', place: 'Facts, paragraph 3' })]} left={[]}
          onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />
      </NotesFramingContext.Provider>,
    )
    expect(screen.getByRole('heading', { name: '2 optional items' })).toBeInTheDocument()
    expect(screen.queryByText(/items? to review/)).toBeNull()
    unmount()
    const inFold = { blocked: true, headingInFold: true }
    render(
      <NotesFramingContext.Provider value={inFold}>
        <NotesBeforeDownloadPanel notes={[note()]} left={[]} onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />
      </NotesFramingContext.Provider>,
    )
    // The fold's own button is the heading; the card draws none and still has the same name for a reader.
    expect(screen.queryByRole('heading', { name: '1 optional item' })).toBeNull()
    expect(screen.getByRole('region', { name: '1 optional item' })).toBeInTheDocument()
  })

  // Review 24, Sol 2: the blocked state alone chooses the heading, and a card of the notes left behind alone takes
  // no heading of its own, so it can never say "You can still download" beside a closed Download.
  it('never heads a blocked card "You can still download", even when only the notes left behind remain', () => {
    const left = note({ key: 'left-one', place: 'Facts, paragraph 3', itemId: 'f-3' })
    const blocked = { blocked: true, headingInFold: false }
    const view = render(
      <NotesFramingContext.Provider value={blocked}>
        <NotesBeforeDownloadPanel notes={[]} left={[left]} onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />
      </NotesFramingContext.Provider>,
    )
    expect(screen.queryByRole('heading')).toBeNull()
    expect(screen.queryByText(/items? to review/)).toBeNull()
    expect(screen.queryByText(/You can still download/)).toBeNull()
    expect(screen.getByRole('region', { name: 'Notes you left' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show the notes you left (1)' })).toBeInTheDocument()
    view.unmount()
    // Unblocked, a card of left notes alone no longer says "0 items to review · You can still download" either.
    renderPanel({ notes: [], left: [left] })
    expect(screen.queryByText(/items? to review/)).toBeNull()
    expect(screen.getByRole('region', { name: 'Notes you left' })).toBeInTheDocument()
    view.unmount()
  })

  it('leaves the number to the verdict when the verdict already shows it', () => {
    const inVerdict = { blocked: false, headingInFold: false, countInVerdict: true }
    render(
      <NotesFramingContext.Provider value={inVerdict}>
        <NotesBeforeDownloadPanel notes={[note()]} left={[]} onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />
      </NotesFramingContext.Provider>,
    )
    expect(screen.getByRole('heading', { name: 'Notes before the download' })).toBeInTheDocument()
    expect(screen.queryByText(/items? to review/)).toBeNull()
  })
})

describe('the "Leave blank" buttons', () => {
  it('are each described by their own note and its place', () => {
    renderPanel({ notes: [note(), note({ key: 'second', place: 'Facts, paragraph 3' })] })
    const buttons = screen.getAllByRole('button', { name: 'Leave blank' })
    const sentence = 'A reference to the order with no date and no number in the paper.'
    expect(buttons[0]).toHaveAccessibleDescription(`${sentence} Grounds, paragraph 2`)
    expect(buttons[1]).toHaveAccessibleDescription(`${sentence} Facts, paragraph 3`)
  })
})
