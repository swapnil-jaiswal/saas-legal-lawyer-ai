// When a box is disabled, its live preview Insert is disabled with a reason, and re-enabling the box puts the
// button back exactly as React owns it: a disabled state React rendered for its own reason is never restored later.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation, BoxDictationProvider } from './BoxDictation'

const host = vi.hoisted(() => ({
  setText: (_text: string) => undefined as void,
  setBusy: (_busy: boolean) => undefined as void,
}))

vi.mock('./DictateButton', async () => {
  const React = await import('react')
  type Props = {
    status: { enabled: boolean }
    label?: string
    onInsert(text: string): void
  }
  const Fake = (props: Props) => {
    const [text, setText] = React.useState('')
    const [busy, setBusy] = React.useState(false)
    host.setText = setText
    host.setBusy = setBusy
    if (!props.status.enabled) return null
    return React.createElement(
      'div',
      { className: 'dictate' },
      React.createElement('button', { type: 'button', className: 'dictate__button' }, `Dictate: ${props.label ?? ''}`),
      text === ''
        ? null
        : React.createElement(
            'div',
            { className: 'dictate-preview' },
            React.createElement('textarea', {
              'aria-label': 'Text to check',
              value: text,
              onChange: (event: { currentTarget: { value: string } }) => setText(event.currentTarget.value),
            }),
            React.createElement(
              'div',
              { className: 'dictate-preview__actions' },
              React.createElement(
                'button',
                {
                  type: 'button',
                  disabled: busy,
                  onClick: () => {
                    const sent = text
                    setText('')
                    props.onInsert(sent)
                  },
                },
                'Insert',
              ),
              React.createElement('button', { type: 'button', onClick: () => setText('') }, 'Discard'),
            ),
          ),
    )
  }
  return { DictateButton: Fake, FAILED_PART_MARKER: '[not transcribed]' }
})

const Box = ({ disabled }: { disabled: boolean }) => {
  const [value, setValue] = useState('Hello world')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea aria-label="box-One" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="one" label="One" disabled={disabled} />
    </>
  )
}

const Harness = () => {
  const [disabled, setDisabled] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setDisabled((now) => !now)}>
        {disabled ? 'Enable box' : 'Disable box'}
      </button>
      <Box disabled={disabled} />
    </>
  )
}

beforeEach(() => {
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('live preview Insert on a disabled box', () => {
  it('does not restore a disabled state React set for its own reason when the box is enabled again', async () => {
    render(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={{ enabled: true, secondsLeftToday: 600 }}
          language="en"
          getIdToken={() => 'made-up-token'}
          relayBaseUrl="https://relay.example.test"
          accountKey="acct-1"
          draftKey="draft-1"
        >
          <Harness />
        </BoxDictationProvider>
      </UiLangProvider>,
    )

    // The preview renders with Insert disabled by React while a part is still finishing.
    await act(async () => {
      host.setText('kept words')
      host.setBusy(true)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Disable box' }))
    expect(screen.getByRole('status')).toHaveTextContent('This box is unavailable right now')

    // React enables Insert when finishing ends; our effect keeps it disabled with the reason shown.
    await act(async () => {
      host.setBusy(false)
      await Promise.resolve()
    })
    const row = screen.getByLabelText('box-One').nextElementSibling as HTMLElement
    const insert = within(row).getByRole('button', { name: 'Insert' }) as HTMLButtonElement
    await waitFor(() => expect(insert.disabled).toBe(true))

    // The box is enabled again: Insert must not stay disabled from the state React once set.
    fireEvent.click(screen.getByRole('button', { name: 'Enable box' }))
    await waitFor(() => expect(insert.disabled).toBe(false))
  })
})
