// Opus H1, deepseek H1: the single Dictate bar must show the same first-use notice the per-box DictateButton showed
// before the first start on a device, from the header button and from Ctrl+Shift+Y alike. No microphone is asked for
// before Continue, Continue is remembered, Cancel starts nothing, and only one notice stands at a time.
// The microphone and relay client are fakes; invented words only.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation } from './BoxDictation'
import { harnessTree, resetSpeech, speech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

const Box = ({ boxKey = 'para-1', label = 'One' }: { boxKey?: string; label?: string }) => {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea
        aria-label={`box-${label}`}
        ref={ref}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey={boxKey} label={label} />
    </>
  )
}

const focusOne = (): HTMLTextAreaElement => {
  const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
  fireEvent.focus(box)
  return box
}

const clickInAct = async (name: string | RegExp): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await flush()
  })
}

const pressShortcut = async (): Promise<void> => {
  await act(async () => {
    fireEvent.keyDown(document, { key: 'y', ctrlKey: true, shiftKey: true })
    await flush()
  })
}

const NOTICE_TITLE = 'Before you start'
const NOTICE_KEY = 'arzi.dictation.notice'

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
})

describe('the first-use notice with the single Dictate bar', () => {
  it('shows the notice before the first start from the header, asks for no microphone, and remembers Continue', async () => {
    render(harnessTree({ children: <Box /> }))
    focusOne()

    await clickInAct('Dictate')
    // A modal card over a dimmed page, named by its heading, with three short lines; the full words of the per-box
    // notice open in place under Read more.
    const dialog = screen.getByRole('dialog', { name: NOTICE_TITLE })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(document.querySelector('.dictation-notice__backdrop')).not.toBeNull()
    expect(screen.getByText('Arzi does not keep the sound.')).toBeInTheDocument()
    const full = screen.getByText(/Names you speak are not masked in the sound\./)
    expect(full).not.toBeVisible()
    const more = screen.getByRole('button', { name: 'Read more' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    await clickInAct('Read more')
    expect(full).toBeVisible()
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument()
    // No microphone request before Continue, and the button is still Dictate.
    expect(speech.startCount).toBe(0)
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    expect(window.localStorage.getItem(NOTICE_KEY)).toBeNull()

    // Only one notice at a time: pressing the header button again keeps one.
    await clickInAct('Dictate')
    expect(screen.getAllByText(NOTICE_TITLE)).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Continue' })).toHaveLength(1)
    expect(speech.startCount).toBe(0)

    await clickInAct('Continue')
    expect(screen.queryByText(NOTICE_TITLE)).toBeNull()
    expect(speech.startCount).toBe(1)
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    expect(window.localStorage.getItem(NOTICE_KEY)).toBe('seen')

    // Continue is remembered for the device: Stop and start again with storage cleared asks nothing.
    await clickInAct('Stop')
    window.localStorage.clear()
    await clickInAct('Dictate')
    expect(screen.queryByText(NOTICE_TITLE)).toBeNull()
    expect(speech.startCount).toBe(2)
  })

  it('gates Ctrl+Shift+Y with the same notice, and Not now starts nothing and remembers nothing', async () => {
    render(harnessTree({ children: <Box /> }))
    focusOne()

    await pressShortcut()
    expect(screen.getByText(NOTICE_TITLE)).toBeInTheDocument()
    expect(speech.startCount).toBe(0)
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()

    await clickInAct('Not now')
    expect(screen.queryByText(NOTICE_TITLE)).toBeNull()
    expect(speech.startCount).toBe(0)
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    expect(window.localStorage.getItem(NOTICE_KEY)).toBeNull()

    // Nothing was remembered, so the shortcut asks again and Continue starts this time.
    await pressShortcut()
    expect(screen.getByText(NOTICE_TITLE)).toBeInTheDocument()
    expect(speech.startCount).toBe(0)
    await clickInAct('Continue')
    expect(screen.queryByText(NOTICE_TITLE)).toBeNull()
    expect(speech.startCount).toBe(1)
    expect(window.localStorage.getItem(NOTICE_KEY)).toBe('seen')
  })

  it('does not ask again on a device where the notice was seen before', async () => {
    window.localStorage.setItem(NOTICE_KEY, 'seen')
    render(harnessTree({ children: <Box /> }))
    focusOne()
    await clickInAct('Dictate')
    expect(screen.queryByText(NOTICE_TITLE)).toBeNull()
    expect(speech.startCount).toBe(1)
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
  })

  it('shows the notice words in Hindi', async () => {
    render(
      <UiLangProvider value="hi">
        {harnessTree({ uiLang: 'hi', children: <Box /> })}
      </UiLangProvider>,
    )
    focusOne()
    await clickInAct(/बोलकर लिखें/)
    expect(screen.getByText('शुरू करने से पहले')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'आगे बढ़ें' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'अभी नहीं' })).toBeInTheDocument()
    expect(screen.getByText('Arzi आवाज़ नहीं रखता।')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'और पढ़ें' })).toBeInTheDocument()
    expect(speech.startCount).toBe(0)
  })

  it('takes focus to its heading, keeps Tab inside, closes on Escape and gives focus back to the box', async () => {
    render(harnessTree({ children: <Box /> }))
    const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
    box.focus()
    fireEvent.focus(box)
    await clickInAct('Dictate')
    const dialog = screen.getByRole('dialog', { name: NOTICE_TITLE })
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: NOTICE_TITLE }))

    // Tab from the last button wraps to the first; Shift+Tab from the first wraps to the last.
    const notNow = screen.getByRole('button', { name: 'Not now' })
    notNow.focus()
    fireEvent.keyDown(notNow, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Read more' }))
    fireEvent.keyDown(document.activeElement as Element, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(notNow)

    await act(async () => {
      fireEvent.keyDown(dialog, { key: 'Escape' })
      await flush()
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(speech.startCount).toBe(0)
    expect(window.localStorage.getItem(NOTICE_KEY)).toBeNull()
    expect(document.activeElement).toBe(box)
  })
})
