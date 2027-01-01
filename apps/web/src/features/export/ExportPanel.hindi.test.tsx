// The export screen read in Hindi: every section in every state, the actions called back with the same values as in
// English, and a change of the interface language while the screen is open. Every name, file name and line of text
// below is made up for this test. What the screen is handed through props is data and may stay as it is: the gate
// step text, the paper labels, the template name, the index note, the file name, the paths, the warnings and the error.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { ExportPanelProps } from '../../contract45'
import type { ExportGate, ExportGateItemId } from '@arzi/core/export'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import type { DocumentId } from '@arzi/core/matter'
import type { UiLang } from '@arzi/core/signaturesNext'
import { UiLangProvider } from '../../i18n/language'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { ExportPanel } from './ExportPanel'

const IDS: readonly ExportGateItemId[] = ['citations', 'sworn_basis', 'annexures', 'details_missing',
  'format_unconfirmed', 'import_pending', 'registry_defects', 'template_invalid']
const gateText = (id: ExportGateItemId): string => `Made-up step for ${id.replace(/_/g, ' ')}.`
/** The name of a check as the Hindi screen reads it. */
const nameOf = (id: ExportGateItemId): string => UI_CATALOGUE[`export_panel.check.${id}`]?.hi ?? ''

const passGate = (): ExportGate => ({
  canExport: true, blockedBy: [], items: IDS.map((id) => ({ id, status: 'pass', detail: [] })),
})
const mixedGate = (): ExportGate => ({
  canExport: false,
  blockedBy: ['citations', 'token_unknown'],
  items: IDS.map((id) => ({
    id,
    status: id === 'citations' || id === 'token_unknown' ? 'block' : id === 'annexures' ? 'warn' : 'pass',
    detail: id === 'citations' ? ['List of dates, row 3'] : id === 'token_unknown' ? ['Grounds, paragraph 2'] : [],
  })),
})

const LAST = '2026-12-12T10:00:00.000Z'

const props = (over: Partial<ExportPanelProps> = {}): ExportPanelProps => ({
  documentId: 'petition', onDocument: vi.fn(),
  paperOptions: [{ value: 'A4', label: 'Sheet Alpha' }, { value: 'legal', label: 'Sheet Beta' }],
  paperSize: 'A4', onPaperSize: vi.fn(), gate: passGate(), gateText: vi.fn(gateText), unconfirmed: [],
  templateName: 'Made-up Bench Format', templateRevision: 7,
  indexNote: 'Made-up index note: page numbers fill on open.',
  fileNamePreview: 'zorvan-quillfeather-petition.docx', busy: false, error: null, lastExportAt: null,
  exportWarnings: [], onExport: vi.fn(), onBackup: vi.fn(), ...over,
})

/** Every word this test itself puts on the screen. Nothing else may stay in English. */
const dataOf = (p: ExportPanelProps): string[] => [
  'Sheet Alpha', 'Sheet Beta',
  ...p.gate.items.map((item) => gateText(item.id)),
  p.templateName,
  p.indexNote,
  p.fileNamePreview,
  ...p.unconfirmed,
  ...p.gate.items.flatMap((item) => item.detail),
  ...p.exportWarnings.map((warning) => warning.text),
  ...(p.error === null ? [] : [p.error]),
  ...(p.lastExportAt === null ? [] : [new Date(p.lastExportAt).toLocaleString()]),
  // The unit of a paper size, the word Word and the keys pressed in Word are fixed signs, not words: the sentence
  // around them reads in Hindi.
  'mm',
  'Word',
  'Ctrl+A',
  'Ctrl',
  'F9',
  'Downloads',
]

/** A screen whose interface language can be changed while it is open, holding what the advocate chose. */
const Switching = ({ initial }: { initial: UiLang }) => {
  const [lang, setLang] = useState<UiLang>(initial)
  const [documentId, setDocumentId] = useState<DocumentId>('petition')
  const [paperSize, setPaperSize] = useState<ExportPanelProps['paperSize']>('A4')
  return (
    <UiLangProvider value={lang}>
      <button type="button" onClick={() => { setLang(lang === 'hi' ? 'en' : 'hi') }}>change language</button>
      <ExportPanel
        {...props()}
        documentId={documentId}
        onDocument={setDocumentId}
        paperSize={paperSize}
        onPaperSize={setPaperSize}
      />
    </UiLangProvider>
  )
}

/** The row a check stands in: a blocked or warning check. */
const rowOf = (id: ExportGateItemId): HTMLElement => {
  const row = screen.getAllByText(nameOf(id)).map((node) => node.closest('li'))
    .find((one) => one !== null) ?? null
  if (row === null) throw new Error(`no check row for ${id}`)
  return row as HTMLElement
}
/** Opens the fold of the shorter screen by the Hindi heading it shows, when it is closed. */
const openFold = async (name: string): Promise<void> => {
  const button = screen.getByRole('button', { name })
  if (button.getAttribute('aria-expanded') === 'false') await userEvent.click(button)
}

describe('ExportPanel in Hindi', () => {
  it('says every part in Hindi, with no English left but the data it was handed', async () => {
    const p = props({
      gate: mixedGate(),
      unconfirmed: ['margins.topMm', 'body.fontFamily'],
      error: 'Made-up failure text.',
      lastExportAt: LAST,
      exportWarnings: [
        { code: 'ref_missing', text: 'Made-up line about a reference.', count: 3 },
        { code: 'annexure_gap', text: 'Made-up line about an annexure.', count: 1 },
      ],
    })
    const { container } = renderHindi(<ExportPanel {...p} />)

    expect(englishLeft(container, dataOf(p))).toEqual([])
    // The words of the screen are the Hindi ones, not English that happens to be allowed.
    expect(screen.getByRole('heading', { name: 'निर्यात' })).toBeInTheDocument()
    expect(screen.getByText('तैयार नहीं। डाउनलोड से पहले 1 बात ठीक करनी है')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'बैकअप लें' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Word फ़ाइल डाउनलोड करें' })).toBeInTheDocument()
    // Everything else is folded under one plain Hindi heading; opening it reads the rest in Hindi too.
    await openFold('2 चेतावनियाँ')
    expect(screen.getByRole('status')).toHaveTextContent('फ़ाइल लिख दी गई।')
    await openFold('और जाँचें और सेटिंग')
    expect(screen.getByRole('heading', { name: 'पुष्ट नहीं' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'फ़ाइल लिखने से पहले' })).toBeInTheDocument()
    expect(within(rowOf('citations')).getByText('रुका हुआ')).toBeInTheDocument()
    expect(within(rowOf('annexures')).getByText('चेतावनी')).toBeInTheDocument()
    // A check that passed is not listed on this page, in Hindi either.
    expect(screen.queryByRole('button', { name: /पूरी हुई जाँचें दिखाएँ/ })).toBeNull()
    expect(screen.queryByText(nameOf('import_pending'))).toBeNull()
    expect(screen.getByRole('heading', { name: 'अनुक्रमणिका' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Made-up failure text.')
  })

  it('says nothing it does not have to say when every value is confirmed and the gate passes', () => {
    const p = props()
    const { container } = renderHindi(<ExportPanel {...p} />)

    expect(englishLeft(container, dataOf(p))).toEqual([])
    expect(screen.queryByRole('heading', { name: 'पुष्ट नहीं' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByText(/बार आया/)).not.toBeInTheDocument()
    expect(screen.queryByText(/फ़ाइल नहीं लिखी जा सकती/)).not.toBeInTheDocument()
  })

  it('says why the file cannot be written when a check blocks, and names each place', async () => {
    const p = props({
      gate: {
        canExport: false,
        blockedBy: ['citations', 'refs_missing', 'token_unknown', 'placeholder_left', 'details_missing'],
        items: [
          { id: 'citations', status: 'block', detail: ['List of dates, row 3'] },
          { id: 'refs_missing', status: 'warn', detail: ['Grounds: 2 references'] },
          { id: 'token_unknown', status: 'block', detail: ['Grounds, paragraph 2'] },
          { id: 'placeholder_left', status: 'warn', detail: ['Grounds, line 4'] },
          { id: 'details_missing', status: 'warn', detail: ['court', 'bench'] },
        ],
      },
    })
    const { container } = renderHindi(<ExportPanel {...p} />)

    expect(screen.getByText(/फ़ाइल नहीं लिखी जा सकती/)).toBeInTheDocument()
    await openFold('और जाँचें और सेटिंग')
    // Each list of places is named in Hindi, so it can be read aloud.
    expect(screen.getByRole('list', { name: 'हर हवाले की स्थिति' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'जहाँ संदर्भ की जगह खाली पंक्ति छपेगी' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'जहाँ नाम छूट गया है' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'जहाँ रिक्त-चिह्न छपेगा' })).toBeInTheDocument()
    // The missing details are named once, in the verdict fold, never again as a check row inside the fold.
    expect(screen.queryByRole('list', { name: 'मुकदमे की जो जानकारी अभी भरनी है' })).not.toBeInTheDocument()
    await openFold('हाथ से भरने के लिए 2 खाली स्थान')
    expect(screen.getByText('न्यायालय खाली है')).toBeVisible()
    expect(screen.getByText('न्यायपीठ खाली है')).toBeVisible()
    expect(englishLeft(container, dataOf(p))).toEqual([])
  })

  it('finds the switch, the paper choice and the statuses by their Hindi names', async () => {
    renderHindi(<ExportPanel {...props({ gate: mixedGate() })} />)

    const document = screen.getByRole('combobox', { name: 'दस्तावेज़' })
    expect(within(document).getAllByRole('option').map((option) => option.textContent))
      .toEqual(['याचिका', 'स्थगन आवेदन'])
    await openFold('और जाँचें और सेटिंग')
    const paper = screen.getByRole('combobox', { name: 'पेपर का आकार' })
    expect(within(paper).getAllByRole('option').map((option) => option.textContent))
      .toEqual(['Sheet Alpha', 'Sheet Beta'])
    // The blocked check stands at the top; the warning stands open in the fold and no passed check is listed.
    expect(screen.getByRole('list', { name: 'निर्यात की जाँचें' }).children.length).toBe(1)
    expect(screen.queryByRole('button', { name: /पूरी हुई जाँचें दिखाएँ/ })).toBeNull()
  })

  it('counts the warnings in Hindi, one line for one and one line for many', async () => {
    const p = props({
      lastExportAt: LAST,
      exportWarnings: [
        { code: 'ref_missing', text: 'Made-up line about a reference.', count: 3 },
        { code: 'annexure_gap', text: 'Made-up line about an annexure.', count: 1 },
      ],
    })
    renderHindi(<ExportPanel {...p} />)

    await openFold('2 चेतावनियाँ')
    const list = within(screen.getByRole('status')).getByRole('list', { name: 'निर्यात की चेतावनियाँ' })
    const lines = within(list).getAllByRole('listitem').map((item) => item.textContent)
    expect(lines).toEqual([
      'Made-up line about a reference. यह 3 बार आया।',
      'Made-up line about an annexure. यह 1 बार आया।',
    ])
    expect(screen.getByText(/पिछला निर्यात:/)).toBeInTheDocument()
  })

  it('waits while busy and says so on the Hindi download button', () => {
    const p = props({ busy: true })
    const { container } = renderHindi(<ExportPanel {...p} />)

    const button = screen.getByRole('button', { name: 'Word फ़ाइल डाउनलोड करें' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('combobox', { name: 'दस्तावेज़' })).toBeDisabled()
    expect(englishLeft(container, dataOf(p))).toEqual([])
  })

  it('calls back with exactly the values it calls back with in English', async () => {
    const hindi = props()
    const view = renderHindi(<ExportPanel {...hindi} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'दस्तावेज़' }), 'स्थगन आवेदन')
    await openFold('और जाँचें और सेटिंग')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'पेपर का आकार' }), 'Sheet Beta')
    await userEvent.click(screen.getByRole('button', { name: 'Word फ़ाइल डाउनलोड करें' }))
    await userEvent.click(screen.getByRole('button', { name: 'बैकअप लें' }))
    view.unmount()

    const english = props()
    render(<ExportPanel {...english} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Document' }), 'Stay application')
    await openFold('More checks and settings')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Paper size' }), 'Sheet Beta')
    await userEvent.click(screen.getByRole('button', { name: 'Download Word file' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back up' }))

    // The same values, word for word: the language never reaches what is stored.
    expect(vi.mocked(hindi.onDocument).mock.calls).toEqual(vi.mocked(english.onDocument).mock.calls)
    expect(vi.mocked(hindi.onPaperSize).mock.calls).toEqual(vi.mocked(english.onPaperSize).mock.calls)
    expect(hindi.onExport).toHaveBeenCalledTimes(1)
    expect(hindi.onBackup).toHaveBeenCalledTimes(1)
    expect(english.onExport).toHaveBeenCalledTimes(1)
    expect(english.onBackup).toHaveBeenCalledTimes(1)
  })

  // Point 2 and point 4, read in Hindi: the layout sentence with its folded settings, the size the draft's own page
  // values print on, and the reason under Download.
  it('says the layout is not confirmed and shows no settings button, in Hindi', async () => {
    const p = props({ unconfirmed: ['margins.topMm', 'body.fontFamily'] })
    const { container } = renderHindi(<ExportPanel {...p} />)
    await openFold('और जाँचें और सेटिंग')
    expect(screen.getByRole('heading', { name: 'पुष्ट नहीं' })).toBeInTheDocument()
    expect(screen.getByText(/को अभी तक किसी अधिवक्ता ने पुष्ट नहीं किया है।/)).toBeInTheDocument()
    expect(screen.queryByText('margins.topMm')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /लेआउट सेटिंग/ })).toBeNull()
    expect(screen.queryByRole('list', { name: 'जो मान पुष्ट नहीं हैं' })).toBeNull()
    expect(englishLeft(container, dataOf(p))).toEqual([])
  })

  it('shows the size of the draft own paper and says why Download is off, in Hindi', async () => {
    const p = props({ gate: mixedGate(), customPaper: { widthMm: 203, heightMm: 330 } })
    const { container } = renderHindi(<ExportPanel {...p} />)
    await openFold('और जाँचें और सेटिंग')
    const select = screen.getByRole('combobox', { name: 'पेपर का आकार' }) as HTMLSelectElement
    expect(within(select).getAllByRole('option').map((option) => option.textContent))
      .toEqual(['अपना आकार: 203 x 330 mm', 'Sheet Alpha', 'Sheet Beta'])
    expect(select.selectedOptions[0]?.textContent).toBe('अपना आकार: 203 x 330 mm')
    const button = screen.getByRole('button', { name: 'Word फ़ाइल डाउनलोड करें' })
    const reason = screen.getByText('ऊपर बताई रुकी हुई चीज़ें पूरी होने तक डाउनलोड बंद है।')
    expect(button).toHaveAttribute('aria-describedby', reason.id)
    expect(englishLeft(container, dataOf(p))).toEqual([])
  })

  it('keeps the document and the paper it was given when the language changes while it is open', async () => {
    render(<Switching initial="hi" />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'दस्तावेज़' }), 'स्थगन आवेदन')
    await openFold('और जाँचें और सेटिंग')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'पेपर का आकार' }), 'Sheet Beta')

    await userEvent.click(screen.getByRole('button', { name: 'change language' }))

    expect(screen.getByRole('combobox', { name: 'Document' })).toHaveValue('stay')
    expect(screen.getByRole('button', { name: 'More checks and settings' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('combobox', { name: 'Paper size' })).toHaveValue('legal')
    expect(screen.getByRole('button', { name: 'Download Word file' })).toBeEnabled()

    await userEvent.click(screen.getByRole('button', { name: 'change language' }))
    expect(screen.getByRole('combobox', { name: 'दस्तावेज़' })).toHaveValue('stay')
    expect(screen.getByRole('combobox', { name: 'पेपर का आकार' })).toHaveValue('legal')
  })
})

describe('the check and download layout in Hindi', () => {
  it('has one filled button in the foot bar and says the verdict first', async () => {
    const p = props({ gate: mixedGate() })
    const view = renderHindi(<ExportPanel {...p} />)
    expect(view.container.querySelectorAll('button.btn-primary')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Word फ़ाइल डाउनलोड करें' })).toHaveClass('btn-primary')
    // The verdict is a link-style button (a fragment link would overwrite the draft's address): it opens the checks
    // fold and puts the keyboard on the fold's own button, leaving the address alone.
    const verdict = screen.getByRole('button', { name: 'तैयार नहीं। डाउनलोड से पहले 1 बात ठीक करनी है' })
    expect(verdict).not.toHaveClass('btn-primary')
    const hash = window.location.hash
    const fold = screen.getByRole('button', { name: 'और जाँचें और सेटिंग' })
    await userEvent.click(verdict)
    expect(fold).toHaveAttribute('aria-expanded', 'true')
    expect(fold).toHaveFocus()
    expect(screen.getByRole('heading', { name: 'फ़ाइल लिखने से पहले' })).toBeVisible()
    expect(window.location.hash).toBe(hash)
    expect(verdict.closest('.check-verdict')).toHaveClass('check-verdict', 'callout--danger')
    expect(englishLeft(view.container, dataOf(p))).toEqual([])
  })

  it('shows the receipt after a download in Hindi, with the file name', () => {
    const p = props()
    const view = renderHindi(<ExportPanel {...p} />)
    view.rerender(<ExportPanel {...p} lastExportAt={LAST} />)
    const receipt = screen.getByRole('status')
    expect(receipt).toHaveTextContent('zorvan-quillfeather-petition.docx')
    expect(receipt).toHaveTextContent('डाउनलोड शुरू हो गया है। फ़ाइल Downloads में देखें।')
    expect(receipt).toHaveTextContent('यह दस्तावेज़ न्यायालय में दाख़िल नहीं हुआ है।')
    expect(englishLeft(view.container, dataOf({ ...p, lastExportAt: LAST }))).toEqual([])
  })

  it('reports a bare English Ctrl left on a Hindi screen as English', () => {
    const p = props()
    const { container } = renderHindi(<p>Ctrl के साथ</p>)
    expect(englishLeft(container, dataOf(p))).toEqual(['Ctrl के साथ'])
  })
})
