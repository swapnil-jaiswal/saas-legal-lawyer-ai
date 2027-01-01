// Fault: emptying the demanded sum stops the download, but the verdict named the stale or unapproved section first
// and linked to Draft. The red panel names the missing sum first, its link opens its box; the headline names one
// missing detail alone, and only where a stale or unapproved section would come first.
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportGate } from '@arzi/core/exportGate'
import { emptyMatter } from '@arzi/core/matterOps'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { demandParagraph } from '@arzi/core/noticeDemand'
import { definitionFor } from '@arzi/core/buildDocument'
import { openPoints } from './notReady'
import { MISSING_DETAIL_FIRST } from './ExportChecks'
import { ExportPanel } from './ExportPanel'

afterEach(cleanup)

const template = (): never => structuredClone(COURT_TEMPLATE_DATA[0]) as never
const FILLED = { cheque_amount: '1,25,000', demand_amount: '', filed_under: 'Section 138 of the Negotiable Instruments Act' }
const noticeMatter = (stale: boolean, blankSum: boolean, blankDate = false): never => ({
  ...emptyMatter(), paperLayout: 2, docTypeId: 'notice_ni_138', docAnswers: FILLED,
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented Address One', aliases: [], description: '' },
    { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', address: 'Invented Address Two', aliases: [], description: '' },
  ],
  caseDetails: { advocateName: 'Invented Advocate', advocateEnrolment: 'D/1/2001', counselFor: 'petitioner', place: 'Invented Court' },
  dateValues: blankDate
    ? { return_memo_date: '2031-01-02', notice_date: '2031-01-03' }
    : { cheque_date: '2031-01-01', return_memo_date: '2031-01-02', notice_date: '2031-01-03' },
  interview: [{ key: 'filed_under', answer: 'Section 138 of the Negotiable Instruments Act', notApplicable: false, answeredAt: '2031-01-01T00:00:00.000Z' }],
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: 'm', promptVersion: 'p', paragraphs: [{ id: 'a', text: 'Invented subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: stale ? 'stale' : 'approved', currentRev: 1, staleBecause: stale ? 'an answer changed' : null, revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: 'm', promptVersion: 'p', paragraphs: [{ id: 'b', text: blankSum ? demandParagraph({} as never) : demandParagraph({ docAnswers: { cheque_amount: '1,25,000' } } as never), factIds: [], basis: null }] }] },
  } as never,
}) as never
const gateOf = (m: never) => exportGate({ matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 } as never, annexures: { items: [], complete: true } as never, importPending: false, defects: [], documentId: 'notice_ni_138' })
const SUM_TEXT = 'The demand paragraph leaves the amount blank.'
const DATE_TEXT = 'The cheque date is missing.'

const show = (m: never) => {
  const gate = gateOf(m)
  const onRepair = vi.fn()
  render(<>
    <div id="step-questions"><div data-question-key="demand_amount"><input id="q-demand_amount" /></div></div>
    <ExportPanel documentId="notice_ni_138" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={gate} gateText={(id) => id === 'cheque_demand_amount' ? SUM_TEXT
        : id === 'required_date_missing' ? DATE_TEXT : ''}
      unconfirmed={[]} templateName="Made-up Format" templateRevision={1} indexNote="" fileNamePreview="made-up.docx"
      busy={false} error={null} lastExportAt={null} exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} onRepair={onRepair}
      openPoints={openPoints(m, definitionFor('notice_ni_138'), [])} />
  </>)
  return { gate, onRepair }
}
const opens = (): string[] => [...screen.getByRole('list', { name: 'What needs a look first' }).children].map((li) => li.textContent ?? '')

describe('the verdict names a missing required detail before a stale section', () => {
  it('emptied sum, all sections approved: the sum stands first in the red panel and its link opens its box', async () => {
    const { gate, onRepair } = show(noticeMatter(false, true))
    expect(gate.blockedBy).toEqual(['cheque_demand_amount'])
    // No stale or unapproved section stands open, so no one-line headline: the red panel names the sum first.
    expect(screen.queryByRole('list', { name: 'What needs a look first' })).toBeNull()
    const blockers = screen.getByRole('list', { name: 'To fix before Download' })
    expect(blockers.children[0]?.textContent).toContain(SUM_TEXT)
    await userEvent.click(within(blockers.children[0] as HTMLElement).getByRole('button', { name: 'Repair in Brief' }))
    expect(onRepair.mock.calls).toEqual([['entry', undefined, 'q-demand_amount']])
  })

  it('emptied sum plus a stale section: the sum first, the stale section still listed', () => {
    show(noticeMatter(true, true))
    const rows = opens()
    expect(rows[0]).toBe(SUM_TEXT)
    expect(rows.some((row) => row.includes('is out of date'))).toBe(true)
  })

  it('two missing details plus a stale section: one line, the first detail only', () => {
    const { gate } = show(noticeMatter(true, true, true))
    const rows = opens()
    const first = gate.blockedBy.find((id) => MISSING_DETAIL_FIRST.includes(id))
    expect(first).toBeDefined()
    const words = (id: string | undefined): string => id === 'cheque_demand_amount' ? SUM_TEXT : id === 'required_date_missing' ? DATE_TEXT : ''
    expect(rows).toHaveLength(2)
    expect(rows[0]).toBe(words(first))
    expect(rows[1]).toContain('is out of date')
    const other = first === 'cheque_demand_amount' ? DATE_TEXT : SUM_TEXT
    expect(rows).not.toContain(other)
  })

  it('only a stale section: named first as today', () => {
    show(noticeMatter(true, false))
    expect(opens()[0]).toContain('is out of date')
  })
})
