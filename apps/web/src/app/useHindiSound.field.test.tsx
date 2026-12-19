// Piece S4-FIX: the real hook (app/useHindiSound.ts) inside a real React field, which no tester had reached before.
//
// What this file adds: the cases the break-the-code pass left open (Y4A.progress.txt, "not done"), tried against the
// hook the app really mounts and a controlled text area the app really draws, with a workspace that saves every change
// at once and draws the saved value again. The scheme of a word is the real one (packages/core/src/hindiSoundText.ts),
// so the words below are read as an advocate would read them.
//
// The words are ordinary court Hindi and every name is made up.
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useMemo, useState } from 'react'
import type { ReactElement } from 'react'
import { createHindiSoundStore } from '../lib/hindiSoundStore'
import { useHindiSound } from './useHindiSound'

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

/** The rows the workspace of these tests saved: one string per field, as the app's autosave keeps its draft. */
interface Saved {
  rows: string[]
}

/**
 * A real React field over the real hook, mounted the way the app's workspace mounts it: the hook lives beside the
 * fields, the switch is a checkbox, every field is a controlled text area, and every change is written to the
 * workspace and drawn back from what it saved, as an autosave does. The `draw` prop redraws the draft without a change
 * of the value, which is what a save that lands with nothing to write does.
 */
const Field = ({ saved, draw = 0 }: { saved: Saved; draw?: number }): ReactElement => {
  const store = useMemo(() => createHindiSoundStore(memory()), [])
  const hindi = useHindiSound(store)
  const [values, setValues] = useState<string[]>(() => saved.rows.slice())
  const change = (index: number, next: string): void => {
    saved.rows = saved.rows.map((row, at) => (at === index ? next : row))
    setValues((current) => current.map((row, at) => (at === index ? next : row)))
  }
  return (
    <>
      <input
        type="checkbox"
        aria-label="Type Hindi with English letters"
        checked={hindi.on}
        onChange={(event) => hindi.setOn(event.target.checked)}
      />
      {values.map((value, index) => (
        <textarea
          key={index}
          aria-label={`field ${index + 1}`}
          value={value}
          onChange={(event) => change(index, event.target.value)}
        />
      ))}
      {/* A save that lands with nothing to write redraws the draft from what it holds: the same value, drawn again. */}
      <span hidden data-draw={draw} />
    </>
  )
}

/** One workspace of `rows` fields, each holding the row it was given. */
const workspace = (rows: string[] = ['']): {
  saved: Saved
  field: (at?: number) => HTMLTextAreaElement
  drawAgain: () => void
} => {
  const saved: Saved = { rows: rows.slice() }
  const element = (draw: number): ReactElement => <Field saved={saved} draw={draw} />
  const view = render(element(0))
  let draws = 0
  const field = (at = 1): HTMLTextAreaElement => screen.getByLabelText(`field ${at}`) as HTMLTextAreaElement
  // The parent draws the field again without a change of the value and without taking the focus anywhere.
  const drawAgain = (): void => {
    draws += 1
    view.rerender(element(draws))
  }
  return { saved, field, drawAgain }
}

const switchBox = (): HTMLElement => screen.getByRole('checkbox', { name: 'Type Hindi with English letters' })

const switchOn = async (): Promise<void> => {
  await userEvent.click(switchBox())
  expect(switchBox()).toBeChecked()
}

const switchOff = async (): Promise<void> => {
  await userEvent.click(switchBox())
  expect(switchBox()).not.toBeChecked()
}

/** The value the field holds after a step, written the way a field's own step writes it. */
const write = (field: HTMLTextAreaElement, text: string, caret = text.length): void => {
  const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  native?.call(field, text)
  field.setSelectionRange(caret, caret)
}

/** One key of the advocate's on a focused field, and the browser's word that the field changed. */
const typeChar = (field: HTMLTextAreaElement, char: string, inputType = 'insertText'): void => {
  write(field, field.value + char)
  fireEvent.input(field, { inputType })
}

/** A run of keys, one after the other, with no render waited for between them: typing as it really arrives. */
const typeText = (field: HTMLTextAreaElement, text: string): void => {
  for (const char of text) typeChar(field, char)
}

/** One press of Ctrl+Z in the field. */
const undo = (field: HTMLTextAreaElement): void => {
  fireEvent.keyDown(field, { key: 'z', ctrlKey: true })
}

describe('the undo of one conversion', () => {
  it('takes the conversion back after the workspace has saved it, and a second press changes nothing more', async () => {
    const { saved, field } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)

    typeText(facts, 'nyayalaya ')
    expect(facts.value).toBe('न्यायालय ')
    // The workspace saved the converted text by itself, the moment it was written.
    expect(saved.rows[0]).toBe('न्यायालय ')

    undo(facts)
    expect(facts.value).toBe('nyayalaya ')
    // The letters went back into the workspace too, so the next draw of the draft cannot put the Devanagari back.
    expect(saved.rows[0]).toBe('nyayalaya ')

    // One press only: the second press leaves the letters the advocate asked for, and converts nothing again.
    undo(facts)
    expect(facts.value).toBe('nyayalaya ')
    expect(saved.rows[0]).toBe('nyayalaya ')

    // The letters that came back are the advocate's own: the next word typed converts them with it, once, and no letter
    // of either word is cut off at the conversion.
    typeText(facts, 'kal ')
    expect(facts.value).toBe('न्यायालय कल ')
    expect(saved.rows[0]).toBe('न्यायालय कल ')
  })

  it('keeps the conversion when the parent draws the value again, and the letters still come back', async () => {
    const { saved, field, drawAgain } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)
    typeText(facts, 'aadesh ')
    expect(facts.value).toBe('आदेश ')

    // A save that lands with nothing to write: the parent draws the value it holds again.
    drawAgain()
    expect(facts.value).toBe('आदेश ')
    expect(saved.rows[0]).toBe('आदेश ')

    undo(facts)
    expect(facts.value).toBe('aadesh ')
    expect(saved.rows[0]).toBe('aadesh ')
  })
})

describe('a word still open when the advocate moves', () => {
  it('finishes the word on leaving the field, and the field it comes back to keeps its own text', async () => {
    const { saved, field } = workspace(['', ''])
    await switchOn()
    const first = field(1)
    const second = field(2)

    await userEvent.click(first)
    typeText(first, 'aadesh')
    expect(first.value).toBe('aadesh')
    expect(saved.rows[0]).toBe('aadesh')

    // The advocate switches to the other field in the middle of the word: leaving it is what finishes the word.
    await userEvent.click(second)
    expect(first.value).toBe('आदेश')
    expect(saved.rows[0]).toBe('आदेश')

    typeText(second, 'kal ')
    expect(second.value).toBe('कल ')
    expect(saved.rows[1]).toBe('कल ')

    // Back into the first field: the word it already holds is not read again, and the next word converts once.
    await userEvent.click(first)
    typeChar(first, ' ')
    typeText(first, 'nyayalaya ')
    expect(first.value).toBe('आदेश न्यायालय ')
    expect(saved.rows[0]).toBe('आदेश न्यायालय ')
  })

  it('loses no letter when the switch is turned off in the middle of a word', async () => {
    const { saved, field } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)
    typeText(facts, 'aad')
    expect(facts.value).toBe('aad')

    // Turning the switch off takes the focus away, which finishes the word as leaving a field always does.
    await switchOff()
    expect(facts.value).toBe('आद')
    expect(saved.rows[0]).toBe('आद')

    // The letters typed while the switch is off stay as they were typed, and no letter of the word is lost.
    await userEvent.click(facts)
    typeText(facts, 'esh ')
    expect(facts.value).toBe('आदesh ')
    expect(saved.rows[0]).toBe('आदesh ')
  })

  it('loses no letter when the switch is turned on in the middle of a word', async () => {
    const { saved, field } = workspace()
    const facts = field()
    await userEvent.click(facts)
    // The switch is off, so this is the advocate's plain typing.
    typeText(facts, 'nya')
    expect(facts.value).toBe('nya')

    // The word began before the switch was on, so it is not read as a word by sound: it stays as it was typed.
    await switchOn()
    await userEvent.click(facts)
    typeText(facts, 'yalaya ')
    expect(facts.value).toBe('nyayalaya ')
    expect(saved.rows[0]).toBe('nyayalaya ')

    // The word after it is the switch's own, and converts when it ends.
    typeText(facts, 'kal ')
    expect(facts.value).toBe('nyayalaya कल ')
    expect(saved.rows[0]).toBe('nyayalaya कल ')
  })
})

describe('text that another input method or a keyboard correction brings', () => {
  it('is never read as a word, and the words typed after it are', async () => {
    const { saved, field } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)

    // The keyboard corrects what was typed and inserts the correction itself.
    write(facts, 'aadesh ')
    fireEvent.input(facts, { inputType: 'insertReplacementText' })
    expect(facts.value).toBe('aadesh ')
    expect(saved.rows[0]).toBe('aadesh ')

    // The next key of the advocate's does not turn the corrected word into Devanagari either.
    typeChar(facts, 'k')
    typeChar(facts, 'al')
    typeChar(facts, ' ')
    expect(facts.value).toBe('aadesh कल ')
    expect(saved.rows[0]).toBe('aadesh कल ')
  })

  it('leaves dictated text alone, and converts the word typed after it', async () => {
    const { saved, field } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)

    write(facts, 'kal ghar')
    fireEvent.input(facts, { inputType: 'insertFromDictation' })
    expect(facts.value).toBe('kal ghar')
    expect(saved.rows[0]).toBe('kal ghar')

    // The space typed by the advocate ends the dictated words and leaves them as they came.
    typeChar(facts, ' ')
    expect(facts.value).toBe('kal ghar ')
    expect(saved.rows[0]).toBe('kal ghar ')

    typeText(facts, 'aadesh ')
    expect(facts.value).toBe('kal ghar आदेश ')
    expect(saved.rows[0]).toBe('kal ghar आदेश ')
  })

  it('leaves the text of a composition alone from its first step to its last, and the next typed key reads it once', async () => {
    const { saved, field } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)

    // A phone keyboard or a physical Devanagari keyboard types through a composition.
    fireEvent.compositionStart(facts)
    write(facts, 'kal')
    fireEvent.input(facts, { inputType: 'insertCompositionText', isComposing: true })
    fireEvent.input(facts, { inputType: 'insertCompositionText', isComposing: true })
    fireEvent.compositionEnd(facts)
    // The last step of a composition closes it, and it is still the other input method's text.
    fireEvent.input(facts, { inputType: 'insertFromComposition' })
    expect(facts.value).toBe('kal')
    expect(saved.rows[0]).toBe('kal')

    // The next key is the advocate's own, and it reads the composed word once: nothing is converted twice and nothing
    // of the composed text is lost.
    typeChar(facts, ' ')
    expect(facts.value).toBe('कल ')
    expect(saved.rows[0]).toBe('कल ')
    typeText(facts, 'ghar ')
    expect(facts.value).toBe('कल घर ')
    expect(saved.rows[0]).toBe('कल घर ')

    // Devanagari that a composition leaves behind (a physical keyboard, a phone keyboard) is never rewritten: it is
    // already the letters the advocate wants, and the scheme leaves them exactly as they are.
    fireEvent.compositionStart(facts)
    write(facts, `${facts.value}न्यायालय`)
    fireEvent.input(facts, { inputType: 'insertCompositionText', isComposing: true })
    fireEvent.compositionEnd(facts)
    fireEvent.input(facts, { inputType: 'insertFromComposition' })
    typeChar(facts, ' ')
    expect(facts.value).toBe('कल घर न्यायालय ')
    expect(saved.rows[0]).toBe('कल घर न्यायालय ')
  })
})

describe('typing over text and typing fast', () => {
  it('converts a word typed over a selection, and leaves the words around it as they are', async () => {
    const { saved, field } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)
    typeText(facts, 'nyayalaya kal ')
    expect(facts.value).toBe('न्यायालय कल ')

    // The last word is selected and typed over; the browser sends one step for the replacement.
    write(facts, 'न्यायालय aadesh')
    fireEvent.input(facts, { inputType: 'insertText' })
    // The word typed over the selection is still open, so it stays as typed.
    expect(facts.value).toBe('न्यायालय aadesh')

    // The space that finishes it, then a whole word after it.
    typeChar(facts, ' ')
    expect(facts.value).toBe('न्यायालय आदेश ')
    expect(saved.rows[0]).toBe('न्यायालय आदेश ')
  })

  it('loses no word of a fast run of keys, and converts every word it ends', async () => {
    const { saved, field } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)

    typeText(facts, 'nyayalaya kal aadesh shapath patra ')
    expect(facts.value).toBe('न्यायालय कल आदेश शपथ पत्र ')
    expect(saved.rows[0]).toBe('न्यायालय कल आदेश शपथ पत्र ')
    // Nothing of the typed run is left in English letters.
    expect(/[A-Za-z]/.test(facts.value)).toBe(false)
  })
})
