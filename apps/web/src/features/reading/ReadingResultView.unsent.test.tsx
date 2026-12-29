// A typed, unsent follow-up question belongs to its own reading: two documents each keep their own entry, Discard
// clears only the one asked about, and only the Reload of the new-version line asks. Invented data only.
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import { readingResultWords } from '../../../../../packages/core/src/i18n-areas/reading_result'
import type { ReadingResultViewProps } from '../../contractReading'
import { UnsavedEditsContext, useUnsavedGuard } from '../../app/unsavedEdits'
import type { UnsavedGuardHandle } from '../../app/unsavedEdits'
import { askFlow } from './askFlow'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>): string => {
  let text = (readingResultWords as Record<string, { en: string }>)[key]?.en ?? key
  for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
  return text
}
const summary: ReadingResult = { task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [] }
const record = (id: string): ReadingRecord => ({
  id, name: 'plaint.pdf', createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 },
  results: [summary],
})
const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({
  t, record: record('doc-one'), warnAt: 3, busy: false, onAsk: vi.fn(() => true), onCopy: vi.fn(),
  onDownload: vi.fn(), ...o,
})
const GROUP = { name: 'You have an unfinished edit.' }
const hold: { pending: () => readonly string[]; guard: () => void } = {
  pending: () => [], guard: () => undefined,
}

function Harness({ records, action }: { records: ReadingRecord[]; action: () => void }) {
  const ref = useRef<UnsavedGuardHandle | null>(null)
  const { edits, choice } = useUnsavedGuard(ref)
  hold.pending = () => ref.current?.pending('reload') ?? []
  hold.guard = () => { ref.current?.guard(action, undefined, 'reload') }
  return (
    <UnsavedEditsContext.Provider value={edits}>
      {records.map((r) => (
        <div key={r.id} data-testid={r.id}>
          <ReadingResultView {...props({ record: r })} />
        </div>
      ))}
      <button type="button" onClick={() => hold.guard()}>Reload guard</button>
      {choice}
    </UnsavedEditsContext.Provider>
  )
}

afterEach(() => { cleanup(); act(() => askFlow.clear()) })

describe('a typed question in a document reading', () => {
  it('is reported under its own document id, and Discard clears only the one asked about', async () => {
    const action = vi.fn()
    render(<Harness records={[record('doc-one'), record('doc-two')]} action={action} />)
    const boxes = screen.getAllByLabelText(t('reading_result.question'))
    await userEvent.type(boxes[0]!, 'What was said about rent?')
    await userEvent.type(boxes[1]!, 'What was said about deposit?')
    expect(hold.pending()).toHaveLength(2)
    expect(hold.pending()[0]).toContain('doc-one')
    expect(hold.pending()[1]).toContain('doc-two')
    fireEvent.click(screen.getByRole('button', { name: 'Reload guard' }))
    expect(screen.getByRole('group', GROUP)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    // The first box is cleared, the action has not run and the second document's question is still asked about.
    expect(boxes[0]).toHaveValue('')
    expect(boxes[1]).toHaveValue('What was said about deposit?')
    expect(action).not.toHaveBeenCalled()
    expect(screen.getByRole('group', GROUP)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(boxes[1]).toHaveValue('')
    expect(action).toHaveBeenCalledTimes(1)
    expect(hold.pending()).toEqual([])
  })
})
