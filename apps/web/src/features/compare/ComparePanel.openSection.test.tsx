// The Compare screen opens on the section that was revised: the newest revision when several sections were revised.
// It scrolls to that section and gives it the focus. With no revision it stays on the first section and takes no
// focus. Made-up words only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter'
import { translate } from '@arzi/core/i18n'
import type { DraftRecord } from '@arzi/core/types'
import type { DraftStore } from '../../contract'
import { ComparePanel } from './ComparePanel'
import type { ComparePanelProps } from './ComparePanel'

const T0 = '2026-12-13T09:00:00.000Z'
const T1 = '2026-12-13T10:00:00.000Z'
const T2 = '2026-12-13T11:00:00.000Z'
const T3 = '2026-12-13T12:00:00.000Z'
const TITLE = 'Invented writ petition'
const t = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params)

const rev = (n: number, at: string, text: string): SectionDraft['revisions'][number] => ({
  rev: n, createdAt: at, instruction: null, model: null, promptVersion: null,
  paragraphs: [{ id: 'p0', text, factIds: [], basis: null }],
})
const draft = (sectionId: 'facts' | 'grounds', revisions: SectionDraft['revisions']): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: revisions[revisions.length - 1]!.rev, staleBecause: null, revisions,
})
const matterOf = (sections: MatterBodyV1['sections']): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const record = (id: string, title: string, body: MatterBodyV1): DraftRecord => ({
  schemaVersion: 1,
  meta: { id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: T0, updatedAt: T0, versions: { [id]: 1 }, revision: 1, deleted: false },
  body: body as unknown as Record<string, unknown>,
})
const store = (records: DraftRecord[]): DraftStore => ({
  list: async () => records.map((one) => one.meta),
  get: async (id) => records.find((one) => one.meta.id === id) ?? null,
  put: async () => undefined,
  replaceIf: async () => true,
  remove: async () => true,
  all: async () => records,
})
const catalogue = [
  { id: 'facts' as const, document: 'petition' as const, title: 'Facts', source: 'model' as const,
    requiresFacts: false, contextFrom: [] },
  { id: 'grounds' as const, document: 'petition' as const, title: 'Grounds', source: 'model' as const,
    requiresFacts: false, contextFrom: [] },
]

const show = (matter: MatterBodyV1, over: Partial<ComparePanelProps> = {}) => render(
  <ComparePanel t={t} store={store([record('d1', TITLE, matter)])} draftId="d1" draftTitle={TITLE} matter={matter}
    catalogue={catalogue} onTakeParagraph={vi.fn()} {...over} />)

const withScroll = (): { spy: ReturnType<typeof vi.fn>; restore: () => void } => {
  const had = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'scrollIntoView')
  const original = HTMLElement.prototype.scrollIntoView
  const spy = vi.fn()
  HTMLElement.prototype.scrollIntoView = spy as unknown as typeof original
  return {
    spy,
    restore: () => {
      if (had) HTMLElement.prototype.scrollIntoView = original
      else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView
    },
  }
}

describe('ComparePanel opens on the revised section', () => {
  it('opens on the one section revised, scrolls to it and focuses its section control', async () => {
    const scroll = withScroll()
    try {
      show(matterOf({
        facts: draft('facts', [rev(1, T0, 'The notice was served.')]),
        grounds: draft('grounds', [rev(1, T1, 'The notice was served.'), rev(2, T2, 'The order was not complied with.')]),
      }))
      const picker = await screen.findByRole('combobox', { name: 'Section' })
      await waitFor(() => expect(picker).toHaveValue('grounds'))
      await waitFor(() => expect(picker).toHaveFocus())
      expect(scroll.spy).toHaveBeenCalled()
    } finally {
      scroll.restore()
    }
  })

  it('opens on the newest revision when several sections were revised', async () => {
    const scroll = withScroll()
    try {
      show(matterOf({
        facts: draft('facts', [rev(1, T0, 'The notice was served.'), rev(2, T2, 'The notice was delivered.')]),
        grounds: draft('grounds', [rev(1, T1, 'The notice was served.'), rev(2, T3, 'The order was not complied with.')]),
      }))
      const picker = await screen.findByRole('combobox', { name: 'Section' })
      await waitFor(() => expect(picker).toHaveValue('grounds'))
      await waitFor(() => expect(picker).toHaveFocus())
      expect(scroll.spy).toHaveBeenCalled()
    } finally {
      scroll.restore()
    }
  })

  it('opens on the section it was opened from when one is named', async () => {
    const scroll = withScroll()
    try {
      show(matterOf({
        facts: draft('facts', [rev(1, T0, 'The notice was served.'), rev(2, T2, 'The notice was delivered.')]),
        grounds: draft('grounds', [rev(1, T1, 'The notice was served.'), rev(2, T3, 'The order was not complied with.')]),
      }), { initialSectionId: 'facts' })
      const picker = await screen.findByRole('combobox', { name: 'Section' })
      await waitFor(() => expect(picker).toHaveValue('facts'))
      await waitFor(() => expect(picker).toHaveFocus())
      expect(scroll.spy).toHaveBeenCalled()
    } finally {
      scroll.restore()
    }
  })

  it('stays on the first section with no revision and takes no focus', async () => {
    const scroll = withScroll()
    try {
      const matter = matterOf({
        facts: draft('facts', [rev(1, T0, 'The notice was served.')]),
        grounds: draft('grounds', [rev(1, T1, 'The order was not complied with.')]),
      })
      const copy = record('c1', `${TITLE} (conflict copy)`, matterOf({
        facts: draft('facts', [rev(1, T0, 'The notice was delivered.')]),
      }))
      show(matter, { store: store([record('d1', TITLE, matter), copy]) })
      const picker = await screen.findByRole('combobox', { name: 'Section' })
      expect(picker).toHaveValue('facts')
      expect(picker).not.toHaveFocus()
      expect(scroll.spy).not.toHaveBeenCalled()
    } finally {
      scroll.restore()
    }
  })
})
