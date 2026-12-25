// The convert button reads Shusha keys only: Hindi already in Unicode keeps its brackets, dots and marks.
// All names, numbers and citations here are invented.
import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'

const converted = (value: string): string => {
  const hook = renderHook(() => useHindiShusha(createHindiShushaStore({ getItem: () => null, setItem: () => {} })))
  act(() => hook.result.current.setOn(true))
  const el = document.createElement('textarea')
  el.value = value
  document.body.appendChild(el)
  act(() => hook.result.current.convertField(el))
  const result = el.value
  el.remove()
  hook.unmount()
  return result
}

describe('the Shusha convert button and Hindi already in the box', () => {
  it('leaves Unicode Hindi with its punctuation as it is', () => {
    const old = 'डॉ. शर्मा ने धारा 482 (क) के अधीन; क्या ? [1] "जी" !'
    expect(converted(old)).toBe(old)
  })

  it('converts the pasted Shusha words beside it', () => {
    expect(converted('उ.प्र. राज्य (क) iktaba rama.\nnyaayaalaya')).toBe('उ.प्र. राज्य (क) किताब राम।\nन्यायालय')
  })
})
