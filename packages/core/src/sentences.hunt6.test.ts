// The short forms of a court paper that stand before a number or a date: a cut after one leaves "the order dtd." in
// one sentence and its date in the next, and the note checker then says the order has no date.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1, SectionId } from './matter'
import { notesBeforeDownload } from './notesBeforeDownload'
import { splitSentences } from './sentences'

const section = (sectionId: SectionId, text: string): MatterBodyV1['sections'][SectionId] => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2099-01-01T00:00:00Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p-1', text, factIds: [], basis: null }] }],
})

const matter: MatterBodyV1 = {
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: { facts: section('facts', 'The Selk order dtd. 4 May 2022 was passed.'),
    grounds: section('grounds', 'The said order is void.') },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
}

describe('splitSentences keeps a date or number with the short form before it', () => {
  for (const text of [
    'The Selk order dtd. 4 May 2022 was passed.',
    'It is listed at Sl. No. 4 of the schedule.',
    'The application under O. XXXIX Rr. 1 and 2 was filed.',
    'प्रश्नगत आदेश दि. 4 मई 2022 को पारित हुआ।',
  ]) {
    it(text, () => expect(splitSentences(text)).toEqual([text]))
  }

  it('does not tell the advocate that an order dated "dtd." has no date', () => {
    const list = notesBeforeDownload({ matter, document: 'petition', template: null, left: [] })
    expect(list.filter((note) => note.kind === 'reference_undefined')).toEqual([])
  })

  it('still ends a sentence at the Hindi word दि. when no number follows', () => {
    expect(splitSentences('उसने रसीद दि. अगला वाक्य।')).toHaveLength(2)
  })
})
