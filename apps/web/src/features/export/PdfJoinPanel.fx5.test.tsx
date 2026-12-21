// FX5: real output bytes against the size limit, the device memory sum before any read, and a refused replacement
// that keeps the old file visibly. Reads and joins are stand-ins; the panel and its catalogue are the real modules.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form'
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, JoinInput, JoinOutput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { UiCatalogue } from '@arzi/core/signaturesNext'
import type { PdfJoinPanelProps } from '../../contractS3B'
import type { T } from '../../contractNext'
import { PdfJoinPanel } from './PdfJoinPanel'

const ALL_WORDS: UiCatalogue = { ...pagesFormWords, ...pdfJoinWords }

const translate = (lang: 'en' | 'hi'): T => (key, params) => {
  const entry = ALL_WORDS[key]
  const text = entry === undefined ? key : entry[lang]
  if (params === undefined) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

const fill = (key: string, lang: 'en' | 'hi', params: Record<string, string | number>): string => {
  const text = pdfJoinWords[key]![lang]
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
const facts = (key: string, pages: number, bytes = 1000): SourceFacts => ({
  key, kind: 'pdf', pages, bytes, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true,
})

const file = (name: string, size?: number) => {
  const picked = new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' })
  if (size !== undefined) Object.defineProperty(picked, 'size', { value: size })
  return picked
}

const notAccepted = (name: string) => new File(['not a pdf'], name, { type: 'application/msword' })

const mainBox = 'The finished Word file, saved as PDF'
const boxOf = (id: string) => screen.getByLabelText(`The file of Annexure ${id}`)
const make = () => screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement

function setup(options: {
  annexures?: Annexure[]; settings?: FilingSettings; device?: 'phone' | 'laptop';
  outputs?: readonly JoinOutput[]; read?: (key: string) => Promise<SourceFacts>;
} = {}) {
  const read = vi.fn(options.read ?? (async (key: string) => facts(key, key === 'main' ? 3 : 2)))
  const join = vi.fn(async (_input: JoinInput) => options.outputs
    ?? [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  const props: PdfJoinPanelProps = {
    t: translate('en'),
    annexures: options.annexures ?? [annexure('a1')],
    settings: options.settings ?? DEFAULTS,
    onChange: vi.fn(),
    draftTitle: 'Petition, Zorvan',
    save,
    read,
    join,
    device: options.device ?? 'laptop',
  }
  render(<PdfJoinPanel {...props} />)
  return { read, join, save }
}

const openPanel = async () => userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))

const chooseAll = async () => {
  await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
  await userEvent.upload(boxOf('a1'), file('a1.pdf'))
  await waitFor(() => expect(make().disabled).toBe(false))
}

describe('PdfJoinPanel, the real made bytes against the size limit', () => {
  // Input: a 1 MB limit and 999,687 bytes of input, which pass the pre-join check. The made PDF is 1,000,832 bytes.
  // Expected: the real output is checked before any save, nothing is saved, and the overrun is said in bytes.
  // Review finding Opus #9 / Sol #12: an annexure with no application of its own goes with the main document, never alone.
  // The over-limit line names the part by the draft's title when one file is made, not by the made file's name.
  it('saves nothing and says how far the made file is over the limit', async () => {
    const { save, join } = setup({
      settings: { ...DEFAULTS, sizeLimitMb: 1 },
      read: async (key) => facts(key, key === 'main' ? 3 : 2, key === 'main' ? 999_687 : 0),
      outputs: [{ fileName: 'petition-zorvan-filing.pdf', bytes: new Uint8Array(1_000_832) }],
    })
    await openPanel()
    await chooseAll()
    fireEvent.click(make())
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    expect(await screen.findByText(fill('pdf_join.made_too_large', 'en',
      { part: 'Petition, Zorvan', over: 832, limit: 1 }))).toBeTruthy()
    expect(screen.getByText(pdfJoinWords['pdf_join.made_nothing_saved']!.en)).toBeTruthy()
    expect(save).not.toHaveBeenCalled()
  })

  // Input: separate files, both made outputs over the 1 MB limit.
  // Expected: neither is saved and each part is named with its own overrun.
  // Review finding Opus #9 / Sol #12: an annexure with no application of its own goes with the main document, never alone.
  // Separate files name each part by its plan row: the draft title for the paper, the annexure label and description for an annexure.
  it('names every part over the limit and saves none of them', async () => {
    const { save } = setup({
      settings: { ...DEFAULTS, oneFile: false, sizeLimitMb: 1 },
      outputs: [
        { fileName: 'petition-zorvan-1.pdf', bytes: new Uint8Array(1_000_100) },
        { fileName: 'petition-zorvan-2.pdf', bytes: new Uint8Array(1_000_500) },
      ],
    })
    await openPanel()
    await chooseAll()
    fireEvent.click(make())
    expect(await screen.findByText(fill('pdf_join.made_too_large', 'en',
      { part: 'Petition, Zorvan', over: 100, limit: 1 }))).toBeTruthy()
    expect(screen.getByText(fill('pdf_join.made_too_large', 'en',
      { part: 'Annexure a1 Notice to Zorvan Quillfeather a1', over: 500, limit: 1 }))).toBeTruthy()
    expect(save).not.toHaveBeenCalled()
  })
})

describe('PdfJoinPanel, the device memory sum before reading', () => {
  // Input: on a phone, a 20 MB file whose read never finishes, then another 20 MB file.
  // Expected: the second choice is refused before arrayBuffer or read, and the reason is on the screen.
  it('counts a file still being read and refuses before reading any byte', async () => {
    const never: Promise<SourceFacts> = new Promise<SourceFacts>(() => {})
    const { read } = setup({
      device: 'phone',
      read: (key) => (key === 'main' ? never : Promise.resolve(facts(key, 2))),
    })
    await openPanel()
    const first = file('matter.pdf', 20_000_000)
    const second = file('a1.pdf', 20_000_000)
    const secondBytes = vi.spyOn(second, 'arrayBuffer')
    await userEvent.upload(screen.getByLabelText(mainBox), first)
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
    await userEvent.upload(boxOf('a1'), second)
    expect(await screen.findByText(fill('pdf_join.device_refused', 'en', { mb: 30 }))).toBeTruthy()
    expect(secondBytes).not.toHaveBeenCalled()
    expect(read).toHaveBeenCalledTimes(1)
    cleanup()
  })

  // Input: on a phone, 25 MB in the main part and 5 MB in the annexure. Then the main file is replaced by 20 MB.
  // Expected: the replacement replaces the old size in the sum, so 25 MB in all passes and is read.
  it('counts a replacement once, not beside the file it replaces', async () => {
    const { read } = setup({ device: 'phone' })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('first.pdf', 25_000_000))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
    await userEvent.upload(boxOf('a1'), file('a1.pdf', 5_000_000))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2))
    await userEvent.upload(screen.getByLabelText(mainBox), file('second.pdf', 20_000_000))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3))
    expect(screen.queryByText(fill('pdf_join.device_refused', 'en', { mb: 30 }))).toBeNull()
    cleanup()
  })
})

describe('PdfJoinPanel, a refused replacement', () => {
  // Input: old.pdf is chosen for a1, then new.docx is chosen for the same box.
  // Expected: old.pdf stays visibly in use, the refusal names both files, Make is held until the advocate presses
  // Keep this file, and the old file is what the join receives.
  it('keeps the old file visibly and holds Make until it is kept by a press', async () => {
    const { read, join, save } = setup()
    await openPanel()
    await chooseAll()
    const before = read.mock.calls.length
    const user = userEvent.setup({ applyAccept: false })
    await user.upload(boxOf('a1'), notAccepted('new.docx'))
    expect(await screen.findByText(fill('pdf_join.not_accepted_kept', 'en',
      { refused: 'new.docx', kept: 'a1.pdf' }))).toBeTruthy()
    expect(read).toHaveBeenCalledTimes(before)
    expect(make().disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: pdfJoinWords['pdf_join.keep_old']!.en }))
    expect(make().disabled).toBe(false)
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(Array.from(input.parts.find((part) => part.key === 'a1')!.bytes)).toEqual([37, 80, 68, 70])
    cleanup()
  })

  // Input: after the refusal the advocate chooses another valid file.
  // Expected: the refusal clears, the new file is read and Make is enabled.
  it('clears the refusal when the advocate chooses another file', async () => {
    const { read } = setup()
    await openPanel()
    await chooseAll()
    const user = userEvent.setup({ applyAccept: false })
    await user.upload(boxOf('a1'), notAccepted('new.docx'))
    expect(await screen.findByRole('button', { name: pdfJoinWords['pdf_join.keep_old']!.en })).toBeTruthy()
    expect(make().disabled).toBe(true)
    await user.upload(boxOf('a1'), file('new.pdf'))
    await waitFor(() => expect(make().disabled).toBe(false))
    expect(screen.queryByRole('button', { name: pdfJoinWords['pdf_join.keep_old']!.en })).toBeNull()
    expect(read).toHaveBeenCalledTimes(3)
    cleanup()
  })
})

describe('pdf_join Hindi order note', () => {
  it('says the buttons move an annexure and never remove it', () => {
    expect(pdfJoinWords['pdf_join.order_note']!.hi).toBe(
      'मुख्य दस्तावेज़ सदा पहले रहता है, फिर अनुलग्नक इसी क्रम में। किसी अनुलग्नक को खींचें, या उसे ऊपर या नीचे ले जाने के लिए बटन दबाएँ।',
    )
  })
})
