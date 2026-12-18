// The Dictate row under a box: insertion at the cursor with spacing as one change, the focus after the text, off
// draws nothing, one recording at a time, and every wired box reaches its own change handler once.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation, BoxDictationProvider, insertDictatedText } from './BoxDictation'
import { SectionCard } from '../sections/SectionCard'
import { ParagraphEditor } from '../sections/ParagraphEditor'
import { FactsAndDates } from '../matter/FactsAndDates'
import { PasteEntry } from '../matter/PasteEntry'
import { Interview } from '../matter/Interview'
import { QuestionsPanel } from '../questions/QuestionsPanel'
import { CaseDiaryPanel } from '../diary/CaseDiaryPanel'

const mockState = vi.hoisted(() => ({
  text: 'dictated words',
  inserts: 0,
  defer: false,
  pending: null as ((text: string) => void) | null,
}))

vi.mock('./DictateButton', async () => {
  const React = await import('react')
  type FakeProps = {
    status: { enabled: boolean }
    onInsert(text: string): void
    canStart?(): boolean
    onRecordingChange?(recording: boolean): void
    stopSignal?: number
    label?: string
  }
  const FakeButton = (props: FakeProps) => {
    const [recording, setRecording] = React.useState(false)
    const stopRef = React.useRef(props.stopSignal ?? 0)
    React.useEffect(() => {
      const next = props.stopSignal ?? 0
      if (next === stopRef.current) return
      stopRef.current = next
      if (recording) {
        setRecording(false)
        props.onRecordingChange?.(false)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.stopSignal, recording])
    React.useEffect(
      () => () => {
        if (recording) props.onRecordingChange?.(false)
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    )
    if (props.status.enabled !== true) return null
    const toggle = (): void => {
      if (recording) {
        setRecording(false)
        props.onRecordingChange?.(false)
        return
      }
      if (props.canStart !== undefined && !props.canStart()) return
      props.onRecordingChange?.(true)
      setRecording(true)
      if (mockState.defer) {
        mockState.pending = props.onInsert
        return
      }
      mockState.inserts += 1
      props.onInsert(mockState.text)
      props.onRecordingChange?.(false)
      setRecording(false)
    }
    return React.createElement(
      'button',
      {
        type: 'button',
        className: 'dictate__button',
        onClick: toggle,
        ...(props.label === undefined
          ? {}
          : { 'aria-label': recording ? `Stop: ${props.label}` : `Dictate: ${props.label}` }),
      },
      recording ? 'Stop' : 'Dictate',
    )
  }
  return { DictateButton: FakeButton, FAILED_PART_MARKER: '[not transcribed]' }
})

const ENABLED = { enabled: true, secondsLeftToday: 300 }

const withProvider = (ui: ReactNode, status = ENABLED, lang: 'en' | 'hi' = 'en') =>
  render(
    <UiLangProvider value={lang}>
      <BoxDictationProvider
        status={status}
        language="en"
        getIdToken={() => 'made-up-token'}
        relayBaseUrl="https://relay.example.test"
        accountKey="acct-1"
      >
        {ui}
      </BoxDictationProvider>
    </UiLangProvider>,
  )

const dictateRow = (box: HTMLElement): HTMLElement => {
  const row = box.nextElementSibling
  if (row === null || !row.classList.contains('box-dictation')) throw new Error('no Dictate row after the box')
  return row as HTMLElement
}

const clickDictate = (box: HTMLElement): void => {
  fireEvent.click(within(dictateRow(box)).getByRole('button', { name: 'Dictate' }))
}

/** The Dictate row that joins the box's own action row ("bar"), found by the box's label. */
const barRow = (box: HTMLElement, label: string): HTMLElement => {
  const button = screen.getByRole('button', { name: `Dictate: ${label}` })
  const row = button.closest('.box-dictation')
  if (row === null || !row.classList.contains('box-dictation--bar')) {
    throw new Error(`no Dictate bar named "Dictate: ${label}"`)
  }
  if (box.nextElementSibling === row) throw new Error(`Dictate for "${label}" sits under its box instead of in its bar`)
  return row as HTMLElement
}

const clickDictateBar = (box: HTMLElement, label: string): void => {
  fireEvent.click(within(barRow(box, label)).getByRole('button', { name: `Dictate: ${label}` }))
}

/** The Dictate row under the box, found by the box's label, and checked not to be a bar row. */
const underRow = (box: HTMLElement, label: string): HTMLElement => {
  const row = dictateRow(box)
  if (row.classList.contains('box-dictation--bar')) throw new Error(`Dictate for "${label}" is a bar, not under the box`)
  within(row).getByRole('button', { name: `Dictate: ${label}` })
  return row
}

const clickDictateUnder = (box: HTMLElement, label: string): void => {
  fireEvent.click(within(underRow(box, label)).getByRole('button', { name: `Dictate: ${label}` }))
}

const placeCaret = (box: HTMLTextAreaElement, start: number, end = start): void => {
  box.focus()
  box.setSelectionRange(start, end)
}

beforeEach(() => {
  mockState.text = 'dictated words'
  mockState.inserts = 0
  mockState.defer = false
  mockState.pending = null
})

afterEach(() => {
  vi.restoreAllMocks()
})

const Box = ({ initial = 'Hello' }: { initial?: string }) => {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="box" />
    </>
  )
}

describe('insertDictatedText', () => {
  it('adds one space where words would touch on both sides', () => {
    expect(insertDictatedText('HelloWorld', 5, 5, 'big')).toEqual({ value: 'Hello big World', caret: 10 })
  })

  it('replaces a selection and leaves punctuation alone', () => {
    expect(insertDictatedText('Hello world', 0, 5, 'Greetings')).toEqual({ value: 'Greetings world', caret: 9 })
    expect(insertDictatedText('Hello ', 6, 6, ', world')).toEqual({ value: 'Hello , world', caret: 13 })
    expect(insertDictatedText('Done.', 5, 5, 'next')).toEqual({ value: 'Done. next', caret: 10 })
  })

  it('steps over a whole emoji without looping', () => {
    expect(insertDictatedText('a😀', 3, 3, 'b')).toEqual({ value: 'a😀 b', caret: 5 })
  })
})

describe('BoxDictation', () => {
  it('draws nothing without a provider and leaves the DOM exactly as it was when off', () => {
    const ref = { current: null } as { current: HTMLTextAreaElement | null }
    const bare = render(<BoxDictation boxRef={ref} value="" onChange={vi.fn()} boxKey="bare" />)
    expect(bare.container.firstChild).toBeNull()
    bare.unmount()

    const before = render(<textarea defaultValue="same" />)
    const beforeHtml = before.container.innerHTML
    before.unmount()

    const Wired = () => {
      const boxRef = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <textarea ref={boxRef} defaultValue="same" />
          <BoxDictation boxRef={boxRef} value="same" onChange={vi.fn()} boxKey="off" />
        </>
      )
    }
    const off = withProvider(<Wired />, { enabled: false, secondsLeftToday: 0 })
    expect(off.container.innerHTML).toBe(beforeHtml)
    expect(off.container.querySelector('.box-dictation')).toBeNull()
    expect(off.container.querySelectorAll('button')).toHaveLength(0)
  })

  it('inserts at the cursor as one change, focuses the box and puts the cursor after the new text', () => {
    const calls: string[] = []
    const Harness = () => {
      const [value, setValue] = useState('Hello')
      const ref = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <textarea
            ref={ref}
            value={value}
            onChange={(event) => {
              calls.push(event.target.value)
              setValue(event.target.value)
            }}
          />
          <BoxDictation
            boxRef={ref}
            value={value}
            boxKey="insert"
            onChange={(next) => {
              calls.push(next)
              setValue(next)
            }}
          />
        </>
      )
    }
    withProvider(<Harness />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    placeCaret(box, 5)
    clickDictate(box)
    expect(calls).toEqual(['Hello dictated words'])
    expect(box.value).toBe('Hello dictated words')
    expect(document.activeElement).toBe(box)
    expect([box.selectionStart, box.selectionEnd]).toEqual([20, 20])
  })

  it('follows typing in the box while the dictated text waits', () => {
    mockState.defer = true
    mockState.text = 'there'
    withProvider(<Box />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    placeCaret(box, 5)
    clickDictate(box)
    fireEvent.change(box, { target: { value: 'HeXllo' } })
    act(() => {
      mockState.pending?.('there')
    })
    expect(box.value).toBe('HeXllo there')
  })

  it('does nothing when the box is disabled', () => {
    const onChange = vi.fn()
    const ch = { current: null } as { current: HTMLTextAreaElement | null }
    const Harness = () => {
      const ref = useRef<HTMLTextAreaElement | null>(null)
      ch.current = ref.current
      return (
        <>
          <textarea ref={ref} defaultValue="Hello" />
          <BoxDictation boxRef={ref} value="Hello" onChange={onChange} boxKey="disabled" disabled />
        </>
      )
    }
    withProvider(<Harness />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    placeCaret(box, 5)
    clickDictate(box)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('stops a second box from recording and says so in plain words in both languages', () => {
    mockState.defer = true
    const first = vi.fn()
    const second = vi.fn()
    const Two = () => {
      const a = useRef<HTMLTextAreaElement | null>(null)
      const b = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <textarea ref={a} defaultValue="one" />
          <BoxDictation boxRef={a} value="one" onChange={first} boxKey="one" />
          <textarea ref={b} defaultValue="two" />
          <BoxDictation boxRef={b} value="two" onChange={second} boxKey="two" />
        </>
      )
    }
    const en = withProvider(<Two />)
    const boxes = screen.getAllByRole('textbox') as HTMLTextAreaElement[]
    // The first box takes the one recording slot through canStart, before its microphone is asked for.
    clickDictate(boxes[0]!)
    const before = mockState.inserts
    clickDictate(boxes[1]!)
    expect(mockState.inserts).toBe(before)
    expect(second).not.toHaveBeenCalled()
    expect(within(dictateRow(boxes[1]!)).getByRole('alert')).toHaveTextContent('Stop the dictation in the other box first.')
    expect(en.container.querySelectorAll('.box-dictation__notice')).toHaveLength(1)
    en.unmount()

    withProvider(<Two />, ENABLED, 'hi')
    const hiBoxes = screen.getAllByRole('textbox') as HTMLTextAreaElement[]
    clickDictate(hiBoxes[0]!)
    clickDictate(hiBoxes[1]!)
    expect(within(dictateRow(hiBoxes[1]!)).getByRole('alert')).toHaveTextContent('पहले दूसरे बॉक्स में बोलकर लिखना रोकें।')
  })
})

describe('the wired boxes', () => {
  it('SectionCard instruction box takes the text at the cursor once', () => {
    const onInstruction = vi.fn()
    withProvider(
      <SectionCard
        spec={{ id: 'grounds', document: 'petition', title: 'Grounds', source: 'model', requiresFacts: false, contextFrom: [] }}
        draft={{
          sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
          revisions: [{
            rev: 1, createdAt: '2026-02-01T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
            paragraphs: [{ id: 'g1', text: 'Some ground.', factIds: [], basis: null }],
          }],
        }}
        labels={new Map()}
        render={(text) => text}
        busy={false}
        instruction="Make it short"
        onGenerate={vi.fn()}
        onRevise={vi.fn()}
        onInstruction={onInstruction}
        onSelectRevision={vi.fn()}
        onApprove={vi.fn()}
        onSetBasis={vi.fn()}
      />,
    )
    const box = screen.getByRole('textbox', { name: 'Revision instruction' }) as HTMLTextAreaElement
    placeCaret(box, 13)
    clickDictateBar(box, 'Revision instruction')
    expect(onInstruction).toHaveBeenCalledTimes(1)
    expect(onInstruction).toHaveBeenCalledWith('Make it short dictated words')
  })

  it('ParagraphEditor box takes the text and Save sends it', () => {
    const onSave = vi.fn()
    withProvider(
      <ParagraphEditor
        paragraph={{ id: 'g1', text: 'Hello', factIds: [], basis: null }}
        label="1"
        render={(text) => text}
        disabled={false}
        onSave={onSave}
        onUndo={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const box = screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement
    placeCaret(box, 5)
    clickDictateBar(box, 'Paragraph text')
    expect(box.value).toBe('Hello dictated words')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith('g1', 'Hello dictated words')
  })

  it('FactsAndDates fact and event boxes each reach onChange once', () => {
    const onChange = vi.fn()
    withProvider(
      <FactsAndDates
        facts={[{
          id: 'f1', text: 'The fact', source: 'advocate', status: 'proposed', quote: null, createdAt: '2026-01-05T09:00:00.000Z',
        }]}
        chronology={[{
          id: 'c1', date: null, dateText: '10 April 2025', event: 'The event', factIds: [], annexureId: null, quote: null, status: 'proposed',
        }]}
        contradictions={[]}
        onChange={onChange}
      />,
    )
    const factList = within(screen.getByRole('list', { name: 'Facts' }))
    const factBox = factList.getByRole('textbox', { name: 'Fact' }) as HTMLTextAreaElement
    placeCaret(factBox, 8)
    clickDictateBar(factBox, 'Fact 1')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0]![0]).toMatchObject({ facts: [{ id: 'f1', text: 'The fact dictated words' }] })
    onChange.mockClear()

    const dateList = within(screen.getByRole('list', { name: 'List of dates' }))
    const eventBox = dateList.getByRole('textbox', { name: 'Event' }) as HTMLTextAreaElement
    placeCaret(eventBox, 9)
    clickDictateBar(eventBox, 'Event 1')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0]![0]).toMatchObject({ chronology: [{ id: 'c1', event: 'The event dictated words' }] })
    expect(document.querySelectorAll('.box-dictation')).toHaveLength(2)
    // The date fields carry no Dictate row.
    const dateInputs = Array.from(document.querySelectorAll('input'))
    for (const input of dateInputs) {
      expect(input.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
    }
  })

  it('PasteEntry bare facts reaches onChange once at the cursor and the impugned order has no Dictate', () => {
    const onChange = vi.fn()
    withProvider(
      <PasteEntry
        orderText="Order passed"
        bareFacts="Facts"
        suggestedNames={[]}
        registerHasParty
        changedSinceSnapshot={false}
        stalePreview={false}
        onChange={onChange}
        onAddName={vi.fn()}
        onSubmit={vi.fn()}
        onRefreshPreview={vi.fn()}
        busy={false}
      />,
    )
    const order = screen.getByRole('textbox', { name: 'Impugned order' }) as HTMLTextAreaElement
    expect(order.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
    expect(screen.queryByRole('button', { name: 'Dictate: Impugned order' })).toBeNull()

    const facts = screen.getByRole('textbox', { name: 'Bare facts' }) as HTMLTextAreaElement
    placeCaret(facts, 5)
    clickDictateUnder(facts, 'Bare facts')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ bareFacts: 'Facts dictated words' })
  })

  it('Interview every answer box and the relief box reach their handler once', () => {
    const onAnswer = vi.fn()
    const onStayChange = vi.fn()
    withProvider(
      <Interview
        answers={[]}
        mode="full_form"
        onModeChange={vi.fn()}
        onAnswer={onAnswer}
        stay={{ sought: false, interimRelief: 'Relief' }}
        onStayChange={onStayChange}
      />,
    )
    const boxes = Array.from(document.querySelectorAll('textarea'))
    expect(boxes).toHaveLength(8)
    for (const box of boxes) {
      onAnswer.mockClear()
      onStayChange.mockClear()
      const value = box.value
      placeCaret(box, value.length)
      const label = box.labels?.[0]?.textContent ?? ''
      if (box.id.endsWith('-relief')) {
        expect(label).toBe('Interim relief')
        clickDictateUnder(box, label)
        expect(onStayChange).toHaveBeenCalledTimes(1)
        expect(onStayChange).toHaveBeenCalledWith({ sought: false, interimRelief: 'Relief dictated words' })
        expect(onAnswer).not.toHaveBeenCalled()
      } else {
        clickDictateUnder(box, label)
        const expected = value === '' ? 'dictated words' : `${value} dictated words`
        expect(onAnswer).toHaveBeenCalledTimes(1)
        expect(onAnswer.mock.calls[0]![0]).toMatchObject({ answer: expected })
        expect(onStayChange).not.toHaveBeenCalled()
      }
    }
  })

  it('QuestionsPanel answer box takes the text and Save answer sends it', () => {
    const onAnswer = vi.fn()
    withProvider(
      <QuestionsPanel
        questions={[{
          id: 'q1', origin: 'model', sectionId: 'facts', text: 'When?', factKey: null, status: 'open',
          answer: null, createdAt: '2026-03-01T08:00:00.000Z', answeredAt: null,
        }]}
        contradictions={[]}
        limit={null}
        onAnswer={onAnswer}
        onDismiss={vi.fn()}
      />,
    )
    const box = screen.getByRole('textbox', { name: 'Answer' }) as HTMLTextAreaElement
    placeCaret(box, 0)
    clickDictateBar(box, 'Answer 1')
    expect(box.value).toBe('dictated words')
    expect(onAnswer).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save answer' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith('q1', 'dictated words')
  })

  it('CaseDiaryPanel note and to-do boxes reach onChange once and the court box has no Dictate', () => {
    const onChange = vi.fn()
    withProvider(
      <CaseDiaryPanel
        entries={[{
          id: 'e1', hearingDate: '2026-04-02', orderNote: 'Matter adjourned.', nextDate: '2026-05-20',
          courtOrJudge: 'Court room 4', toDo: 'File the counter affidavit', createdAt: '2030-01-10T10:00:00.000Z',
          updatedAt: '2030-01-10T10:00:00.000Z', removedAt: null,
        }]}
        legacy={{ nextDate: null, orderNote: '' }}
        undoableId={null}
        onAdd={vi.fn()}
        onChange={onChange}
        onRemove={vi.fn()}
        onUndo={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Case diary' }))
    const cases: [string, string, Partial<Record<string, string>>][] = [
      ['Order in short', 'Matter adjourned.', { orderNote: 'Matter adjourned. dictated words' }],
      ['What is to be done', 'File the counter affidavit', { toDo: 'File the counter affidavit dictated words' }],
    ]
    for (const [label, value, patch] of cases) {
      onChange.mockClear()
      const box = screen.getByRole('textbox', { name: label }) as HTMLTextAreaElement
      placeCaret(box, value.length)
      clickDictateUnder(box, label)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith('e1', patch)
    }
    const court = screen.getByRole('textbox', { name: 'Court or judge' }) as HTMLTextAreaElement
    expect(court.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
    expect(screen.queryByRole('button', { name: 'Dictate: Court or judge' })).toBeNull()
    expect(document.querySelectorAll('.box-dictation')).toHaveLength(2)
    const dateInputs = Array.from(document.querySelectorAll('input[type="date"]'))
    expect(dateInputs).toHaveLength(2)
    for (const input of dateInputs) {
      expect(input.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
    }
  })
})
