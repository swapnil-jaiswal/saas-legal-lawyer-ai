// GX5: a replaced file while the old read runs, a memory refusal on a replacement, and a change while the file is being
// made. Reads and joins are stand-ins; the panel and its catalogue are the real modules. Made-up words only.
import { describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
const facts = (key: string, pages: number): SourceFacts => ({
  key, kind: 'pdf', pages, bytes: 1000 * pages, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true,
})

const file = (name: string, size?: number) => {
  const picked = new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' })
  if (size !== undefined) Object.defineProperty(picked, 'size', { value: size })
  return picked
}

const mainBox = 'The finished Word file, saved as PDF'
const boxOf = (id: string) => screen.getByLabelText(`The file of Annexure ${id}`)
const make = () => screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
const openPanel = async () => userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))
const answer = async (done: (value: SourceFacts) => void, value: SourceFacts) => {
  await act(async () => { done(value) })
}
const partOf = (input: JoinInput, key: string) => input.parts.find((part) => part.key === key)

type SignalReader = (key: string, name: string, type: string, bytes: Uint8Array,
  signal?: AbortSignal) => Promise<SourceFacts>

describe('GX5 A: a file replaced while its read runs', () => {
  // Input: the reader ignores a signal. The old read is still running when a new file is chosen for the same place.
  // Expected: the second read does not start beside the old one; it starts after the old one settles; the old answer
  // changes nothing and the join gets the new file.
  it('starts the new read only after an uncancelled old read settles', async () => {
    const waiting: Array<(value: SourceFacts) => void> = []
    const read = vi.fn((key: string) => (key === 'main'
      ? Promise.resolve(facts('main', 3))
      : new Promise<SourceFacts>((done) => { waiting.push(done) })))
    const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
    const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
    render(<PdfJoinPanel
      t={translate('en')} annexures={[annexure('a1')]} settings={DEFAULTS} onChange={vi.fn()}
      draftTitle="Petition, Zorvan" save={save} read={read} join={join} device="laptop"
    />)
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
    await userEvent.upload(boxOf('a1'), file('old.pdf'))
    await waitFor(() => expect(waiting).toHaveLength(1))
    await userEvent.upload(boxOf('a1'), file('new.pdf'))
    // The old read has not settled yet, so the new one has not started.
    expect(waiting).toHaveLength(1)
    await answer(waiting[0]!, facts('a1', 9))
    await waitFor(() => expect(waiting).toHaveLength(2))
    // The old answer was tossed away, so the place is still waiting for the new file.
    expect(make().disabled).toBe(true)
    await answer(waiting[1]!, facts('a1', 2))
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'a1')?.pages).toBe(2)
    cleanup()
  })

  // Input: the reader listens to a signal as its fifth argument and stops the old read when it is aborted.
  // Expected: the old read is cancelled, the new read starts at once, and the join gets the new file.
  it('cancels an old read whose reader takes the signal and reads the new file', async () => {
    let aborts = 0
    const waiting: Array<(value: SourceFacts) => void> = []
    const read = vi.fn(((key: string, _name: string, _type: string, _bytes: Uint8Array,
      signal?: AbortSignal) => {
      if (key === 'main') return Promise.resolve(facts('main', 3))
      return new Promise<SourceFacts>((done, refuse) => {
        waiting.push(done)
        signal?.addEventListener('abort', () => { aborts += 1; refuse(new Error('cancelled')) }, { once: true })
      })
    }) as SignalReader)
    const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
    const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
    render(<PdfJoinPanel
      t={translate('en')} annexures={[annexure('a1')]} settings={DEFAULTS} onChange={vi.fn()}
      draftTitle="Petition, Zorvan" save={save} read={read as PdfJoinPanelProps['read']} join={join} device="laptop"
    />)
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
    await userEvent.upload(boxOf('a1'), file('old.pdf'))
    await waitFor(() => expect(waiting).toHaveLength(1))
    await userEvent.upload(boxOf('a1'), file('new.pdf'))
    await waitFor(() => expect(aborts).toBe(1))
    await waitFor(() => expect(waiting).toHaveLength(2))
    expect(make().disabled).toBe(true)
    await answer(waiting[1]!, facts('a1', 2))
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'a1')?.pages).toBe(2)
    cleanup()
  })

  // Input: on a phone a 20 MB old file is still being read and is replaced by 5 MB, then a 10 MB file is chosen for
  // another place. Expected: the 20 MB old read is still counted while it runs, so the 10 MB choice is refused; after
  // the old read settles its bytes are no longer counted and the 10 MB choice is read.
  it('counts the old read in the budget until it settles', async () => {
    const waiting: Array<(value: SourceFacts) => void> = []
    const read = vi.fn((key: string) => (key === 'a1'
      ? new Promise<SourceFacts>((done) => { waiting.push(done) })
      : Promise.resolve(facts(key, 2))))
    render(<PdfJoinPanel
      t={translate('en')} annexures={[annexure('a1'), annexure('a2')]} settings={DEFAULTS} onChange={vi.fn()}
      draftTitle="Petition, Zorvan" save={vi.fn()} read={read} join={vi.fn()} device="phone"
    />)
    await openPanel()
    await userEvent.upload(boxOf('a1'), file('old-a1.pdf', 20_000_000))
    await waitFor(() => expect(waiting).toHaveLength(1))
    await userEvent.upload(boxOf('a1'), file('new-a1.pdf', 5_000_000))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
    await userEvent.upload(boxOf('a2'), file('a2.pdf', 10_000_000))
    expect(await screen.findByText(fill('pdf_join.device_refused', 'en', { mb: 30 }))).toBeTruthy()
    expect(read).toHaveBeenCalledTimes(1)
    await answer(waiting[0]!, facts('a1', 9))
    await waitFor(() => expect(waiting).toHaveLength(2))
    await answer(waiting[1]!, facts('a1', 2))
    await userEvent.upload(boxOf('a2'), file('a2.pdf', 10_000_000))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3))
    cleanup()
  })

  // Input: on a phone a 20 MB old read ignores the signal and stays running when a 20 MB replacement is chosen.
  // Expected: the replacement waits for the old read, the screen says the app is waiting, the old answer is tossed
  // away, and the new read starts and is the one joined after the old read answers.
  it('waits for an uncancelled old read and then reads the replacement', async () => {
    const waiting: Array<(value: SourceFacts) => void> = []
    const read = vi.fn((key: string) => (key === 'main'
      ? Promise.resolve(facts('main', 3))
      : new Promise<SourceFacts>((done) => { waiting.push(done) })))
    const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
    const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
    render(<PdfJoinPanel
      t={translate('en')} annexures={[annexure('a1')]} settings={DEFAULTS} onChange={vi.fn()}
      draftTitle="Petition, Zorvan" save={save} read={read} join={join} device="phone"
    />)
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
    await userEvent.upload(boxOf('a1'), file('old.pdf', 20_000_000))
    await waitFor(() => expect(waiting).toHaveLength(1))
    await userEvent.upload(boxOf('a1'), file('new.pdf', 20_000_000))
    expect(await screen.findByText(pdfJoinWords['pdf_join.waiting']!.en)).toBeTruthy()
    expect(screen.queryByText(fill('pdf_join.device_refused_kept', 'en',
      { refused: 'new.pdf', kept: 'old.pdf', mb: 30 }))).toBeNull()
    expect(make().disabled).toBe(true)
    expect(waiting).toHaveLength(1)
    await answer(waiting[0]!, facts('a1', 9))
    await waitFor(() => expect(waiting).toHaveLength(2))
    await answer(waiting[1]!, facts('a1', 4))
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'a1')?.pages).toBe(4)
    cleanup()
  })
})

describe('GX5 B: a replacement refused because of memory', () => {
  // Input: on a phone the main file (15 MB) and a1 (10 MB) are read and in use, then a1 is replaced by a 20 MB file.
  // Expected: the same Keep this file step as for a wrong file type, Make held until it is pressed, and the old file
  // is the one joined.
  it('keeps the old file visibly and holds Make until it is kept', async () => {
    const read = vi.fn(async (key: string) => facts(key, key === 'main' ? 3 : 2))
    const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
    const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
    render(<PdfJoinPanel
      t={translate('en')} annexures={[annexure('a1')]} settings={DEFAULTS} onChange={vi.fn()}
      draftTitle="Petition, Zorvan" save={save} read={read} join={join} device="phone"
    />)
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf', 15_000_000))
    await userEvent.upload(boxOf('a1'), file('old-a1.pdf', 10_000_000))
    await waitFor(() => expect(make().disabled).toBe(false))
    const before = read.mock.calls.length
    await userEvent.upload(boxOf('a1'), file('huge-a1.pdf', 20_000_000))
    expect(await screen.findByText(fill('pdf_join.device_refused_kept', 'en',
      { refused: 'huge-a1.pdf', kept: 'old-a1.pdf', mb: 30 }))).toBeTruthy()
    expect(read).toHaveBeenCalledTimes(before)
    expect(make().disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: pdfJoinWords['pdf_join.keep_old']!.en }))
    expect(make().disabled).toBe(false)
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(Array.from(partOf(input, 'a1')!.bytes)).toEqual([37, 80, 68, 70])
    expect(screen.queryByText(fill('pdf_join.device_refused_kept', 'en',
      { refused: 'huge-a1.pdf', kept: 'old-a1.pdf', mb: 30 }))).toBeNull()
    cleanup()
  })

  it('says it in Hindi too', async () => {
    const read = vi.fn(async (key: string) => facts(key, key === 'main' ? 3 : 2))
    render(<PdfJoinPanel
      t={translate('hi')} annexures={[annexure('a1')]} settings={DEFAULTS} onChange={vi.fn()}
      draftTitle="Petition, Zorvan" save={vi.fn()} read={read} join={vi.fn()} device="phone"
    />)
    await userEvent.click(screen.getByRole('button', { name: pdfJoinWords['pdf_join.open']!.hi }))
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.main_file']!.hi), file('matter.pdf', 15_000_000))
    await userEvent.upload(screen.getByLabelText('Annexure a1 की फ़ाइल'), file('old-a1.pdf', 10_000_000))
    await waitFor(() => expect(screen.getByRole('button', { name: pdfJoinWords['pdf_join.download']!.hi })).toBeTruthy())
    await userEvent.upload(screen.getByLabelText('Annexure a1 की फ़ाइल'), file('huge-a1.pdf', 20_000_000))
    expect(await screen.findByText(fill('pdf_join.device_refused_kept', 'hi',
      { refused: 'huge-a1.pdf', kept: 'old-a1.pdf', mb: 30 }))).toBeTruthy()
    cleanup()
  })
})

describe('GX5 C: a change while the file is being made', () => {
  const deferredJoin = () => {
    let finish: (outputs: readonly JoinOutput[]) => void = () => {}
    const join = vi.fn((_input: JoinInput) => new Promise<readonly JoinOutput[]>((done) => { finish = done }))
    return { join, finish: (outputs: readonly JoinOutput[]) => finish(outputs) }
  }

  // Input: the join takes a moment; the advocate tries to change the size limit and the settings while it runs.
  // Expected: the settings are locked while it works, so nothing changes and the file made is saved.
  it('locks the settings and the files while the file is being made', async () => {
    const { join, finish } = deferredJoin()
    const onChange = vi.fn()
    const read = vi.fn(async (key: string) => facts(key, 3))
    const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
    render(<PdfJoinPanel
      t={translate('en')} annexures={[]} settings={{ ...DEFAULTS, sizeLimitMb: 5 }} onChange={onChange}
      draftTitle="Petition, Zorvan" save={save} read={read} join={join} device="laptop"
    />)
    await openPanel()
    const mainInput = screen.getByLabelText(mainBox) as HTMLInputElement
    await userEvent.upload(mainInput, file('matter.pdf'))
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    expect(await screen.findByText(pdfJoinWords['pdf_join.busy']!.en)).toBeTruthy()
    const limitBox = screen.getByLabelText('Size limit in MB') as HTMLInputElement
    expect(limitBox.disabled).toBe(true)
    expect((screen.getByLabelText('One file for the whole filing') as HTMLInputElement).disabled).toBe(true)
    expect(mainInput.disabled).toBe(true)
    fireEvent.change(limitBox, { target: { value: '1' } })
    expect(onChange).not.toHaveBeenCalled()
    const readsBefore = read.mock.calls.length
    fireEvent.change(mainInput, { target: { files: [file('other.pdf')] } })
    expect(read).toHaveBeenCalledTimes(readsBefore)
    await act(async () => { finish([{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }]) })
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect((join.mock.calls[0]![0] as JoinInput).settings.sizeLimitMb).toBe(5)
    expect(onChange).not.toHaveBeenCalled()
    cleanup()
  })

  // Input: the parent hands down a new size limit while the join is still running.
  // Expected: the result made under the old settings is thrown away, nothing is saved, and the screen says so.
  it('throws the old result away and says so when the settings change under it', async () => {
    const { join, finish } = deferredJoin()
    const read = vi.fn(async (key: string) => facts(key, 3))
    const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
    const props: PdfJoinPanelProps = {
      t: translate('en'), annexures: [], settings: { ...DEFAULTS, sizeLimitMb: 5 }, onChange: vi.fn(),
      draftTitle: 'Petition, Zorvan', save, read, join, device: 'laptop',
    }
    const { rerender } = render(<PdfJoinPanel {...props} />)
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    rerender(<PdfJoinPanel {...props} settings={{ ...DEFAULTS, sizeLimitMb: 1 }} />)
    await act(async () => { finish([{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }]) })
    expect(await screen.findByText(pdfJoinWords['pdf_join.changed_while_making']!.en)).toBeTruthy()
    expect(save).not.toHaveBeenCalled()
    expect(screen.queryByText(fill('pdf_join.saved', 'en', { count: 1 }))).toBeNull()
    cleanup()
  })

  // Input: the parent changes the filing order while the join is still running.
  // Expected: the result is thrown away and nothing is saved.
  it('throws the old result away when the order changes under it', async () => {
    const { join, finish } = deferredJoin()
    const read = vi.fn(async (key: string) => facts(key, key === 'main' ? 3 : 2))
    const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
    const settings: FilingSettings = { ...DEFAULTS, order: ['a1', 'a2'] }
    const props: PdfJoinPanelProps = {
      t: translate('en'), annexures: [annexure('a1'), annexure('a2')], settings, onChange: vi.fn(),
      draftTitle: 'Petition, Zorvan', save, read, join, device: 'laptop',
    }
    const { rerender } = render(<PdfJoinPanel {...props} />)
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('a1.pdf'))
    await userEvent.upload(boxOf('a2'), file('a2.pdf'))
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    rerender(<PdfJoinPanel {...props} settings={{ ...settings, order: ['a2', 'a1'] }} />)
    await act(async () => { finish([{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }]) })
    expect(await screen.findByText(pdfJoinWords['pdf_join.changed_while_making']!.en)).toBeTruthy()
    expect(save).not.toHaveBeenCalled()
    cleanup()
  })

  // Input: an annexure leaves the draft while the join is still running.
  // Expected: the result is thrown away and nothing is saved.
  it('throws the old result away when a file leaves the draft under it', async () => {
    const { join, finish } = deferredJoin()
    const read = vi.fn(async (key: string) => facts(key, key === 'main' ? 3 : 2))
    const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
    const props: PdfJoinPanelProps = {
      t: translate('en'), annexures: [annexure('a1')], settings: DEFAULTS, onChange: vi.fn(),
      draftTitle: 'Petition, Zorvan', save, read, join, device: 'laptop',
    }
    const { rerender } = render(<PdfJoinPanel {...props} />)
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('a1.pdf'))
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    rerender(<PdfJoinPanel {...props} annexures={[annexure('a2')]} />)
    await act(async () => { finish([{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }]) })
    expect(await screen.findByText(pdfJoinWords['pdf_join.changed_while_making']!.en)).toBeTruthy()
    expect(save).not.toHaveBeenCalled()
    cleanup()
  })
})
