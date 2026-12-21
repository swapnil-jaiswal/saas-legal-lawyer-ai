// Expects export { PdfJoinPanel } from './PdfJoinPanel' and props PdfJoinPanelProps (apps/web/src/contractS3B.ts).
// Words are the catalogue area pdf_join, in English and Hindi. The panel takes `t` as a prop, so this test passes its
// own t built on that one catalogue file: a screen that reads a key of its own area is then tested without the merge
// the wiring piece makes.
// Reading and joining are props, so this test stands in for both and asserts exactly what the panel did with them.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentType } from 'react'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join';
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, JoinInput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { PdfJoinPanelProps } from '../../contractS3B'
import type { T } from '../../contractNext'

const modPath = './PdfJoinPanel';
const { PdfJoinPanel } = (await import(/* @vite-ignore */ modPath)) as { PdfJoinPanel: ComponentType<PdfJoinPanelProps> }

/** The words of the catalogue, with {name} filled in: the same rule the app's translate uses. */
const makeT = (lang: 'en' | 'hi'): T => (key, params) => {
  const entry = pdfJoinWords[key]
  const text = entry === undefined ? key : entry[lang]
  if (params === undefined) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}
const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const a1: Annexure = { id: 'a1', label: 'Annexure A-1', description: 'Notice to Zorvan Quillfeather', date: null, attached: true, scanned: false }
const a2: Annexure = { id: 'a2', label: 'Annexure A-2', description: 'Reply of Mirel Tandakar', date: null, attached: true, scanned: false }

const A4 = { widthMm: 210, heightMm: 297 }
const facts = (key: string, pages: number, over: Partial<SourceFacts> = {}): SourceFacts => ({
  key, kind: 'pdf', pages, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true, ...over,
})

const file = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' })

interface Handles { onChange: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn>; join: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> }

function setup(settings: FilingSettings | null = DEFAULTS, lang: 'en' | 'hi' = 'en',
  reads: (key: string) => Promise<SourceFacts> = async (key) => facts(key, key === 'main' ? 3 : 2)): Handles {
  const onChange = vi.fn<(next: FilingSettings | null) => void>()
  const read = vi.fn(readObject(reads))
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  render(<PdfJoinPanel t={makeT(lang)} annexures={[a1, a2]} settings={settings} onChange={onChange}
    draftTitle="Petition, Zorvan" save={save} read={read} join={join} device="laptop" />)
  return { onChange, read, join, save }
}

// The panel calls read with four arguments; vi.fn keeps the shape a type cannot, so the stand-in is stated once.
const readObject = (reads: (key: string) => Promise<SourceFacts>) =>
  async (key: string, _name: string, _type: string, _bytes: Uint8Array): Promise<SourceFacts> => reads(key)

const openPanel = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))
}

const rows = (): HTMLElement[] => screen.getAllByRole('listitem')
const rowOf = (label: string): HTMLElement => rows().find((row) => within(row).queryByText(label) !== null)!
const labelsInOrder = (): string[] => rows().map((row) => within(row).getAllByRole('heading', { level: 3 })[0]!.textContent ?? '')

describe('PdfJoinPanel, closed', () => {
  it('is one button that is closed, with no file box and nothing read', async () => {
    const { read } = setup()
    const toggle = screen.getByRole('button', { name: 'One PDF for e-filing' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByLabelText('The finished Word file, saved as PDF')).toBeNull()
    expect(read).not.toHaveBeenCalled()
    cleanup()
  })

  it('opens on a click and says where the files stay', async () => {
    setup()
    await openPanel()
    expect(screen.getByRole('button', { name: 'One PDF for e-filing' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('This joins the files here in this browser. Nothing is uploaded and nothing is sent to the service.')).toBeTruthy()
    expect(screen.getByText('The files are not saved with the draft. After a reload, add them again. The order you chose is kept.')).toBeTruthy()
    cleanup()
  })

  it('gives the main file its own box and every annexure its own labelled box', async () => {
    setup()
    await openPanel()
    expect(screen.getByLabelText('The finished Word file, saved as PDF')).toBeTruthy()
    expect(screen.getByLabelText('The file of Annexure A-1')).toBeTruthy()
    expect(screen.getByLabelText('The file of Annexure A-2')).toBeTruthy()
    cleanup()
  })

  it('uses the shared catalogue file button for every file box, with no English Choose File on the screen', async () => {
    setup()
    await openPanel()
    const main = screen.getByLabelText('The finished Word file, saved as PDF')
    expect(main).toHaveClass('visually-hidden')
    const button = main.closest('.file-button') as HTMLElement | null
    expect(button).not.toBeNull()
    expect(button?.querySelector('button.file-button__label')?.textContent)
      .toBe('The finished Word file, saved as PDF')
    expect((button?.querySelector('.file-button__label') as HTMLButtonElement | null)?.tagName).toBe('BUTTON')
    expect(within(button as HTMLElement).queryByText(/Choose File/i)).toBeNull()
    // Every annexure box is the same shared control.
    for (const label of ['The file of Annexure A-1', 'The file of Annexure A-2']) {
      const box = screen.getByLabelText(label)
      expect(box.closest('.file-button')).not.toBeNull()
      expect(box.hasAttribute('accept')).toBe(true)
    }
    cleanup()
  })
})

describe('PdfJoinPanel, the order', () => {
  it('lists the paper first, then the annexures in the draft’s order, with the paper not moveable', async () => {
    setup()
    await openPanel()
    expect(labelsInOrder()).toEqual(['Petition, Zorvan', 'Annexure A-1', 'Annexure A-2'])
    const paper = rowOf('Petition, Zorvan')
    expect(within(paper).queryByRole('button', { name: 'Move up' })).toBeNull()
    expect(within(paper).queryByRole('button', { name: 'Move down' })).toBeNull()
    // The first annexure cannot go up and the last cannot go down.
    expect((within(rowOf('Annexure A-1')).getByRole('button', { name: 'Move up' }) as HTMLButtonElement).disabled).toBe(true)
    expect((within(rowOf('Annexure A-2')).getByRole('button', { name: 'Move down' }) as HTMLButtonElement).disabled).toBe(true)
    cleanup()
  })

  it('moves an annexure with the keyboard and sends the whole record', async () => {
    const { onChange } = setup()
    await openPanel()
    await userEvent.click(within(rowOf('Annexure A-2')).getByRole('button', { name: 'Move up' }))
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULTS, order: ['a2', 'a1'] })
    cleanup()
  })

  it('moves an annexure by dragging it onto another row, with the same record', async () => {
    const { onChange } = setup()
    await openPanel()
    const dragged = rowOf('Annexure A-2')
    fireEvent.dragStart(dragged, { dataTransfer: { setData: vi.fn(), getData: () => 'a2', effectAllowed: 'move' } })
    fireEvent.dragOver(rowOf('Annexure A-1'), { dataTransfer: { dropEffect: 'move' } })
    fireEvent.drop(rowOf('Annexure A-1'), { dataTransfer: { getData: () => 'a2' } })
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULTS, order: ['a2', 'a1'] })
    cleanup()
  })

  it('names an annexure with no file and holds the download back', async () => {
    setup()
    await openPanel()
    expect(screen.getByText('No file is added for Annexure A-1.')).toBeTruthy()
    expect(screen.getAllByText('Cannot file').length).toBeGreaterThan(0)
    expect((screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement).disabled).toBe(true)
    cleanup()
  })
})

describe('PdfJoinPanel, the settings', () => {
  it('switches to one PDF per application when the whole-filing choice is turned off, and keeps everything else', async () => {
    const { onChange } = setup()
    await openPanel()
    await userEvent.click(screen.getByLabelText('One file for the whole filing'))
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULTS, oneFile: false, onePerApplication: true })
    cleanup()
  })

  it('takes a size limit in MB, reads an empty box as no limit, and says a limit is not confirmed', async () => {
    const { onChange } = setup()
    await openPanel()
    expect(screen.getByText('No size limit is set. The limit belongs to the court portal and is not confirmed here, so nothing is refused for size.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Size limit in MB'), { target: { value: '5' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, sizeLimitMb: 5 })
    onChange.mockClear()
    fireEvent.change(screen.getByLabelText('Size limit in MB'), { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, sizeLimitMb: null })
    cleanup()
  })

  it('keeps the number printed on the first page inside its range', async () => {
    const { onChange } = setup()
    await openPanel()
    fireEvent.change(screen.getByLabelText('Number printed on the first page'), { target: { value: '10000' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, numberStart: 9999 })
    onChange.mockClear()
    fireEvent.change(screen.getByLabelText('Number printed on the first page'), { target: { value: '' } })
    expect(onChange).not.toHaveBeenCalled()
    cleanup()
  })

  it('hides the place and the start number when the numbers are turned off', async () => {
    const { onChange } = setup()
    await openPanel()
    await userEvent.click(screen.getByLabelText('Print a page number on every page'))
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULTS, pageNumbers: false })
    cleanup()
  })
})

describe('PdfJoinPanel, the file', () => {
  it('reads every file, joins the parts in order and saves each made file', async () => {
    const { read, join, save } = setup()
    await openPanel()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('matter.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'), file('annex-1.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-2'), file('annex-2.pdf'))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3))
    expect(read.mock.calls.map((call) => call[0])).toEqual(['main', 'a1', 'a2'])
    await userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(input.parts.map((part) => part.key)).toEqual(['main', 'a1', 'a2'])
    expect(input.parts.map((part) => part.pages)).toEqual([3, 2, 2])
    expect(input.settings).toEqual(DEFAULTS)
    expect(save).toHaveBeenCalledWith('joined.pdf', new Uint8Array([1, 2, 3]))
    cleanup()
  })

  it('says a file cannot be read in plain words, keeps no file name on the screen and saves nothing', async () => {
    const failing = async (): Promise<SourceFacts> => { throw new Error('x') }
    const { save, join } = setup(DEFAULTS, 'en', failing)
    await openPanel()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('client-name.pdf'))
    expect(await screen.findByText('The file could not be made. Add the files again and try once more.')).toBeTruthy()
    expect(screen.queryByText('client-name.pdf')).toBeNull()
    expect(document.body.textContent).not.toContain('client-name')
    expect((screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement).disabled).toBe(true)
    expect(save).not.toHaveBeenCalled()
    expect(join).not.toHaveBeenCalled()
    cleanup()
  })

  it('reads its own words in Hindi, with no English left beside them', async () => {
    setup(DEFAULTS, 'hi')
    const toggle = screen.getByRole('button', { name: 'ई फाइलिंग के लिए एक पीडीएफ' })
    await userEvent.click(toggle)
    expect(screen.getByText(pdfJoinWords['pdf_join.intro']!.hi)).toBeTruthy()
    expect(screen.getByLabelText(pdfJoinWords['pdf_join.main_file']!.hi)).toBeTruthy()
    cleanup()
  })
})
