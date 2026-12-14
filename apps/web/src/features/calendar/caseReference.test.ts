// The case number part a calendar file may carry by default: kind, number and year only, never a party name.
import { describe, expect, it } from 'vitest'
import { caseNumberOf, safeCourtName } from './caseReference'

describe('caseNumberOf', () => {
  it.each([
    ['W.P. 52/2026', 'W.P. 52/2026'],
    ['W.P. 52/2026 — Zorvan Quillfeather v. Mirel Tandakar', 'W.P. 52/2026'],
    ['W.P. 52/2026 (Zorvan Quillfeather v. Mirel Tandakar)', 'W.P. 52/2026'],
    ['(W.P. 52/2026)', 'W.P. 52/2026'],
    ['Writ C No. 1234 of 2026', 'Writ C No. 1234 of 2026'],
    ['Crl. Misc. Bail Application No. 5/2026', 'Crl. Misc. Bail Application No. 5/2026'],
    ['W.P. (C) No. 1234 of 2026', 'W.P. (C) No. 1234 of 2026'],
    ['Writ Petition (Civil) No. 123/2026', 'Writ Petition (Civil) No. 123/2026'],
    ['O.S. No. 123/2031', 'O.S. No. 123/2031'],
    ['W.P. No. 52 of 2026', 'W.P. No. 52 of 2026'],
    ['Zorvan Quillfeather v. Mirel Tandakar, W.P. 52/2026', 'W.P. 52/2026'],
    ['Zorvan Quillfeather v. Mirel Tandakar W.P. No. 52/2026', 'W.P. No. 52/2026'],
    ['In the matter of W.P. 52/2026 versus Zorvan Quillfeather', 'W.P. 52/2026'],
    ['W.P.No.52/2026', 'W.P.No.52/2026'],
    ['SLP(Crl.) No. 1234/2026', 'SLP(Crl.) No. 1234/2026'],
    ['CS(COMM) 123/2026', 'CS(COMM) 123/2026'],
    ['C.M.P. No. 52/2026', 'C.M.P. No. 52/2026'],
    ['W.P. 52/2026; Zorvan Quillfeather v. Mirel Tandakar', 'W.P. 52/2026'],
    ['W.P. 52/2026, in Zorvan Quillfeather v. Mirel Tandakar', 'W.P. 52/2026'],
    ['W.P. 52/2026 Zorvan Quillfeather', 'W.P. 52/2026'],
    ['W.P. 52/2026 — Zorvan Quillfeather versus Mirel Tandakar', 'W.P. 52/2026'],
    ['रिट याचिका संख्या ५२/२०२६', 'रिट याचिका संख्या ५२/२०२६'],
    ['रिट याचिका संख्या ५२/२०२६ — ज़ोरवन बनाम मिरेल', 'रिट याचिका संख्या ५२/२०२६'],
    ['ज़ोरवन बनाम मिरेल, रिट याचिका संख्या ५२/२०२६', 'रिट याचिका संख्या ५२/२०२६'],
    ['रिट बंदी प्रत्यक्षीकरण याचिका संख्या ५२/२०२६', 'रिट बंदी प्रत्यक्षीकरण याचिका संख्या ५२/२०२६'],
    ['दीवानी वाद संख्या १२/२०२६', 'दीवानी वाद संख्या १२/२०२६'],
    ['रिट याचिका क्रमांक ५२ वर्ष २०२६', 'रिट याचिका क्रमांक ५२ वर्ष २०२६'],
  ])('takes only the case number part of %s', (raw, part) => {
    expect(caseNumberOf(raw)).toBe(part)
  })

  it.each([
    'Zorvan Quillfeather v. Mirel Tandakar',
    'Zorvan Quillfeather 52/2026',
    'Zorvan Quillfeather and Mirel Tandakar 52/2026',
    'ज़ोरवन क्विलफेदर बनाम मिरेल तंडाकर ५२/२०२६',
    'Zorvan Quillfeather v. Mirel Tandakar (W.P. 52/2026) (SLP 3/2027)',
    'W.P. 52/2026 and SLP 3/2027',
    '12/12/2026',
    'W.P. 52/26',
    'W.P.',
    'W.P. 52',
  ])('falls back safely when %s cannot be parted', (raw) => {
    expect(caseNumberOf(raw)).toBeNull()
  })

  it('drops a case number part that repeats a party name', () => {
    expect(caseNumberOf('Quillfeather 52/2026', ['Quillfeather'])).toBeNull()
  })
})

describe('safeCourtName', () => {
  // The default file prints a court only when its text, or the part before a dash, comma or bracket, is built
  // from known court words: the court words, the states, the big cities and the Hindi words.
  it.each([
    ['Delhi High Court', 'Delhi High Court'],
    ['Supreme Court of India', 'Supreme Court of India'],
    ['District and Sessions Court, Gurugram', 'District and Sessions Court, Gurugram'],
    ['Allahabad High Court', 'Allahabad High Court'],
    ['High Court of Judicature at Allahabad', 'High Court of Judicature at Allahabad'],
    ['Bombay High Court', 'Bombay High Court'],
    ['Madras High Court', 'Madras High Court'],
    ['District Court, Noida', 'District Court, Noida'],
    ['Family Court', 'Family Court'],
    ['National Consumer Disputes Redressal Commission', 'National Consumer Disputes Redressal Commission'],
    ['Debts Recovery Tribunal', 'Debts Recovery Tribunal'],
    ['National Company Law Tribunal', 'National Company Law Tribunal'],
    ['Motor Accident Claims Tribunal', 'Motor Accident Claims Tribunal'],
    ['Lok Adalat', 'Lok Adalat'],
    ['Permanent Lok Adalat, Lucknow', 'Permanent Lok Adalat, Lucknow'],
    ['High Court of Punjab & Haryana at Chandigarh', 'High Court of Punjab & Haryana at Chandigarh'],
    ['Gauhati High Court', 'Gauhati High Court'],
    ['Court of the Civil Judge (Senior Division), Lucknow', 'Court of the Civil Judge (Senior Division), Lucknow'],
    ['Fast Track Court, Meerut', 'Fast Track Court, Meerut'],
    ['Delhi High Court — Quillfeather', 'Delhi High Court'],
    ['District Court, Quillfeather', 'District Court'],
    ['Sessions Court (Zorvan)', 'Sessions Court'],
    ['Delhi High Court, Quillfeather', 'Delhi High Court'],
    ['Delhi High Court [Mirel]', 'Delhi High Court'],
    ['Invented High Court', null],
    ['Invented High Court — Quillfeather', null],
    ['Quillfeather High Court', null],
    ['High Court of Quillfeather', null],
    ['District Court of Zorvan', null],
    ['दिल्ली उच्च न्यायालय', 'दिल्ली उच्च न्यायालय'],
    ['इलाहाबाद उच्च न्यायालय', 'इलाहाबाद उच्च न्यायालय'],
    ['सर्वोच्च न्यायालय, भारत', 'सर्वोच्च न्यायालय, भारत'],
    ['जिला एवं सत्र न्यायालय, गुरुग्राम', 'जिला एवं सत्र न्यायालय, गुरुग्राम'],
    ['दिल्ली उच्च न्यायालय — क्विलफेदर', 'दिल्ली उच्च न्यायालय'],
    ['जिला न्यायालय (ज़ोरवन)', 'जिला न्यायालय'],
    ['उच्च न्यायालय, ज़ोरवन', 'उच्च न्यायालय'],
    ['क्विलफेदर उच्च न्यायालय', null],
    ['न्यायालय ज़ोरवन', null],
    ['सत्र न्यायालय, ज़ोरवन', 'सत्र न्यायालय'],
    ['Delhi High Court, West', 'Delhi High Court'],
    ['Delhi High Court, Lucknow Bench', 'Delhi High Court'],
    ['District Court, West', 'District Court'],
    ['Allahabad High Court — Lucknow Bench', 'Allahabad High Court — Lucknow Bench'],
    ['Allahabad High Court, Lucknow Bench', 'Allahabad High Court, Lucknow Bench'],
    ['High Court, West', null],
    ['West High Court', null],
    ['Delhi West High Court', null],
    ['North Delhi District Court', null],
  ])('keeps only a court form built from known words in %s', (raw, kept) => {
    expect(safeCourtName(raw)).toBe(kept)
  })

  it('never shows a word of a registered party name, even one the court word list allows', () => {
    expect(safeCourtName('Delhi High Court — West', { partyNames: ['Zorvan West'] })).toBe('Delhi High Court')
    expect(safeCourtName('Delhi High Court — West')).toBe('Delhi High Court')
    expect(safeCourtName('West High Court', { partyNames: ['Zorvan West'] })).toBeNull()
    expect(safeCourtName('Delhi West High Court', { partyNames: ['Zorvan West'] })).toBeNull()
    expect(safeCourtName('Delhi West High Court')).toBeNull()
    expect(safeCourtName('Delhi High Court', { partyNames: ['Meera Delhi'] })).toBeNull()
    expect(safeCourtName('West')).toBeNull()
  })

  it('shows the tribunals, High Courts and district courts an advocate writes', () => {
    for (const court of [
      'NCLT, New Delhi',
      'NCLT New Delhi',
      'NCLAT, New Delhi',
      'ITAT, Delhi',
      'DRT, Delhi',
      'CAT, Allahabad',
      'MACT, Delhi',
      'National Green Tribunal',
      'Securities Appellate Tribunal',
      'Delhi District Court',
      'District Court, Delhi',
      'High Court of Delhi',
      'District and Sessions Court, Gurugram',
    ]) {
      expect(safeCourtName(court), court).toBe(court)
    }
  })

  it('drops a court string that carries a cause title or a party name', () => {
    expect(safeCourtName('Invented High Court, Zorvan Quillfeather v. Mirel Tandakar')).toBeNull()
    expect(safeCourtName('Delhi High Court, Zorvan Quillfeather v. Mirel Tandakar')).toBe('Delhi High Court')
    expect(safeCourtName('Delhi High Court v. Quillfeather')).toBeNull()
    expect(safeCourtName('Delhi High Court, Zorvan Quillfeather', { partyNames: ['Zorvan Quillfeather'] }))
      .toBe('Delhi High Court')
    expect(safeCourtName('Delhi High Court Quillfeather', { partyNames: ['Quillfeather'] })).toBeNull()
    expect(safeCourtName('Invented High Court, Zorvan Quillfeather', { title: 'Zorvan Quillfeather v. Mirel Tandakar' }))
      .toBeNull()
    expect(safeCourtName('बनाम Zorvan')).toBeNull()
  })
})
