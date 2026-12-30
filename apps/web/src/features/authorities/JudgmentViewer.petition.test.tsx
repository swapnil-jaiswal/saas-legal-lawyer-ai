// A passage marked after the Grounds were drafted: the viewer says it is not in the petition yet and offers to
// revise the Grounds with it.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Authority } from '@arzi/core/citations'
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter'
import { emptyMatter } from '@arzi/core/matterOps'
import { JudgmentViewer } from './JudgmentViewer'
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
    expect(handler).toHaveBeenCalledWith('Quillfeather v. Tandakar')
  })

  it('shows nothing about the petition while the Grounds do not exist yet or already cite the passage', () => {
    publishPetitionJudgments('m2', matter(null))
    const { rerender } = render(<JudgmentViewer {...props} />)
    expect(screen.queryByText('Marked, but not yet in your petition.')).not.toBeInTheDocument()
    act(() => { publishPetitionJudgments('m2', matter('Invented ground citing {{cite:au1#ps1}} here.')) })
    rerender(<JudgmentViewer {...props} />)
    expect(screen.queryByText('Marked, but not yet in your petition.')).not.toBeInTheDocument()
  })
})
