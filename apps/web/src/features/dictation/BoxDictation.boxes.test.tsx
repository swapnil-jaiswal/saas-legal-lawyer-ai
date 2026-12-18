// Dictation under the real boxes: at the cursor, one change through the box's own path, kept through its save /
// autosave and undo as typed words are, with the focus back in the box. A fake DictateButton gives each row a
// recording toggle whose wording and attributes are NOT the ones the coordinator reads: it holds state of its own,
// and the preview keeps its text when the box closes. Also one recording at a time and nothing drawn when off.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ChronologyEntry, Fact, InterviewAnswer, Paragraph, Question, SectionDraft, SectionSpec } from '@arzi/core/matter'
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit'
import type { DiaryEntry, DiaryEntryPatch } from '@arzi/core/caseDiary'
import type { FactsAndDatesProps, InterviewProps, PasteEntryProps, QuestionsPanelProps } from '../../contract'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation, BoxDictationProvider } from './BoxDictation'
import { SectionCard } from '../sections/SectionCard'
import { ParagraphEditor } from '../sections/ParagraphEditor'
import { FactsAndDates } from '../matter/FactsAndDates'
import { PasteEntry } from '../matter/PasteEntry'
import { Interview } from '../matter/Interview'
import { QuestionsPanel } from '../questions/QuestionsPanel'
import { CaseDiaryPanel } from '../diary/CaseDiaryPanel'

const fake = vi.hoisted(() => ({
  text: 'dictated words',
  inserts: 0,
}))

// The fake toggle says "Stop recording", not "Stop", and carries data-recording instead of aria-pressed: the
// coordinator must keep the one-record-at-a-time rule in its own state through the contract props. Its preview
// keeps its own text; Insert calls onInsert only if the click reaches the button.
vi.mock('./DictateButton', async () => {
  const React = await import('react')
  type FakeProps = {
    status: { enabled: boolean }
    onInsert(text: string): void
    canStart?(): boolean
    onRecordingChange?(recording: boolean): void
    onPendingChange?(hasText: boolean): void
    stopSignal?: number
    label?: string
  }
  const FakeDictateButton = (props: FakeProps) => {
    const [recording, setRecording] = React.useState(false)
    const [preview, setPreview] = React.useState('')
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
    React.useEffect(() => {
      props.onPendingChange?.(preview.trim() !== '')
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [preview])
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
      setPreview(fake.text)
    }
    return React.createElement(
      'div',
      { className: 'dictate' },
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'dictate__button',
          'data-label': props.label ?? '',
          'data-recording': recording ? 'yes' : 'no',
          onClick: toggle,
        },
        recording ? 'Stop recording' : 'Dictate',
      ),
      preview === ''
        ? null
        : React.createElement(
            'div',
            { className: 'dictate-preview' },
            React.createElement('textarea', {
              'aria-label': 'Text to check',
              value: preview,
              onChange: (event: { currentTarget: { value: string } }) => setPreview(event.currentTarget.value),
            }),
            React.createElement(
              'div',
              { className: 'dictate-preview__actions' },
              React.createElement(
                'button',
                {
                  type: 'button',
                  onClick: () => {
                    fake.inserts += 1
                    const text = preview
                    setPreview('')
                    props.onInsert(text)
                  },
                },
                'Insert',
              ),
              React.createElement('button', { type: 'button', onClick: () => setPreview('') }, 'Discard'),
            ),
          ),
    )
  }
  return { DictateButton: FakeDictateButton, FAILED_PART_MARKER: '[not transcribed]' }
})

const ENABLED = { enabled: true, secondsLeftToday: 300 }
const OFF = { enabled: false, secondsLeftToday: 0 }
const getIdToken = (): string => 'made-up-token'
const RELAY = 'https://relay.example.test'
const ACCOUNT = 'acct-1'
const noop = vi.fn()
const EMPTY_NAMES: string[] = []
const EMPTY_CONTRADICTIONS: [] = []
const LABELS = new Map<string, string>()
const renderText = (text: string): string => text

const withProvider = (ui: ReactNode, status = ENABLED) =>
  render(
    <UiLangProvider value="en">
      <BoxDictationProvider
        status={status}
        language="en"
        getIdToken={getIdToken}
        relayBaseUrl={RELAY}
        accountKey={ACCOUNT}
      >
        {ui}
      </BoxDictationProvider>
    </UiLangProvider>,
  )

const rowOf = (box: HTMLTextAreaElement, label?: string): HTMLElement => {
  const row = box.nextElementSibling
  if (row === null || !row.classList.contains('box-dictation')) throw new Error('no Dictate row after the box')
  if (row.classList.contains('box-dictation--bar')) throw new Error('Dictate row under the box is marked as a bar')
  if (label !== undefined) {
    expect(row.querySelector('.dictate__button')?.getAttribute('data-label')).toBe(label)
  }
  return row as HTMLElement
}

/** The Dictate row in the box's own action row ("bar"), found by the label it carries. */
const barRowOf = (box: HTMLTextAreaElement, label: string): HTMLElement => {
  const rows = Array.from(document.querySelectorAll<HTMLElement>('.box-dictation--bar')).filter(
    (row) => row.querySelector('.dictate__button')?.getAttribute('data-label') === label,
  )
  if (rows.length !== 1) throw new Error(`expected one Dictate bar labelled "${label}", found ${rows.length}`)
  const row = rows[0]!
  if (box.nextElementSibling === row) throw new Error(`Dictate bar for "${label}" sits under its box`)
  return row
}

/** No Dictate row and no Dictate button for this box at all. */
const expectNoDictate = (box: HTMLTextAreaElement, label: string): void => {
  expect(box.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
  const buttons = Array.from(document.querySelectorAll('.dictate__button')).filter(
    (button) => button.getAttribute('data-label') === label,
  )
  expect(buttons).toHaveLength(0)
}

const placeCaret = (box: HTMLTextAreaElement, start: number, end = start): void => {
  box.focus()
  box.setSelectionRange(start, end)
  box.blur()
}

/** Presses Dictate, stops recording and presses Insert in the given row. */
const dictateIn = (
  box: HTMLTextAreaElement,
  row: HTMLElement,
  text: string,
  start = box.value.length,
  end = start,
): void => {
  fake.text = text
  placeCaret(box, start, end)
  fireEvent.click(within(row).getByRole('button', { name: 'Dictate' }))
  fireEvent.click(within(row).getByRole('button', { name: 'Stop recording' }))
  fireEvent.click(within(row).getByRole('button', { name: 'Insert' }))
}

/** Presses Dictate, stops recording and presses Insert in the row straight after the box. */
const dictateInto = (
  box: HTMLTextAreaElement,
  text: string,
  start = box.value.length,
  end = start,
  label?: string,
): void => dictateIn(box, rowOf(box, label), text, start, end)

beforeEach(() => {
  fake.text = 'dictated words'
  fake.inserts = 0
  vi.clearAllMocks()
})

const SECTION_SPEC: SectionSpec = {
  id: 'grounds', document: 'petition', title: 'Grounds', source: 'model', requiresFacts: false, contextFrom: [],
}
const SECTION_DRAFT: SectionDraft = {
  sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{
    rev: 1, createdAt: '2026-02-01T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: 'Some ground.', factIds: [], basis: null }],
  }],
}

const InstructionHarness = ({ onInstruction }: { onInstruction(next: string): void }) => {
  const [instruction, setInstruction] = useState('Make it short')
  return (
    <SectionCard
      spec={SECTION_SPEC}
      draft={SECTION_DRAFT}
      labels={LABELS}
      render={renderText}
      busy={false}
      instruction={instruction}
      onGenerate={noop}
      onRevise={noop}
      onInstruction={(next) => {
        onInstruction(next)
        setInstruction(next)
      }}
      onSelectRevision={noop}
      onApprove={noop}
      onSetBasis={noop}
    />
  )
}

it('SectionCard instruction: dictated text lands at the cursor once, stays in the saved instruction and refocuses', () => {
  const onInstruction = vi.fn()
  withProvider(<InstructionHarness onInstruction={onInstruction} />)
  const box = screen.getByRole('textbox', { name: 'Revision instruction' }) as HTMLTextAreaElement
  const row = barRowOf(box, 'Revision instruction')
  dictateIn(box, row, 'please', 13)
  const expected = 'Make it short please'
  expect(onInstruction).toHaveBeenCalledTimes(1)
  expect(onInstruction).toHaveBeenCalledWith(expected)
  expect(box.value).toBe(expected)
  expect(document.activeElement).toBe(box)
  expect(box.selectionStart).toBe(expected.length)
})

const PARAGRAPH: Paragraph = { id: 'g1', text: 'Hello', factIds: [], basis: null }
const PARAGRAPH_BEFORE: ParagraphSnapshot = { text: 'Hello', editedBy: undefined, editedAt: undefined }

const ParagraphHarness = ({
  onSave,
  onUndo,
}: {
  onSave(id: string, text: string): void
  onUndo(id: string, before: ParagraphSnapshot): void
}) => {
  const [paragraph, setParagraph] = useState<Paragraph>(PARAGRAPH)
  return (
    <ParagraphEditor
      paragraph={paragraph}
      label="1"
      render={renderText}
      disabled={false}
      onSave={(id, text) => {
        const before: ParagraphSnapshot = { text: paragraph.text, editedBy: paragraph.editedBy, editedAt: paragraph.editedAt }
        onSave(id, text)
        setParagraph({ ...paragraph, text, editedBy: 'advocate', editedAt: '2026-02-02T10:00:00.000Z' })
        return before
      }}
      onUndo={(id, before) => {
        onUndo(id, before)
        setParagraph({ ...paragraph, text: before.text, editedBy: before.editedBy, editedAt: before.editedAt })
      }}
    />
  )
}

it('ParagraphEditor: dictated text saves once, survives the save and Undo brings back the words as typed text would', () => {
  const onSave = vi.fn()
  const onUndo = vi.fn()
  withProvider(<ParagraphHarness onSave={onSave} onUndo={onUndo} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  const box = screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement
  const row = barRowOf(box, 'Paragraph text')
  dictateIn(box, row, 'there', 5)
  expect(box.value).toBe('Hello there')
  expect(document.activeElement).toBe(box)
  expect(onSave).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(onSave).toHaveBeenCalledTimes(1)
  expect(onSave).toHaveBeenCalledWith('g1', 'Hello there')
  expect(screen.getByText('Hello there')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(onUndo).toHaveBeenCalledTimes(1)
  expect(onUndo).toHaveBeenCalledWith('g1', PARAGRAPH_BEFORE)
  expect(screen.getByText('Hello')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

const INITIAL_FACTS: Fact[] = [{
  id: 'f1', text: 'The fact', source: 'advocate', status: 'proposed', quote: null,
  createdAt: '2026-01-05T09:00:00.000Z',
}]
const INITIAL_CHRONOLOGY: ChronologyEntry[] = [{
  id: 'c1', date: null, dateText: '10 April 2025', event: 'The event', factIds: [], annexureId: null,
  quote: null, status: 'proposed',
}]
type FactsPatch = Parameters<FactsAndDatesProps['onChange']>[0]

const FactsHarness = ({ onPatch }: { onPatch(patch: FactsPatch): void }) => {
  const [facts, setFacts] = useState<Fact[]>(INITIAL_FACTS)
  const [chronology, setChronology] = useState<ChronologyEntry[]>(INITIAL_CHRONOLOGY)
  return (
    <FactsAndDates
      facts={facts}
      chronology={chronology}
      contradictions={EMPTY_CONTRADICTIONS}
      onChange={(patch) => {
        onPatch(patch)
        if (patch.facts !== undefined) setFacts(patch.facts)
        if (patch.chronology !== undefined) setChronology(patch.chronology)
      }}
    />
  )
}

it('FactsAndDates: fact and event text lands at the cursor once, stays through the stored arrays and refocuses', () => {
  const onPatch = vi.fn()
  withProvider(<FactsHarness onPatch={onPatch} />)
  const factBox = within(screen.getByRole('list', { name: 'Facts' }))
    .getByRole('textbox', { name: 'Fact' }) as HTMLTextAreaElement
  dictateIn(factBox, barRowOf(factBox, 'Fact 1'), 'stands', 8)
  expect(onPatch).toHaveBeenCalledTimes(1)
  expect(onPatch.mock.calls[0]![0]).toMatchObject({ facts: [{ id: 'f1', text: 'The fact stands' }] })
  expect(factBox.value).toBe('The fact stands')
  expect(document.activeElement).toBe(factBox)

  onPatch.mockClear()
  const eventBox = within(screen.getByRole('list', { name: 'List of dates' }))
    .getByRole('textbox', { name: 'Event' }) as HTMLTextAreaElement
  dictateIn(eventBox, barRowOf(eventBox, 'Event 1'), 'happened', 9)
  expect(onPatch).toHaveBeenCalledTimes(1)
  expect(onPatch.mock.calls[0]![0]).toMatchObject({ chronology: [{ id: 'c1', event: 'The event happened' }] })
  expect(eventBox.value).toBe('The event happened')
  expect(document.activeElement).toBe(eventBox)
})

const PasteHarness = ({ onChange }: { onChange: PasteEntryProps['onChange'] }) => {
  const [orderText, setOrderText] = useState('Order passed')
  const [bareFacts, setBareFacts] = useState('Facts')
  return (
    <PasteEntry
      orderText={orderText}
      bareFacts={bareFacts}
      suggestedNames={EMPTY_NAMES}
      registerHasParty
      changedSinceSnapshot={false}
      stalePreview={false}
      onChange={(patch) => {
        onChange(patch)
        if (patch.orderText !== undefined) setOrderText(patch.orderText)
        if (patch.bareFacts !== undefined) setBareFacts(patch.bareFacts)
      }}
      onAddName={noop}
      onSubmit={noop}
      onRefreshPreview={noop}
      busy={false}
    />
  )
}

it('PasteEntry: bare facts takes dictated text at the cursor once and the impugned order has no Dictate', () => {
  const onChange = vi.fn()
  withProvider(<PasteHarness onChange={onChange} />)
  const order = screen.getByRole('textbox', { name: 'Impugned order' }) as HTMLTextAreaElement
  expectNoDictate(order, 'Impugned order')
  expect(onChange).not.toHaveBeenCalled()

  const facts = screen.getByRole('textbox', { name: 'Bare facts' }) as HTMLTextAreaElement
  dictateInto(facts, 'dictated words', 5, 5, 'Bare facts')
  expect(onChange).toHaveBeenCalledTimes(1)
  expect(onChange).toHaveBeenCalledWith({ bareFacts: 'Facts dictated words' })
  expect(facts.value).toBe('Facts dictated words')
  expect(document.activeElement).toBe(facts)
  expect(document.querySelectorAll('.box-dictation')).toHaveLength(1)
})

const InterviewHarness = ({
  onAnswer,
  onStayChange,
}: {
  onAnswer: InterviewProps['onAnswer']
  onStayChange: InterviewProps['onStayChange']
}) => {
  const [answers, setAnswers] = useState<InterviewAnswer[]>([])
  const [stay, setStay] = useState<InterviewProps['stay']>({ sought: false, interimRelief: 'Relief' })
  return (
    <Interview
      answers={answers}
      mode="full_form"
      onModeChange={noop}
      onAnswer={(answer) => {
        onAnswer(answer)
        setAnswers((list) => {
          const at = list.findIndex((item) => item.key === answer.key)
          if (at < 0) return [...list, answer]
          const next = list.slice()
          next[at] = answer
          return next
        })
      }}
      stay={stay}
      onStayChange={(next) => {
        onStayChange(next)
        setStay(next)
      }}
    />
  )
}

it('Interview: an answer box and the interim relief box take dictated text once, keep it and refocus', () => {
  const onAnswer = vi.fn()
  const onStayChange = vi.fn()
  withProvider(<InterviewHarness onAnswer={onAnswer} onStayChange={onStayChange} />)
  const boxes = screen.getAllByRole('textbox') as HTMLTextAreaElement[]
  expect(boxes).toHaveLength(8)
  const answer = boxes[0]!
  dictateInto(answer, 'dictated words', 0, 0, 'Territorial jurisdiction')
  expect(onAnswer).toHaveBeenCalledTimes(1)
  expect(onAnswer.mock.calls[0]![0]).toMatchObject({ key: 'territorial_jurisdiction', answer: 'dictated words' })
  expect(answer.value).toBe('dictated words')
  expect(document.activeElement).toBe(answer)
  expect(onStayChange).not.toHaveBeenCalled()

  const relief = boxes[7]!
  dictateInto(relief, 'dictated words', 6, 6, 'Interim relief')
  expect(onStayChange).toHaveBeenCalledTimes(1)
  expect(onStayChange).toHaveBeenCalledWith({ sought: false, interimRelief: 'Relief dictated words' })
  expect(relief.value).toBe('Relief dictated words')
  expect(document.activeElement).toBe(relief)
  expect(onAnswer).toHaveBeenCalledTimes(1)
})

const QUESTIONS: Question[] = [{
  id: 'q1', origin: 'model', sectionId: 'facts', text: 'When?', factKey: null, status: 'open',
  answer: null, createdAt: '2026-03-01T08:00:00.000Z', answeredAt: null,
}]
const QUESTIONS_PROPS: QuestionsPanelProps = {
  questions: QUESTIONS,
  contradictions: EMPTY_CONTRADICTIONS,
  limit: null,
  onAnswer: noop,
  onDismiss: noop,
}

const QuestionsHarness = ({ onAnswer }: { onAnswer(id: string, answer: string): void }) => (
  <QuestionsPanel {...QUESTIONS_PROPS} onAnswer={onAnswer} />
)

it('QuestionsPanel: dictated answer lands at the cursor, stays in the box and Save answer sends it once', () => {
  const onAnswer = vi.fn()
  withProvider(<QuestionsHarness onAnswer={onAnswer} />)
  const box = screen.getByRole('textbox', { name: 'Answer' }) as HTMLTextAreaElement
  dictateIn(box, barRowOf(box, 'Answer 1'), 'dictated words', 0)
  expect(box.value).toBe('dictated words')
  expect(document.activeElement).toBe(box)
  expect(onAnswer).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Save answer' }))
  expect(onAnswer).toHaveBeenCalledTimes(1)
  expect(onAnswer).toHaveBeenCalledWith('q1', 'dictated words')
})

const DIARY_ENTRIES: DiaryEntry[] = [{
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Matter adjourned.', nextDate: '2026-05-20',
  courtOrJudge: 'Court room 4', toDo: 'File the counter affidavit',
  createdAt: '2030-01-10T10:00:00.000Z', updatedAt: '2030-01-10T10:00:00.000Z', removedAt: null,
}]
const DIARY_LEGACY = { nextDate: null, orderNote: '' }

const DiaryHarness = ({
  onChange,
  onUndo,
}: {
  onChange(id: string, patch: DiaryEntryPatch): void
  onUndo(id: string): void
}) => {
  const [entries, setEntries] = useState<DiaryEntry[]>(DIARY_ENTRIES)
  return (
    <CaseDiaryPanel
      entries={entries}
      legacy={DIARY_LEGACY}
      undoableId="e1"
      onAdd={noop}
      onChange={(id, patch) => {
        onChange(id, patch)
        setEntries((list) => list.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)))
      }}
      onRemove={noop}
      onUndo={(id) => {
        onUndo(id)
      }}
    />
  )
}

it('CaseDiaryPanel: note and to-do take dictated text once through the store, and the court box has no Dictate', () => {
  const onChange = vi.fn()
  const onUndo = vi.fn()
  withProvider(<DiaryHarness onChange={onChange} onUndo={onUndo} />)
  fireEvent.click(screen.getByRole('button', { name: 'Case diary' }))
  const fields: [string, keyof DiaryEntryPatch][] = [
    ['Order in short', 'orderNote'],
    ['What is to be done', 'toDo'],
  ]
  for (const [label, key] of fields) {
    onChange.mockClear()
    const box = screen.getByRole('textbox', { name: label }) as HTMLTextAreaElement
    const before = box.value
    const expected = `${before} dictated words`
    dictateInto(box, 'dictated words', before.length, before.length, label)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('e1', { [key]: expected })
    expect(box.value).toBe(expected)
    expect(document.activeElement).toBe(box)
  }
  const court = screen.getByRole('textbox', { name: 'Court or judge' }) as HTMLTextAreaElement
  expectNoDictate(court, 'Court or judge')
  expect(document.querySelectorAll('.box-dictation')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Undo delete' }))
  expect(onUndo).toHaveBeenCalledTimes(1)
  expect(onUndo).toHaveBeenCalledWith('e1')
})

it('two boxes cannot record at once, and the second can once the first stops', () => {
  const onAnswer = vi.fn()
  withProvider(<InterviewHarness onAnswer={onAnswer} onStayChange={noop} />)
  const boxes = screen.getAllByRole('textbox') as HTMLTextAreaElement[]
  const firstRow = rowOf(boxes[0]!, 'Territorial jurisdiction')
  const secondRow = rowOf(boxes[1]!)

  placeCaret(boxes[0]!, 0)
  fireEvent.click(within(firstRow).getByRole('button', { name: 'Dictate' }))
  expect(within(firstRow).getByRole('button', { name: 'Stop recording' })).toBeInTheDocument()

  fireEvent.click(within(secondRow).getByRole('button', { name: 'Dictate' }))
  expect(within(secondRow).getByRole('alert')).toHaveTextContent('Stop the dictation in the other box first.')
  expect(within(secondRow).getByRole('button', { name: 'Dictate' })).toBeInTheDocument()
  expect(within(secondRow).queryByRole('button', { name: 'Stop recording' })).toBeNull()
  expect(onAnswer).not.toHaveBeenCalled()

  fireEvent.click(within(firstRow).getByRole('button', { name: 'Stop recording' }))
  fireEvent.click(within(secondRow).getByRole('button', { name: 'Dictate' }))
  expect(within(secondRow).getByRole('button', { name: 'Stop recording' })).toBeInTheDocument()
  expect(within(secondRow).queryByRole('alert')).toBeNull()
  expect(onAnswer).not.toHaveBeenCalled()
})

const ClosingHarness = () => {
  const [value, setValue] = useState('pehle ')
  const [shown, setShown] = useState(true)
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <button type="button" onClick={() => setShown(false)}>
        Close box
      </button>
      {shown ? (
        <textarea aria-label="Box" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      ) : null}
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="closing" />
      <output data-testid="value">{value}</output>
    </>
  )
}

it('closing the box during recording keeps the preview text and holds Insert back', () => {
  fake.text = 'kept words'
  withProvider(<ClosingHarness />)
  const box = screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement
  placeCaret(box, 6)
  const row = rowOf(box)
  fireEvent.click(within(row).getByRole('button', { name: 'Dictate' }))
  expect((within(row).getByLabelText('Text to check') as HTMLTextAreaElement).value).toBe('kept words')

  fireEvent.click(screen.getByRole('button', { name: 'Close box' }))
  expect(screen.queryByRole('textbox', { name: 'Box' })).not.toBeInTheDocument()

  fireEvent.click(within(row).getByRole('button', { name: 'Stop recording' }))
  fireEvent.click(within(row).getByRole('button', { name: 'Insert' }))
  expect(fake.inserts).toBe(0)
  expect(screen.getByTestId('value').textContent).toBe('pehle ')
  expect((within(row).getByLabelText('Text to check') as HTMLTextAreaElement).value).toBe('kept words')
})

const barePaste = (
  <UiLangProvider value="en">
    <PasteEntry
      orderText="Order passed"
      bareFacts="Facts"
      suggestedNames={EMPTY_NAMES}
      registerHasParty
      changedSinceSnapshot={false}
      stalePreview={false}
      onChange={noop}
      onAddName={noop}
      onSubmit={noop}
      onRefreshPreview={noop}
      busy={false}
    />
  </UiLangProvider>
)

it('draws no row at all when dictation is off', () => {
  const bare = render(barePaste)
  const bareText = bare.container.textContent
  const bareTextareas = bare.container.querySelectorAll('textarea').length
  bare.unmount()

  const off = withProvider(barePaste, OFF)
  expect(off.container.querySelectorAll('.box-dictation')).toHaveLength(0)
  expect(off.container.querySelectorAll('.box-dictation__notice')).toHaveLength(0)
  expect(off.container.querySelectorAll('.dictate__button')).toHaveLength(0)
  expect(off.container.querySelectorAll('.dictate')).toHaveLength(0)
  expect(off.container.textContent).toBe(bareText)
  expect(off.container.querySelectorAll('textarea')).toHaveLength(bareTextareas)
  for (const textarea of Array.from(off.container.querySelectorAll('textarea'))) {
    expect(textarea.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
  }
})
