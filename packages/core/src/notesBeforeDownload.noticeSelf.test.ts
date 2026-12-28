// A notice speaks of itself all the time: "the notice", "इस नोटिस". That is no reference to another, undated notice.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1 } from './matter'
import { notesBeforeDownload } from './notesBeforeDownload'

const fires = (text: string, document = 'notice_tpa_106', section = 'notice_body'): boolean => notesBeforeDownload({
  matter: { ...emptyMatter(), sections: { [section]: { inForceRevisionId: 'r1', revisions: [{ id: 'r1',
    createdAt: '2026-12-28T10:00:00.000Z', source: 'advocate', paragraphs: [{ id: 'p1', text, factIds: [] }] }] } } } as unknown as MatterBodyV1,
  document, template: null,
}).some((note) => note.kind === 'reference_undefined' && note.detail === 'notice')

describe('a notice that speaks of itself', () => {
  it.each([
    'अतः आपको यह नोटिस दिया जाता है कि आप दुकान खाली करें।',
    'इस नोटिस की प्राप्ति के पंद्रह दिन के भीतर राशि अदा करें।',
    'अतः इस विधिक नोटिस के माध्यम से आपको सूचित किया जाता है।',
    'प्रस्तुत नोटिस आपको भेजा जा रहा है।',
    'नोटिस की एक प्रति मेरे कार्यालय में सुरक्षित है।',
    'A copy of the notice is retained in my office.',
    'Within fifteen days of receipt of the notice, pay.',
    'This is the first notice being issued to you.', 'Your reply to the legal notice must reach my office.',
    'A copy of the legal notice sent by me is retained.', 'उपर्युक्त सूचना आपको दी जा रही है।',
    'You vacated without prior notice.', 'You gave no previous notice of the increase.', 'This is the last notice to you before suit.',
    'बिना पूर्व सूचना के हटाया गया।', 'बिना किसी पूर्व नोटिस के बिजली काटी गई।', 'वाद दायर करने से पूर्व नोटिस देना आवश्यक है।',
    'If the amount demanded in the notice is not paid, my client will sue.',
  ])('%s', (text) => { expect(fires(text)).toBe(false) })

  it.each([
    'With reference to the said notice, I state.', 'The aforesaid notice was never served.',

    'उक्त नोटिस के अनुसार आपने भुगतान नहीं किया।', 'पूर्वोक्त सूचना का कोई उत्तर नहीं दिया गया।',
    'उक्त विधिक नोटिस तामील हुआ।', 'प्रश्नगत नोटिस अवैध है।', 'आपके नोटिस के कथन अस्वीकार हैं।',
    'The notice under reply is misconceived.', 'I refer to the notice sent by your advocate.',
    'The notice referred to above was duly served.',
    'The notice of your client is misconceived.', 'पहला नोटिस तामील हुआ।', 'पूर्व में नोटिस दिया गया था।', 'उपर्युक्त नोटिस अवैध है।',
    'पूर्व नोटिस का उत्तर नहीं दिया गया।', 'उपरोक्त नोटिस तामील हुआ।', 'मेरे मुवक्किल ने पहले भी नोटिस भेजा था।',
    'आपके अधिवक्ता द्वारा भेजे गए नोटिस का उत्तर यह है।',
  ])('another notice with no date is still noted: %s', (text) => { expect(fires(text)).toBe(true) })

  it('leaves a petition as it was', () => {
    expect(fires('A copy of the notice is annexed.', 'petition', 'facts')).toBe(true)
  })
})
