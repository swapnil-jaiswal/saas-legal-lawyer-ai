// Shusha keys: the app sets the field to one character, and the advocate is not typing. All strings are invented.
import { describe, expect, it } from 'vitest'
import { shushaCommit, shushaTypedRun } from './hindiShusha'

describe('Shusha keys when the app sets the field to one character', () => {
  it('leaves a single character the app wrote alone when the field is left', () => {
    // The app replaced the whole field with one character and sent no input event; leaving the field is not typing.
    expect(shushaTypedRun('k', 'rama ', 1, true).ok).toBe(false)
    const step = shushaCommit('k', 'rama ', 1, { final: true })
    expect(step.text).toBe('k')
    expect(step.changed).toBe(false)
  })

  it('still lets one key typed over a selection start a word', () => {
    // The advocate selected the whole field and pressed one key: the run ends at the caret and is the typed run.
    expect(shushaTypedRun('k', 'rama ', 1).ok).toBe(true)
  })
})
