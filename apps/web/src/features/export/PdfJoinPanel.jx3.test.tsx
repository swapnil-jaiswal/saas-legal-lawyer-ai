// JX3: the device memory budget is checked and reserved right before every read starts, and a replacement chosen
// while the old read of the same place is still running waits for it instead of being refused after one tick.
// Reads and joins are stand-ins; the panel and its catalogue are the real modules. Made-up words only.
import { describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

const file = (name: string, size?: number, body: number[] = [37, 80, 68, 70]) => {
  const picked = new File([new Uint8Array(body)], name, { type: 'application/pdf' })
  if (size !== undefined) Object.defineProperty(picked, 'size', { value: size })
  return picked
}

const waitingWords = 'The app is waiting for the previous read of this part to finish before it reads this file.'
const mainBox = 'The finished Word file, saved as PDF'
const boxOf = (id: string) => screen.getByLabelText(`The file of Annexure ${id}`)
const make = () => screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
const openPanel = async () => userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))
const partOf = (input: JoinInput, key: string) => input.parts.find((part) => part.key === key)

interface PendingRead {
  key: string
  name: string
  bytes: Uint8Array
  done: (value: SourceFacts) => void
  fail: (error: unknown) => void
}

function makeReader() {
  const calls: PendingRead[] = []
  const read = vi.fn((key: string, name: string, _type: string, bytes: Uint8Array) =>
    new Promise<SourceFacts>((done, fail) => { calls.push({ key, name, bytes, done, fail }) }))
  return { read, calls }
}

function setup(options: { annexures?: Annexure[]; read: PdfJoinPanelProps['read']; device?: 'phone' | 'laptop' }) {
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  render(<PdfJoinPanel
    t={translate('en')} annexures={options.annexures ?? []} settings={DEFAULTS} onChange={vi.fn()}
    draftTitle="Petition, Zorvan" save={save} read={options.read} join={join} device={options.device ?? 'phone'}
  />)
  return { join, save }
}

const answer = async (call: PendingRead, pages: number) => {
  await act(async () => { call.done(facts(call.key, pages)) })
}

describe('JX3 A: the budget right before every read starts', () => {
  // Input: on a phone an 18 MB main read is still running, a 22 MB replacement is chosen for it, and before the old
  // read settles a 10 MB annexure is chosen. Expected: the annexure is refused for memory before any byte of it is
  // read; the waiting replacement then starts alone and no more than 30 MB is ever read.
  it('refuses the annexure when the waiting replacement fills the budget', async () => {
    const { read, calls } = makeReader()
    setup({ annexures: [annexure('a1')], read, device: 'phone' })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('old-main.pdf', 18_000_000))
    await waitFor(() => expect(calls).toHaveLength(1))

    await userEvent.upload(screen.getByLabelText(mainBox), file('new-main.pdf', 22_000_000))
    expect(await screen.findByText(waitingWords)).toBeTruthy()
    expect(calls).toHaveLength(1)

    await userEvent.upload(boxOf('a1'), file('annexure.pdf', 10_000_000))
    expect(await screen.findByText(fill('pdf_join.device_refused', 'en', { mb: 30 }))).toBeTruthy()
    expect(calls).toHaveLength(1)

    await answer(calls[0]!, 9)
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]!.name).toBe('new-main.pdf')
    await answer(calls[1]!, 3)
    expect(screen.getByText(fill('pdf_join.device_refused', 'en', { mb: 30 }))).toBeTruthy()
    expect(calls.map((call) => call.name)).toEqual(['old-main.pdf', 'new-main.pdf'])
    cleanup()
  })

  // Input: the other order. On a phone the 18 MB main read is still running and a 10 MB annexure is chosen first, so
  // 28 MB is in use. Then a 22 MB main replacement is chosen. Expected: the replacement is refused with the Keep this
  // file step, the old main and the annexure stay in use, and the total read never passes 30 MB.
  it('refuses the replacement with the Keep this file step when the annexure came first', async () => {
    const { read, calls } = makeReader()
    const { join, save } = setup({ annexures: [annexure('a1')], read, device: 'phone' })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('old-main.pdf', 18_000_000))
    await waitFor(() => expect(calls).toHaveLength(1))
    await userEvent.upload(boxOf('a1'), file('annexure.pdf', 10_000_000))
    await waitFor(() => expect(calls).toHaveLength(2))

    await userEvent.upload(screen.getByLabelText(mainBox), file('new-main.pdf', 22_000_000))
    expect(await screen.findByText(fill('pdf_join.device_refused_kept', 'en',
      { refused: 'new-main.pdf', kept: 'old-main.pdf', mb: 30 }))).toBeTruthy()
    expect(calls).toHaveLength(2)
    expect(make().disabled).toBe(true)

    await userEvent.click(screen.getByRole('button', { name: pdfJoinWords['pdf_join.keep_old']!.en }))
    await answer(calls[0]!, 3)
    await answer(calls[1]!, 2)
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'main')?.pages).toBe(3)
    expect(partOf(join.mock.calls[0]![0], 'a1')?.pages).toBe(2)
    cleanup()
  })
})

describe('JX3 B: a replacement waits for the old read of its place', () => {
  // Input: on a phone with one slot a 20 MB main file is being read and is replaced by another 20 MB file.
  // Expected: the app waits for the old read instead of refusing after one tick, shows the waiting line, starts the
  // new read once the old read settles, and keeps the new file.
  it('waits for the old read to settle and then reads the new file', async () => {
    const { read, calls } = makeReader()
    const { join, save } = setup({ read })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('old.pdf', 20_000_000, [1]))
    await waitFor(() => expect(calls).toHaveLength(1))

    await userEvent.upload(screen.getByLabelText(mainBox), file('new.pdf', 20_000_000, [2]))
    expect(await screen.findByText(waitingWords)).toBeTruthy()
    expect(screen.queryByText(fill('pdf_join.device_refused_kept', 'en',
      { refused: 'new.pdf', kept: 'old.pdf', mb: 30 }))).toBeNull()
    expect(screen.queryByText(fill('pdf_join.device_refused', 'en', { mb: 30 }))).toBeNull()
    expect(calls).toHaveLength(1)
    expect(make().disabled).toBe(true)

    await answer(calls[0]!, 9)
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]!.name).toBe('new.pdf')
    expect(Array.from(calls[1]!.bytes)).toEqual([2])
    expect(screen.queryByText(waitingWords)).toBeNull()
    await answer(calls[1]!, 2)
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'main')?.pages).toBe(2)
    cleanup()
  })

  // Input: a third file is chosen while the replacement still waits for the old read.
  // Expected: the third choice replaces the waiting one, the second file is never read, and the third is read after
  // the old read settles.
  it('replaces the waiting choice with a third one and never reads the replaced wait', async () => {
    const { read, calls } = makeReader()
    const { join, save } = setup({ read })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('first.pdf', 20_000_000, [1]))
    await waitFor(() => expect(calls).toHaveLength(1))
    await userEvent.upload(screen.getByLabelText(mainBox), file('second.pdf', 20_000_000, [2]))
    expect(await screen.findByText(waitingWords)).toBeTruthy()
    expect(calls).toHaveLength(1)

    await userEvent.upload(screen.getByLabelText(mainBox), file('third.pdf', 20_000_000, [3]))
    expect(screen.getByText(waitingWords)).toBeTruthy()
    expect(calls).toHaveLength(1)

    await answer(calls[0]!, 8)
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]!.name).toBe('third.pdf')
    expect(Array.from(calls[1]!.bytes)).toEqual([3])
    await answer(calls[1]!, 4)
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'main')?.pages).toBe(4)
    expect(calls.map((call) => call.name)).toEqual(['first.pdf', 'third.pdf'])
    cleanup()
  })

  // Input: a third file replaces the waiting one and then the old read of the place fails.
  // Expected: the waiting second file is still skipped and the third starts after the old read settles with an error.
  it('reads the third choice after the old read fails while the second still waits', async () => {
    const { read, calls } = makeReader()
    setup({ read })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('first.pdf', 20_000_000))
    await waitFor(() => expect(calls).toHaveLength(1))
    await userEvent.upload(screen.getByLabelText(mainBox), file('second.pdf', 20_000_000))
    expect(await screen.findByText(waitingWords)).toBeTruthy()
    await userEvent.upload(screen.getByLabelText(mainBox), file('third.pdf', 20_000_000))
    expect(screen.getByText(waitingWords)).toBeTruthy()
    await act(async () => { calls[0]!.fail(new Error('the old read gave up')) })
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]!.name).toBe('third.pdf')
    expect(screen.queryByText(pdfJoinWords['pdf_join.error']!.en)).toBeNull()
    cleanup()
  })

  // Input: on a phone (30 MB) an 8 MB main read and a 10 MB annexure read are running. An 11 MB replacement is
  // chosen for each. The old main read settles first; the new main must wait while the old annexure read still
  // drains, and both replacements must start once that old annexure read settles: 22 MB together.
  it('keeps a queued replacement waiting while only a draining read is in the way', async () => {
    const sizes: Record<string, number> = {
      'old-main.pdf': 8_000_000, 'old-a1.pdf': 10_000_000,
      'new-main.pdf': 11_000_000, 'new-a1.pdf': 11_000_000,
    }
    const calls: PendingRead[] = []
    const running = new Map<string, number>()
    let peak = 0
    const read = vi.fn((key: string, name: string, _type: string, bytes: Uint8Array) =>
      new Promise<SourceFacts>((resolve, fail) => {
        running.set(name, sizes[name] ?? 0)
        peak = Math.max(peak, Array.from(running.values()).reduce((sum, size) => sum + size, 0))
        calls.push({
          key, name, bytes, fail,
          done: (value: SourceFacts) => {
            running.delete(name)
            resolve(value)
          },
        })
      }))
    const { join, save } = setup({ annexures: [annexure('a1')], read, device: 'phone' })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('old-main.pdf', 8_000_000, [1]))
    await waitFor(() => expect(calls).toHaveLength(1))
    await userEvent.upload(boxOf('a1'), file('old-a1.pdf', 10_000_000, [2]))
    await waitFor(() => expect(calls).toHaveLength(2))

    await userEvent.upload(screen.getByLabelText(mainBox), file('new-main.pdf', 11_000_000, [3]))
    await userEvent.upload(boxOf('a1'), file('new-a1.pdf', 11_000_000, [4]))
    // Each replacement waits for the old read of its own place, so no new read has started yet.
    expect(calls).toHaveLength(2)

    await answer(calls[0]!, 3)
    // The new main waits on the old annexure read that is still draining: no read starts and nothing is refused.
    await new Promise((done) => { setTimeout(done, 20) })
    expect(calls).toHaveLength(2)
    expect(screen.queryByText(fill('pdf_join.device_refused', 'en', { mb: 30 }))).toBeNull()

    await answer(calls[1]!, 2)
    await waitFor(() => expect(calls).toHaveLength(4))
    expect(calls.slice(2).map((call) => call.name).sort()).toEqual(['new-a1.pdf', 'new-main.pdf'])
    expect(screen.queryByText(fill('pdf_join.device_refused', 'en', { mb: 30 }))).toBeNull()
    expect(peak).toBeLessThanOrEqual(30_000_000)

    for (const call of calls.slice(2)) await answer(call, call.key === 'main' ? 3 : 2)
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(partOf(input, 'main')?.pages).toBe(3)
    expect(partOf(input, 'a1')?.pages).toBe(2)
    cleanup()
  })

  // Input: the old read of the place never settles and a replacement is chosen.
  // Expected: the replacement waits with its line and is never read, and the old read is not cancelled away.
  it('waits without starting a second read when the old read never settles', async () => {
    const { read, calls } = makeReader()
    setup({ read })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('old.pdf', 20_000_000))
    await waitFor(() => expect(calls).toHaveLength(1))
    await userEvent.upload(screen.getByLabelText(mainBox), file('new.pdf', 20_000_000))
    expect(await screen.findByText(waitingWords)).toBeTruthy()
    await new Promise((done) => { setTimeout(done, 20) })
    expect(calls).toHaveLength(1)
    expect(screen.queryByText(fill('pdf_join.device_refused', 'en', { mb: 30 }))).toBeNull()
    expect(make().disabled).toBe(true)
    cleanup()
  })

  // Input: the old read of the place fails while a replacement waits for it.
  // Expected: the old failure is tossed away, the replacement is read, and no error is shown for the replaced file.
  it('reads the new file after the old read settles with an error', async () => {
    const { read, calls } = makeReader()
    const { join, save } = setup({ read })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('old.pdf', 20_000_000, [1]))
    await waitFor(() => expect(calls).toHaveLength(1))
    await userEvent.upload(screen.getByLabelText(mainBox), file('new.pdf', 20_000_000, [2]))
    expect(await screen.findByText(waitingWords)).toBeTruthy()

    await act(async () => { calls[0]!.fail(new Error('the old read gave up')) })
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(screen.queryByText(pdfJoinWords['pdf_join.error']!.en)).toBeNull()
    expect(calls[1]!.name).toBe('new.pdf')
    await answer(calls[1]!, 2)
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'main')?.pages).toBe(2)
    cleanup()
  })

  // Input: the old read settles late, after a real delay, while a replacement waits.
  // Expected: the replacement starts only after that late answer and its own answer is the one joined.
  it('starts the new read only after a late old read settles', async () => {
    const { read, calls } = makeReader()
    const { join, save } = setup({ read })
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('old.pdf', 20_000_000, [1]))
    await waitFor(() => expect(calls).toHaveLength(1))
    await userEvent.upload(screen.getByLabelText(mainBox), file('new.pdf', 20_000_000, [2]))
    expect(await screen.findByText(waitingWords)).toBeTruthy()
    await new Promise((done) => { setTimeout(done, 25) })
    expect(calls).toHaveLength(1)
    await answer(calls[0]!, 6)
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]!.name).toBe('new.pdf')
    await answer(calls[1]!, 3)
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'main')?.pages).toBe(3)
    cleanup()
  })
})
