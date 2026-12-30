// The single Dictate bar over a box: insertion at the cursor with spacing as one change, the focus after the text,
// nothing drawn per box, one recording owned by the bar, and every wired box reaches its own change handler once.
// The fake microphone and fake relay client answer 'dictated words' (see barTestKit).
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { BoxDictation, insertDictatedText } from './BoxDictation'
import { barMaybe, barNow, emitPiece, flush, harnessTree, resetSpeech, speech } from './barTestKit'
import { SectionCard } from '../sections/SectionCard'
import { ParagraphEditor } from '../sections/ParagraphEditor'
import { FactsAndDates } from '../matter/FactsAndDates'
import { PasteEntry } from '../matter/PasteEntry'
import { Interview } from '../matter/Interview'
import { QuestionsPanel } from '../questions/QuestionsPanel'
import { CaseDiaryPanel } from '../diary/CaseDiaryPanel'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const withProvider = (ui: React.ReactNode, status = { enabled: true, secondsLeftToday: 300 }, lang: 'en' | 'hi' = 'en') =>
  render(harnessTree({ children: ui, status, uiLang: lang }))

/** Focus the box with the caret at `at`, dictate 'dictated words' from the header and click Insert into `label`. */
const dictateAndInsert = async (box: HTMLTextAreaElement, label: string, at = box.value.length): Promise<void> => {
  speech.autoText = 'dictated words'
  fireEvent.focus(box)
  box.setSelectionRange(at, at)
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

const startDictating = async (box: HTMLTextAreaElement, at = box.value.length, name = 'Dictate'): Promise<void> => {
  fireEvent.focus(box)
  box.setSelectionRange(at, at)
  fireEvent.select(box)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await flush()
  })
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  resetSpeech()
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
  it('adds no space between a dictated figure and the stroke or percent sign after the blank', () => {
    const filled = (marked: string, words: string): string => {
      const at = marked.indexOf('|')
      return insertDictatedText(marked.slice(0, at) + marked.slice(at + 1), at, at, words).value
    }
    expect(filled('Misc. No. |/2024', '45')).toBe('Misc. No. 45/2024')
    expect(filled('a sum of Rs. |/- only', '500')).toBe('a sum of Rs. 500/- only')
    expect(filled('a sum of Rs|/-', '500')).toBe('a sum of Rs 500/-')
    expect(filled('interest at |% per annum', '18')).toBe('interest at 18% per annum')
    expect(filled('ब्याज |% वार्षिक', '१८')).toBe('ब्याज १८% वार्षिक')
    expect(filled('the |% share', 'remaining')).toBe('the remaining % share')
  })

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

  it('keeps words apart from a straight quotation mark that closes or opens a quoted phrase', () => {
    const after = 'the word "knowingly"'
    expect(insertDictatedText(after, after.length, after.length, 'is absent').value).toBe('the word "knowingly" is absent')
    expect(insertDictatedText('said "no"', 5, 5, 'firmly').value).toBe('said firmly "no"')
    expect(insertDictatedText("the tenants'", 12, 12, 'goods').value).toBe("the tenants' goods")
    // Inside an open quotation, and before an apostrophe, no space is added.
    expect(insertDictatedText('said "', 6, 6, 'no').value).toBe('said "no')
    expect(insertDictatedText('said:"', 6, 6, 'no').value).toBe('said:"no')
    expect(insertDictatedText('"no"', 3, 3, 'never').value).toBe('"no never"')
    expect(insertDictatedText("'s shop", 0, 0, 'Ram').value).toBe("Ram's shop")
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
    // With dictation off the bar draws nothing and the box keeps its exact DOM: no per-box wrapper, no button.
    const off = withProvider(<Wired />, { enabled: false, secondsLeftToday: 0 })
    expect(off.container.innerHTML).toBe(beforeHtml)
    expect(off.container.querySelector('.box-dictation')).toBeNull()
    expect(off.container.querySelectorAll('button')).toHaveLength(0)
    off.unmount()

    // With dictation on the box still carries no per-box strip: only the one header button and the review bar exist.
    const on = withProvider(<Wired />)
    expect(on.container.querySelector('.box-dictation')).toBeNull()
    expect(on.container.querySelector('button.dictate__button')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Dictate' })).toHaveLength(1)
  })

  it('inserts at the cursor as one change, focuses the box and puts the cursor after the new text', async () => {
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
    await dictateAndInsert(box, 'this box', 5)
    expect(calls).toEqual(['Hello dictated words'])
    expect(box.value).toBe('Hello dictated words')
    expect(document.activeElement).toBe(box)
    expect([box.selectionStart, box.selectionEnd]).toEqual([20, 20])
  })

  it('follows typing in the box while the dictated text waits', async () => {
    withProvider(<Box />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    await startDictating(box, 5)
    fireEvent.change(box, { target: { value: 'HeXllo' } })
    await emitPiece()
    await act(async () => {
      speech.sends[0]?.resolve({ ok: true, text: 'there', secondsLeftToday: 290 })
      await flush()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert into this box' }))
      await flush()
    })
    expect(box.value).toBe('HeXllo there')
  })

  it('does nothing when the box is disabled', async () => {
    const onChange = vi.fn()
    const Harness = () => {
      const ref = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <textarea ref={ref} defaultValue="Hello" disabled />
          <BoxDictation boxRef={ref} value="Hello" onChange={onChange} boxKey="disabled" disabled />
        </>
      )
    }
    withProvider(<Harness />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(box.disabled).toBe(true)
    // A disabled box is never a target: the header has nothing to dictate into and no recorder starts.
    expect(barMaybe()?.target).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    expect(speech.startCount).toBe(0)
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
  })

  it('keeps the one recording on the first box while another box is focused, in English and Hindi', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const Two = () => {
      const a = useRef<HTMLTextAreaElement | null>(null)
      const b = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <textarea aria-label="box-one" ref={a} defaultValue="one" />
          <BoxDictation boxRef={a} value="one" onChange={first} boxKey="one" label="One" />
          <textarea aria-label="box-two" ref={b} defaultValue="two" />
          <BoxDictation boxRef={b} value="two" onChange={second} boxKey="two" label="Two" />
        </>
      )
    }
    const en = withProvider(<Two />)
    const boxes = screen.getAllByRole('textbox') as HTMLTextAreaElement[]
    await startDictating(boxes[0]!, 3)
    // The bar owns the one recorder and locks the target from Dictate until Insert or Discard.
    fireEvent.focus(boxes[1]!)
    await act(async () => {
      await flush()
    })
    expect(speech.startCount).toBe(1)
    expect(barNow().target?.boxKey).toBe('one')
    expect(screen.getAllByRole('button', { name: 'Stop' })).toHaveLength(1)
    expect(screen.getByText('Dictate into One', { exact: true })).toBeTruthy()
    expect(second).not.toHaveBeenCalled()
    en.unmount()

    withProvider(<Two />, { enabled: true, secondsLeftToday: 300 }, 'hi')
    const hiBoxes = screen.getAllByRole('textbox') as HTMLTextAreaElement[]
    await startDictating(hiBoxes[0]!, 3, 'बोलकर लिखें')
    fireEvent.focus(hiBoxes[1]!)
    await act(async () => {
      await flush()
    })
    expect(barNow().target?.boxKey).toBe('one')
    expect(screen.getByText('One में बोलकर लिखें', { exact: true })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'रोकें' })).toHaveLength(1)
  })
})

describe('the wired boxes', () => {
  it('SectionCard instruction box takes the text at the cursor once', async () => {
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
    const box = screen.getByRole('textbox', { name: 'Tell Arzi what to change' }) as HTMLTextAreaElement
    // PB1: the bar's name for a section's instruction box carries the section title.
    await dictateAndInsert(box, 'Grounds: what to change', 13)
    expect(onInstruction).toHaveBeenCalledTimes(1)
    expect(onInstruction).toHaveBeenCalledWith('Make it short dictated words')
  })

  it('ParagraphEditor box takes the text and Save sends it', async () => {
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
    // PB1: the bar names a paragraph's box by its number in the draft ("Paragraph 1" here).
    await dictateAndInsert(box, 'Paragraph 1', 5)
    expect(box.value).toBe('Hello dictated words')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith('g1', 'Hello dictated words')
  })

  it('FactsAndDates fact and event boxes each reach onChange once', async () => {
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
    await dictateAndInsert(factBox, 'Fact 1', 8)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0]![0]).toMatchObject({ facts: [{ id: 'f1', text: 'The fact dictated words' }] })
    onChange.mockClear()

    const dateList = within(screen.getByRole('list', { name: 'List of dates' }))
    const eventBox = dateList.getByRole('textbox', { name: 'Event' }) as HTMLTextAreaElement
    await dictateAndInsert(eventBox, 'Event 1', 9)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0]![0]).toMatchObject({ chronology: [{ id: 'c1', event: 'The event dictated words' }] })
    // No per-box strips anywhere; the date fields carry no dictation at all.
    expect(document.querySelectorAll('.box-dictation')).toHaveLength(0)
    const dateInputs = Array.from(document.querySelectorAll('input'))
    for (const input of dateInputs) {
      expect(input.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
    }
  })

  it('PasteEntry bare facts and the impugned order each reach onChange once at the cursor', async () => {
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
    // L5: only the header's one Dictate button, whatever its accessible name; no per-box strip.
    expect(screen.getAllByRole('button', { name: /^Dictate/ })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Dictate: Impugned order' })).toBeNull()

    const facts = screen.getByRole('textbox', { name: 'Bare facts' }) as HTMLTextAreaElement
    await dictateAndInsert(facts, 'Bare facts', 5)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ bareFacts: 'Facts dictated words' })

    // Chrome on Android (owner, 20 Dec 2026): a tap in the impugned order box makes it the target too.
    const order = screen.getByRole('textbox', { name: 'Impugned order' }) as HTMLTextAreaElement
    fireEvent.focus(order)
    expect(barMaybe()?.target?.label).toBe('Impugned order')
  })

  it('Interview every answer box and the relief box reach their handler once', async () => {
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
    const boxes = Array.from(document.querySelectorAll('textarea')) as HTMLTextAreaElement[]
    expect(boxes).toHaveLength(8)
    for (const box of boxes) {
      onAnswer.mockClear()
      onStayChange.mockClear()
      const value = box.value
      const label = box.labels?.[0]?.textContent ?? ''
      await dictateAndInsert(box, label)
      if (box.id.endsWith('-relief')) {
        expect(label).toBe('Interim relief')
        expect(onStayChange).toHaveBeenCalledTimes(1)
        expect(onStayChange).toHaveBeenCalledWith({ sought: false, interimRelief: 'Relief dictated words' })
        expect(onAnswer).not.toHaveBeenCalled()
      } else {
        const expected = value === '' ? 'dictated words' : `${value} dictated words`
        expect(onAnswer).toHaveBeenCalledTimes(1)
        expect(onAnswer.mock.calls[0]![0]).toMatchObject({ answer: expected })
        expect(onStayChange).not.toHaveBeenCalled()
      }
    }
  })

  it('QuestionsPanel answer box takes the text and Save answer sends it', async () => {
    const onAnswer = vi.fn()
    withProvider(
      <QuestionsPanel
        questions={[{
          id: 'q1', origin: 'grounding', sectionId: 'facts', text: 'When?', factKey: null, status: 'open',
          answer: null, createdAt: '2026-03-01T08:00:00.000Z', answeredAt: null,
        }]}
        contradictions={[]}
        limit={null}
        onAnswer={onAnswer}
        onDismiss={vi.fn()}
      />,
    )
    const box = screen.getByRole('textbox', { name: 'Answer' }) as HTMLTextAreaElement
    await dictateAndInsert(box, 'Answer 1', 0)
    expect(box.value).toBe('dictated words')
    expect(onAnswer).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save answer' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith('q1', 'dictated words')
  })

  it('CaseDiaryPanel note and to-do boxes reach onChange once and the court box has no Dictate', async () => {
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
    // PB2: the diary's boxes carry their date ahead of the field name in the bar's label.
    const cases: [string, string, string, Partial<Record<string, string>>][] = [
      ['Order in short', '2026-04-02: Order in short', 'Matter adjourned.', { orderNote: 'Matter adjourned. dictated words' }],
      ['What is to be done', '2026-04-02: What is to be done', 'File the counter affidavit', { toDo: 'File the counter affidavit dictated words' }],
    ]
    for (const [label, barLabel, value, patch] of cases) {
      onChange.mockClear()
      const box = screen.getByRole('textbox', { name: label }) as HTMLTextAreaElement
      await dictateAndInsert(box, barLabel, value.length)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith('e1', patch)
    }
    const court = screen.getByRole('textbox', { name: 'Court or judge' }) as HTMLTextAreaElement
    expect(court.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
    expect(screen.queryByRole('button', { name: 'Dictate: Court or judge' })).toBeNull()
    // L5: only the header's one Dictate button, whatever its accessible name.
    expect(screen.getAllByRole('button', { name: /^Dictate/ })).toHaveLength(1)
    // The court box is not a target: focusing it leaves the header without a new name for it.
    fireEvent.focus(court)
    await act(async () => {
      await flush()
    })
    expect(barNow().target?.label).not.toBe('Court or judge')
    expect(screen.queryByText('Dictate into Court or judge')).toBeNull()
    expect(document.querySelectorAll('.box-dictation')).toHaveLength(0)
    const dateInputs = Array.from(document.querySelectorAll('input[type="date"]'))
    expect(dateInputs).toHaveLength(2)
    for (const input of dateInputs) {
      expect(input.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false)
    }
  })
})
