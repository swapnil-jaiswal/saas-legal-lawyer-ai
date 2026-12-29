// A paragraph of a conflict copy whose very text the draft already holds is never offered for taking: taking it
// changes nothing, so a button there would report a paragraph added that was never added. The draft here holds it
// under another paragraph and another place, so the position-by-position pairing does not mark the pair as same.
// Made-up words only.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter'
import { translate } from '@arzi/core/i18n'
import { CONFLICT_COPY_SUFFIX } from '@arzi/core/conflictCopies'
import type { DraftRecord } from '@arzi/core/types'
import type { DraftStore } from '../../contract'
import { ComparePanel } from './ComparePanel'

const AT = '2026-12-13T10:00:00.000Z'
const TITLE = 'Invented writ petition'
const t = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params)

const IN_DRAFT = 'The notice was served.'
const FROM_COPY = 'The order was not complied with.'

const matterOf = (paragraphs: { id: string; text: string }[]): MatterBodyV1 => {
  const grounds: SectionDraft = {
    sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: paragraphs.map((p) => ({ id: p.id, text: p.text, factIds: [], basis: null })) }],
  }
  return {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
    sections: { grounds }, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  }
}

const record = (id: string, title: string, body: MatterBodyV1): DraftRecord => ({
  schemaVersion: 1,
  meta: { id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { [id]: 1 }, revision: 1, deleted: false },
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

const catalogue = [{ id: 'grounds' as const, document: 'petition' as const, title: 'Grounds', source: 'model' as const,
  requiresFacts: false, contextFrom: [] }]

describe('ComparePanel and a copy paragraph the draft already holds', () => {
  it('offers to take only the paragraph the draft does not hold', async () => {
    const draft = matterOf([{ id: 'p0', text: IN_DRAFT }])
    // The copy holds the draft's own text second, and its other paragraph first: paired by place, the first copy
    // paragraph meets p0.
    const copy = matterOf([{ id: 'c0', text: FROM_COPY }, { id: 'c1', text: IN_DRAFT }])
    const onTakeParagraph = vi.fn()
    render(<ComparePanel
      t={t}
      store={store([record('d1', TITLE, draft), record('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, copy)])}
      draftId="d1"
      draftTitle={TITLE}
      matter={draft}
      catalogue={catalogue}
      onTakeParagraph={onTakeParagraph}
    />)
    fireEvent.click(await screen.findByRole('radio', { name: /A conflict copy of this draft/ }))

    const items = screen.getAllByRole('listitem')
    const offered = items.map((item) => item.querySelector('button') !== null)
    // First copy paragraph (its text is not in the draft) is offered; the second holds the draft's own text.
    expect(offered).toEqual([true, false])
    expect(screen.getAllByRole('button', { name: 'Take this paragraph into the draft' })).toHaveLength(1)
  })

  it('offers the second of two identical copy paragraphs when the draft holds the text once', async () => {
    const draft = matterOf([{ id: 'p0', text: IN_DRAFT }])
    const copy = matterOf([{ id: 'c1', text: IN_DRAFT }, { id: 'c2', text: IN_DRAFT }])
    const onTakeParagraph = vi.fn()
    render(<ComparePanel
      t={t}
      store={store([record('d1', TITLE, draft), record('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, copy)])}
      draftId="d1"
      draftTitle={TITLE}
      matter={draft}
      catalogue={catalogue}
      onTakeParagraph={onTakeParagraph}
    />)
    fireEvent.click(await screen.findByRole('radio', { name: /A conflict copy of this draft/ }))

    const items = screen.getAllByRole('listitem')
    expect(items.map((item) => item.querySelector('button') !== null)).toEqual([false, true])
    fireEvent.click(screen.getByRole('button', { name: 'Take this paragraph into the draft' }))
    expect(onTakeParagraph).toHaveBeenCalledWith('grounds', expect.objectContaining({ id: 'c2', text: IN_DRAFT }), expect.any(Function))
  })
})
