// One quiet line "Typing in Hindi" over the Hindi typing switches: open at first only for a Hindi draft,
// and the open or closed choice remembered per account.
import { beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { HindiTypingGroup } from './HindiTypingGroup'

const t = (key: string): string => `[${key}]`

beforeEach(() => {
  localStorage.clear()
})

describe('the Typing in Hindi quiet line', () => {
  it('is one closed line for an English draft and hides the switches inside', () => {
    render(
      <HindiTypingGroup t={t} draftLanguage="en" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    const button = screen.getByRole('button', { name: '[hindi.typing.title]' })
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByText('switch one')).not.toBeVisible()
  })

  it('is open at first when the draft language is Hindi', () => {
    render(
      <HindiTypingGroup t={t} draftLanguage="hi" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    const button = screen.getByRole('button', { name: '[hindi.typing.title]' })
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('switch one')).toBeVisible()
  })

  it('remembers the choice per account, apart from another account', () => {
    const view = render(
      <HindiTypingGroup t={t} draftLanguage="hi" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    fireEvent.click(screen.getByRole('button', { name: '[hindi.typing.title]' }))
    expect(screen.getByText('switch one')).not.toBeVisible()
    view.unmount()

    const again = render(
      <HindiTypingGroup t={t} draftLanguage="hi" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    expect(screen.getByRole('button', { name: '[hindi.typing.title]' }).getAttribute('aria-expanded')).toBe('false')
    again.unmount()

    // Another account on the same browser keeps its own first-time choice.
    render(
      <HindiTypingGroup t={t} draftLanguage="hi" accountKey="sub-B">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    expect(screen.getByRole('button', { name: '[hindi.typing.title]' }).getAttribute('aria-expanded')).toBe('true')
    cleanup()
  })

  it('reads the open choice of the account it now shows, and writes under that account', () => {
    const view = render(
      <HindiTypingGroup t={t} draftLanguage="hi" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    fireEvent.click(screen.getByRole('button', { name: '[hindi.typing.title]' }))
    expect(localStorage.getItem('arzi.hindiTypingOpen.sub-A')).toBe('closed')
    view.rerender(
      <HindiTypingGroup t={t} draftLanguage="hi" accountKey="sub-B">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    expect(screen.getByRole('button', { name: '[hindi.typing.title]' }).getAttribute('aria-expanded')).toBe('true')
    expect(localStorage.getItem('arzi.hindiTypingOpen.sub-B')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '[hindi.typing.title]' }))
    expect(localStorage.getItem('arzi.hindiTypingOpen.sub-B')).toBe('closed')
    expect(localStorage.getItem('arzi.hindiTypingOpen.sub-A')).toBe('closed')
  })

  it('opens when the draft language becomes Hindi while the line is already mounted, with no saved choice', () => {
    const view = render(
      <HindiTypingGroup t={t} draftLanguage="en" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    expect(screen.getByRole('button', { name: '[hindi.typing.title]' }).getAttribute('aria-expanded')).toBe('false')
    view.rerender(
      <HindiTypingGroup t={t} draftLanguage="hi" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    expect(screen.getByRole('button', { name: '[hindi.typing.title]' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('switch one')).toBeVisible()
  })

  it('keeps a choice the advocate made even when the draft language changes to Hindi', () => {
    const view = render(
      <HindiTypingGroup t={t} draftLanguage="hi" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    fireEvent.click(screen.getByRole('button', { name: '[hindi.typing.title]' }))
    view.rerender(
      <HindiTypingGroup t={t} draftLanguage="en" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    expect(screen.getByRole('button', { name: '[hindi.typing.title]' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('opens an English draft when the advocate sends it open, and keeps that for the account', () => {
    const view = render(
      <HindiTypingGroup t={t} draftLanguage="en" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    fireEvent.click(screen.getByRole('button', { name: '[hindi.typing.title]' }))
    expect(screen.getByText('switch one')).toBeVisible()
    view.unmount()

    render(
      <HindiTypingGroup t={t} draftLanguage="en" accountKey="sub-A">
        <p>switch one</p>
      </HindiTypingGroup>,
    )
    expect(screen.getByRole('button', { name: '[hindi.typing.title]' }).getAttribute('aria-expanded')).toBe('true')
  })
})
