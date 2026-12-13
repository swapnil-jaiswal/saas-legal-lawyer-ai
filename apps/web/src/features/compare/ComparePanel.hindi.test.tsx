// The comparison screen read in Hindi: the heading, the line that says how a mark reads, the section picker, the two
// comparisons and the take button, with the same values sent back as in English. The advocate's own texts stay as
// they are, and so does the title of a copy the store holds.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter'
import { translate } from '@arzi/core/i18n'
import { CONFLICT_COPY_SUFFIX } from '@arzi/core/conflictCopies'
import type { DraftRecord } from '@arzi/core/types'
import type { DraftStore } from '../../contract'
import { englishLeft } from '../../i18n/testing'
import { ComparePanel } from './ComparePanel'

const AT = '2026-12-13T10:00:00.000Z'
const TITLE = 'Invented writ petition'
const HI = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params)

const matterOf = (texts: string[]): MatterBodyV1 => {
  const draft: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
    revisions: [
      { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p0', text: 'The notice was served.', factIds: [], basis: null }] },
      { rev: 2, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: texts.map((text, index) => ({ id: `p${index}`, text, factIds: [], basis: null })) },
    ] }
  return {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
    sections: { grounds: draft }, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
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

const DATA = ['The order was not complied with.', 'The copy holds a further ground.', TITLE, CONFLICT_COPY_SUFFIX,
  'Grounds', 'grounds']

describe('ComparePanel in Hindi', () => {
  it('reads the comparison in Hindi, with nothing English left but the data', async () => {
    const draft = matterOf(['The order was not complied with.'])
    const copy = matterOf(['The order was not complied with.', 'The copy holds a further ground.'])
    const { container } = render(
      <ComparePanel
        t={HI}
        store={store([record('d1', TITLE, draft), record('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, copy)])}
        draftId="d1"
        draftTitle={TITLE}
        matter={draft}
        catalogue={[{ id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
          requiresFacts: false, contextFrom: [] }]}
        onTakeParagraph={vi.fn()}
      />,
    )
    expect(screen.getByRole('heading', { name: 'तुलना' })).toBeInTheDocument()
    expect(screen.getByText(/हटाए गए शब्द काटकर/)).toBeInTheDocument()
    expect(await screen.findByRole('combobox', { name: 'खंड' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'चुने हुए संस्करण से पहले का संस्करण' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('radio', { name: 'इस मसौदे की टकराव प्रति' }))
    expect(screen.getByText(/प्रति जैसी है वैसी रहती है/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'यह अनुच्छेद मसौदे में लें' })).toBeInTheDocument()
    expect(englishLeft(container, DATA)).toEqual([])
  })
})
