// Piece scan3k: the browser's own undo and redo, as the real hook sees them in a real React field.
//
// The set-up is the same as useHindiSound.field.test.tsx: the real hook, a controlled text area and a workspace that
// saves every change at once.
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

describe("the browser's own undo and redo", () => {
  it('leaves English text put back by an undo as it is, and converts the word typed after it', async () => {
    const { saved, field } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)

    typeText(facts, 'aadesh ')
    expect(facts.value).toBe('आदेश ')

    // The browser puts the English text back in the field and says so.
    write(facts, 'aadesh ')
    fireEvent.input(facts, { inputType: 'historyUndo' })
    expect(facts.value).toBe('aadesh ')
    expect(saved.rows[0]).toBe('aadesh ')

    typeText(facts, 'kal ')
    expect(facts.value).toBe('aadesh कल ')
    expect(saved.rows[0]).toBe('aadesh कल ')
  })

  it('leaves English text put back by a redo as it is, and converts the word typed after it', async () => {
    const { saved, field } = workspace()
    await switchOn()
    const facts = field()
    await userEvent.click(facts)

    typeText(facts, 'aadesh ')
    expect(facts.value).toBe('आदेश ')

    write(facts, 'aadesh ')
    fireEvent.input(facts, { inputType: 'historyRedo' })
    expect(facts.value).toBe('aadesh ')
    expect(saved.rows[0]).toBe('aadesh ')

    typeText(facts, 'kal ')
    expect(facts.value).toBe('aadesh कल ')
    expect(saved.rows[0]).toBe('aadesh कल ')
  })
})
