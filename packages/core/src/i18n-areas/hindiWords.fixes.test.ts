// Hindi screen words: wrong terms, numbers and grammar that an advocate reads on a live screen.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

describe('Hindi screen words', () => {
  it('names the writ petition, not a written petition, in the export detail', () => {
    expect(translate('hi', 'export_panel.detail.parawise_numbers', { numbers: '1' }))
      .toBe('रिट याचिका का पैरा-वार उत्तर: 1')
  })

  it('uses the plural of तिथि for many dates', () => {
    expect(translate('hi', 'workspace.msg.dates_many', { count: 3 })).toBe('3 तिथियाँ')
  })

  it('calls headers हैडर in the Final Word limits, as the page settings do', () => {
    expect(translate('hi', 'final_word.limits')).toContain('हैडर और फ़ुटर नहीं पढ़े जाते।')
    expect(translate('hi', 'final_word.limits')).not.toContain('शीर्षक और फ़ुटर')
  })

  it('reads the order under challenge as a sentence, not चुनौती दिया गया', () => {
    expect(translate('hi', 'stagesix_sheet.order')).toBe('जिस आदेश को चुनौती दी गई है')
  })

  it('puts the subject of the skipped-check line in the oblique plural with ने', () => {
    expect(translate('hi', 'citations.support.skipped_one', { citations: 'A v. B' }))
      .toContain('सभी जाँचों ने 1 रुकी हुई जाँच नहीं भेजी')
    expect(translate('hi', 'citations.support.skipped_many', { count: 2, citations: 'A v. B, C v. D' }))
      .toContain('सभी जाँचों ने 2 रुकी हुई जाँचें नहीं भेजीं')
  })

  it('says the sworn text swears to the paragraphs, as the guide describes', () => {
    expect(translate('hi', 'polish_paper.basis_hint_one', { sworn: 'समर्थन में शपथपत्र' }))
      .toBe('इन अनुच्छेदों पर शपथ ली जाती है: समर्थन में शपथपत्र। उसे तैयार करने से पहले हर अनुच्छेद का आधार चुनें।')
    expect(translate('hi', 'polish_paper.basis_hint_many', { sworn: 'शपथपत्र और सत्यापन' }))
      .toBe('इन अनुच्छेदों पर शपथ ली जाती है: शपथपत्र और सत्यापन। उन्हें तैयार करने से पहले हर अनुच्छेद का आधार चुनें।')
  })

  it('uses the oblique इस तरह in the unsupported-file error', () => {
    expect(translate('hi', 'reading.error.unsupported'))
      .toContain('इस तरह की फ़ाइल यहाँ नहीं पढ़ी जा सकती।')
  })

  it('puts the case note and case description in the oblique case', () => {
    expect(translate('hi', 'reading.focus_warn.doubtful', { words: 'Rovan' }))
      .toContain('आपके मामले के नोट में')
    expect(translate('hi', 'reading.focus_warn.visible', { words: 'Rovan' }))
      .toContain('आपके मामले के नोट में')
    expect(translate('hi', 'reading.focus_warn.phone'))
      .toBe('आपके मामले के विवरण में एक फ़ोन नंबर है।')
    expect(translate('hi', 'reading.focus_warn.aadhaar_like'))
      .toBe('आपके मामले के विवरण में आधार जैसा नंबर है।')
    expect(translate('hi', 'reading.error.focus_too_long'))
      .toContain('आपके मामले का विवरण बहुत लंबा हो गया है।')
  })

  it('writes A4 as A4 in the scan report too', () => {
    expect(translate('hi', 'scans.report.paper_a4')).toBe('काग़ज़ A4 है।')
  })

  it('keeps the word types in Other document types', () => {
    expect(translate('hi', 'stagesix_home.type.other')).toBe('अन्य प्रकार के दस्तावेज़')
  })
})
