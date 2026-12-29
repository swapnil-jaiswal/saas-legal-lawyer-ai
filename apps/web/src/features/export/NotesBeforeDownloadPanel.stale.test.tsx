import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { DownloadNote } from '@arzi/core/notesBeforeDownload'
import { NotesBeforeDownloadPanel } from './NotesBeforeDownloadPanel'

// Left aside, the note would be remembered by the same words and stay away the next time a fact changed.
it('offers no Leave for a section out of date, and offers it for any other note', () => {
  const note = (kind: string, key: string) => ({ kind, key, place: 'Facts', sectionId: 'facts', itemId: null,
    detail: kind === 'section_stale' ? 'a fact changed' : 'blank', fingerprint: key }) as unknown as DownloadNote
  const { rerender } = render(<NotesBeforeDownloadPanel notes={[note('section_stale', 'a')]} left={[]}
    onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />)
  expect(screen.getAllByRole('button')).toHaveLength(1)
  rerender(<NotesBeforeDownloadPanel notes={[note('blank_left', 'b')]} left={[]}
    onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />)
  expect(screen.getAllByRole('button')).toHaveLength(2)
})
