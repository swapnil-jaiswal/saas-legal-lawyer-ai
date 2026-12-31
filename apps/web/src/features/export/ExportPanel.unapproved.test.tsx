// The verdict of Check and download names the drafted sections nobody approved yet, in one warning, never a stop.
import { render, screen, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportGate } from '@arzi/core/export'
import type { DocTypeDefinition } from '@arzi/core/doctype'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { definitionFor } from '@arzi/core/buildDocument'
import { UiLangProvider } from '../../i18n/language'
import { ExportPanel } from './ExportPanel'
import { draftedNotApproved } from './unapprovedSections'

afterEach(cleanup)

const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] }

const renderPanel = (over: Partial<Parameters<typeof ExportPanel>[0]> = {}) => render(<ExportPanel
  documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
  onPaperSize={vi.fn()} gate={passGate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
  templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
  exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} {...over} />)

describe('drafted sections not approved yet', () => {
  it('lists them in one line under Not ready, each a link to its section, with Download anyway', async () => {
    const onOpenSection = vi.fn()
    renderPanel({ unapprovedSections: ['facts', 'grounds', 'prayer'], onOpenSection })
    expect(screen.getByText(/^Not ready/)).toBeInTheDocument()
    const warning = screen.getByText(/3 sections are not approved yet:/).closest('p') as HTMLElement
    expect(warning.textContent).toContain('3 sections are not approved yet:')
    for (const name of ['Facts', 'Grounds', 'Prayer']) {
      await userEvent.click(within(warning).getByRole('button', { name }))
    }
    expect(onOpenSection.mock.calls).toEqual([['facts'], ['grounds'], ['prayer']])
    expect(screen.queryByRole('button', { name: 'Download Word file' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Download anyway' })).toBeEnabled()
  })

  it('says nothing when every drafted section is approved', () => {
    renderPanel({ unapprovedSections: [] })
    expect(screen.queryByText(/not approved yet/)).toBeNull()
  })

  it('reads the same in Hindi', () => {
    render(<UiLangProvider value="hi"><ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={passGate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
      templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
      exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()}
      unapprovedSections={['facts', 'grounds']} onOpenSection={vi.fn()} /></UiLangProvider>)
    expect(screen.getByText(/2 खंड अभी स्वीकृत नहीं हैं:/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'तथ्य' })).toBeInTheDocument()
  })
})

describe('which sections count as not approved', () => {
  const definition = definitionFor('petition') as DocTypeDefinition
  const draft = (status: 'drafted' | 'stale' | 'approved') => ({ sectionId: 'facts' as const, status, currentRev: 1,
    staleBecause: null, revisions: [{ rev: 1, createdAt: '2026-01-01T00:00:00.000Z', paragraphs: [
      { id: 'p1', text: 'Invented words.', factIds: [], basis: null }], instruction: null, model: null,
      promptVersion: null }] })
  const sections = (over: Record<string, unknown>) => over as unknown as MatterBodyV1['sections']

  it('names a drafted or stale draft, never an approved one, and never a missing one', () => {
    expect(draftedNotApproved(definition, sections({
      facts: draft('drafted'), grounds: draft('stale'), prayer: draft('approved'),
    }))).toEqual(['facts', 'grounds'])
    expect(draftedNotApproved(definition, sections({ facts: draft('approved') }))).toEqual([])
  })

  it('counts nothing for a part the app fills itself', () => {
    // cause_title and list_of_dates are built by code, never drafted.
    expect(definition.sections.filter((s) => s.source === 'code').length).toBeGreaterThan(0)
    expect(draftedNotApproved(definition, sections({
      cause_title: draft('drafted'), list_of_dates: draft('drafted'),
    }))).toEqual([])
  })
})
