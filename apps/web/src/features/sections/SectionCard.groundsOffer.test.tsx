// Before the Grounds are drafted the card offers judgments once: go to Authorities or draft without them.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { UiLangProvider } from '../../i18n/language'
import type { AuthorityEntry } from '@arzi/core/citations'
import type { DocumentId, SectionDraft, SectionSpec } from '@arzi/core/matter'
import { SectionsScreen } from './SectionsScreen'
import { askSectionRevise, resetPetitionJudgments } from '../authorities/petitionJudgmentsStore'

const AT = '2026-12-30T10:00:00.000Z'
const spec = (id: SectionSpec['id'], title: string, document: DocumentId = 'petition'): SectionSpec =>
  ({ id, document, title, source: 'model', requiresFacts: false, contextFrom: [] })
const marked: AuthorityEntry = {
  authority: { id: 'a1', ikDocId: '91', title: 'Invented report a1', citation: '(2031) 4 ZQX 1',
    court: 'Invented Court', date: '2001-01-01', fetchedAt: AT },
  source: 'search', addedAt: AT, identity: 'found',
  passages: [{ id: 'p1', start: 0, end: 8, sha256: 'ab'.repeat(32) }],
}

function setup(over: { sections?: Record<string, SectionDraft>; authorities?: readonly AuthorityEntry[];
  lang?: 'en' | 'hi'; document?: DocumentId; catalogue?: SectionSpec[] } = {}) {
  const props = {
    catalogue: over.catalogue ?? [spec('grounds', 'Grounds'), spec('facts', 'Facts')],
    document: over.document ?? 'petition' as const,
    documents: [{ id: over.document ?? 'petition', label: over.document === 'first_appeal' ? 'First appeal' : 'Petition' }],
    onDocument: vi.fn(), sections: over.sections ?? {}, labels: new Map<string, string>(),
    render: (text: string) => text, baseParagraphs: () => [], busy: null, error: null,
    onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
    onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(),
    authorities: over.authorities ?? [],
  }
  render(<UiLangProvider value={over.lang ?? 'en'}><SectionsScreen {...props} /></UiLangProvider>)
  return props
}

afterEach(() => { cleanup(); resetPetitionJudgments(); vi.restoreAllMocks() })

describe('Grounds card: judgments offered once before drafting', () => {
  it('offers judgments before Grounds are drafted and drafts without them on one press', () => {
    const p = setup()
    const card = within(screen.getByRole('region', { name: 'Grounds' }))
    expect(card.getByText('Next: add the judgments you rely on, then draft the Grounds.')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Go to Authorities' })).toBeInTheDocument()
    fireEvent.click(card.getByRole('button', { name: 'Draft without judgments' }))
    expect(p.onGenerate).toHaveBeenCalledWith('grounds')
    expect(card.queryByText('Next: add the judgments you rely on, then draft the Grounds.')).not.toBeInTheDocument()
  })

  it('does not offer again in a second card for the same draft, and asks to mark when a judgment is listed', () => {
    const p = setup()
    const card = within(screen.getByRole('region', { name: 'Grounds' }))
    fireEvent.click(card.getByRole('button', { name: 'Draft without judgments' }))
    expect(p.onGenerate).toHaveBeenCalledTimes(1)
    cleanup()
    setup()
    expect(screen.queryByText(/the judgments you rely on/)).not.toBeInTheDocument()
  })

  it('offers judgments while the Grounds hold only blank words', () => {
    const blank: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'g1', text: '   ', factIds: [], basis: 'legal_advice' }] }] }
    setup({ sections: { grounds: blank } })
    const card = within(screen.getByRole('region', { name: 'Grounds' }))
    expect(card.getByText('Next: add the judgments you rely on, then draft the Grounds.')).toBeInTheDocument()
  })

  it('asks to mark a passage when judgments are listed but none has one, and hides once one is marked', () => {
    setup({ authorities: [marked] })
    expect(screen.queryByText(/Next: add|Next: mark/)).not.toBeInTheDocument()
    cleanup()
    setup({ authorities: [{ ...marked, passages: [] }] })
    expect(screen.getByText('Next: mark the passage you rely on in 1 judgment, then draft the Grounds.')).toBeInTheDocument()
  })

  it('says the offer in Hindi', () => {
    setup({ lang: 'hi' })
    const card = within(screen.getByRole('region', { name: 'आधार' }))
    expect(card.getByText('आगे: जिन निर्णयों पर आप भरोसा करते हैं उन्हें जोड़ें, फिर आधार तैयार करें।')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'निर्णयों के बिना तैयार करें' })).toBeInTheDocument()
  })

  it('runs a passage revise handed to the card through its own revise path', () => {
    const p = setup()
    act(() => { askSectionRevise('grounds', 'Use the marked passage from Quillfeather v. Tandakar.') })
    expect(p.onRevise).toHaveBeenCalledWith('grounds', 'Use the marked passage from Quillfeather v. Tandakar.')
  })

  it('offers the same in the appeal Grounds section', () => {
    setup({ catalogue: [spec('grounds_of_appeal', 'Grounds of appeal', 'first_appeal'),
      spec('facts', 'Facts', 'first_appeal')], document: 'first_appeal' })
    const card = within(screen.getByRole('region', { name: 'Grounds of appeal' }))
    expect(card.getByText('Next: add the judgments you rely on, then draft the Grounds.')).toBeInTheDocument()
    fireEvent.click(card.getByRole('button', { name: 'Draft without judgments' }))
    expect(card.queryByText('Next: add the judgments you rely on, then draft the Grounds.')).not.toBeInTheDocument()
  })
})
