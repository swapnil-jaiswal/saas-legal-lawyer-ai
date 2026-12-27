// A Hindi prayer for "any other order" and "no notice was given" name no particular order or notice. Invented words.
import { describe, expect, it } from 'vitest'
import { notesBeforeDownload } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1 } from './matter'

const paper = (text: string): MatterBodyV1 => ({
  ...emptyMatter(),
  sections: { grounds: { sectionId: 'grounds', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{ rev: 1,
    createdAt: '2099-01-01T00:00:00Z', paragraphs: [{ id: 'g1', text, factIds: [], basis: 'records' }],
    instruction: null, model: null, promptVersion: null }] } },
})
const undefinedOnes = (text: string): string[] =>
  notesBeforeDownload({ matter: paper(text), document: 'petition', template: null })
    .filter((note) => note.kind === 'reference_undefined').map((note) => note.detail)

describe('notesBeforeDownload: a Hindi order or notice that is no particular one', () => {
  it.each([
    'यह न्यायालय कोई अन्य आदेश पारित करने की कृपा करे।',
    'न्यायालय जो उचित समझे, ऐसा आदेश पारित करे।',
    'अन्य कोई भी आदेश, जो न्यायोचित हो, पारित किया जाए।',
    'कोई उपयुक्त निर्देश या आदेश जारी किया जाए।',
    'याचिकाकर्ता को कोई नोटिस नहीं दिया गया।',
  ])('says nothing of %s', (text) => {
    expect(undefinedOnes(text)).toEqual([])
  })

  it.each([
    ['प्रश्नगत आदेश मनमाना है।', 'order'],
    ['आदेश विधि के विरुद्ध है।', 'order'],
    ['उक्त नोटिस अवैध है।', 'notice'],
    ['कोई अन्य आदेश पारित करें, क्योंकि प्रश्नगत आदेश अवैध है।', 'order'],
  ])('still notes %s', (text, what) => {
    expect(undefinedOnes(text)).toEqual([what])
  })
})
