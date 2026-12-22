// My own attacks on the panel, beyond the planner's test: two files in one box, a file taken back, an annexure deleted
// while the panel is open, sixty annexures, a total too large for a phone, the number boxes, a join that fails, and a
// whole screen in Hindi with no English left beside it. Reads and joins are stand-ins, as in the planner's test.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form'
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, JoinInput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { UiCatalogue } from '@arzi/core/signaturesNext'
import { englishLeft } from '../../i18n/testing'
import { UiLangProvider } from '../../i18n/language'
import type { PdfJoinPanelProps } from '../../contractS3B'
import type { T } from '../../contractNext'
import { PdfJoinPanel } from './PdfJoinPanel'

const ALL_WORDS: UiCatalogue = { ...pagesFormWords, ...pdfJoinWords }

/** The words of the two areas the panel speaks, with {name} filled in: the same rule the app's translate uses. */
const makeT = (lang: 'en' | 'hi'): T => (key, params) => {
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
const facts = (key: string, pages: number, bytes = 1000, over: Partial<SourceFacts> = {}): SourceFacts => ({
  key, kind: 'pdf', pages, bytes, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true, ...over,
})

const file = (name: string, lastModified?: number) => new File([new Uint8Array([37, 80, 68, 70])], name,
  lastModified === undefined ? { type: 'application/pdf' } : { type: 'application/pdf', lastModified })

/** 22 December 2026, 11:45 PM on the Indian clock (18:15 UTC). */
const LATE = Date.UTC(2026, 11, 22, 18, 15)

const mainBox = 'The finished Word file, saved as PDF'
const boxOf = (id: string) => screen.getByLabelText(`The file of Annexure ${id}`)
const make = () => screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement

function setup(options: {
  annexures?: Annexure[]; settings?: FilingSettings; lang?: 'en' | 'hi'; bytes?: number; pages?: number;
  joinFails?: boolean; device?: 'phone' | 'laptop';
} = {}) {
  const onChange = vi.fn<(next: FilingSettings | null) => void>()
  const pages = options.pages ?? 2
  const bytes = options.bytes ?? 1000
  const read = vi.fn(async (key: string) => facts(key, key === 'main' ? 3 : pages, bytes))
  const join = vi.fn(async (_input: JoinInput) => {
    if (options.joinFails === true) throw new Error('the join gave up')
    return [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }]
  })
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  const props: PdfJoinPanelProps = {
    t: makeT(options.lang ?? 'en'),
    annexures: options.annexures ?? [annexure('a1'), annexure('a2')],
    settings: options.settings ?? DEFAULTS,
    onChange,
    draftTitle: 'Petition, Zorvan',
    save,
    read,
    join,
    device: options.device ?? 'laptop',
  }
  // The row's time is written in the interface language the provider holds, as everywhere else in the app.
  const view = render(options.lang === 'hi'
    ? <UiLangProvider value="hi"><PdfJoinPanel {...props} /></UiLangProvider>
    : <PdfJoinPanel {...props} />)
  return { ...view, props, onChange, read, join, save }
}

const openPanel = async (name = 'One PDF for e-filing') => {
  await userEvent.click(screen.getByRole('button', { name }))
}

const chooseAll = async (ids: string[] = ['a1', 'a2']) => {
  await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
  for (const id of ids) await userEvent.upload(boxOf(id), file(`${id}.pdf`))
}

describe('PdfJoinPanel, files', () => {
  it('takes the first file when two are chosen for one box, and reads only that one', async () => {
    const { read } = setup()
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), [file('first.pdf'), file('second.pdf')])
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
    expect(read.mock.calls.map((call) => call[0])).toEqual(['main'])
    cleanup()
  })

  it('names the annexure again when a chosen file is taken back, and holds the file back', async () => {
    setup()
    await openPanel()
    await chooseAll()
    expect((make() as HTMLButtonElement).disabled).toBe(false)
    // Taking the file away again is a change with no file in it.
    fireEvent.change(boxOf('a1'), { target: { files: [] } })
    expect(screen.getByText('No file is added for Annexure a1.')).toBeTruthy()
    await waitFor(() => expect(make().disabled).toBe(true))
    cleanup()
  })

  it('drops an annexure deleted while the panel is open, without a word about it and without a read', async () => {
    const { props, read, rerender } = setup()
    await openPanel()
    await chooseAll()
    expect(read).toHaveBeenCalledTimes(3)
    rerender(<PdfJoinPanel {...props} annexures={[annexure('a1')]} />)
    expect(screen.queryByLabelText('The file of Annexure a2')).toBeNull()
    expect(screen.queryByText('Annexure a2')).toBeNull()
    expect(read).toHaveBeenCalledTimes(3)
    expect((make() as HTMLButtonElement).disabled).toBe(false)
    cleanup()
  })

  it('draws sixty annexures, names the limit it is over, and moves nothing at the ends', async () => {
    const many = Array.from({ length: 60 }, (_, at) => annexure(`a${at + 1}`))
    setup({ annexures: many })
    await openPanel()
    expect(screen.getAllByRole('listitem')).toHaveLength(61)
    // Sixty annexures and the paper are sixty-one parts, one over what this version joins, and it says so.
    expect(screen.getByText('This filing has 61 parts. This version joins at most 60.')).toBeTruthy()
    // The button that would move the last one down is off, and the first cannot go up.
    expect((within(screen.getAllByRole('listitem')[1]!).getByRole('button', { name: 'Move up' }) as HTMLButtonElement).disabled)
      .toBe(true)
    expect((within(screen.getAllByRole('listitem')[60]!).getByRole('button', { name: 'Move down' }) as HTMLButtonElement).disabled)
      .toBe(true)
    cleanup()
  })

  it('refuses a total over what a phone can hold in plain words, and never reads nothing', async () => {
    const { save } = setup({ device: 'phone', bytes: 20_000_000 })
    await openPanel()
    await chooseAll()
    // main 20 MB with two annexures of 20 MB: 60 MB against the 30 MB a phone is allowed.
    expect(await screen.findByText('The total is more than this device can hold in memory while joining.')).toBeTruthy()
    expect(make().disabled).toBe(true)
    expect(save).not.toHaveBeenCalled()
    cleanup()
  })
})

describe('PdfJoinPanel, the number boxes', () => {
  it('keeps a limit of 1 and a limit of 500, and reads an empty box as no limit', async () => {
    const { onChange } = setup()
    await openPanel()
    const box = screen.getByLabelText('Size limit in MB')
    fireEvent.change(box, { target: { value: '1' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, sizeLimitMb: 1 })
    onChange.mockClear()
    fireEvent.change(box, { target: { value: '500' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, sizeLimitMb: 500 })
    onChange.mockClear()
    fireEvent.change(box, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, sizeLimitMb: null })
    cleanup()
  })

  it('refuses a size limit outside its range instead of storing it', async () => {
    const { onChange } = setup()
    await openPanel()
    fireEvent.change(screen.getByLabelText('Size limit in MB'), { target: { value: '900' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, sizeLimitMb: 500 })
    cleanup()
  })

  it('changes nothing when a page number record is pasted into the number box', async () => {
    const { onChange } = setup()
    await openPanel()
    const box = screen.getByLabelText('Number printed on the first page')
    fireEvent.change(box, { target: { value: 'Page 1 of 3' } })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.change(box, { target: { value: '1, 2, 3' } })
    expect(onChange).not.toHaveBeenCalled()
    cleanup()
  })

  it('takes the digit typed after Ctrl+A, and never a number over the top of the range', async () => {
    const { onChange } = setup()
    await openPanel()
    const box = screen.getByLabelText('Number printed on the first page')
    fireEvent.change(box, { target: { value: '10000' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, numberStart: 9999 })
    // The box now shows the number in force, and Ctrl+A then a digit replaces it.
    expect((box as HTMLInputElement).value).toBe('9999')
    await userEvent.clear(box)
    expect(onChange).toHaveBeenCalledTimes(1)
    await userEvent.type(box, '7')
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, numberStart: 7 })
    cleanup()
  })
})

describe('PdfJoinPanel, a join that fails', () => {
  // Decision: each held file is named on its own row with the time it last changed, so the advocate can see which
  // version was joined. The failure itself still saves nothing and says only the plain line.
  it('says so in plain words, saves nothing and keeps each held file named on its own row with its time', async () => {
    const { save, join } = setup({ joinFails: true })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('client-name.pdf', LATE))
    await userEvent.upload(boxOf('a1'), file('client-name-a1.pdf', LATE))
    await userEvent.upload(boxOf('a2'), file('client-name-a2.pdf', LATE))
    fireEvent.click(make())
    expect(await screen.findByText('The file could not be made. Add the files again and try once more.')).toBeTruthy()
    expect(join).toHaveBeenCalledTimes(1)
    expect(save).not.toHaveBeenCalled()
    const rows = screen.getAllByRole('listitem')
    for (const name of ['client-name.pdf', 'client-name-a1.pdf', 'client-name-a2.pdf']) {
      const row = rows.find((one) => one.textContent?.includes(name) === true)
      expect(row, name).toBeDefined()
      const others = ['client-name.pdf', 'client-name-a1.pdf', 'client-name-a2.pdf'].filter((other) => other !== name)
      for (const other of others) expect(row!.textContent, `${name} row holds ${other}`).not.toContain(other)
      expect(within(row!).getByText(
        `File held: ${name}, last changed 22 Dec 2026, 11:45 pm IST`,
      )).toBeTruthy()
    }
    cleanup()
  })
})

describe('PdfJoinPanel, in Hindi', () => {
  it('leaves no English word beside the Hindi, with only the data it was given', async () => {
    const { container } = setup({ lang: 'hi' })
    await openPanel('ई फाइलिंग के लिए एक पीडीएफ')
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.main_file']!.hi), file('matter.pdf'))
    await userEvent.upload(screen.getByLabelText('Annexure a1 की फ़ाइल'), file('a1.pdf'))
    await userEvent.upload(screen.getByLabelText('Annexure a2 की फ़ाइल'), file('a2.pdf'))
    const makeIt = screen.getByRole('button', { name: pdfJoinWords['pdf_join.download']!.hi }) as HTMLButtonElement
    await waitFor(() => expect(makeIt.disabled).toBe(false))
    fireEvent.click(makeIt)
    await waitFor(() => expect(screen.getByText(pdfJoinWords['pdf_join.saved']!.hi.replace('{count}', '1'))).toBeTruthy())
    // The draft title, the labels, the descriptions and the held file names are the advocate's own data; nothing
    // else may be English.
    expect(englishLeft(container, ['Petition, Zorvan', 'Annexure a1', 'Annexure a2',
      'Notice to Zorvan Quillfeather a1', 'Notice to Zorvan Quillfeather a2',
      'matter.pdf', 'a1.pdf', 'a2.pdf'])).toEqual([])
    cleanup()
  })
})

describe('PdfJoinPanel, the line before the file is made', () => {
  it('says in English and in Hindi that the advocate must look through the finished PDF', async () => {
    const words = pdfJoinWords['pdf_join.read_before']
    expect(words, 'pdf_join.read_before').toBeDefined()
    // Two languages, each saying it in its own words, so neither screen is left with the other language.
    expect(words?.hi).not.toBe(words?.en)
    for (const lang of ['en', 'hi'] as const) {
      setup({ lang })
      await openPanel(lang === 'hi' ? pdfJoinWords['pdf_join.open']!.hi : pdfJoinWords['pdf_join.open']!.en)
      expect(screen.getByText(words![lang])).toBeTruthy()
      // It is said before the button that makes the file, not after it.
      const button = screen.getByRole('button', { name: pdfJoinWords['pdf_join.download']![lang] })
      expect(button.previousElementSibling?.textContent).toBe(words![lang])
      cleanup()
    }
  })
})
