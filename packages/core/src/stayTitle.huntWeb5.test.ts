import { describe, expect, it } from 'vitest'
import {
  parseStayTitleLines, parseStayTitleOverride, readStayTitleOverride,
  withStayTitleOverride, STAY_TITLE_KIND, STAY_TITLE_VERSION,
} from './stayTitle'
import type { MatterBodyV1 } from './matter'

const matter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})

describe('stay title lines', () => {
  it('drops an overlong line on its own instead of altering it', () => {
    const long = 'x'.repeat(301)
    expect(parseStayTitleLines([long])).toEqual([])
    const saved = readStayTitleOverride(withStayTitleOverride(matter(), ['Kept line', long]))
    expect(saved?.lines).toEqual(['Kept line'])
  })

  it('reads an override whose lines hold only a blank line as no override', () => {
    const raw = { kind: STAY_TITLE_KIND, version: STAY_TITLE_VERSION, lines: [''] }
    expect(parseStayTitleOverride(raw)).toBeNull()
    expect(readStayTitleOverride({ stayTitle: raw })).toBeNull()
    const blanks = { kind: STAY_TITLE_KIND, version: STAY_TITLE_VERSION, lines: ['   ', '\t'] }
    expect(parseStayTitleOverride(blanks)).toBeNull()
    expect(readStayTitleOverride({ stayTitle: blanks })).toBeNull()
  })

  it('reads an override with an empty lines list as damaged', () => {
    const raw = { kind: STAY_TITLE_KIND, version: STAY_TITLE_VERSION, lines: [] }
    expect(parseStayTitleOverride(raw)).toBeNull()
    expect(readStayTitleOverride({ stayTitle: raw })).toBeNull()
  })
})
