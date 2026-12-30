// Piece N3: the comparison screen read on the real component. The marks are checked as elements, not as colours: a
// removed word sits in <del> and an added one in <ins>. A copy is read from the store and one of its paragraphs is
// taken into the draft with one press; nothing on the screen writes the copy.
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter'
import { translate } from '@arzi/core/i18n'
import { CONFLICT_COPY_SUFFIX } from '@arzi/core/conflictCopies'
import type { DraftRecord } from '@arzi/core/types'
import type { DraftStore } from '../../contract'
import { ComparePanel } from './ComparePanel'
import type { ComparePanelProps } from './ComparePanel'

const AT = '2026-12-13T10:00:00.000Z'
const TITLE = 'Invented writ petition'

const t = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params)

const matterOf = (grounds: SectionDraft | undefined): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: grounds === undefined ? {} : { grounds }, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
})

const section = (revisions: SectionDraft['revisions'], currentRev: number): SectionDraft =>
  ({ sectionId: 'grounds', status: 'drafted', currentRev, staleBecause: null, revisions })

// The same paragraph ids across revisions, as a revised paragraph keeps its place in the section.
const rev = (n: number, texts: string[]): SectionDraft['revisions'][number] => ({
  rev: n, createdAt: AT, instruction: null, model: null, promptVersion: null,
  paragraphs: texts.map((text, index) => ({ id: `p${index}`, text, factIds: [], basis: null })),
})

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

const catalogue = [
  { id: 'grounds' as const, document: 'petition' as const, title: 'Grounds', source: 'model' as const,
    requiresFacts: false, contextFrom: [] },
]

const draftMatter = matterOf(section([rev(1, ['The notice was served.']), rev(2, ['The order was not complied with.'])], 2))
const copyMatter = matterOf(section([rev(1, ['The order was not complied with.', 'The copy holds a further ground.'])], 1))

const props = (over: Partial<ComparePanelProps> = {}): ComparePanelProps => ({
  t, store: store([record('d1', TITLE, draftMatter)]), draftId: 'd1', draftTitle: TITLE, matter: draftMatter,
  catalogue, onTakeParagraph: vi.fn(), ...over,
})

/** The marks of one paragraph of the comparison: what sits inside del and inside ins, in order. */
const marksOf = (index: number): { removed: string[]; added: string[] } => {
  const item = screen.getAllByRole('listitem')[index]
  if (item === undefined) return { removed: [], added: [] }
  const read = (tag: 'del' | 'ins'): string[] =>
    Array.from(item.querySelectorAll(tag), (element) => element.textContent ?? '')
  return { removed: read('del'), added: read('ins') }
}

describe('ComparePanel', () => {
  it('compares a revision with the one before it, word by word, in del and ins', async () => {
    render(<ComparePanel {...props()} />)
    // The heading holds the words that say how a mark reads, so the meaning never rests on a colour.
    expect(screen.getByText(/Removed words are struck through and added words are underlined/)).toBeInTheDocument()
    expect(await screen.findByRole('combobox', { name: 'Revision' })).toBeInTheDocument()
    const marks = marksOf(0)
    expect(marks.removed.join(' ')).toContain('notice')
    expect(marks.added.join(' ')).toContain('order')
    expect(screen.getByText(/\d+ words added, \d+ words removed/)).toBeInTheDocument()
  })

  it('shows the first revision as having nothing before it', async () => {
    const one = matterOf(section([rev(1, ['The notice was served.'])], 1))
    // A conflict copy is a second version, so the Compare screen stands; revision mode still has nothing before 1.
    render(<ComparePanel {...props({ matter: one,
      store: store([record('d1', TITLE, one), record('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, copyMatter)]) })} />)
    expect(await screen.findByText(/This is the first revision of the section/)).toBeInTheDocument()
  })

  it('shows no Compare screen until a second version exists', async () => {
    const one = matterOf(section([rev(1, ['The notice was served.'])], 1))
    const { container } = render(<ComparePanel {...props({ matter: one, store: store([record('d1', TITLE, one)]) })} />)
    await act(async () => { await Promise.resolve() })
    expect(container.textContent).toBe('')
    expect(screen.queryByRole('heading', { name: 'Compare' })).toBeNull()
  })

  it('says a draft has no conflict copy when the store holds none', async () => {
    render(<ComparePanel {...props({ store: store([record('d1', TITLE, draftMatter)]) })} />)
    expect(await screen.findByText(/This draft has no conflict copy/)).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /A conflict copy of this draft/ })).toBeNull()
  })

  it('reads a copy beside the draft and takes one paragraph of it into the draft', async () => {
    const onTakeParagraph = vi.fn()
    render(<ComparePanel {...props({
      store: store([record('d1', TITLE, draftMatter), record('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, copyMatter)]),
      onTakeParagraph,
    })} />)
    const copyRadio = await screen.findByRole('radio', { name: /A conflict copy of this draft/ })
    fireEvent.click(copyRadio)
    // The paragraph only the copy holds is shown whole as added, and can be taken.
    expect(marksOf(1).added.join(' ')).toContain('The copy holds a further ground.')
    expect(screen.getByText(/The copy stays as it is and every earlier revision is kept/)).toBeInTheDocument()
    const take = screen.getByRole('button', { name: 'Take this paragraph into the draft' })
    fireEvent.click(take)
    expect(onTakeParagraph).toHaveBeenCalledTimes(1)
    const [sectionId, taken] = onTakeParagraph.mock.calls[0] as [string, { id: string; text: string }]
    expect(sectionId).toBe('grounds')
    expect(taken.text).toBe('The copy holds a further ground.')
    expect(await screen.findByText(/The paragraph was added to the draft as a new revision/)).toBeInTheDocument()
  })

  it('keeps the keyboard on the paragraph once its button goes, and says so in a status that was already there', async () => {
    render(<ComparePanel {...props({
      store: store([record('d1', TITLE, draftMatter), record('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, copyMatter)]),
    })} />)
    fireEvent.click(await screen.findByRole('radio', { name: /A conflict copy of this draft/ }))
    const status = screen.getByRole('status')
    const take = screen.getByRole('button', { name: 'Take this paragraph into the draft' })
    const row = take.closest('li')
    take.focus()
    fireEvent.click(take)
    expect(row).toHaveFocus()
    expect(status).toHaveTextContent('The paragraph was added to the draft as a new revision')
  })

  it('says a paragraph was taken only once the workspace has taken it, after it asked first', async () => {
    let taken: (() => void) | undefined
    const onTakeParagraph = vi.fn((_s: unknown, _p: unknown, onTaken?: () => void) => { taken = onTaken; return false })
    render(<ComparePanel {...props({
      store: store([record('d1', TITLE, draftMatter), record('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, copyMatter)]),
      onTakeParagraph,
    })} />)
    fireEvent.click(await screen.findByRole('radio', { name: /A conflict copy of this draft/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Take this paragraph into the draft' }))
    expect(onTakeParagraph).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/The paragraph was added to the draft as a new revision/)).toBeNull()
    act(() => { taken?.() })
    expect(screen.getByText(/The paragraph was added to the draft as a new revision/)).toBeInTheDocument()
  })

  it('never offers to take a paragraph the draft already holds', async () => {
    const same = matterOf(section([rev(1, ['The notice was served.'])], 1))
    const withOneSame = matterOf(section([rev(1, ['The notice was served.', 'The copy holds a further ground.'])], 1))
    render(<ComparePanel {...props({
      matter: same,
      store: store([record('d1', TITLE, same), record('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, withOneSame)]),
    })} />)
    fireEvent.click(await screen.findByRole('radio', { name: /A conflict copy of this draft/ }))
    expect(marksOf(1).added.join(' ')).toContain('The copy holds a further ground.')
    // Only the one paragraph the draft does not hold is offered.
    expect(screen.getAllByRole('button', { name: 'Take this paragraph into the draft' })).toHaveLength(1)
  })

  it('shows each of two drafts with one title only its own copy', async () => {
    const first = { ...record('d1', TITLE, draftMatter) }
    const second = { ...record('d2', TITLE, draftMatter) }
    const copy = {
      ...record('c1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, copyMatter),
      meta: { ...record('c1', TITLE, copyMatter).meta, title: `${TITLE}${CONFLICT_COPY_SUFFIX}`, conflictOf: 'd1' },
    }
    const view = render(<ComparePanel {...props({ draftId: 'd1', store: store([first, second, copy]) })} />)
    expect(await screen.findByRole('radio', { name: /A conflict copy of this draft/ })).toBeInTheDocument()
    view.unmount()
    render(<ComparePanel {...props({ draftId: 'd2', store: store([first, second, copy]) })} />)
    expect(await screen.findByText(/This draft has no conflict copy/)).toBeInTheDocument()
  })

  it('leaves a damaged copy out and keeps the draft readable', async () => {
    const damaged = { ...record('c2', `${TITLE}${CONFLICT_COPY_SUFFIX}`, draftMatter), body: { kind: 'matter', version: 99 } }
    render(<ComparePanel {...props({ store: store([record('d1', TITLE, draftMatter), damaged]) })} />)
    expect(await screen.findByText(/This draft has no conflict copy/)).toBeInTheDocument()
  })

  it('offers a section once, from the document this draft holds, though another document names it too', async () => {
    // 'facts' is a section of a petition and of every appeal: read as the whole catalogue it comes back more than
    // once, and the picker then draws two children with one key. The draft's own documents decide, not the catalogue.
    const facts = (document: 'petition' | 'first_appeal') => ({
      id: 'facts' as const, document, title: 'Facts', source: 'model' as const, requiresFacts: true, contextFrom: [],
    })
    const withFacts = { ...matterOf(undefined), sections: { facts: section([rev(1, ['The order came by hand.']),
      rev(2, ['The order came by hand, then a notice.'])], 2) } }
    const warnings: string[] = []
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { warnings.push(args.map(String).join(' ')) })
    try {
      render(<ComparePanel {...props({ matter: withFacts, store: store([record('d1', TITLE, withFacts)]),
        catalogue: [facts('petition'), facts('first_appeal')], documentIds: ['petition'] })} />)
      const picker = await screen.findByRole('combobox', { name: 'Section' })
      const offered = Array.from(picker.querySelectorAll('option'), (option) => option.textContent)
      expect(offered).toEqual(['Facts'])
      expect(warnings.filter((line) => line.includes('same key'))).toEqual([])
    } finally {
      spy.mockRestore()
    }
  })

  it('says so when the store cannot be read, and still compares the revisions', async () => {
    const failing = { ...store([]), all: async (): Promise<DraftRecord[]> => { throw new Error('store is closed') } }
    render(<ComparePanel {...props({ store: failing })} />)
    expect(await screen.findByText(/The copies of this draft could not be read/)).toBeInTheDocument()
    expect(marksOf(0).added.join(' ')).toContain('order')
    expect(screen.getByRole('combobox', { name: 'Revision' })).toBeInTheDocument()
  })
})

describe('ComparePanel after a changed paragraph was taken', () => {
  it('says the draft holds it and offers no button that would do nothing', () => {
    const before = matterOf(section([rev(1, ['The notice was served late.'])], 1))
    const theirs = matterOf(section([rev(1, ['The notice was never served.'])], 1))
    const records = [record('copy-1', `${TITLE}${CONFLICT_COPY_SUFFIX}`, theirs)]
    // The draft as it stands after the take: the old paragraph, and the copy's one beside it under a fresh id.
    const [old] = before.sections.grounds!.revisions[0]!.paragraphs
    const [taken] = theirs.sections.grounds!.revisions[0]!.paragraphs
    const after = matterOf(section([{ ...rev(2, []), paragraphs: [old!, { ...taken!, id: 'fresh-1' }] }], 2))
    render(<ComparePanel {...props({ matter: after, store: store(records) })} />)
    return screen.findByRole('radio', { name: /A conflict copy of this draft/ }).then((radio) => {
      fireEvent.click(radio)
      expect(screen.queryByRole('button', { name: 'Take this paragraph into the draft' })).toBeNull()
      expect(screen.getByText('This paragraph is already in the draft.')).toBeTruthy()
    })
  })
})

describe('ComparePanel, a last word removed or replaced', () => {
  it('never prints two words as one', () => {
    const matter = matterOf(section([rev(1, ['He paid the whole sum.']), rev(2, ['He paid the whole.'])], 2))
    const { container } = render(<ComparePanel {...props({ matter })} />)
    const shown = container.querySelector('li .sheet-text')!.cloneNode(true) as HTMLElement
    shown.querySelectorAll('[aria-hidden="true"]').forEach((sign) => sign.remove())
    expect(shown.textContent).toBe('He paid the whole sum.')
  })
})
