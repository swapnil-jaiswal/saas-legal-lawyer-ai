// gf40 points 1 and 4: a thing said not to exist needs no definition ("बिना नोटिस", "नोटिस के बिना", "without
// notice", "no notice", "बिना किसी करार / आदेश"), and a bare Hindi नोटिस or निर्णय is an ordinary word ("वाद के निर्णय
// तक", "नोटिस देने का समय नहीं"): only a word that points to a certain one makes it a reference ("उक्त नोटिस",
// "दिनांकित नोटिस", "उपर्युक्त निर्णय"). Invented words only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'
import type { MatterBodyV1 } from './matter'

const paper = (text: string, lang: 'en' | 'hi'): MatterBodyV1 => ({
  ...emptyMatter(), draftLanguage: lang,
  sections: { grounds: { sectionId: 'grounds', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{ rev: 1,
    createdAt: '2099-01-01T00:00:00Z', paragraphs: [{ id: 'g1', text, factIds: [], basis: 'records' }],
    instruction: null, model: null, promptVersion: null }] } } as never,
})
const undefinedOnes = (text: string, lang: 'en' | 'hi'): string[] =>
  notesBeforeDownload({ matter: paper(text, lang), document: 'petition', template: null })
    .filter((note) => note.kind === 'reference_undefined').map((note) => note.detail)

describe('gf40 point 1: a notice, order or agreement said not to exist is no reference', () => {
  it.each([
    ['The suit was filed without notice.', 'en'],
    ['No notice was served on the opposite party.', 'en'],
    ['The land was taken without the notice required by the Act.', 'en'],
    ['The sale was completed without the agreement of the owner.', 'en'],
    ['The parties acted without any agreement or order.', 'en'],
    ['बिना नोटिस कार्रवाई की गई।', 'hi'],
    ['नोटिस के बिना कार्रवाई की गई।', 'hi'],
    ['बिना किसी पूर्व नोटिस के बिजली काटी गई।', 'hi'],
    ['कोई नोटिस नहीं दिया गया।', 'hi'],
    ['नोटिस दिए बिना कार्रवाई की गई।', 'hi'],
    ['बिना किसी करार / आदेश कार्य किया गया।', 'hi'],
  ] as const)('says nothing of %s', (text, lang) => {
    expect(undefinedOnes(text, lang)).toEqual([])
  })
})

describe('gf40 point 4: bare नोटिस and निर्णय are ordinary words in Hindi', () => {
  it.each([
    'वाद के निर्णय तक स्थगन रहेगा।',
    'नोटिस देने का समय नहीं है।',
    'निर्णय की प्रति लगाई गई है।',
  ])('still says nothing of %s', (text) => {
    expect(undefinedOnes(text, 'hi')).toEqual([])
  })

  it.each([
    ['उक्त नोटिस अवैध है।', 'notice'],
    ['दिनांकित नोटिस अवैध है।', 'notice'],
    ['उपर्युक्त निर्णय मनमाना है।', 'judgment'],
    ['उक्त निर्णय मनमाना है।', 'judgment'],
  ] as const)('still notes %s', (text, what) => {
    expect(undefinedOnes(text, 'hi')).toEqual([what])
  })
})
