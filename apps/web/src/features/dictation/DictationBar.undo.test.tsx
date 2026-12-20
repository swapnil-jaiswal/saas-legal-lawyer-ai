// The foot Undo beside the mic on a phone: it names the box it undoes (so the header's "Undo insert" and this one
// never share a name), and it is not drawn once the undo record's box has left the page. The microphone and relay
// are fakes from barTestKit; invented words only.
import { act, render, screen } from '@testing-library/react'
import { memo, useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BoxDictation } from './BoxDictation'
import { barNow, clickNamed, dictateViaBar, harnessTree, resetSpeech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const stubScreen = (narrow: boolean, touch: boolean): void => {
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes('max-width: 1023') ? narrow : query.includes('pointer: coarse') ? touch : false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia
}

// Memoised so a parent rerender does not reconcile the textarea we detach by hand below.
const Box = memo(() => {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea aria-label="box-Facts" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="facts" label="Facts" />
    </>
  )
})

describe('the foot Undo beside the mic', () => {
  let before: typeof window.matchMedia
  beforeEach(() => {
    before = window.matchMedia
    stubScreen(true, true)
    resetSpeech()
    window.localStorage.clear()
    window.localStorage.setItem('arzi.dictation.notice', 'seen')
  })
  afterEach(() => {
    window.matchMedia = before
    delete document.body.dataset.draftFront
    delete document.body.dataset.dictationMic
  })

  it('names the box it undoes and leaves the phone with one "Undo insert"', async () => {
    const view = render(harnessTree({ children: <Box /> }))
    await dictateViaBar('box-Facts', 'dictated words')
    await clickNamed('Insert into Facts')
    const foot = document.querySelector('.dictation-mic__undo')
    expect(foot).not.toBeNull()
    expect(foot).toHaveAccessibleName('Undo insert into Facts')
    // The header keeps the short name; it is the only control with it on the phone.
    expect(screen.getAllByRole('button', { name: 'Undo insert' })).toHaveLength(1)
    view.unmount()
  })

  it('is not drawn when the undo record box has left the page', async () => {
    const view = render(harnessTree({ children: <Box /> }))
    await dictateViaBar('box-Facts', 'dictated words')
    await clickNamed('Insert into Facts')
    expect(document.querySelector('.dictation-mic__undo')).not.toBeNull()
    expect(barNow().undoBoxConnected).toBe(true)

    // The box's element leaves the page without unregistering (detached).
    const box = screen.getByLabelText('box-Facts')
    const parent = box.parentNode!
    box.remove()
    act(() => {
      view.rerender(harnessTree({ children: <Box /> }))
    })
    expect(barNow().undoBoxConnected).toBe(false)
    expect(document.querySelector('.dictation-mic__undo')).toBeNull()
    // Put the node back so React can unmount cleanly.
    parent.appendChild(box)
    view.unmount()
  })
})
