// The one sentence-end rule: short forms, initials, numbers, English and Hindi stops, and the three callers that
// cut a proposition. Names and passages are invented.
import { describe, expect, it } from 'vitest'
import { propositionFor } from './checks'
import { selfCheckProposition } from './selfCheck'
import { lastSentence, sentenceEndsAt, splitSentences } from './sentences'

const M = '{{cite:abc#p1}}'

// Reporter names ("All.", "Del.") are kept only with a citation context and are tested separately below, together
// with single lowercase letters ("p.") that must end a sentence.
const SHORT_FORM_TOKENS = [
  'Ld.', 'Hon.', "Hon'ble.", 'Addl.', 'Distt.', 'Dist.', 'Dy.', 'Asstt.', 'Asst.', 'Sr.', 'Jr.', 'Adv.', 'Advs.',
  'No.', 'Nos.', 'S.', 'Ss.', 'Sec.', 'Secs.', 'Art.', 'Arts.', 'Cl.', 'O.', 'R.', 'r/w.', 'Vs.', 'vs.', 'v.',
  'viz.', 'i.e.', 'e.g.', 'Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Smt.', 'Shri.', 'Sh.', 'Kum.', 'Govt.', 'Ltd.', 'Pvt.', 'Co.',
  'Corp.', 'Bros.', 'Inc.', 'Jt.', 'Spl.', 'Spl.Jdg.', 'Cr.', 'Crl.', 'Civ.', 'W.P.', 'S.L.P.', 'C.A.', 'Cr.A.',
  'Cr.P.C.', 'C.P.C.', 'I.P.C.', 'B.N.S.', 'B.N.S.S.', 'Ex.', 'Exh.', 'P.', 'pp.', 'para.', 'paras.', 'Vol.', 'Ch.',
  'cf.', 'Id.', 'ibid.', 'Supp.', 'A.I.R.', 'S.C.C.', 'S.C.R.', 'M.P.', 'U.P.', 'H.P.', 'J.&K.', 'P.&H.',
]

const propOf = (text: string): string => propositionFor(text, text.indexOf(M))
const selfOf = (text: string): string => {
  const at = text.indexOf(M)
  return selfCheckProposition(text, at, at + M.length)
}

describe('a quotation is not cut at a short form', () => {
  it('keeps the Ld. Counsel sentence whole in propositionFor and selfCheckProposition', () => {
    const text = `The notice was late. It is not the case of the Ld. Counsel that notice is required ${M}.`
    expect(propOf(text)).toBe('It is not the case of the Ld. Counsel that notice is required.')
    expect(selfOf(text)).toBe('It is not the case of the Ld. Counsel that notice is required.')
  })

  it.each(SHORT_FORM_TOKENS)('keeps the words either side of %s', (form) => {
    const text = `Earlier words. The Board of Quillmere ${form} in the order relied on ${M} and it stood. Next.`
    expect(propOf(text)).toBe(`The Board of Quillmere ${form} in the order relied on and it stood.`)
    expect(selfOf(text)).toBe(`The Board of Quillmere ${form} in the order relied on and it stood.`)
  })

  it.each(['Ld.', 'Hon.', 'Addl.', 'Distt.', 'Dy.', 'Asstt.', 'Sr.', 'Jr.', 'Adv.', 'Sec.', 'Art.', 'Cl.',
    'vs.', 'v.', 'viz.', 'i.e.', 'e.g.', 'Mr.', 'Dr.', 'Smt.', 'Govt.', 'Ltd.', 'Pvt.', 'Co.', 'Inc.', 'Spl.Jdg.',
    'Cr.P.C.', 'B.N.S.', 'Exh.', 'pp.', 'para.', 'Vol.', 'cf.', 'ibid.', 'A.I.R.', 'S.C.C.', 'J.&K.'])(
    'is case-insensitive for %s', (form) => {
      const lower = form.toLowerCase()
      const text = `Earlier words. The Board of Quillmere ${lower} in the order relied on ${M} and it stood. Next.`
      expect(propOf(text)).toBe(`The Board of Quillmere ${lower} in the order relied on and it stood.`)
    })

  it('keeps single capital initials together', () => {
    const text = `Earlier words. This is a case of A. K. Quillmere, held ${M} here. Next.`
    expect(propOf(text)).toBe('This is a case of A. K. Quillmere, held here.')
    expect(selfOf(text)).toBe('This is a case of A. K. Quillmere, held here.')
  })

  it('never splits a number or a section reference', () => {
    const text = `Earlier words. The sum was 1.5 lakh and S. 138 applied to it ${M}. Next.`
    expect(propOf(text)).toBe('The sum was 1.5 lakh and S. 138 applied to it.')
    expect(selfOf(text)).toBe('The sum was 1.5 lakh and S. 138 applied to it.')
  })
})

describe('a sentence ending in etc.', () => {
  it('keeps going before a lower-case word', () => {
    const text = `Earlier words. The reminder etc. in the order was served ${M}. Next.`
    expect(propOf(text)).toBe('The reminder etc. in the order was served.')
    expect(selfOf(text)).toBe('The reminder etc. in the order was served.')
  })

  it('ends before a capital letter', () => {
    const text = `The reminder etc. The Court held ${M} and costs follow. Next.`
    expect(propOf(text)).toBe('The Court held and costs follow.')
    expect(selfOf(text)).toBe('The Court held and costs follow.')
    expect(splitSentences(text)).toEqual(['The reminder etc.', 'The Court held ' + M + ' and costs follow.', 'Next.'])
  })
})

describe('Hindi and mixed-script sentences', () => {
  it('splits two Hindi sentences at the danda', () => {
    expect(splitSentences('पहला वाक्य। दूसरा वाक्य।')).toEqual(['पहला वाक्य।', 'दूसरा वाक्य।'])
  })

  it('takes only the Hindi sentence holding the citation', () => {
    const text = `पहला वाक्य। दूसरा वाक्य नहीं है। नोटिस ज़रूरी है ${M}। चौथा वाक्य।`
    expect(propOf(text)).toBe('नोटिस ज़रूरी है।')
    expect(selfOf(text)).toBe('नोटिस ज़रूरी है।')
  })

  it('splits a mixed English and Hindi paragraph at both stops', () => {
    const text = 'The notice was late. यह नोटिस ज़रूरी है। It is not the case of the Ld. Counsel that notice is required ' +
      `${M}. अगला वाक्य।`
    expect(propOf(text)).toBe('It is not the case of the Ld. Counsel that notice is required.')
    expect(selfOf(text)).toBe('It is not the case of the Ld. Counsel that notice is required.')
    expect(splitSentences(text)).toHaveLength(4)
  })

  it('ends a sentence at ? and ! and at the double danda', () => {
    const q = 'Was notice required?'
    const e = 'Notice was required!'
    const d = 'वाक्य॥'
    expect(sentenceEndsAt(q, q.indexOf('?'))).toBe(true)
    expect(sentenceEndsAt(e, e.indexOf('!'))).toBe(true)
    expect(sentenceEndsAt(d, d.indexOf('॥'))).toBe(true)
  })
})

describe('lastSentence', () => {
  it('returns the last sentence, or nothing for empty text', () => {
    expect(lastSentence('First one here. Second one there.')).toBe('Second one there.')
    expect(lastSentence('')).toBe('')
  })
})

describe('leading quote marks and & before a stop', () => {
  // Decision (bug 28 review HIGH): the word read before a stop strips a leading quote, apostrophe or &, so
  // 'Dr. Quill', 'A. K. Quill' and &Co. stay whole.
  it.each([
    [`It is not the case of 'Dr. Quill' that notice is required`, `It is not the case of 'Dr. Quill' that notice is required.`],
    [`It is not the case of 'A. K. Quill' that notice is required`,
      `It is not the case of 'A. K. Quill' that notice is required.`],
    ['It is not shown that Quill &Co. Selk gave notice', 'It is not shown that Quill &Co. Selk gave notice.'],
    [`It is not the case of \u2019Dr. Quill\u2019 that notice is required`,
      `It is not the case of \u2019Dr. Quill\u2019 that notice is required.`],
  ])('keeps %s whole', (sentence, expected) => {
    const text = `Earlier words. ${sentence} ${M}. Next.`
    expect(propOf(text)).toBe(expected)
    expect(selfOf(text)).toBe(expected)
  })
})

describe('ordinary words end a sentence', () => {
  // Decision (bug 28 review HIGH/MEDIUM): case-insensitive short forms must not swallow ordinary prose; reporter
  // names and single letters need context. Lower-case "no." and "nos." are always held as main did (bug 28 round 4
  // HIGH 1), so "He was served or no." no longer ends a sentence.
  it.each(['There was no reply at all.', 'There was no reply in all.', 'He did not give his id.',
    'He did not sub.', 'It was not his pet.', 'He was not mad.',
    'The file was at p.', 'The file was to r.', 'The file was in s.', 'The file was on o.'])(
    'ends at %s', (sentence) => {
      const text = `${sentence} The claim stands ${M}.`
      expect(propOf(text)).toBe('The claim stands.')
      expect(selfOf(text)).toBe('The claim stands.')
    })

  it.each([
    ['The report was (2020) 3 All. 45 and relied on', 'The report was (2020) 3 All. 45 and relied on.'],
    ['The report was AIR 1990 Del. 12 and relied on', 'The report was AIR 1990 Del. 12 and relied on.'],
    ['Id. at 4 was relied on', 'Id. at 4 was relied on.'],
  ])('keeps a cited reporter form whole: %s', (sentence, expected) => {
    const text = `Earlier words. ${sentence} ${M}. Next.`
    expect(propOf(text)).toBe(expected)
    expect(selfOf(text)).toBe(expected)
  })
})

describe('a sentence start after a stop with or without a space', () => {
  // Decision (bug 28 review MEDIUM): the same span rule serves propositionFor and selfCheckProposition; a danda
  // starts the next sentence with or without whitespace, and closing quotes and brackets belong to the sentence
  // before the start.
  it('starts a new Hindi sentence at a danda with no space in both callers', () => {
    const text = `नोटिस नहीं दिया।नोटिस ज़रूरी है ${M}।`
    expect(propOf(text)).toBe('नोटिस ज़रूरी है।')
    expect(selfOf(text)).toBe('नोटिस ज़रूरी है।')
  })

  it('keeps a Hindi sentence whole after a closing bracket and danda in both callers', () => {
    // Decision (bug 28 round 5 MEDIUM 1): Devanagari after a closing mark continues by default, as English does,
    // so a bracketed aside ending in a danda no longer cuts the sentence ("(See the order.) The claim stands" is
    // whole too).
    const text = `(…नहीं है।) अदालत ने माना ${M}।`
    expect(propOf(text)).toBe('(…नहीं है।) अदालत ने माना।')
    expect(selfOf(text)).toBe('(…नहीं है।) अदालत ने माना।')
  })

  it.each([
    [`Earlier words. The Court said "no." The claim stands ${M}. Next.`,
      `The Court said "no." The claim stands.`],
    [`Earlier words. (See the order.) The claim stands ${M}. Next.`,
      `(See the order.) The claim stands.`],
  ])('keeps a capital or digit after a closing mark in the same sentence: %s', (text, expected) => {
    // Decision (bug 28 round 4 HIGH 3): a capital or digit after a closing quote or bracket does not cut by itself,
    // matching main P, which kept these whole.
    expect(propOf(text)).toBe(expected)
    expect(selfOf(text)).toBe(expected)
  })
})

describe('a stop inside an open quotation does not end the sentence', () => {
  // Decision (bug 28 review MEDIUM): a danda or full stop inside quoted words that go on must not cut the sentence
  // and lose its lead-in such as "did not hold".
  it('keeps a Hindi sentence with a danda inside its quotation whole', () => {
    const text = `अदालत ने यह नहीं माना कि "नोटिस ज़रूरी है। खर्चा देय है" ${M}।`
    expect(propOf(text)).toBe('अदालत ने यह नहीं माना कि "नोटिस ज़रूरी है। खर्चा देय है"।')
    expect(selfOf(text)).toBe('अदालत ने यह नहीं माना कि "नोटिस ज़रूरी है। खर्चा देय है"।')
  })

  it('keeps an English sentence with a full stop inside its quotation whole', () => {
    const text = `He did not hold that "notice is required. Costs follow" ${M}. Next.`
    const expected = 'He did not hold that "notice is required. Costs follow".'
    expect(propOf(text)).toBe(expected)
    expect(selfOf(text)).toBe(expected)
  })
})

describe('Hindi short forms and initials', () => {
  // Decision (bug 28 review MEDIUM): Hindi titles and a single Devanagari letter with its matras before a stop do
  // not end a sentence.
  it.each([
    [`It is not the case of डॉ. क्विल that notice is required ${M}.`,
      'It is not the case of डॉ. क्विल that notice is required.'],
    [`यह नहीं कहा गया कि मो. क्विल ने नोटिस दिया ${M}।`,
      'यह नहीं कहा गया कि मो. क्विल ने नोटिस दिया।'],
    [`यह ए. के. क्विल का कहना है कि नोटिस ज़रूरी है ${M}।`,
      'यह ए. के. क्विल का कहना है कि नोटिस ज़रूरी है।'],
  ])('keeps %s whole', (text, expected) => {
    expect(propOf(text)).toBe(expected)
    expect(selfOf(text)).toBe(expected)
  })
})

describe('bug 28 third-round review cases', () => {
  // Decision: a stop that is ambiguous KEEPS THE SENTENCE WHOLE; a cut that drops "not"/"नहीं" is the worst outcome.
  it.each([
    ['It is not held under s. 138 that notice is required', 'It is not held under s. 138 that notice is required.'],
    ['It is not the case under O. 7 r. 11 that notice is required',
      'It is not the case under O. 7 r. 11 that notice is required.'],
    ['It was not held at p. 12 that notice was served', 'It was not held at p. 12 that notice was served.'],
    ['It is not the case that respondent no. A-1 gave notice',
      'It is not the case that respondent no. A-1 gave notice.'],
    ['It is not the case that respondent no. 5 gave notice',
      'It is not the case that respondent no. 5 gave notice.'],
    ['It was not held by the Del. High Court that notice is required',
      'It was not held by the Del. High Court that notice is required.'],
    ['It was not held by the All. High Court that notice is required',
      'It was not held by the All. High Court that notice is required.'],
    ['It was not held by the Raj. H.C. that notice is required',
      'It was not held by the Raj. H.C. that notice is required.'],
    ['It was not held in (1990) 2 Mad. L.J. 45 that notice was required',
      'It was not held in (1990) 2 Mad. L.J. 45 that notice was required.'],
    ['It was not held in (1990) 2 Bom. L.R. 9 that notice was required',
      'It was not held in (1990) 2 Bom. L.R. 9 that notice was required.'],
    ['It was not held by the dist. judge that notice is required',
      'It was not held by the dist. judge that notice is required.'],
    ['IT IS NOT HELD BY THE DIST. JUDGE THAT NOTICE IS REQUIRED',
      'IT IS NOT HELD BY THE DIST. JUDGE THAT NOTICE IS REQUIRED.'],
    ['It was not held in 1990 ALL. 45 that notice is required',
      'It was not held in 1990 ALL. 45 that notice is required.'],
    ['It was held in Sup. Ct. that notice was not served',
      'It was held in Sup. Ct. that notice was not served.'],
    ['It was not held (see the order.) that notice is required',
      'It was not held (see the order.) that notice is required.'],
    [`He did not hold that 'notice is required. Costs follow'`, `He did not hold that 'notice is required. Costs follow'.`],
    ['The goods were not sold etc. 5 bags were short', 'The goods were not sold etc. 5 bags were short.'],
  ])('keeps %s whole', (sentence, expected) => {
    const text = `Earlier words. ${sentence} ${M}. Next.`
    expect(propOf(text)).toBe(expected)
    expect(selfOf(text)).toBe(expected)
  })

  it('keeps the Hindi quoted danda sentences whole in both callers', () => {
    for (const [sentence, expected] of [
      [`अदालत ने "नोटिस ज़रूरी है।" नहीं माना`, `अदालत ने "नोटिस ज़रूरी है।" नहीं माना।`],
      [`अदालत ने "नोटिस ज़रूरी है।" ${M} नहीं माना।`, `अदालत ने "नोटिस ज़रूरी है।" नहीं माना।`],
    ] as const) {
      const text = sentence.includes(M) ? sentence : `${sentence} ${M}।`
      expect(propOf(text)).toBe(expected)
      expect(selfOf(text)).toBe(expected)
    }
  })

  it.each([
    [`He said 'notice was not given.' The claim stands ${M}. Costs follow. Next one.`,
      `He said 'notice was not given.' The claim stands.`],
    [`The Court did not say 'no.' The Court held ${M}. Another point was not argued.`,
      `The Court did not say 'no.' The Court held.`],
    [`The pipe was 5" wide. Notice was not given. The claim stands ${M}. Costs follow.`, 'The claim stands.'],
    [`The Court said "notice was not served."Then it dismissed ${M}.`,
      `The Court said "notice was not served."Then it dismissed.`],
    ['The claim was not proved!The Court ' + `${M} held.`, 'The claim was not proved!The Court held.'],
  ])('does not swallow the next sentence: %s', (text, expected) => {
    // Decision (bug 28 round 4 HIGH 2 and HIGH 3): a full stop, question or exclamation mark ends a sentence only
    // when whitespace follows any closing marks; a danda at once. A capital after a closing mark stays in the
    // sentence, as main P kept it.
    expect(propOf(text)).toBe(expected)
    expect(selfOf(text)).toBe(expected)
  })

  it('ends a Hindi sentence at a full stop after a verb in both callers', () => {
    const text = `नोटिस ज़रूरी नहीं है. अदालत ने माना ${M}।`
    expect(propOf(text)).toBe('अदालत ने माना।')
    expect(selfOf(text)).toBe('अदालत ने माना।')
  })

  it('keeps two-letter Hindi initials whole in both callers', () => {
    const text = `यह नहीं कहा गया कि एस. के. क्विल ने नोटिस दिया ${M}।`
    expect(propOf(text)).toBe('यह नहीं कहा गया कि एस. के. क्विल ने नोटिस दिया।')
    expect(selfOf(text)).toBe('यह नहीं कहा गया कि एस. के. क्विल ने नोटिस दिया।')
  })
})

describe('bug 28 fourth-round review cases', () => {
  // Decision: every case quoted in the three reviews. A stop that is ambiguous keeps the sentence whole; a cut that
  // loses a "not"/"नहीं" is the worst outcome. Main's results are matched or exceeded (never shorter), apart from
  // the intended danda sentence start.
  it.each([
    [`It is not shown that M/s Quill&Co. paid the dues ${M}.`, `It is not shown that M/s Quill&Co. paid the dues.`],
    [`It is not shown that Quill&Co. Selk gave notice ${M}.`, `It is not shown that Quill&Co. Selk gave notice.`],
    [`It is not shown that R&B. Selk gave notice ${M}.`, `It is not shown that R&B. Selk gave notice.`],
    [`It is not the case that A&B. Quill gave notice ${M}.`, `It is not the case that A&B. Quill gave notice.`],
    [`It is not the view of the Bom. HC that notice is required ${M}.`, `It is not the view of the Bom. HC that notice is required.`],
    [`It is not the view of the Del. HC that notice is required ${M}.`, `It is not the view of the Del. HC that notice is required.`],
    [`It is not the view of the Raj. HC that notice is required ${M}.`, `It is not the view of the Raj. HC that notice is required.`],
    [`It is not the view of the Del. H.C. that notice is required ${M}.`, `It is not the view of the Del. H.C. that notice is required.`],
    [`It was not held by the Bom. HC that notice is required ${M}.`, `It was not held by the Bom. HC that notice is required.`],
    [`It was not held by the Del. HC that notice is required ${M}.`, `It was not held by the Del. HC that notice is required.`],
    [`It was not held by the Raj. HC that notice is required ${M}.`, `It was not held by the Raj. HC that notice is required.`],
    [`It was not held in 1990 Bom. LR 45 that notice is required ${M}.`, `It was not held in 1990 Bom. LR 45 that notice is required.`],
    [`यह नहीं माना गया कि म. प्र. सरकार ने नोटिस दिया ${M}।`, `यह नहीं माना गया कि म. प्र. सरकार ने नोटिस दिया।`],
    [`यह नहीं माना गया कि उ.प्र. सरकार ने नोटिस दिया ${M}।`, `यह नहीं माना गया कि उ.प्र. सरकार ने नोटिस दिया।`],
    [`यह नहीं माना गया कि प्रो. क्विल ने नोटिस दिया ${M}।`, `यह नहीं माना गया कि प्रो. क्विल ने नोटिस दिया।`],
    [`यह नहीं माना गया कि न्या. क्विल ने नोटिस दिया ${M}।`, `यह नहीं माना गया कि न्या. क्विल ने नोटिस दिया।`],
    [`यह नहीं माना गया कि ए.के. क्विल ने नोटिस दिया ${M}।`, `यह नहीं माना गया कि ए.के. क्विल ने नोटिस दिया।`],
    [`यह नहीं माना गया कि एन.आई. क्विल ने नोटिस दिया ${M}।`, `यह नहीं माना गया कि एन.आई. क्विल ने नोटिस दिया।`],
    [`यह नहीं माना गया कि डब्ल्यू. क्विल ने नोटिस दिया ${M}।`, `यह नहीं माना गया कि डब्ल्यू. क्विल ने नोटिस दिया।`],
    [`उसने नोटिस दी. अदालत ने माना ${M}.`, `अदालत ने माना.`],
    [`अनुमति नहीं दी. अदालत ने माना ${M}.`, `अदालत ने माना.`],
    [`नोटिस नहीं दी. अदालत ने माना ${M}.`, `अदालत ने माना.`],
    [`अनुमति नहीं ली. अदालत ने माना ${M}.`, `अदालत ने माना.`],
    [`अनुमति नहीं की. अदालत ने माना ${M}.`, `अदालत ने माना.`],
    [`नोटिस नहीं दे. अदालत ने माना ${M}.`, `अदालत ने माना.`],
    [`He came at 5 p.m. The claim stands ${M}.`, `The claim stands.`],
    [`पहला वाक्य।"दूसरा वाक्य" कहा ${M}।`, `"दूसरा वाक्य" कहा।`],
    [`पहला वाक्य नहीं।"दूसरा वाक्य" कहा ${M}।`, `"दूसरा वाक्य" कहा।`],
    [`The Court did not say 'no.' The Court held ${M}.`, `The Court did not say 'no.' The Court held.`],
    [`He said no. The claim stands ${M}.`, `He said no. The claim stands.`],
    [`It is not held in 'Dr. Quill' that notice is required ${M}.`, `It is not held in 'Dr. Quill' that notice is required.`],
    [`It is not held in 'Mr. Quill' that notice is required ${M}.`, `It is not held in 'Mr. Quill' that notice is required.`],
    [`It is not held in 'Shri. Quill' that notice is required ${M}.`, `It is not held in 'Shri. Quill' that notice is required.`],
    [`It is not held in 'Pvt. Ltd.' that notice is required ${M}.`, `It is not held in 'Pvt. Ltd.' that notice is required.`],
    [`It is not in 'S. 138' that notice is required ${M}.`, `It is not in 'S. 138' that notice is required.`],
    [`It is not the case of O'B. Quill that notice is required ${M}.`, `It is not the case of O'B. Quill that notice is required.`],
    [`It is not the case of 'A. K. Quill' that notice is required ${M}.`, `It is not the case of 'A. K. Quill' that notice is required.`],
    [`It is not the entry at 'no. 5' that binds ${M}.`, `It is not the entry at 'no. 5' that binds.`],
    [`It is not held in ‘Dr. Quill’ that notice is required ${M}.`, `It is not held in ‘Dr. Quill’ that notice is required.`],
    [`It is not shown that the no. of days exceeded thirty ${M}.`, `It is not shown that the no. of days exceeded thirty.`],
    [`It is not the case that respondent no. II gave notice ${M}.`, `It is not the case that respondent no. II gave notice.`],
    [`It is not the case that complaint no. CC 12 of 2020 is pending ${M}.`, `It is not the case that complaint no. CC 12 of 2020 is pending.`],
    [`It is not the case that respondent no. WP/12/2020 gave notice ${M}.`, `It is not the case that respondent no. WP/12/2020 gave notice.`],
    [`It is not the case that vehicle no. HR26 1234 was served with notice ${M}.`, `It is not the case that vehicle no. HR26 1234 was served with notice.`],
    [`It is not the case that application no. #123 is pending ${M}.`, `It is not the case that application no. #123 is pending.`],
    [`It is not the case that entry no. ___ is pending ${M}.`, `It is not the case that entry no. ___ is pending.`],
    [`It is not the case that item no. two was served ${M}.`, `It is not the case that item no. two was served.`],
    [`It is not the case that item no. [1] was served ${M}.`, `It is not the case that item no. [1] was served.`],
    [`It is not the case in suit no. CS/12/2020 that notice is required ${M}.`, `It is not the case in suit no. CS/12/2020 that notice is required.`],
    [`It is not the case in appeal no. XII of 2020 that notice is required ${M}.`, `It is not the case in appeal no. XII of 2020 that notice is required.`],
    [`It is not the case that vehicle no. DL3C1234 was served with notice ${M}.`, `It is not the case that vehicle no. DL3C1234 was served with notice.`],
    [`It is not the case that respondent nos. A and B that notice is required ${M}.`, `It is not the case that respondent nos. A and B that notice is required.`],
    [`It is not the case that rent, tax etc., were paid ${M}.`, `It is not the case that rent, tax etc., were paid.`],
    [`It is not the case that Quill Estt., Varnal gave notice ${M}.`, `It is not the case that Quill Estt., Varnal gave notice.`],
    [`It is not shown at https://x.in/?id=5 that notice was given ${M}.`, `It is not shown at https://x.in/?id=5 that notice was given.`],
    [`It is not the case that Quill&Co. Selk gave notice ${M}.`, `It is not the case that Quill&Co. Selk gave notice.`],
    [`The plea that "notice is required." Hon'ble Court did not accept ${M}.`, `The plea that "notice is required." Hon'ble Court did not accept.`],
    [`It was not (sic!) Quill who gave notice ${M}.`, `It was not (sic!) Quill who gave notice.`],
    [`It is not the case that Quill (Decd.) Through LRs gave notice ${M}.`, `It is not the case that Quill (Decd.) Through LRs gave notice.`],
    [`अदालत ने यह नहीं माना (देखें आदेश।) कि नोटिस ज़रूरी है ${M}।`, `अदालत ने यह नहीं माना (देखें आदेश।) कि नोटिस ज़रूरी है।`],
    [`It is not held under s. 138 that notice is required ${M}.`, `It is not held under s. 138 that notice is required.`],
    [`It is not the case under O. 7 r. 11 that notice is required ${M}.`, `It is not the case under O. 7 r. 11 that notice is required.`],
    [`It was not held at p. 12 that notice was served ${M}.`, `It was not held at p. 12 that notice was served.`],
    [`It is not the case that respondent no. A-1 gave notice ${M}.`, `It is not the case that respondent no. A-1 gave notice.`],
    [`It is not the case that respondent no. 5 gave notice ${M}.`, `It is not the case that respondent no. 5 gave notice.`],
    [`It was not held by the Del. High Court that notice is required ${M}.`, `It was not held by the Del. High Court that notice is required.`],
    [`It was not held by the All. High Court that notice is required ${M}.`, `It was not held by the All. High Court that notice is required.`],
    [`It was not held by the Raj. H.C. that notice is required ${M}.`, `It was not held by the Raj. H.C. that notice is required.`],
    [`It was not held in (1990) 2 Mad. L.J. 45 that notice was required ${M}.`, `It was not held in (1990) 2 Mad. L.J. 45 that notice was required.`],
    [`It was not held in (1990) 2 Bom. L.R. 9 that notice was required ${M}.`, `It was not held in (1990) 2 Bom. L.R. 9 that notice was required.`],
    [`It was not held by the dist. judge that notice is required ${M}.`, `It was not held by the dist. judge that notice is required.`],
    [`IT IS NOT HELD BY THE DIST. JUDGE THAT NOTICE IS REQUIRED ${M}.`, `IT IS NOT HELD BY THE DIST. JUDGE THAT NOTICE IS REQUIRED.`],
    [`It was not held in 1990 ALL. 45 that notice is required ${M}.`, `It was not held in 1990 ALL. 45 that notice is required.`],
    [`It was held in Sup. Ct. that notice was not served ${M}.`, `It was held in Sup. Ct. that notice was not served.`],
    [`It was not held (see the order.) that notice is required ${M}.`, `It was not held (see the order.) that notice is required.`],
    [`He did not hold that 'notice is required. Costs follow' ${M}.`, `He did not hold that 'notice is required. Costs follow'.`],
    [`The goods were not sold etc. 5 bags were short ${M}.`, `The goods were not sold etc. 5 bags were short.`],
    [`It is not the case of the Ld. Counsel that notice is required ${M}.`, `It is not the case of the Ld. Counsel that notice is required.`],
    [`It is not the case of the Ld. Add. Sessions Judge that notice is required ${M}.`, `It is not the case of the Ld. Add. Sessions Judge that notice is required.`],
    [`It is not the case of Corpn. Quill that notice is required ${M}.`, `It is not the case of Corpn. Quill that notice is required.`],
    [`It is not the case of Mt. Quill that notice is required ${M}.`, `It is not the case of Mt. Quill that notice is required.`],
    [`It is not the case of SLP. Quill that notice is required ${M}.`, `It is not the case of SLP. Quill that notice is required.`],
    [`It is not the case of V/s. Quill that notice is required ${M}.`, `It is not the case of V/s. Quill that notice is required.`],
    [`It is not the case of u/ss. Quill that notice is required ${M}.`, `It is not the case of u/ss. Quill that notice is required.`],
    [`It was not held by the dist. court that notice is required ${M}.`, `It was not held by the dist. court that notice is required.`],
    [`It is not held under Cr.PC. s. 482 that notice is required ${M}.`, `It is not held under Cr.PC. s. 482 that notice is required.`],
    [`It is not the case of Ld. APP. that notice is required ${M}.`, `It is not the case of Ld. APP. that notice is required.`],
    [`It is not the case under O. VII r. XI that notice is required ${M}.`, `It is not the case under O. VII r. XI that notice is required.`],
    [`It is not held under s. II that notice is required ${M}.`, `It is not held under s. II that notice is required.`],
    [`It is not the case of Mr./Ms. Quill that notice is required ${M}.`, `It is not the case of Mr./Ms. Quill that notice is required.`],
    [`Earlier words. The Court said "no." The claim stands ${M}. Next.`, `The Court said "no." The claim stands.`],
    [`Earlier words. (See the order.) The claim stands ${M}. Next.`, `(See the order.) The claim stands.`],
    [`The Court said "notice was not served."Then it dismissed ${M}.`, `The Court said "notice was not served."Then it dismissed.`],
    [`The claim was not proved!The Court ${M} held.`, `The claim was not proved!The Court held.`],
    [`He said 'notice was not given.' The claim stands ${M}. Costs follow. Next one.`, `He said 'notice was not given.' The claim stands.`],
    [`The pipe was 5" wide. Notice was not given. The claim stands ${M}. Costs follow.`, `The claim stands.`],
    [`नोटिस ज़रूरी नहीं है. अदालत ने माना ${M}।`, `अदालत ने माना।`],
    [`नोटिस नहीं दिया।नोटिस ज़रूरी है ${M}।`, `नोटिस ज़रूरी है।`],
    [`(…नहीं है।) अदालत ने माना ${M}।`, `(…नहीं है।) अदालत ने माना।`],
    [`अदालत ने "नोटिस ज़रूरी है।" ${M} नहीं माना।`, `अदालत ने "नोटिस ज़रूरी है।" नहीं माना।`],
    [`अदालत ने "नोटिस ज़रूरी है।" नहीं माना ${M}।`, `अदालत ने "नोटिस ज़रूरी है।" नहीं माना।`],
  ])('keeps %s whole in both callers', (text, expected) => {
    expect(propOf(text)).toBe(expected)
    expect(selfOf(text)).toBe(expected)
  })

  it('keeps an ellipsis inside the sentence whole in propositionFor', () => {
    const text = `It is not held... that notice is required ${M}.`
    expect(propOf(text)).toBe('It is not held... that notice is required.')
    expect(selfOf(text)).toBe('It is not held. that notice is required.')
  })
})

describe('round 5 review findings', () => {
  // Decision (bug 28 round 5 MEDIUM 1): Devanagari after a closing bracket or quote continues the sentence by
  // default, as English does, even when the parenthetical ends in ! ? or danda (main P kept these whole and kept
  // the lead-in "नहीं").
  it.each([
    [`यह नहीं (देखें आदेश!) माना गया कि नोटिस दिया गया ${M}।`, `यह नहीं (देखें आदेश!) माना गया कि नोटिस दिया गया।`],
    [`अदालत ने यह नहीं माना कि Mr. Quill ने नोटिस (sic!) दिया ${M}.`, `अदालत ने यह नहीं माना कि Mr. Quill ने नोटिस (sic!) दिया.`],
    [`अपीलकर्ता ने यह नहीं बताया (देखें पत्र!) नोटिस कब मिला ${M}।`, `अपीलकर्ता ने यह नहीं बताया (देखें पत्र!) नोटिस कब मिला।`],
    [`It was not held that J.&K. Bank ने (देखें आदेश!) नोटिस दिया in the matter ${M}.`,
      `It was not held that J.&K. Bank ने (देखें आदेश!) नोटिस दिया in the matter.`],
  ])('keeps Devanagari after a closing mark whole in both callers: %s', (text, expected) => {
    expect(propOf(text)).toBe(expected)
    expect(selfOf(text)).toBe(expected)
  })

  // Decision (bug 28 round 5 LOW 2): the roman-numeral test applies only to reference letters (O., s., p., r.),
  // so an ordinary English sentence "at all. I have..." still ends at "all." as main did.
  it('ends an English sentence after a reporter-like word with no citation context', () => {
    const text = `It was not held at all. I have considered the record ${M}.`
    expect(propOf(text)).toBe('I have considered the record.')
    expect(selfOf(text)).toBe('I have considered the record.')
  })
})

describe('scan 6 H1: a one-letter Hindi word before a Latin full stop ends the sentence', () => {
  // Decision: a Devanagari single-letter word is an initial only inside an initial sequence ("ए. के."), never when
  // it stands alone before a full stop; "में. ने. से. को. के. का. तो. भी. ही. जो." end a sentence.
  it.each(['में', 'ने', 'से', 'को', 'के', 'का', 'तो', 'भी', 'ही', 'जो'])('ends at %s.', (word) => {
    const text = `पहला वाक्य ${word}. दूसरा वाक्य ${M}।`
    expect(splitSentences(text)).toEqual([`पहला वाक्य ${word}.`, `दूसरा वाक्य ${M}।`])
    expect(propOf(text)).toBe('दूसरा वाक्य।')
    expect(selfOf(text)).toBe('दूसरा वाक्य।')
  })

  it('splits a Hindi sentence ending in में. from the next', () => {
    expect(splitSentences('नोटिस घर में. अदालत ने माना।')).toEqual(['नोटिस घर में.', 'अदालत ने माना।'])
  })
})

describe('scan 6 M2: add. and app. hold only as citation titles after Ld.', () => {
  it.each([
    ['The Court will add. The next sentence stands.', ['The Court will add.', 'The next sentence stands.']],
    ['The Court opened the app. The order followed.', ['The Court opened the app.', 'The order followed.']],
  ])('ends a sentence at %s', (text, expected) => {
    expect(splitSentences(text)).toEqual(expected)
  })

  it('still keeps Ld. Add. Sessions Judge and Ld. APP. whole', () => {
    for (const text of ['It is not the case of the Ld. Add. Sessions Judge that notice is required.',
      'It is not the case of Ld. APP. that notice is required.']) {
      expect(splitSentences(text)).toEqual([text])
    }
  })
})

describe('performance', () => {
  it('cuts a 50,000-character paragraph in under 200 ms', () => {
    const sentence = 'The Board of Quillmere Ld. Counsel held that नोटिस ज़रूरी है {{cite:abc#p1}}। '
    const paragraph = sentence.repeat(Math.ceil(50000 / sentence.length))
    expect(paragraph.length).toBeGreaterThanOrEqual(50000)
    const started = performance.now()
    const result = propositionFor(paragraph, paragraph.indexOf(M))
    const elapsed = performance.now() - started
    expect(result).toBe('The Board of Quillmere Ld. Counsel held that नोटिस ज़रूरी है।')
    expect(elapsed).toBeLessThan(200)
  })

  it('builds the sentence index once for 782 markers in 50,000 characters', () => {
    // Decision (bug 28 round 4 MEDIUM 7): the sentence index is built once per text and cached, not rebuilt for
    // every marker. The marker count is above 782; main takes seconds, this stays well under half a second.
    const sentence = `The Board held that notice was required ${M}. `
    const paragraph = sentence.repeat(Math.ceil(50000 / sentence.length)).slice(0, 50000)
    const markers: number[] = []
    for (let at = paragraph.indexOf(M); at >= 0; at = paragraph.indexOf(M, at + 1)) markers.push(at)
    expect(markers.length).toBeGreaterThanOrEqual(782)
    const started = performance.now()
    for (const at of markers) expect(propositionFor(paragraph, at)).toBe('The Board held that notice was required.')
    for (const at of markers) selfCheckProposition(paragraph, at, at + M.length)
    expect(performance.now() - started).toBeLessThan(500)
  })
})

describe('scan 6 46c H1: Hindi initials before a name and list marks do not end a sentence', () => {
  it.each([
    ['ए', `यह ए. क्विल का कहना है कि नोटिस ज़रूरी है ${M}।`],
    ['व', `यह नहीं कहा गया कि व. क्विल ने नोटिस दिया ${M}।`],
    ['के', `यह के. क्विल का कहना है कि नोटिस ज़रूरी है ${M}।`],
  ])('keeps the initial %s before a name in one sentence', (_letter, text) => {
    expect(splitSentences(text)).toEqual([text])
    expect(propOf(text)).toBe(text.replace(` ${M}`, ''))
    expect(selfOf(text)).toBe(text.replace(` ${M}`, '').replace(/।$/u, '।'))
  })

  it('keeps न. before a number in one sentence', () => {
    const text = `यह न. 5 में दर्ज है ${M}।`
    expect(splitSentences(text)).toEqual([text])
  })

  it('keeps the list marks क. ख. ग. inside the enumeration', () => {
    const text = 'आधार इस प्रकार हैं: क. नोटिस नहीं दी गई. ख. आदेश अवैध है. ग. अदालत ने माना।'
    expect(splitSentences(text)).toEqual(['आधार इस प्रकार हैं: क. नोटिस नहीं दी गई.', 'ख. आदेश अवैध है.', 'ग. अदालत ने माना।'])
  })

  it('keeps the negation in the proposition and self-check for व. क्विल', () => {
    const text = `यह नहीं कहा गया कि व. क्विल ने नोटिस दिया ${M}।`
    expect(propOf(text)).toBe('यह नहीं कहा गया कि व. क्विल ने नोटिस दिया।')
    expect(selfOf(text)).toBe('यह नहीं कहा गया कि व. क्विल ने नोटिस दिया।')
  })
})

describe('scan 6 46c M2: legal titles and appeal short forms do not end a sentence', () => {
  it.each([
    'The record is at App. No. 45 of the paper book and it is admitted.',
    'The Add. Sessions Judge heard the matter and reserved orders.',
    'The learned Add. Sessions Judge heard the matter and reserved orders.',
    'Crl.App. No. 12/2026 is listed for hearing before the Court.',
    'The APP. submitted that notice is required before dismissal.',
  ])('keeps %s in one sentence', (text) => {
    expect(splitSentences(text)).toEqual([text])
  })
})

describe('scan 6 46d H1: a capitalised title short form ends its sentence before a new capitalised sentence', () => {
  it.each([
    [`The State was represented by the APP. The Court reserved orders ${M}.`,
      ['The State was represented by the APP.', `The Court reserved orders ${M}.`]],
    ['The application was filed as an App. The Court dismissed it.',
      ['The application was filed as an App.', 'The Court dismissed it.']],
    ['The mobile App. The users agreed to the terms.',
      ['The mobile App.', 'The users agreed to the terms.']],
    ['The relief sought is an Add. The Court rejected it.',
      ['The relief sought is an Add.', 'The Court rejected it.']],
    ['The reply was filed by learned APP. The witness was examined.',
      ['The reply was filed by learned APP.', 'The witness was examined.']],
  ])('ends the sentence at the title short form: %s', (text, expected) => {
    expect(splitSentences(text)).toEqual(expected)
  })

  it('shows only the new sentence in the proposition for the citation', () => {
    const text = `The State was represented by the APP. The Court reserved orders ${M}.`
    expect(propOf(text)).toBe('The Court reserved orders.')
    expect(selfOf(text)).toBe('The Court reserved orders.')
  })

  it.each([
    'The State was represented by the APP. and the matter was heard on the next date.',
    'The Add. Public Prosecutor submitted that notice is required.',
    'The APP. (for the State) submitted that notice is required.',
    'The APP. 12 of 2026 is listed for hearing before the Court.',
    'The report was filed by Crl. APP. No. 12/2026 before the Court.',
  ])('keeps the title short form where it truly continues: %s', (text) => {
    expect(splitSentences(text)).toEqual([text])
  })
})

describe('scan 6 46d M2: के. before an ordinary Hindi word or a number ends the sentence', () => {
  it.each([
    'यह मकान मेरे पिता के. सबूत के अभाव में याचिका खारिज है.',
    'यह मकान मेरे पिता के. कार्रवाई की जा रही है.',
    'यह मकान मेरे पिता के. बेटे को दिया गया.',
    'यह मकान मेरे पिता के. 5 दिन का समय है.',
  ])('ends the sentence after के.: %s', (text) => {
    const sentences = splitSentences(text)
    expect(sentences).toHaveLength(2)
    expect(sentences[0]).toMatch(/के\.$/u)
  })

  it('shows the next sentence in the proposition for the citation', () => {
    const text = `यह मकान मेरे पिता के. सबूत के अभाव में याचिका खारिज है ${M}।`
    expect(splitSentences(text)).toEqual(['यह मकान मेरे पिता के.', `सबूत के अभाव में याचिका खारिज है ${M}।`])
    expect(propOf(text)).toBe('सबूत के अभाव में याचिका खारिज है।')
  })

  it('keeps के. before a Devanagari name', () => {
    const text = `यह के. क्विल का कहना है कि नोटिस ज़रूरी है ${M}।`
    expect(splitSentences(text)).toEqual([text])
  })
})

describe('scan 6 46d LOW: single-cluster Hindi words end the sentence unless they are initials before a name', () => {
  it.each(['कि', 'वे', 'ये', 'मैं', 'ना', 'पे'])('ends the sentence at %s.', (word) => {
    const text = `अदालत ने माना ${word}. अगली सुनवाई अगले सप्ताह है.`
    expect(splitSentences(text)).toEqual([`अदालत ने माना ${word}.`, 'अगली सुनवाई अगले सप्ताह है.'])
  })

  it('keeps a single-cluster word before a name as an initial', () => {
    const text = 'यह कि. क्विल का कहना है कि नोटिस ज़रूरी है.'
    expect(splitSentences(text)).toEqual([text])
  })
})
