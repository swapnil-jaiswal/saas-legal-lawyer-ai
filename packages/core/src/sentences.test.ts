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
  // names and single letters need context, and lower-case "no." ends a sentence.
  it.each(['There was no reply at all.', 'There was no reply in all.', 'He did not give his id.',
    'He did not sub.', 'It was not his pet.', 'He was not mad.', 'He was served or no.',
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

  it('starts after a closing bracket and danda in both callers', () => {
    const text = `(…नहीं है।) अदालत ने माना ${M}।`
    expect(propOf(text)).toBe('अदालत ने माना।')
    expect(selfOf(text)).toBe('अदालत ने माना।')
  })

  it.each([
    [`Earlier words. The Court said "no." The claim stands ${M}. Next.`, 'The claim stands.'],
    [`Earlier words. (See the order.) The claim stands ${M}. Next.`, 'The claim stands.'],
  ])('starts after an English stop before a closing mark: %s', (text, expected) => {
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
    [`He said 'notice was not given.' The claim stands ${M}. Costs follow. Next one.`, 'The claim stands.'],
    [`The Court did not say 'no.' The Court held ${M}. Another point was not argued.`, 'The Court held.'],
    [`The pipe was 5" wide. Notice was not given. The claim stands ${M}. Costs follow.`, 'The claim stands.'],
    [`The Court said "notice was not served."Then it dismissed ${M}.`, 'Then it dismissed.'],
    ['The claim was not proved!The Court ' + `${M} held.`, 'The Court held.'],
  ])('does not swallow the next sentence: %s', (text, expected) => {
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
})
