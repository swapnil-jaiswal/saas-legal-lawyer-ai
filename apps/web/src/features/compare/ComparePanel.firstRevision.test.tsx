// The revision in force is the one the section card shows, even when it is the first revision: the compare screen
// must not quietly show another pair then. Here the advocate chose Revision 1 on a section that has three, so the
// in-force revision has nothing before it. An old record whose two revisions share a number is still compared on
// the one revisionInForce picks, the last of them. Made-up words only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter'
import { translate } from '@arzi/core/i18n'
import type { DraftRecord } from '@arzi/core/types'
import type { DraftStore } from '../../contract'
import { ComparePanel } from './ComparePanel'

const AT = '2026-12-13T10:00:00.000Z'
const TITLE = 'Invented writ petition'
const t = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params)

const rev = (n: number, text: string): SectionDraft['revisions'][number] => ({
  rev: n, createdAt: AT, instruction: null, model: null, promptVersion: null,
  paragraphs: [{ id: 'p0', text, factIds: [], basis: null }],
})
const matterOf = (currentRev: number, revisions: SectionDraft['revisions']): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev, staleBecause: null, revisions } },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const record = (matter: MatterBodyV1): DraftRecord => ({
  schemaVersion: 1,
  meta: { id: 'd1', title: TITLE, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { d1: 1 }, revision: 1, deleted: false },
  body: matter as unknown as Record<string, unknown>,
})
const store = (one: DraftRecord): DraftStore => ({
  list: async () => [one.meta], get: async () => one, put: async () => undefined,
  replaceIf: async () => true, remove: async () => true, all: async () => [one],
})
const catalogue = [{ id: 'grounds' as const, document: 'petition' as const, title: 'Grounds', source: 'model' as const,
  requiresFacts: false, contextFrom: [] }]

const show = (matter: MatterBodyV1) => render(
  <ComparePanel t={t} store={store(record(matter))} draftId="d1" draftTitle={TITLE} matter={matter}
    catalogue={catalogue} onTakeParagraph={vi.fn()} />)

describe('ComparePanel with the first revision in force', () => {
  it('says there is nothing before the first revision instead of showing a later pair', async () => {
    show(matterOf(1, [rev(1, 'The notice was served.'), rev(2, 'The order was not complied with.'), rev(3, 'Costs are sought.')]))
    expect(await screen.findByText(/This is the first revision of the section/)).toBeInTheDocument()
    expect(screen.queryByText(/words added/)).toBeNull()
  })

  it('compares the last of two revisions that share a number, as the section card reads it', async () => {
    show(matterOf(1, [rev(1, 'The notice was served.'), rev(1, 'The order was not complied with.')]))
    expect(await screen.findByText(/\d+ words added, \d+ words removed/)).toBeInTheDocument()
    expect(screen.queryByText(/This is the first revision of the section/)).toBeNull()
  })
})
