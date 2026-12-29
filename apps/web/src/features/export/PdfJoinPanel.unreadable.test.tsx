// The "one PDF for e-filing" panel, attacked where the reader's own facts meet the screen (brought in from the
// break-the-code pass and kept green by the finish pass). A file the reader cannot open (a password, or a picture
// renamed .pdf) comes back from pdfRead.ts as its blank() plus one flag: pages 0 and no text question asked. Reads and
// joins are stand-ins, as in the planner's test.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form'
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, JoinInput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { UiCatalogue } from '@arzi/core/signaturesNext'
import type { PdfJoinPanelProps } from '../../contractS3B'
import type { T } from '../../contractNext'
import { PdfJoinPanel } from './PdfJoinPanel'

const ALL_WORDS: UiCatalogue = { ...pagesFormWords, ...pdfJoinWords }

const inLanguage = (lang: 'en' | 'hi'): T => (key, params) => {
  const entry = ALL_WORDS[key]
  const text = entry === undefined ? key : entry[lang]
  if (params === undefined) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const annexure = (id: string): Annexure => ({
  id, label: `Annexure ${id}`, description: `Notice to Zorvan Quillfeather ${id}`, date: null, attached: true, scanned: false,
})

const A4 = { widthMm: 210, heightMm: 297 }
const facts = (key: string, pages: number, over: Partial<SourceFacts> = {}): SourceFacts => ({
  key, kind: 'pdf', pages, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true, ...over,
})

/** Exactly what pdfRead.ts answers for a file it could not open: its blank() and the one flag that says why. */
const couldNotOpen = (key: string, why: 'encrypted' | 'damaged'): SourceFacts =>
  facts(key, 0, { pageSizes: [], textPages: [], textChecked: false, [why]: true })

const file = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' })
const mainBox = 'The finished Word file, saved as PDF'
const boxOf = (id: string) => screen.getByLabelText(`The file of Annexure ${id}`)
const make = () => screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement

function setup(options: {
  annexures?: Annexure[]; readFacts?: (key: string) => SourceFacts; joinDelay?: number; lang?: 'en' | 'hi';
} = {}) {
  const onChange = vi.fn<(next: FilingSettings | null) => void>()
  const read = vi.fn(async (key: string) => (options.readFacts ?? ((one: string) => facts(one, one === 'main' ? 3 : 2)))(key))
  const join = vi.fn(async (_input: JoinInput) => {
    if (options.joinDelay !== undefined) await new Promise((done) => setTimeout(done, options.joinDelay))
    return [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }]
  })
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  const props: PdfJoinPanelProps = {
    t: inLanguage(options.lang ?? 'en'), annexures: options.annexures ?? [annexure('a1')], settings: DEFAULTS,
    onChange, draftTitle: 'Petition, Zorvan', save, read, join, device: 'laptop',
  }
  render(<PdfJoinPanel {...props} />)
  return { onChange, read, join, save }
}

const openPanel = async (words: 'en' | 'hi' = 'en') =>
  userEvent.click(screen.getByRole('button', { name: words === 'en' ? 'One PDF for e-filing' : 'ई फाइलिंग के लिए एक पीडीएफ' }))

describe('PdfJoinPanel, a file the reader could not open', () => {
  // Input: the advocate chooses, for the main part, a PDF that needs a password, so the reader answers with pages 0
  // and encrypted true (pdfRead.ts blank() plus the flag). There are no annexures, so every part has a file.
  // This was the fault: every check was pushed as a pass, "Make the PDF" was enabled, and pressing it ended in the one
  // plain line "The file could not be made", which named neither the file nor the password.
  // Expected now: the locked part blocks, the reason is shown, and the button stays off.
  it('holds the download back when the only file is locked, instead of passing it', async () => {
    setup({ annexures: [], readFacts: (key) => couldNotOpen(key, 'encrypted') })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await waitFor(() => expect(make().disabled).toBe(true))
    expect(screen.getByText('Fix what is listed before making the file.')).toBeTruthy()
    cleanup()
  })

  // Input: the annexure's "file" is a picture renamed .pdf, so the reader answers with pages 0 and damaged true.
  // This was the fault: the panel counted the annexure as chosen, passed every check and enabled the download.
  // Expected now: a part the reader could not read blocks the filing.
  it('holds the download back when a chosen annexure is damaged, instead of passing it', async () => {
    setup({ readFacts: (key) => (key === 'main' ? facts('main', 3) : couldNotOpen(key, 'damaged')) })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('a1-as-picture.pdf'))
    await waitFor(() => expect(make().disabled).toBe(true))
    cleanup()
  })

  // Input: a valid PDF with no page at all, as pdfRead.ts reports it: pages 0, encrypted false, damaged false.
  // Expected: the panel says what is true of a sound file with no page, and holds Make off.
  it('names a part with no page as it is, and holds the download back', async () => {
    setup({ readFacts: (key) => (key === 'main' ? facts('main', 3) : facts(key, 0, { pageSizes: [], textPages: [], textChecked: false })) })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('a1-empty.pdf'))
    await waitFor(() => expect(make().disabled).toBe(true))
    expect(screen.getByText('This file has no pages. Choose the file again or take it out.')).toBeTruthy()
    cleanup()
  })

  // Input: a torn annexure and a sound file that holds no page beside it.
  // Expected: each has its own line, and the no-page file is not named as damaged.
  it('gives a torn file and a no-page file their own lines', async () => {
    setup({
      annexures: [annexure('a1'), annexure('a2')],
      readFacts: (key) => (key === 'main' ? facts('main', 3) : key === 'a1' ? couldNotOpen(key, 'damaged') : facts(key, 0, { pageSizes: [], textPages: [], textChecked: false })),
    })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('a1-as-picture.pdf'))
    await userEvent.upload(boxOf('a2'), file('a2-empty.pdf'))
    await waitFor(() => expect(make().disabled).toBe(true))
    expect(screen.getByText(
      'The file Annexure a1 Notice to Zorvan Quillfeather a1 could not be opened. It is damaged, or it is not really a PDF.',
    )).toBeTruthy()
    expect(screen.getByText('This file has no pages. Choose the file again or take it out.')).toBeTruthy()
    cleanup()
  })

  // The same truthful line in Hindi.
  it('says a file has no pages in Hindi too', async () => {
    setup({ annexures: [], readFacts: (key) => facts(key, 0, { pageSizes: [], textPages: [], textChecked: false }), lang: 'hi' })
    await openPanel('hi')
    await userEvent.upload(screen.getByLabelText('तैयार वर्ड फ़ाइल, पीडीएफ में सहेजी हुई'), file('matter.pdf'))
    const button = screen.getByRole('button', { name: 'पीडीएफ बनाएँ' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(true))
    expect(screen.getByText('इस फ़ाइल में कोई पृष्ठ नहीं है। फ़ाइल फिर से चुनें या उसे हटा दें।')).toBeTruthy()
    cleanup()
  })
})

describe('PdfJoinPanel, the part that could not be opened is named', () => {
  // Input: the main file is locked. The check names the block but has no page of it to name, so the panel must say
  // which file to change, in the words the advocate sees, beside the button that is off.
  it('names the part and the plain reason in English', async () => {
    setup({ annexures: [], readFacts: (key) => couldNotOpen(key, 'encrypted') })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await waitFor(() => expect(make().disabled).toBe(true))
    expect(screen.getByText('The file Petition, Zorvan could not be opened. It is locked with a password.')).toBeTruthy()
    cleanup()
  })

  // Input: the annexure's file is a picture renamed .pdf, so it is damaged. The line names the annexure by its label
  // and its own description, never by the chosen file's name (which is the advocate's data and is never kept).
  it('names a damaged annexure by its label and its description', async () => {
    setup({ readFacts: (key) => (key === 'main' ? facts('main', 3) : couldNotOpen(key, 'damaged')) })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('a1-as-picture.pdf'))
    await waitFor(() => expect(make().disabled).toBe(true))
    expect(screen.getByText(
      'The file Annexure a1 Notice to Zorvan Quillfeather a1 could not be opened. It is damaged, or it is not really a PDF.',
    )).toBeTruthy()
    cleanup()
  })

  // The same sentence, in Hindi: a reason the advocate cannot read is not a reason.
  it('says it in Hindi too', async () => {
    setup({ annexures: [], readFacts: (key) => couldNotOpen(key, 'encrypted'), lang: 'hi' })
    await openPanel('hi')
    await userEvent.upload(screen.getByLabelText('तैयार वर्ड फ़ाइल, पीडीएफ में सहेजी हुई'), file('matter.pdf'))
    const button = screen.getByRole('button', { name: 'पीडीएफ बनाएँ' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(true))
    expect(screen.getByText('Petition, Zorvan की फ़ाइल खोली नहीं जा सकी। यह पासवर्ड से लॉक है।')).toBeTruthy()
    cleanup()
  })
})

describe('PdfJoinPanel, a filing over a limit of this version', () => {
  // Input: one annexure of 2 001 pages, every file chosen, so no check blocks anything.
  // Expected: the join's own refusal is never reached from the screen: the button is off and the page limit is said.
  it('turns Make off and says the page limit when the filing is too many pages', async () => {
    setup({ readFacts: (key) => facts(key, key === 'main' ? 3 : 2001) })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('a1.pdf'))
    await waitFor(() => expect(make().disabled).toBe(true))
    expect(screen.getByText('The filing would have 2004 pages. This version joins at most 2000.')).toBeTruthy()
    expect(screen.getByText(/over a limit of this version/)).toBeTruthy()
    cleanup()
  })

  // Input: 60 annexures, so the main part makes 61, every file chosen.
  // Expected: the button is off and the part limit is said, rather than a press ending in the generic error.
  // 61 files are chosen here in one turn each, with the change event alone: userEvent paints a whole pointer and focus
  // sequence per file, which is what made this one test take most of its time. The check is unmoved: every file is
  // read first (no row says it has no file), and the button is then still off, with the limit said beside it.
  it('turns Make off and says the part limit when the filing is too many parts', async () => {
    const many = Array.from({ length: 60 }, (_, at) => annexure(`a${at + 1}`))
    setup({ annexures: many, readFacts: (key) => facts(key, key === 'main' ? 3 : 1) })
    await openPanel()
    fireEvent.change(screen.getByLabelText(mainBox), { target: { files: [file('matter.pdf')] } })
    // The boxes are found once, row by row, rather than by label inside the loop: the shared file button puts its
    // words, icon and span in every row, so looking a label up sixty times would scan the whole panel each time.
    const boxes = screen.getAllByRole('listitem').map((row) => row.querySelector('input[type="file"]'))
    for (const [at, one] of many.entries()) fireEvent.change(boxes[at + 1]!, { target: { files: [file(`${one.id}.pdf`)] } })
    await waitFor(() => expect(screen.queryAllByText(/No file is added for/)).toHaveLength(0))
    expect(make().disabled).toBe(true)
    expect(screen.getByText('This filing has 61 parts. This version joins at most 60.')).toBeTruthy()
    expect(screen.getByText(/over a limit of this version/)).toBeTruthy()
    cleanup()
    // Sixty re-renders of a panel drawn with the shared file button take longer than the default five seconds; the
    // checks above are unchanged and none is skipped.
  }, 20_000)
})

describe('PdfJoinPanel, two quick presses on Make', () => {
  // Input: every file chosen, then two presses on "Make the PDF" in one turn of the event loop, with a join that
  // takes a moment. Expected: one join and one save, so the advocate is not handed two copies of one filing.
  it('makes the filing once for two quick presses', async () => {
    const { join, save } = setup({ joinDelay: 20 })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('a1.pdf'))
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(join).toHaveBeenCalledTimes(1)
    cleanup()
  })
})
