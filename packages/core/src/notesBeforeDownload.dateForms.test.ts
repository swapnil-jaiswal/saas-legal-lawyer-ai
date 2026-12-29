import { describe, expect, it } from 'vitest'
import { readWrittenDate } from './notesBeforeDownload'

describe('a date box that holds one clear full date in the forms lawyers type', () => {
  it('is read with a full stop, after "dt." or "dated", and with hyphens round a month name', () => {
    for (const text of ['12.03.2020.', 'dt. 12.03.2020', 'dt.12.03.2020', 'dt 12/03/2020', 'Dated 12.03.2020', 'dated: 12.03.2020',
      'dtd. 12-03-2020', '12-Mar-2020', '12-March-2020', '12th-Mar.-2020', 'दिनांक १२.०३.२०२०।', '12 March 2020.']) {
      expect(readWrittenDate(text), text).toBe('2020-03-12')
    }
    for (const text of ['12 अप्रैल ईसवी 2021', '12 अप्रैल ईस्वी सन् 2021']) {
      expect(readWrittenDate(text), text).toBe('2021-04-12')
    }
  })
  it('reads nothing where the box is not one clear full date', () => {
    for (const text of ['12.03.20.', '31.02.2020.', 'dt. 31-Feb-2020', '12-Mar-20', '12-Foo-2020', '12.03.2020..', 'dated',
      'dt. 12.03', 'updated 12.03.2020', 'dated about 12.03.2020', 'dt. 12.03.2020 and 14.03.2020', '12.03.2020 onwards.',
      'Mar-2020', 'w.e.f. 12.03.2020', 'till 12.03.2020', 'dtl 12.03.2020', '12-Mar 2020 to date']) {
      expect(readWrittenDate(text), text).toBeNull()
    }
  })
})
