// A failed part recovered in one draft does not hold the Close guard of another draft in the same account.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { DictationDraftGuard } from './BoxDictation'
import { BoxDictation } from './BoxDictation'
import { emitPiece, flush, harnessTree, reply, resetSpeech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const Harness = () => {
  const [shown, setShown] = useState(true)
  const [value, setValue] = useState('Hello world')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (<>
    <button type="button" onClick={() => setShown((now) => !now)}>{shown ? 'Hide box' : 'Show box'}</button>
    {shown ? (<>
      <textarea aria-label="box-Fact 1" ref={ref} value={value} onChange={(e) => setValue(e.target.value)} />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact-1" label="Fact 1" />
    </>) : null}
  </>)
}

let view: ReturnType<typeof render> | null = null
const tree = (guardRef: RefObject<DictationDraftGuard | null>, draftKey: string) =>
  harnessTree({ guardRef, accountKey: 'acct-1', draftKey, children: <Harness /> })

beforeEach(() => {
  resetSpeech()
  view = null
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})
afterEach(() => { view?.unmount(); resetSpeech(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('the dictation guard stays with its own draft', () => {
  it('does not let a failed part of one draft hold the next draft pending', async () => {
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    view = render(tree(guardRef as RefObject<DictationDraftGuard | null>, 'draft-1'))
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    fireEvent.focus(box)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Dictate' })); await flush() })
    await emitPiece(4000)
    await reply(0, { ok: false, error: 'offline' })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop' })); await flush() })
    expect(await screen.findByText('0:00–0:04 missing')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    await act(async () => { await flush() })
    expect(guardRef.current?.hasPending()).toBe(true)
    view.rerender(tree(guardRef as RefObject<DictationDraftGuard | null>, 'draft-2'))
    expect(guardRef.current?.hasPending()).toBe(false)
  })
})
