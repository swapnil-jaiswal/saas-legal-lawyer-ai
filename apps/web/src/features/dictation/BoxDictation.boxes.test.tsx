// Dictation under the real boxes through the single Dictate bar: at the cursor, one change through the box's own
// path, kept through its save / autosave and undo as typed words are, with the focus back in the box. The fake
// microphone and fake relay client answer the text written in `speech.autoText`. Also one recording at a time,
// a closed box keeping the words in the review bar with Insert held back, and nothing drawn when dictation is off.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ChronologyEntry, Fact, InterviewAnswer, Paragraph, Question, SectionDraft, SectionSpec } from '@arzi/core/matter'
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit'
import type { DiaryEntry, DiaryEntryPatch } from '@arzi/core/caseDiary'
import type { FactsAndDatesProps, InterviewProps, PasteEntryProps, QuestionsPanelProps } from '../../contract'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation } from './BoxDictation'
import { barNow, emitPiece, flush, harnessTree, resetSpeech, speech } from './barTestKit'
import { SectionCard } from '../sections/SectionCard'
import { ParagraphEditor } from '../sections/ParagraphEditor'
import { FactsAndDates } from '../matter/FactsAndDates'
import { PasteEntry } from '../matter/PasteEntry'
import { Interview } from '../matter/Interview'
import { QuestionsPanel } from '../questions/QuestionsPanel'
import { CaseDiaryPanel } from '../diary/CaseDiaryPanel'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const ENABLED = { enabled: true, secondsLeftToday: 300 }
const OFF = { enabled: false, secondsLeftToday: 0 }
const noop = vi.fn()
const EMPTY_NAMES: string[] = []
const EMPTY_CONTRADICTIONS: [] = []
const LABELS = new Map<string, string>()
const renderText = (text: string): string => text

const withProvider = (ui: ReactNode, status = ENABLED) =>
  render(harnessTree({ children: ui, status }))

/** Focus the box with the caret at start/end, dictate `text` from the header and press Insert into `label`. */
const dictateInto = async (
  box: HTMLTextAreaElement,
  label: string,
  text: string,
  start = box.value.length,
  end = start,
): Promise<void> => {
  speech.autoText = text
  fireEvent.focus(box)
  box.setSelectionRange(start, end)
  fireEvent.select(box)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
  await emitPiece()
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    await flush()
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: `Insert into ${label}` }))
    await flush()
  })
}

/** No per-box strip anywhere and no button named for this box. */
const expectNoDictate = (box: HTMLTextAreaElement, label: string): void => {
  expect(box.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
  expect(screen.queryByRole('button', { name: `Dictate: ${label}` })).toBeNull()
  expect(document.querySelectorAll('.box-dictation')).toHaveLength(0)
}

beforeEach(() => {
  resetSpeech()
  speech.autoText = 'dictated words'
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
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

it('SectionCard instruction: dictated text lands at the cursor once, stays in the saved instruction and refocuses', async () => {
  const onInstruction = vi.fn()
  withProvider(<InstructionHarness onInstruction={onInstruction} />)
  const box = screen.getByRole('textbox', { name: 'Tell Arzi what to change' }) as HTMLTextAreaElement
  // PB1: the bar's name for a section's instruction box carries the section title, so one screen's boxes differ.
  await dictateInto(box, 'Grounds: what to change', 'please', 13)
  const expected = 'Make it short please'
  expect(onInstruction).toHaveBeenCalledTimes(1)
  expect(onInstruction).toHaveBeenCalledWith(expected)
  expect(box.value).toBe(expected)
  expect(document.activeElement).toBe(box)
  expect(box.selectionStart).toBe(expected.length)
})

const PARAGRAPH: Paragraph = { id: 'g1', text: 'Hello', factIds: [], basis: null }
const PARAGRAPH_BEFORE: ParagraphSnapshot = { text: 'Hello', basis: null, editedBy: undefined, editedAt: undefined }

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
        const before: ParagraphSnapshot = { text: paragraph.text, basis: paragraph.basis, editedBy: paragraph.editedBy, editedAt: paragraph.editedAt }
        onSave(id, text)
        setParagraph({ ...paragraph, text, editedBy: 'advocate', editedAt: '2026-02-02T10:00:00.000Z' })
        return before
      }}
      onUndo={(id, before) => {
        onUndo(id, before)
        setParagraph({ ...paragraph, text: before.text, basis: before.basis, editedBy: before.editedBy, editedAt: before.editedAt })
      }}
    />
  )
}

it('ParagraphEditor: dictated text saves once, survives the save and Undo brings back the words as typed text would', async () => {
  const onSave = vi.fn()
  const onUndo = vi.fn()
  withProvider(<ParagraphHarness onSave={onSave} onUndo={onUndo} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  const box = screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement
  // PB1: the bar names a paragraph's box by its number in the draft ("Paragraph 1" here).
  await dictateInto(box, 'Paragraph 1', 'there', 5)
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

it('FactsAndDates: fact and event text lands at the cursor once, stays through the stored arrays and refocuses', async () => {
  const onPatch = vi.fn()
  withProvider(<FactsHarness onPatch={onPatch} />)
  const factBox = within(screen.getByRole('list', { name: 'Facts' }))
    .getByRole('textbox', { name: 'Fact' }) as HTMLTextAreaElement
  await dictateInto(factBox, 'Fact 1', 'stands', 8)
  expect(onPatch).toHaveBeenCalledTimes(1)
  expect(onPatch.mock.calls[0]![0]).toMatchObject({ facts: [{ id: 'f1', text: 'The fact stands' }] })
  expect(factBox.value).toBe('The fact stands')
  expect(document.activeElement).toBe(factBox)

  onPatch.mockClear()
  const eventBox = within(screen.getByRole('list', { name: 'List of dates' }))
    .getByRole('textbox', { name: 'Event' }) as HTMLTextAreaElement
  await dictateInto(eventBox, 'Event 1', 'happened', 9)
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

it('PasteEntry: bare facts takes dictated text at the cursor once; the impugned order has no per-box strip', async () => {
  const onChange = vi.fn()
  withProvider(<PasteHarness onChange={onChange} />)
  const order = screen.getByRole('textbox', { name: 'Impugned order' }) as HTMLTextAreaElement
  expectNoDictate(order, 'Impugned order')
  expect(onChange).not.toHaveBeenCalled()

  const facts = screen.getByRole('textbox', { name: 'Bare facts' }) as HTMLTextAreaElement
  await dictateInto(facts, 'Bare facts', 'dictated words', 5, 5)
  expect(onChange).toHaveBeenCalledTimes(1)
  expect(onChange).toHaveBeenCalledWith({ bareFacts: 'Facts dictated words' })
  expect(facts.value).toBe('Facts dictated words')
  expect(document.activeElement).toBe(facts)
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

it('Interview: an answer box and the interim relief box take dictated text once, keep it and refocus', async () => {
  const onAnswer = vi.fn()
  const onStayChange = vi.fn()
  withProvider(<InterviewHarness onAnswer={onAnswer} onStayChange={onStayChange} />)
  const boxes = screen.getAllByRole('textbox') as HTMLTextAreaElement[]
  expect(boxes).toHaveLength(8)
  const answer = boxes[0]!
  await dictateInto(answer, 'Territorial jurisdiction', 'dictated words', 0, 0)
  expect(onAnswer).toHaveBeenCalledTimes(1)
  expect(onAnswer.mock.calls[0]![0]).toMatchObject({ key: 'territorial_jurisdiction', answer: 'dictated words' })
  expect(answer.value).toBe('dictated words')
  expect(document.activeElement).toBe(answer)
  expect(onStayChange).not.toHaveBeenCalled()

  const relief = boxes[7]!
  await dictateInto(relief, 'Interim relief', 'dictated words', 6, 6)
  expect(onStayChange).toHaveBeenCalledTimes(1)
  expect(onStayChange).toHaveBeenCalledWith({ sought: false, interimRelief: 'Relief dictated words' })
  expect(relief.value).toBe('Relief dictated words')
  expect(document.activeElement).toBe(relief)
  expect(onAnswer).toHaveBeenCalledTimes(1)
})

const QUESTIONS: Question[] = [{
  id: 'q1', origin: 'grounding', sectionId: 'facts', text: 'When?', factKey: null, status: 'open',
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

it('QuestionsPanel: dictated answer lands at the cursor, stays in the box and Save answer sends it once', async () => {
  const onAnswer = vi.fn()
  withProvider(<QuestionsHarness onAnswer={onAnswer} />)
  const box = screen.getByRole('textbox', { name: 'Answer' }) as HTMLTextAreaElement
  await dictateInto(box, 'Answer 1', 'dictated words', 0)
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

it('CaseDiaryPanel: note and to-do take dictated text once through the store, and the court box has no Dictate', async () => {
  const onChange = vi.fn()
  const onUndo = vi.fn()
  withProvider(<DiaryHarness onChange={onChange} onUndo={onUndo} />)
  fireEvent.click(screen.getByRole('button', { name: 'Case diary' }))
  // PB2: the diary's boxes carry their date ahead of the field name in the bar's label.
  const fields: [string, string, keyof DiaryEntryPatch][] = [
    ['Order in short', '2026-04-02: Order in short', 'orderNote'],
    ['What is to be done', '2026-04-02: What is to be done', 'toDo'],
  ]
  for (const [label, barLabel, key] of fields) {
    onChange.mockClear()
    const box = screen.getByRole('textbox', { name: label }) as HTMLTextAreaElement
    const before = box.value
    const expected = `${before} dictated words`
    await dictateInto(box, barLabel, 'dictated words', before.length, before.length)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('e1', { [key]: expected })
    expect(box.value).toBe(expected)
    expect(document.activeElement).toBe(box)
  }
  const court = screen.getByRole('textbox', { name: 'Court or judge' }) as HTMLTextAreaElement
  expectNoDictate(court, 'Court or judge')
  fireEvent.click(screen.getByRole('button', { name: 'Undo delete' }))
  expect(onUndo).toHaveBeenCalledTimes(1)
  expect(onUndo).toHaveBeenCalledWith('e1')
})

it('two boxes cannot record at once, and the second can once the first stops', async () => {
  const onAnswer = vi.fn()
  withProvider(<InterviewHarness onAnswer={onAnswer} onStayChange={noop} />)
  const boxes = screen.getAllByRole('textbox') as HTMLTextAreaElement[]
  const first = boxes[0]!
  const second = boxes[1]!

  // The bar owns the one recorder and holds the target on the first box while another is focused.
  fireEvent.focus(first)
  first.setSelectionRange(0, 0)
  fireEvent.select(first)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
  expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
  fireEvent.focus(second)
  await act(async () => {
    await flush()
  })
  expect(barNow().target?.label).toBe('Territorial jurisdiction')
  expect(speech.startCount).toBe(1)
  expect(screen.getAllByRole('button', { name: 'Stop' })).toHaveLength(1)
  expect(onAnswer).not.toHaveBeenCalled()

  // After the first recording stops, the target is free again: the second box can be focused and dictated into.
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    await flush()
  })
  fireEvent.focus(second)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
  expect(speech.startCount).toBe(2)
  expect(barNow().target?.label).not.toBe('Territorial jurisdiction')
  expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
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
        <>
          <textarea aria-label="Box" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
          <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="closing" label="Box" />
        </>
      ) : null}
      <output data-testid="value">{value}</output>
    </>
  )
}

it('closing the box during recording keeps the preview text and holds Insert back', async () => {
  speech.autoText = 'kept words'
  withProvider(<ClosingHarness />)
  const box = screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement
  fireEvent.focus(box)
  box.setSelectionRange(6, 6)
  fireEvent.select(box)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
  await emitPiece()
  expect((screen.getByLabelText('Dictated text to check') as HTMLTextAreaElement).value).toBe('kept words')

  fireEvent.click(screen.getByRole('button', { name: 'Close box' }))
  expect(screen.queryByRole('textbox', { name: 'Box' })).not.toBeInTheDocument()

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    await flush()
  })
  // The preview stays in the review bar; Insert is held back while the box is gone and the box is unchanged.
  const insert = screen.getByRole('button', { name: 'Insert into Box' })
  expect(insert).toBeDisabled()
  fireEvent.click(insert)
  await act(async () => {
    await flush()
  })
  expect(screen.getByTestId('value').textContent).toBe('pehle ')
  expect((screen.getByLabelText('Dictated text to check') as HTMLTextAreaElement).value).toBe('kept words')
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
  // With dictation off the header and foot draw nothing either: no Dictate button and no Stop.
  expect(screen.queryByRole('button', { name: 'Dictate' })).toBeNull()
  for (const textarea of Array.from(off.container.querySelectorAll('textarea'))) {
    expect(textarea.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
  }
})
