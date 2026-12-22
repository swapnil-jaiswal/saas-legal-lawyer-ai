// The one sentence-end rule: short forms, initials, numbers, English and Hindi stops, and the three callers that
// cut a proposition. Names and passages are invented.
import { describe, expect, it } from 'vitest'
import { propositionFor } from './checks'
import { selfCheckProposition } from './selfCheck'
import { lastSentence, sentenceEndsAt, splitSentences } from './sentences'

const M = '{{cite:abc#p1}}'

const SHORT_FORM_TOKENS = [
  'Ld.', 'Hon.', "Hon'ble.", 'Addl.', 'Distt.', 'Dist.', 'Dy.', 'Asstt.', 'Asst.', 'Sr.', 'Jr.', 'Adv.', 'Advs.',
  'No.', 'Nos.', 'S.', 'Ss.', 'Sec.', 'Secs.', 'Art.', 'Arts.', 'Cl.', 'O.', 'R.', 'r/w.', 'Vs.', 'vs.', 'v.',
  'viz.', 'i.e.', 'e.g.', 'Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Smt.', 'Shri.', 'Sh.', 'Kum.', 'Govt.', 'Ltd.', 'Pvt.', 'Co.',
  'Corp.', 'Bros.', 'Inc.', 'Jt.', 'Spl.', 'Spl.Jdg.', 'Cr.', 'Crl.', 'Civ.', 'W.P.', 'S.L.P.', 'C.A.', 'Cr.A.',
  'Cr.P.C.', 'C.P.C.', 'I.P.C.', 'B.N.S.', 'B.N.S.S.', 'Ex.', 'Exh.', 'p.', 'pp.', 'para.', 'paras.', 'Vol.', 'Ch.',
  'cf.', 'Id.', 'ibid.', 'Supp.', 'A.I.R.', 'S.C.C.', 'S.C.R.', 'All.', 'Bom.', 'Cal.', 'Del.', 'Mad.', 'Raj.',
  'M.P.', 'U.P.', 'H.P.', 'J.&K.', 'P.&H.',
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

  it.each(['Ld.', 'Hon.', 'Addl.', 'Distt.', 'Dy.', 'Asstt.', 'Sr.', 'Jr.', 'Adv.', 'No.', 'Sec.', 'Art.', 'Cl.',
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
