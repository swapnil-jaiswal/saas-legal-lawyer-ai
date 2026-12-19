// The target registration stays stable while the box is typed in (OP M5 / DS M1): value and onChange are read
// through a ref by the provider, so a keystroke never re-registers the box or deletes and re-adds its listeners.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { DictationTargetContext, useDictationTarget } from './dictationBar'
import type { DictationTargetRegistration, DictationTargetRegistry } from './dictationBar'

const TypingBox = () => {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useDictationTarget({ boxKey: 'p1', label: 'Paragraph 1', ref, value, onChange: setValue })
  return <textarea aria-label="box-p1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
}

describe('useDictationTarget registration (OP M5, DS M1)', () => {
  it('registers once and reads the latest value and onChange through the ref while typing', () => {
    const registered: DictationTargetRegistration[] = []
    const register = vi.fn((registration: DictationTargetRegistration) => {
      registered.push(registration)
      return () => undefined
    })
    const registry: DictationTargetRegistry = { register, targetKey: null }
    render(
      <DictationTargetContext.Provider value={registry}>
        <TypingBox />
      </DictationTargetContext.Provider>,
    )
    expect(register).toHaveBeenCalledTimes(1)
    const box = screen.getByLabelText('box-p1') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'first' } })
    fireEvent.change(box, { target: { value: 'first second' } })
    expect(box.value).toBe('first second')
    // The effect that registers depends only on the stable fields: typing never re-registers the box.
    expect(register).toHaveBeenCalledTimes(1)
    const live = registered[0]
    expect(live?.value).toBe('first second')
    act(() => {
      live?.onChange('through the registration')
    })
    expect(box.value).toBe('through the registration')
  })
})
