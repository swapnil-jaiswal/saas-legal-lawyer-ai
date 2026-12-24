// A paper that words an interview topic its own way: its question is asked on the wide screen and in the full form.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Interview } from './Interview'

const WIDE = ((query: string) => ({ matches: true, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia
const before = window.matchMedia
afterEach(() => { cleanup(); window.matchMedia = before })
const show = (mode: 'interview' | 'full_form', asks?: { territorial_jurisdiction: string }) => render(
  <Interview answers={[]} mode={mode} onModeChange={vi.fn()} onAnswer={vi.fn()} stay={{ sought: false, interimRelief: '' }}
    onStayChange={vi.fn()} {...(asks === undefined ? {} : { asks })} />)

describe('the question of the paper itself', () => {
  it('is asked on a wide screen', () => {
    window.matchMedia = WIDE
    show('interview', { territorial_jurisdiction: 'Why does this invented court hear it?' })
    expect(screen.getByRole('textbox', { name: 'Why does this invented court hear it?' })).toBeInTheDocument()
  })
  it('is asked in the full form, and the other topics keep their names', () => {
    show('full_form', { territorial_jurisdiction: 'Why does this invented court hear it?' })
    expect(screen.getByRole('textbox', { name: 'Why does this invented court hear it?' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Delay' })).toBeInTheDocument()
  })
})
