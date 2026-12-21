// One Hindi wording for one label: the note is टिप्पणी in both the allowance banner and the stopped reading, and
// the advocate's client is always मुवक्किल, never ग्राहक.
import { describe, expect, it } from 'vitest'
import { translate, UI_CATALOGUE } from './i18n'

describe('the Hindi words of the note label and the client', () => {
  it('calls the note टिप्पणी in both the allowance banner and the stopped reading', () => {
    expect(translate('hi', 'allowance.note_label')).toBe('टिप्पणी')
    expect(translate('hi', 'reading.stopped_note_label').startsWith('टिप्पणी')).toBe(true)
  })

  it('says मुवक्किल for the client in both hints, never ग्राहक', () => {
    const banner = translate('hi', 'allowance.note_hint')
    const reading = translate('hi', 'reading.stopped_note_hint')
    expect(reading).toBe(banner)
    expect(banner).toContain('मुवक्किल')
    expect(banner).not.toContain('ग्राहक')
  })

  it('uses ग्राहक in no Hindi string of the catalogue', () => {
    const found = Object.entries(UI_CATALOGUE)
      .filter(([, entry]) => entry !== undefined && entry.hi.includes('ग्राहक'))
      .map(([key]) => key)
    expect(found).toEqual([])
  })
})
