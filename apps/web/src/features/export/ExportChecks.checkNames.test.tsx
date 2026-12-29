// The name of a row must say what its check looked at: a Pass under a wider name tells the advocate something the app
// never checked. Each matter here holds the very fault the old name denied, and the real gate passes it.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { exportGate } from '@arzi/core/exportGate'
import type { MatterBodyV1 } from '@arzi/core/matter'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import { ExportChecks } from './ExportChecks'

const matter = {
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  // Never approved, out of date, a date left as a bracket and a name left out.
  sections: { notice_body: { sectionId: 'notice_body', status: 'stale', currentRev: 1, staleBecause: 'facts changed',
    revisions: [{ rev: 1, createdAt: '2099-01-01T00:00:00Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'b-1', text: 'Dear [name], on [date] the sum fell due.', factIds: [], basis: null }] }] } },
} as unknown as MatterBodyV1

const gate = exportGate({ documentId: 'notice_tpa_106', matter,
  template: { kind: 'court-template', version: 1, id: 'x', name: 'x', revision: 1 } as CourtTemplateV1,
  unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [] })

describe('a passed check is named by what it checked', () => {
  it.each([
    ['revision_missing', 'Chosen version of each section', 'Approved text of each section'],
    ['dates_not_printed', 'Entered dates found in the text', 'Dates in the text'],
    ['token_unknown', 'Check for leftover name codes', 'Names in the text'],
    ['placeholder_left', 'Leftover codes and removed citations', 'Placeholders in the text'],
  ] as const)('%s', (id, name, wider) => {
    expect(gate.items.find((item) => item.id === id)?.status).toBe('pass')
    render(<ExportChecks gate={gate} gateText={() => ''} />)
    expect(screen.queryByText(wider)).toBeNull()
    expect(screen.getByText(name)).toBeInTheDocument()
  })
})
