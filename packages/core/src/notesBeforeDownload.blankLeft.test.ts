// A blank left in a drafted paragraph ("[date]", "______") is noted before the download; blanks a paper rightly goes
// out with are not. Invented words only.
import { describe, expect, it } from 'vitest'
import { notesBeforeDownload } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1, SectionId } from './matter'

const paper = (sectionId: SectionId, text: string): MatterBodyV1 => ({
  ...emptyMatter(),
  sections: { [sectionId]: { sectionId, status: 'approved', currentRev: 1, staleBecause: null, revisions: [{ rev: 1,
    createdAt: '2099-01-01T00:00:00Z', paragraphs: [{ id: 'x1', text, factIds: [], basis: 'records' }],
    instruction: null, model: null, promptVersion: null }] } },
})
const blanks = (sectionId: SectionId, text: string): string[] =>
  notesBeforeDownload({ matter: paper(sectionId, text), document: 'petition', template: null })
    .filter((note) => note.kind === 'blank_left').map((note) => note.sectionId)

describe('notesBeforeDownload: a blank left in a drafted paragraph', () => {
  it.each([
    'The order dated [date] was passed.',
    'A sum of Rs. [amount] was paid.',
    'The order dated ______ was passed.',
    'The notice was issued on __.__.2031.',
    'The claim is for Rs. _______ only.',
    'It was signed by [insert name of officer].',
    'He paid Rs____ and was aged____years.',
    'आदेश दिनांक____को पारित हुआ।',
    'आदेश दिनांक__को पारित हुआ।',
    'The respondent ____.pdf is annexed.',
    'श्री__पुत्र रामदीन ज़ोरवन',
    'वर्ष 20__में आवेदन दिया गया।',
    'संलग्नक copy.pdf के साथ आदेश दिनांक __ का है।',
    'It was heard on __/__/2031.',
    'The order of [ date of order ] was passed.',
    'आदेश दिनांक ______ को पारित किया गया।',
    'आवेदन के साथ रु0 ______ जमा किए गए।',
    'उनकी आयु ____ वर्ष है और वे अनुसं0 ______ में रहते हैं।',
    'आदेश [दिनांक] को पारित किया गया।',
  ])('notes %s', (text) => {
    expect(blanks('facts', text)).toEqual(['facts'])
  })

  it.each([
    'The order dated 4 May 2031 was passed.',
    'The court below said "[sic]" and [the petitioner] was removed.',
    'The suit lies under Order XXX of the Code.',
    'The victim, XXX, is a minor.',
    'In the accompanying Writ Petition No. ______ of 2031 the petitioner seeks relief.',
    'Stay application number: ______',
    'Place: ______ Date: ______',
    'Verified on this ____ day of ______ 2031.',
    'Dated this __________ at __________.',
    'Advocate for the Petitioner ________',
    'Advocate for Respondent No. 1: ______',
    'याचिकाकर्ता के अधिवक्ता ____',
    'रिट याचिका संख्या ______ / 2031 में अंतरिम राहत माँगी गई है।',
    // "सं0" and "सं०" are "संख्या" written short, and the number may follow a hyphen.
    'रिट याचिका सं0 ______ सन् 2031 में अंतरिम राहत माँगी गई है।',
    'वाद सं० ______ विचाराधीन है।',
    'प्रार्थनापत्र संख्या- ____ वर्ष 2031',
    'The order is in order_copy___final.pdf, not in order___two.pdf.',
    'The account ____1234 was closed.',
    'राशि खाता ____१२३४ में जमा की गई।',
    'राशि खाता __१२३४ में जमा की गई।',
    'फाइल नोट__अंतिम.pdf संलग्न है।',
    'फाइल नोट____अंतिम.pdf संलग्न है।',
    'The account XXXXXXXX1234 was frozen.',
  ])('says nothing of %s', (text) => {
    expect(blanks('facts', text)).toEqual([])
  })

  it('reads a very long run in no time', () => {
    const start = performance.now()
    blanks('facts', `x${'_'.repeat(50_000)}y no ${' '.repeat(50_000)}z कोई${' '.repeat(50_000)}आदेश`)
    expect(performance.now() - start).toBeLessThan(1500)
  })

  it('leaves the affidavit and the verification alone', () => {
    expect(blanks('affidavit', 'I, aged ______ years, say on oath.')).toEqual([])
    expect(blanks('verification', 'Verified at ______ that the facts are true.')).toEqual([])
  })
})
