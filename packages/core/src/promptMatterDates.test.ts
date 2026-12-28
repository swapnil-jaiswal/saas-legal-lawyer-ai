import { describe, expect, it } from 'vitest'
import { buildSectionRequest } from './sections'
import type { ChronologyEntry, MatterBodyV1 } from './matter'

const row = (id: string, date: string | null, dateText: string): ChronologyEntry => ({ id, date, dateText,
  event: 'Invented notice served.', factIds: [], annexureId: null, quote: null, status: 'confirmed' })

const matter = (chronology: ChronologyEntry[]): MatterBodyV1 => ({ kind: 'matter', version: 1, entryMode: 'full_form',
  impugnedOrder: null, bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [],
  chronology, annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [] })

const sent = (chronology: ChronologyEntry[]): string[] => buildSectionRequest({ m: matter(chronology), matterId: 'm',
  sectionId: 'grounds', instruction: null, requestId: 'r', passageText: () => null }).matter.chronology.map((c) => c.dateText)

describe('the date of a row of the list of dates in a drafting request', () => {
  it('sends the calendar date when "Date as written" is empty, as the list of dates prints it', () => {
    expect(sent([row('a', '2031-03-07', ''), row('b', '2031-04-08', '   ')])).toEqual(['2031-03-07', '2031-04-08'])
  })
  it('sends the written words when they are filled, and nothing for a row with no date', () => {
    expect(sent([row('a', '2031-03-07', 'early March 2031'), row('b', null, '')])).toEqual(['early March 2031', ''])
  })
})
