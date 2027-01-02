// A passage marked after the Grounds were drafted: the viewer says it is not in the petition yet and offers to
// revise the Grounds with it.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Authority } from '@arzi/core/citations'
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter'
import { emptyMatter } from '@arzi/core/matterOps'
import { UiLangProvider } from '../../i18n/language'
import { JudgmentViewer } from './JudgmentViewer'
import { DraftViewSwitch } from '../sections/PaperSheet'
import { publishPetitionJudgments, resetPetitionJudgments, setReviseGroundsHandler } from './petitionJudgmentsStore'

const AT = '2026-12-30T10:00:00.000Z'
const authority: Authority = { id: 'au1', ikDocId: '77', title: 'Quillfeather v. Tandakar', citation: 'Test citation',
  court: 'Test court', date: null, fetchedAt: AT }
const text = 'The petitioner challenged the transfer order. The court held that the order was arbitrary.'
const passage = { id: 'ps1', start: 0, end: 8, sha256: 'ab'.repeat(32) }

const grounds = (words: string): SectionDraft => ({ sectionId: 'grounds', status: 'drafted', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: words, factIds: [], basis: 'legal_advice' }] }] })

const matter = (words: string | null): MatterBodyV1 => ({
  ...emptyMatter(),
  authorities: [{ authority, source: 'search', addedAt: AT, identity: 'found', passages: [passage] }],
  sections: words === null ? {} : { grounds: grounds(words) },
})

const props = { authority, text, status: 'ready' as const, passages: [passage], attribution: null,
  onMark: vi.fn(), onRemovePassage: vi.fn(), onRetry: vi.fn() }

afterEach(() => { cleanup(); resetPetitionJudgments(); vi.restoreAllMocks() })

describe('JudgmentViewer: a marked passage outside the petition', () => {
  it('says it is not yet in the petition and offers to revise the Grounds with it', () => {
    publishPetitionJudgments('m1', matter('Invented ground that does not cite it.'))
    const handler = vi.fn()
    setReviseGroundsHandler(handler)
    render(<JudgmentViewer {...props} />)
    expect(screen.getByText('Marked, but not yet in your petition.')).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Revise Grounds using this passage' })
    fireEvent.click(button)
    expect(handler).toHaveBeenCalledWith('Quillfeather v. Tandakar', { id: 'ps1', excerpt: 'The peti' })
  })

  it('shows nothing about the petition while the Grounds do not exist yet or already cite the passage', () => {
    publishPetitionJudgments('m2', matter(null))
    const { rerender } = render(<JudgmentViewer {...props} />)
    expect(screen.queryByText('Marked, but not yet in your petition.')).not.toBeInTheDocument()
    act(() => { publishPetitionJudgments('m2', matter('Invented ground citing {{cite:au1#ps1}} here.')) })
    rerender(<JudgmentViewer {...props} />)
    expect(screen.queryByText('Marked, but not yet in your petition.')).not.toBeInTheDocument()
  })

  it('marks only the passage that is outside the petition, row by row', () => {
    const second = { id: 'ps2', start: 9, end: 17, sha256: 'cd'.repeat(32) }
    const twoMarked: MatterBodyV1 = {
      ...emptyMatter(),
      authorities: [{ authority, source: 'search', addedAt: AT, identity: 'found', passages: [passage, second] }],
      sections: { grounds: grounds('Invented ground citing {{cite:au1#ps1}} only.') },
    }
    publishPetitionJudgments('m3', twoMarked)
    render(<JudgmentViewer {...props} passages={[passage, second]} />)
    const list = screen.getByRole('list', { name: 'Marked passages' })
    const rows = within(list).getAllByRole('listitem')
    expect(within(rows[0]!).queryByText('Marked, but not yet in your petition.')).not.toBeInTheDocument()
    expect(within(rows[1]!).getByText('Marked, but not yet in your petition.')).toBeInTheDocument()
    expect(within(rows[1]!).getByRole('button', { name: 'Revise Grounds using this passage' })).toBeInTheDocument()
  })

  it('names the passage whose row was pressed', () => {
    const twoText = 'First ground passage words. Second ground passage words.'
    const p1 = { id: 'ps1', start: 0, end: 27, sha256: 'ab'.repeat(32) }
    const p2 = { id: 'ps2', start: 28, end: 56, sha256: 'cd'.repeat(32) }
    const twoMatter: MatterBodyV1 = {
      ...emptyMatter(),
      authorities: [{ authority, source: 'search', addedAt: AT, identity: 'found', passages: [p1, p2] }],
      sections: { grounds: grounds('Invented ground citing {{cite:au1#ps1}} only.') },
    }
    publishPetitionJudgments('m6', twoMatter)
    const handler = vi.fn()
    setReviseGroundsHandler(handler)
    render(<JudgmentViewer {...props} text={twoText} passages={[p1, p2]} />)
    const list = screen.getByRole('list', { name: 'Marked passages' })
    const rows = within(list).getAllByRole('listitem')
    fireEvent.click(within(rows[1]!).getByRole('button', { name: 'Revise Grounds using this passage' }))
    expect(handler).toHaveBeenCalledWith('Quillfeather v. Tandakar',
      { id: 'ps2', excerpt: 'Second ground passage words.' })
  })

  it('shows the draft cards so the replace confirmation is not hidden in the reading view', () => {
    publishPetitionJudgments('m5', matter('Invented ground that does not cite it.'))
    setReviseGroundsHandler(vi.fn())
    const onView = vi.fn()
    render(<><JudgmentViewer {...props} /><DraftViewSwitch view="sheet" onView={onView} /></>)
    fireEvent.click(screen.getByRole('button', { name: 'Revise Grounds using this passage' }))
    expect(onView).toHaveBeenCalledWith('cards')
  })

  it('says the petition notice and revise button in Hindi', () => {
    publishPetitionJudgments('m4', matter('Invented ground that does not cite it.'))
    render(<UiLangProvider value="hi"><JudgmentViewer {...props} /></UiLangProvider>)
    expect(screen.getByText('चिह्नित है, पर अभी आपकी याचिका में नहीं।')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'इस अंश का उपयोग करके आधार फिर से तैयार करें' })).toBeInTheDocument()
  })
})
