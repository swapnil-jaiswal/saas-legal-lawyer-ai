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

const pdfAt = (name: string, lastModified: number, bytes: readonly number[] = [37, 80, 68, 70]) =>
  new File([new Uint8Array(bytes)], name, { type: 'application/pdf', lastModified })

const mainBox = 'The finished Word file, saved as PDF'
const boxOf = (id: string) => screen.getByLabelText(`The file of Annexure ${id}`)

function setup(annexures: Annexure[], lang: 'en' | 'hi' = 'en') {
  const read = vi.fn(async (key: string, _name: string, _type: string, bytes: Uint8Array) =>
    (key === 'main' ? facts('main', 3) : facts(key, Math.max(1, bytes.length))))
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  const props: PdfJoinPanelProps = {
    t: inLanguage(lang), annexures, settings: DEFAULTS, onChange: vi.fn(), draftTitle: 'Petition, Zorvan',
    save, read, join, device: 'laptop',
  }
  render(lang === 'hi'
    ? <UiLangProvider value="hi"><PdfJoinPanel {...props} /></UiLangProvider>
    : <PdfJoinPanel {...props} />)
  return { read, join, save }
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
      'File held: matter.pdf, last changed 22 Dec 2026, 11:45 PM IST',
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
      'File held: same.pdf, last changed 22 Dec 2026, 11:45 PM IST',
    )).toBeTruthy())
    expect(screen.getByText('File held: same.pdf, last changed 21 Dec 2026, 12:00 PM IST')).toBeTruthy()
  })

  // Input: the file of an annexure is replaced by another file of the same name with a later time.
  // Expected: the row moves to the newer time, and the old one is gone.
  it('shows the new time when a file of the same name is chosen again', async () => {
    setup([annexure('a1')])
    await openPanel()
    await userEvent.upload(boxOf('a1'), pdfAt('same.pdf', NOON_PREVIOUS_DAY, [1, 2]))
    await waitFor(() => expect(screen.getByText(
      'File held: same.pdf, last changed 21 Dec 2026, 12:00 PM IST',
    )).toBeTruthy())
    await userEvent.upload(boxOf('a1'), pdfAt('same.pdf', LATE, [3, 4, 5]))
    await waitFor(() => expect(screen.getByText(
      'File held: same.pdf, last changed 22 Dec 2026, 11:45 PM IST',
    )).toBeTruthy())
    expect(screen.queryByText('File held: same.pdf, last changed 21 Dec 2026, 12:00 PM IST')).toBeNull()
  })

  // Input: a file is chosen and held.
  // Expected: the browser storage is not written and no request is sent for the name or the time.
  it('writes nothing to storage and sends nothing over the network', async () => {
    setup([annexure('a1')])
    await openPanel()
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem')
    const clear = vi.spyOn(Storage.prototype, 'clear')
    const openDb = typeof indexedDB === 'undefined' ? null : vi.spyOn(indexedDB, 'open')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    await userEvent.upload(screen.getByLabelText(mainBox), pdfAt('matter.pdf', LATE))
    await waitFor(() => expect(screen.getByText(
      'File held: matter.pdf, last changed 22 Dec 2026, 11:45 PM IST',
    )).toBeTruthy())
    expect(setItem).not.toHaveBeenCalled()
    expect(removeItem).not.toHaveBeenCalled()
    expect(clear).not.toHaveBeenCalled()
    expect(openDb?.mock.calls.length ?? 0).toBe(0)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
