// The verdict must be true, and a draft of several papers says which one the button writes. Real gate, real panel.
import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportGate } from '@arzi/core/exportGate'
import { requiredSectionsFor } from '@arzi/core/buildDocument'
import { UiLangProvider } from '../../i18n/language'
import { ExportVerdict } from './ExportChecks'
import { ExportPanel } from './ExportPanel'

afterEach(cleanup)

const gateOf = (filled: readonly string[], named: boolean) => exportGate({
  matter: {
    sections: Object.fromEntries(filled.map((key) => [key, { currentRevisionId: 'r', revisions: [{ id: 'r', status: 'accepted',
      paragraphs: [{ id: `p-${key}`, text: 'Invented words.', spans: [], factIds: [] }] }] }])),
    parties: named ? [{ id: '1', role: 'petitioner', name: 'Zorvan Quill' }, { id: '2', role: 'respondent', name: 'Mira Vale' }] : [],
    interview: [], facts: [], dates: [], questions: [], caseDetails: {}, fieldValues: {}, docAnswers: {}, annexures: [],
    nameMappings: [], hiddenWords: [], authorities: [],
  } as never,
  template: null, unconfirmed: [], citationGate: { canDownload: true, blocked: [], covered: [] } as never,
  annexures: { items: [], complete: true } as never, importPending: false, defects: [],
})
// The blockers of a bare matter (sworn basis and the like) are not this test's subject: only "ready" verdicts are.
const unblocked = (filled: readonly string[], named: boolean) => {
  const gate = gateOf(filled, named)
  return { ...gate, canExport: true, blockedBy: [],
    items: gate.items.map((item) => item.status === 'block' ? { ...item, status: 'pass' as const } : item) }
}

const show = (gate: ReturnType<typeof gateOf>, severalPapers?: boolean) => render(<ExportPanel
  documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4" onPaperSize={vi.fn()}
  gate={gate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format" templateRevision={1} indexNote=""
  fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null} exportWarnings={[]} onExport={vi.fn()}
  onBackup={vi.fn()} severalPapers={severalPapers} />)
const verdict = (): string => document.querySelector('.check-verdict')?.textContent ?? ''

describe('the verdict of a paper that may be downloaded', () => {
  const all = requiredSectionsFor('petition')

  it('says Not ready and names no party and the empty parts, with Download anyway', () => {
    show(unblocked([], false))
    expect(verdict()).toBe('Not ready. Look at these first:')
    expect(screen.getByText('No party is entered and these parts are empty: Synopsis, Facts, Grounds, Prayer, Affidavit'))
      .toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download anyway' })).toBeEnabled()
  })

  it('names the one empty part', () => {
    show(unblocked(all.filter((key) => key !== 'facts'), true))
    expect(verdict()).toBe('Not ready. Look at these first:')
    expect(screen.getByText('These parts are empty: Facts')).toBeInTheDocument()
  })

  it('says no party when every part is written', () => {
    show(unblocked(all, false))
    expect(verdict()).toBe('Not ready. Look at these first:')
    expect(screen.getByText('No party is entered')).toBeInTheDocument()
  })

  it('still says Ready for a complete paper', () => {
    show(unblocked(all, true))
    expect(verdict()).toBe('Ready to download.')
  })
})

describe('the verdict beside empty parts', () => {
  it.each([1, 3])('is Not ready and names the empty parts (%i)', (count) => {
    render(<ExportVerdict gate={unblocked([], true)} notesCount={count} />)
    expect(verdict()).toBe('Not ready. Look at these first:')
    expect(screen.getByText('These parts are empty: Synopsis, Facts, Grounds, Prayer, Affidavit')).toBeInTheDocument()
  })
})

describe('the paper the button writes', () => {
  it('is named above the button when the draft holds more than one', () => {
    show(unblocked([], true), true)
    expect(screen.getByText('This button downloads: Petition.')).toBeInTheDocument()
  })

  it('is not named for a draft of one paper', () => {
    show(unblocked([], true))
    expect(screen.queryByText(/This button downloads/)).toBeNull()
  })
})

describe('in Hindi', () => {
  it('says the same of an empty petition and names the paper', () => {
    render(<UiLangProvider value="hi"><ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4" onPaperSize={vi.fn()}
      gate={unblocked([], false)} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format" templateRevision={1}
      indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null} exportWarnings={[]}
      onExport={vi.fn()} onBackup={vi.fn()} severalPapers /></UiLangProvider>)
    expect(verdict()).toBe('तैयार नहीं। पहले इन्हें देखें:')
    expect(screen.getByText('कोई पक्षकार दर्ज नहीं है और ये भाग खाली हैं: संक्षेप, तथ्य, आधार, प्रार्थना, शपथपत्र'))
      .toBeInTheDocument()
    expect(screen.getByText('इस बटन से डाउनलोड होगा: याचिका।')).toBeInTheDocument()
  })
})
