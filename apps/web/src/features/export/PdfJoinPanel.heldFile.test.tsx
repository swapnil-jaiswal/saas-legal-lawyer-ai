// The held file of each part is named on the screen with the time it last changed on the Indian clock, so an
// advocate can tell which version will be joined. The name and the time are the File's own, as the browser gives
// them; nothing about the file is stored or sent. Made-up names and fixed times only.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form'
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, JoinInput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { UiCatalogue } from '@arzi/core/signaturesNext'
import type { PdfJoinPanelProps } from '../../contractS3B'
import type { T } from '../../contractNext'
import { UiLangProvider } from '../../i18n/language'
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
const facts = (key: string, pages: number): SourceFacts => ({
  key, kind: 'pdf', pages, bytes: 1000 * pages, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true,
})

/** 22 December 2026, 11:45 PM on the Indian clock (18:15 UTC). */
const LATE = Date.UTC(2026, 11, 22, 18, 15)
/** 21 December 2026, 12:00 PM on the Indian clock (06:30 UTC). */
const NOON_PREVIOUS_DAY = Date.UTC(2026, 11, 21, 6, 30)
/** 22 December 2026, exactly midnight on the Indian clock (21 December 18:30 UTC). */
const MIDNIGHT = Date.UTC(2026, 11, 21, 18, 30)
/** 5 January 2031, 12:00 PM on the Indian clock (06:30 UTC): a time after today. */
const FUTURE = Date.UTC(2031, 0, 5, 6, 30)

const pdfAt = (name: string, lastModified: number, bytes: readonly number[] = [37, 80, 68, 70]) =>
  new File([new Uint8Array(bytes)], name, { type: 'application/pdf', lastModified })

/** A file whose lastModified is whatever the case needs, even a value a real File would not hold. */
const pdfChangedAt = (name: string, lastModified: unknown) => {
  const file = pdfAt(name, LATE)
  Object.defineProperty(file, 'lastModified', { value: lastModified, configurable: true })
  return file
}

const mainBox = 'The finished Word file, saved as PDF'
const boxOf = (id: string) => screen.getByLabelText(`The file of Annexure ${id}`)

function setup(annexures: Annexure[], lang: 'en' | 'hi' = 'en') {
  const read = vi.fn(async (key: string, _name: string, _type: string, bytes: Uint8Array) =>
    (key === 'main' ? facts('main', 3) : facts(key, Math.max(1, bytes.length))))
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  const onChange = vi.fn()
  const props: PdfJoinPanelProps = {
    t: inLanguage(lang), annexures, settings: DEFAULTS, onChange, draftTitle: 'Petition, Zorvan',
    save, read, join, device: 'laptop',
  }
  render(lang === 'hi'
    ? <UiLangProvider value="hi"><PdfJoinPanel {...props} /></UiLangProvider>
    : <PdfJoinPanel {...props} />)
  return { read, join, save, onChange }
}

const openPanel = async (lang: 'en' | 'hi' = 'en') =>
  userEvent.click(screen.getByRole('button', { name: lang === 'en' ? 'One PDF for e-filing' : 'ई फाइलिंग के लिए एक पीडीएफ' }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('PdfJoinPanel, the file held in each row', () => {
  // Input: for the main part, a file named matter.pdf whose last change was 22 Dec 2026, 11:45 PM IST.
  // Expected: the row names the file and its last change on the Indian clock, in English.
  it('shows the name and the IST time of the file held, in English', async () => {
    setup([])
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), pdfAt('matter.pdf', LATE))
    await waitFor(() => expect(screen.getByText(
      'File held: matter.pdf, last changed 22 Dec 2026, 11:45 pm IST',
    )).toBeTruthy())
  })

  // The same row in Hindi: the date in the catalogue's own month words and the clock in Hindi words.
  it('shows the name and the IST time of the file held, in Hindi', async () => {
    setup([], 'hi')
    await openPanel('hi')
    await userEvent.upload(screen.getByLabelText('तैयार वर्ड फ़ाइल, पीडीएफ में सहेजी हुई'), pdfAt('matter.pdf', LATE))
    await waitFor(() => expect(screen.getByText(
      'रखी गई फ़ाइल: matter.pdf, अंतिम बदलाव 22 दिसंबर 2026, रात 11:45 बजे, भारतीय समय',
    )).toBeTruthy())
  })

  // Input: two annexures each hold a file of the same name, changed at different times.
  // Expected: each row shows its own time, so the two versions can be told apart.
  it('shows each row its own time when two files have the same name', async () => {
    setup([annexure('a1'), annexure('a2')])
    await openPanel()
    await userEvent.upload(boxOf('a1'), pdfAt('same.pdf', LATE))
    await userEvent.upload(boxOf('a2'), pdfAt('same.pdf', NOON_PREVIOUS_DAY))
    await waitFor(() => expect(screen.getByText(
      'File held: same.pdf, last changed 22 Dec 2026, 11:45 pm IST',
    )).toBeTruthy())
    expect(screen.getByText('File held: same.pdf, last changed 21 Dec 2026, 12:00 pm IST')).toBeTruthy()
  })

  // Input: the file of an annexure is replaced by another file of the same name with a later time.
  // Expected: the row moves to the newer time, and the old one is gone.
  it('shows the new time when a file of the same name is chosen again', async () => {
    setup([annexure('a1')])
    await openPanel()
    await userEvent.upload(boxOf('a1'), pdfAt('same.pdf', NOON_PREVIOUS_DAY, [1, 2]))
    await waitFor(() => expect(screen.getByText(
      'File held: same.pdf, last changed 21 Dec 2026, 12:00 pm IST',
    )).toBeTruthy())
    await userEvent.upload(boxOf('a1'), pdfAt('same.pdf', LATE, [3, 4, 5]))
    await waitFor(() => expect(screen.getByText(
      'File held: same.pdf, last changed 22 Dec 2026, 11:45 pm IST',
    )).toBeTruthy())
    expect(screen.queryByText('File held: same.pdf, last changed 21 Dec 2026, 12:00 pm IST')).toBeNull()
  })

  // Input: a file is chosen and held.
  // Expected: no storage write, no request, no beacon, no log line and no draft change for the name or the time.
  it('writes nothing to storage, sends nothing, logs nothing and changes no draft', async () => {
    const { onChange } = setup([annexure('a1')])
    await openPanel()
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem')
    const clear = vi.spyOn(Storage.prototype, 'clear')
    const openDb = typeof indexedDB === 'undefined' ? null : vi.spyOn(indexedDB, 'open')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const)
      .map((method) => vi.spyOn(console, method).mockImplementation(() => {}))
    const beacon = vi.fn(() => true)
    const hadBeacon = Object.getOwnPropertyDescriptor(navigator, 'sendBeacon')
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true, writable: true })
    try {
      await userEvent.upload(screen.getByLabelText(mainBox), pdfAt('matter.pdf', LATE))
      await waitFor(() => expect(screen.getByText(
        'File held: matter.pdf, last changed 22 Dec 2026, 11:45 pm IST',
      )).toBeTruthy())
      expect(setItem).not.toHaveBeenCalled()
      expect(removeItem).not.toHaveBeenCalled()
      expect(clear).not.toHaveBeenCalled()
      expect(openDb?.mock.calls.length ?? 0).toBe(0)
      expect(fetchSpy).not.toHaveBeenCalled()
      expect(beacon).not.toHaveBeenCalled()
      for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled()
      expect(onChange).not.toHaveBeenCalled()
    } finally {
      if (hadBeacon === undefined) Reflect.deleteProperty(navigator, 'sendBeacon')
      else Object.defineProperty(navigator, 'sendBeacon', hadBeacon)
    }
  })

  // Decision: 0 and unusable lastModified values are "unknown", never a false 1970 date or a dangling comma.
  // Input: files whose lastModified is 0, missing, NaN, a string or negative.
  // Expected: the row shows only the file's name.
  it('shows only the name when the last change is unknown', async () => {
    setup([])
    await openPanel()
    const cases: [string, unknown][] = [
      ['zero.pdf', 0], ['missing.pdf', undefined], ['nan.pdf', Number.NaN], ['text.pdf', 'not a number'],
      ['before.pdf', -1],
    ]
    for (const [name, value] of cases) {
      await userEvent.upload(screen.getByLabelText(mainBox), pdfChangedAt(name, value))
      await waitFor(() => expect(screen.getByText(`File held: ${name}`)).toBeTruthy())
      expect(screen.queryByText(/last changed/)).toBeNull()
    }
  })

  // The same in Hindi: the name and no time clause, with no English left over.
  it('shows only the name in Hindi when the last change is unknown', async () => {
    setup([], 'hi')
    await openPanel('hi')
    await userEvent.upload(
      screen.getByLabelText('तैयार वर्ड फ़ाइल, पीडीएफ में सहेजी हुई'), pdfChangedAt('zero.pdf', 0),
    )
    await waitFor(() => expect(screen.getByText('रखी गई फ़ाइल: zero.pdf')).toBeTruthy())
    expect(screen.queryByText(/अंतिम बदलाव/)).toBeNull()
  })

  // Decision: a time after today is still a real lastModified and is shown as it is.
  it('shows a future last-change time as it is', async () => {
    setup([])
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), pdfAt('later.pdf', FUTURE))
    await waitFor(() => expect(screen.getByText(
      'File held: later.pdf, last changed 5 Jan 2031, 12:00 pm IST',
    )).toBeTruthy())
  })

  // Decision: the app's one India-time helper writes the clock, so midnight reads as elsewhere in the app.
  it('writes midnight as midnight in English and as आधी रात को in Hindi', async () => {
    setup([])
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), pdfAt('late.pdf', MIDNIGHT))
    await waitFor(() => expect(screen.getByText(
      'File held: late.pdf, last changed 22 Dec 2026, midnight IST',
    )).toBeTruthy())
    cleanup()
    setup([], 'hi')
    await openPanel('hi')
    await userEvent.upload(
      screen.getByLabelText('तैयार वर्ड फ़ाइल, पीडीएफ में सहेजी हुई'), pdfAt('late.pdf', MIDNIGHT),
    )
    await waitFor(() => expect(screen.getByText(
      'रखी गई फ़ाइल: late.pdf, अंतिम बदलाव 22 दिसंबर 2026, आधी रात को, भारतीय समय',
    )).toBeTruthy())
  })

  // Input: a file is chosen in the main box and one in an annexure box.
  // Expected: each held line has its own id and its file control is described by that line.
  it('ties each held line to its file control with aria-describedby', async () => {
    setup([annexure('a1')])
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), pdfAt('matter.pdf', LATE))
    await userEvent.upload(boxOf('a1'), pdfAt('a1.pdf', LATE))
    const mainLine = await screen.findByText('File held: matter.pdf, last changed 22 Dec 2026, 11:45 pm IST')
    const annexureLine = await screen.findByText('File held: a1.pdf, last changed 22 Dec 2026, 11:45 pm IST')
    expect(mainLine.id).not.toBe('')
    expect(annexureLine.id).not.toBe('')
    expect(mainLine.id).not.toBe(annexureLine.id)
    const mainButton = screen.getByRole('button', { name: mainBox })
    const annexureButton = screen.getByRole('button', { name: 'The file of Annexure a1' })
    expect(mainButton.getAttribute('aria-describedby')).toBe(mainLine.id)
    expect(annexureButton.getAttribute('aria-describedby')).toBe(annexureLine.id)
    expect(document.getElementById(mainButton.getAttribute('aria-describedby')!)).toBe(mainLine)
    expect(document.getElementById(annexureButton.getAttribute('aria-describedby')!)).toBe(annexureLine)
  })
})
