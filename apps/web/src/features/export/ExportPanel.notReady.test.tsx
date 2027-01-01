// What Check and download says on a paper that still stands open: a section out of date, a party renamed after a
// section was drafted, or facts and dates not confirmed. The verdict begins "Not ready", names each point first with a
// link, and the ordinary Download gives way to one deliberate "Download anyway" that asks once, naming the same points.
import { render, screen, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExportGate } from '@arzi/core/export'
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter'
import { definitionFor } from '@arzi/core/buildDocument'
import { BASIS_STALE_REASON, PARTY_NAME_REASON } from '@arzi/core/staleReasons'
import { UiLangProvider } from '../../i18n/language'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { ExportPanel } from './ExportPanel'
import { openPoints } from './notReady'
import { PHONE_QUERY } from './phoneScreen'

afterEach(cleanup)

const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] }
const blockedGate: ExportGate = { canExport: false, blockedBy: ['citations'], items: [
  { id: 'citations', status: 'block', detail: [] },
] }

const party = (id: string, role: Party['role'], name: string): Party =>
  ({ id, role, order: role === 'petitioner' ? 1 : 2, name, aliases: [], description: '' })
const A = party('p1', 'petitioner', 'Zorvan Quillfeather')
const B = party('p2', 'respondent', 'State of Fable')
const A2 = party('p1', 'petitioner', 'Zorvan Brightwater')
const B2 = party('p2', 'respondent', 'State of Fableton')

const draftSection = (staleBecause: string | null): SectionDraft => ({
  sectionId: 'facts', status: 'stale', currentRev: 1, staleBecause,
  revisions: [{ rev: 1, createdAt: '2026-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'Invented words.', factIds: [], basis: null }] }],
})

const matterOf = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [A, B], facts: [],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
} as MatterBodyV1)

const definition = definitionFor('petition')

const renderPanel = (over: Partial<Parameters<typeof ExportPanel>[0]> = {}) => render(<ExportPanel
  documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
  onPaperSize={vi.fn()} gate={passGate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
  templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
  exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} {...over} />)

const phoneLists = new Map<string, MediaQueryList>()
const PHONE_MATCH_MEDIA = ((query: string): MediaQueryList => {
  const seen = phoneLists.get(query)
  if (seen !== undefined) return seen
  const list = {
    matches: query === PHONE_QUERY, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList
  phoneLists.set(query, list)
  return list
}) as typeof window.matchMedia

describe('what stands open, read from the draft', () => {
  it('names a section drafted before the petitioner was renamed', () => {
    const matter = matterOf({ parties: [A2, B], sections: {
      facts: draftSection(PARTY_NAME_REASON), grounds: draftSection(PARTY_NAME_REASON) } })
    expect(openPoints(matter, definition, [A, B])).toEqual([
      { key: 'renamed', kind: 'renamed', sectionIds: ['facts', 'grounds'], side: 'petitioner' },
    ])
  })

  it('names a section drafted before the respondent was renamed', () => {
    const matter = matterOf({ parties: [A, B2], sections: {
      facts: draftSection(PARTY_NAME_REASON), grounds: draftSection(PARTY_NAME_REASON) } })
    expect(openPoints(matter, definition, [A, B])[0]).toMatchObject({ kind: 'renamed', side: 'respondent' })
  })

  it('names a section out of date after a confirmed fact changed', () => {
    const matter = matterOf({ sections: { facts: draftSection('a fact changed') } })
    expect(openPoints(matter, definition, [A, B])).toEqual([
      { key: 'out_of_date', kind: 'out_of_date', sectionIds: ['facts'], why: 'fact' },
    ])
  })

  it('names a section out of date because its basis changed as that, not the case register', () => {
    const matter = matterOf({ sections: { facts: draftSection(BASIS_STALE_REASON) } })
    expect(openPoints(matter, definition, [A, B])).toEqual([
      { key: 'out_of_date', kind: 'out_of_date', sectionIds: ['facts'], why: 'basis' },
    ])
  })

  it('names one unconfirmed fact as a point of its own, still a link', () => {
    const matter = matterOf({ facts: [{ id: 'f1', text: 'Invented fact.', source: 'interview', status: 'proposed',
      quote: null, createdAt: '2026-01-01T00:00:00.000Z' }] })
    expect(openPoints(matter, definition, [A, B])).toEqual([
      { key: 'facts', kind: 'facts', sectionIds: [], facts: 1, dates: 0 },
    ])
  })
})

const pointsOf = (matter: MatterBodyV1) => openPoints(matter, definition, [A, B])
const factChanged = matterOf({ sections: { facts: draftSection('a fact changed'),
  grounds: draftSection('a fact changed') } })
const petitionerRenamed = matterOf({ parties: [A2, B], facts: [{ id: 'f1', text: 'Invented fact.',
  source: 'interview', status: 'proposed', quote: null, createdAt: '2026-01-01T00:00:00.000Z' }], sections: {
  facts: draftSection(`a fact changed | ${PARTY_NAME_REASON}`), grounds: draftSection(PARTY_NAME_REASON) } })
const oneProposed = matterOf({ facts: [{ id: 'f1', text: 'Invented fact.', source: 'interview', status: 'proposed',
  quote: null, createdAt: '2026-01-01T00:00:00.000Z' }] })

describe.each(['laptop', 'phone'] as const)('the verdict and the button on a %s', (device) => {
  let original: unknown
  beforeEach(() => {
    if (device !== 'phone') return
    original = (window as unknown as Record<string, unknown>).matchMedia
    ;(window as unknown as Record<string, unknown>).matchMedia = PHONE_MATCH_MEDIA
  })
  afterEach(() => {
    if (device !== 'phone') return
    const win = window as unknown as Record<string, unknown>
    if (original === undefined) delete win.matchMedia
    else win.matchMedia = original
  })

  it('begins Not ready, names each point in order with a link, and replaces Download with Download anyway', async () => {
    const onOpenSection = vi.fn()
    const onRepair = vi.fn()
    const onExport = vi.fn()
    renderPanel({ openPoints: pointsOf(petitionerRenamed), unconfirmedFacts: 1, unconfirmedDates: 0,
      onOpenSection, onRepair, onExport })
    expect(screen.getByText(/^Not ready/)).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'What needs a look first' })
    const rows = [...list.children] as HTMLElement[]
    expect(rows.map((row) => row.textContent)).toEqual([
      'Facts is out of date: a fact they rest on changed',
      'Facts and Grounds were drafted before the petitioner\'s name changed',
      '1 fact is not confirmed and is left out of the draft',
    ])
    await userEvent.click(within(rows[0]!).getByRole('button'))
    await userEvent.click(within(rows[1]!).getByRole('button'))
    await userEvent.click(within(rows[2]!).getByRole('button'))
    expect(onOpenSection.mock.calls).toEqual([['facts'], ['facts']])
    expect(onRepair.mock.calls).toEqual([['entry', 'facts']])
    expect(screen.queryByRole('button', { name: 'Download Word file' })).toBeNull()
    const anyway = screen.getByRole('button', { name: 'Download anyway' })
    expect(anyway).toBeEnabled()
    await userEvent.click(anyway)
    expect(onExport).not.toHaveBeenCalled()
    const ask = screen.getByRole('region', { name: 'Download anyway?' })
    expect(within(ask).getByText('Facts is out of date: a fact they rest on changed')).toBeInTheDocument()
    expect(within(ask).getByText(/Facts and Grounds were drafted before the petitioner's name changed/)).toBeInTheDocument()
    expect(within(ask).getByText(/1 fact is not confirmed/)).toBeInTheDocument()
    await userEvent.click(within(ask).getByRole('button', { name: 'Yes, download anyway' }))
    expect(onExport).toHaveBeenCalledTimes(1)
  })

  it('asks once and lets the advocate go back without downloading', async () => {
    const onExport = vi.fn()
    renderPanel({ openPoints: pointsOf(factChanged), onExport })
    await userEvent.click(screen.getByRole('button', { name: 'Download anyway' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onExport).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Download anyway?' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Download anyway' })).toBeEnabled()
  })

  it('keeps the ordinary button when nothing is open and when a hard block stands', () => {
    const { unmount } = renderPanel({ openPoints: [] })
    expect(screen.getByRole('button', { name: 'Download Word file' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Download anyway' })).toBeNull()
    unmount()
    renderPanel({ openPoints: pointsOf(oneProposed), gate: blockedGate })
    expect(screen.getByRole('button', { name: 'Download Word file' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Download anyway' })).toBeNull()
  })

  it('reads Not ready and the ask in Hindi with no English left', async () => {
    const onExport = vi.fn()
    const view = renderHindi(<ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={passGate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
      templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
      exportWarnings={[]} onExport={onExport} onBackup={vi.fn()} onRepair={vi.fn()}
      openPoints={pointsOf(oneProposed)} unconfirmedFacts={1} unconfirmedDates={0} />)
    expect(screen.getByText(/^तैयार नहीं/)).toBeInTheDocument()
    expect(screen.getByText('1 तथ्य पुष्ट नहीं है और मसौदे से छोड़ दिया गया है')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'फिर भी डाउनलोड करें' }))
    expect(screen.getByRole('region', { name: 'फिर भी डाउनलोड करें?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'हाँ, फिर भी डाउनलोड करें' }))
    expect(onExport).toHaveBeenCalledTimes(1)
    expect(englishLeft(view.container, ['Word', 'A4', 'made-up.docx'])).toEqual([])
  })
})

describe('a renamed party in English and Hindi', () => {
  it('names the petitioner or the respondent by their side', () => {
    const view = render(<UiLangProvider value="en"><ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={passGate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
      templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
      exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} onRepair={vi.fn()} onOpenSection={vi.fn()}
      openPoints={pointsOf(petitionerRenamed)} /></UiLangProvider>)
    expect(screen.getByRole('button', { name: 'Facts and Grounds were drafted before the petitioner\'s name changed' }))
      .toBeInTheDocument()
    view.unmount()
    renderHindi(<ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={passGate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
      templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
      exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} onRepair={vi.fn()} onOpenSection={vi.fn()}
      openPoints={pointsOf(petitionerRenamed)} />)
    expect(screen.getByText(/याचिकाकर्ता का नाम बदलने से पहले/)).toBeInTheDocument()
  })
})
