// The note typed for a Request more inside a stopped reading is named to the Reload of the new-version line, and to no
// other way of leaving. Invented data only.
import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReadingRecord } from '@arzi/core/reading/contract'
import { UnsavedEditsContext } from '../../app/unsavedEdits'
import type { UnsavedEntry } from '../../app/unsavedEdits'
import { ReadingResultView } from './ReadingResultView'

const ID = 'note:reading:r1'
const record = {
  id: 'r1', name: 'long-document.pdf', createdAt: '2026-01-02T03:04:05.000Z', docHidden: [],
  followUps: { used: 0, limit: 15 },
  results: [{ task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [], incomplete: true,
    stopped: { limit: 'day_drafts', untilMs: Date.UTC(2026, 0, 2, 12), partsDone: 1, of: 5 } }],
} as unknown as ReadingRecord

const held = new Map<string, UnsavedEntry>()
const Guard = ({ children }: { children: ReactNode }) => {
  const edits = useMemo(() => ({
    report: (id: string, entry: UnsavedEntry | null) => { if (entry === null) held.delete(id); else held.set(id, entry) },
    pending: () => [...held.keys()],
  }), [])
  return <UnsavedEditsContext.Provider value={edits}>{children}</UnsavedEditsContext.Provider>
}
const view = (moreRequest: 'none' | 'sending' | 'sent' | 'failed') => (
  <Guard>
    <ReadingResultView t={(key) => key} record={record} warnAt={3} busy={false} onAsk={vi.fn()} onCopy={vi.fn()}
      onDownload={vi.fn()} onRequestMore={vi.fn()} moreRequest={moreRequest} nowMs={Date.UTC(2026, 0, 2, 11)} />
  </Guard>
)

describe('the Request more note of a stopped reading', () => {
  it('is held for Reload only while it is typed or being sent', () => {
    const { rerender } = render(view('failed'))
    expect(held.has(ID)).toBe(false)
    fireEvent.change(screen.getByLabelText('reading.stopped_note_label'), { target: { value: 'An invented note' } })
    expect(held.get(ID)?.reloadOnly).toBe(true)
    expect(held.get(ID)?.save()).toBe(false)
    rerender(view('sending'))
    expect(held.has(ID)).toBe(true)
    rerender(view('sent'))
    expect(held.has(ID)).toBe(false)
  })
})
