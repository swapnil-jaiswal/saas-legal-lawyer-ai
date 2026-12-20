// Which field the advocate's focus is in, for the two Dictate controls (the header button on a laptop and the foot
// mic on a phone). A field Dictate does not write in must say so, never start into an earlier box.
import { dictationBoxes } from './dictationBoxes'

/**
 * True when the focus is in a field the advocate types in that is not a Dictate box: Dictate was pressed from a box
 * it cannot write in. The dictation bar's own fields do not count.
 */
export const typingInOtherField = (): boolean => {
  const el = typeof document === 'undefined' ? null : document.activeElement
  if (!(el instanceof HTMLElement) || el === document.body) return false
  if (dictationBoxes.has(el) || el.closest('.dictation-bar') !== null) return false
  if (el instanceof HTMLTextAreaElement) return true
  if (el instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color', 'image', 'hidden'].includes(el.type)
  }
  return el.isContentEditable
}
