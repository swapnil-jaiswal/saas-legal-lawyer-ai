// Through the real Dictate bar with Shusha on: a word typed and still waiting is converted before dictated text
// written after it, and typed keys that follow never turn the dictated words into Shusha.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMemo, useRef, useState } from 'react'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'
import { BoxDictation } from './BoxDictation'
import { harnessTree, resetSpeech, speech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const Box = () => {
  const store = useMemo(() => createHindiShushaStore({ getItem: () => 'on', setItem: () => undefined }), [])
  const hindi = useHindiShusha(store)
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <span data-testid="shusha">{hindi.on ? 'on' : 'off'}</span>
      <textarea
        aria-label="Box"
        ref={ref}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="shusha-box" label="Box" />
    </>
  )
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

const typeReal = (el: HTMLTextAreaElement, key: string): void => {
  const start = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? start
  fireEvent.keyDown(el, { key })
  el.value = el.value.slice(0, start) + key + el.value.slice(end)
  const at = start + key.length
  el.setSelectionRange(at, at)
  fireEvent.input(el, { inputType: 'insertText', data: key })
}

const typeRealText = (el: HTMLTextAreaElement, text: string): void => {
  for (const key of text) {
    act(() => {
      typeReal(el, key)
    })
  }
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

describe('the Shusha typing and the real Dictate bar', () => {
  it('converts the waiting typed word before dictated text written after it', async () => {
    speech.autoText = 'namaste duniya'
    render(harnessTree({ children: <Box /> }))
    expect(screen.getByTestId('shusha')).toHaveTextContent('on')
    const box = screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement
    fireEvent.focus(box)
    fireEvent.focusIn(box)
    typeRealText(box, 'kml')
    expect(box.value).toBe('kml')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await act(async () => {
      speech.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      await flush()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert into Box' }))
      await flush()
    })
    expect(box.value).toBe('कम्ल् namaste duniya')

    typeRealText(box, ' ')
    expect(box.value).toBe('कम्ल् namaste duniya ')
  })
})
