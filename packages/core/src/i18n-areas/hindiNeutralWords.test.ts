// Hindi screen words that named the wrong button, lost the English meaning or spoke to the reader as a man.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'
import { hindiMessageFor } from '../messagesHi'

describe('Hindi words that keep the English meaning and do not assume a man', () => {
  it('names the button the screen shows, in both languages', () => {
    expect(translate('hi', 'sections.generate')).toBe('तैयार करें')
    const draft = translate('en', 'stagesix_paper.draft_section')
    expect(translate('en', 'workspace.msg.try_generate')).toContain(draft)
    expect(translate('hi', 'workspace.msg.try_generate')).toContain(translate('hi', 'stagesix_paper.draft_section'))
    expect(translate('hi', 'workspace.msg.try_generate')).toBe('फिर से “यह खंड तैयार करें” दबाएँ।')
  })

  it('says annexure rows have no page number here, as the English does', () => {
    expect(hindiMessageFor('index_pages_by_field')).toBe(
      'फ़ाइल खुलने पर अनुक्रमणिका का पेज कॉलम खाली रहता है। आख़िरी बदलाव के बाद Word में Ctrl+A और फिर F9 दबाकर उसे भरें। अनुलग्नक की पंक्तियों में यहाँ पेज नंबर नहीं होता, इसलिए उनके पेज नंबर हाथ से लिखें।',
    )
  })

  it('asks who signs without a masculine future', () => {
    expect(translate('hi', 'vakalatnama.who_signs')).toBe('कौन हस्ताक्षर करे?')
    expect(translate('hi', 'vakalatnama.signatory')).toBe('कंपनी या कार्यालय की ओर से कौन हस्ताक्षर करे? (वैकल्पिक)')
    expect(translate('hi', 'vakalatnama.signatory_for')).toBe('यह व्यक्ति किसकी ओर से हस्ताक्षर करे?')
    expect(translate('hi', 'vakalatnama.signatory_for_gap'))
      .toBe('चुनें कि यह व्यक्ति किसकी ओर से हस्ताक्षर करे। तब तक नाम नहीं छपेगा।')
    expect(translate('hi', 'vakalatnama.gap.clients')).toBe('कौन हस्ताक्षर करे')
    expect(translate('hi', 'doctype.question.legal_representatives'))
      .toBe('उस पक्षकार का स्थान कौन ले? (Who should take the place of that party?)')
  })

  it('asks the advocate without a masculine form, and keeps the English again', () => {
    expect(translate('hi', 'paragraph_edit.ask_body'))
      .toBe('मॉडल का नया मसौदा आपके लिखे अनुच्छेदों को बदल देगा। क्या आप आगे बढ़ना चाहें?')
    expect(translate('hi', 'workspace.msg.register_moved')).toContain('पूर्वावलोकन देखें और दोबारा भेजें।')
    expect(translate('hi', 'drafts.deleted_elsewhere')).toContain('आपका संस्करण नए ड्राफ़्ट के रूप में रखा जाएगा।')
    expect(translate('hi', 'drafts.deleted_elsewhere')).toContain('जब तक आप ड्राफ़्ट सूची पर वापस न जाएँ')
  })

  it('states the hour and day limits in neutral Hindi', () => {
    expect(translate('hi', 'allowance.hour', { time: 'रात 11:59 बजे' }))
      .toBe('आपकी एक घंटे की सीमा पूरी हो गई है। आपके तैयार हुए भाग सहेजे गए हैं। आगे बढ़ना रात 11:59 बजे संभव होगा।')
    expect(translate('hi', 'allowance.day', { date: '22 दिसंबर 2026' }))
      .toBe('आपकी आज की सीमा पूरी हो गई है। आपके तैयार हुए भाग सहेजे गए हैं। आगे बढ़ना 22 दिसंबर 2026 से संभव होगा।')
    expect(translate('hi', 'allowance.hour_closed', { time: 'आधी रात को' }))
      .toBe('आपकी एक घंटे की सीमा पूरी हो गई है। आगे बढ़ना आधी रात को संभव होगा।')
    expect(translate('hi', 'allowance.day_closed', { date: '22 दिसंबर 2026' }))
      .toBe('आपकी आज की सीमा पूरी हो गई है। आगे बढ़ना 22 दिसंबर 2026 से संभव होगा।')
  })

  it('states the allowance end, sent request and stopped reading in neutral Hindi', () => {
    expect(translate('hi', 'allowance.ended'))
      .toBe('मसौदों की आपकी सीमा पूरी हो गई है। आपके मसौदे अब भी खोले, संपादित किए और डाउनलोड किए जा सकते हैं।')
    expect(translate('hi', 'allowance.sent'))
      .toBe('आपका अनुरोध भेज दिया गया है। मंज़ूरी मिलने पर आगे बढ़ना संभव होगा।')
    expect(hindiMessageFor('limit_reached'))
      .toBe('आपकी मसौदा बनाने की एक सीमा पूरी हो गई है। आपका पूरा हुआ काम सहेजा गया है। और चाहिए तो अपने व्यवस्थापक से पूछें।')
    expect(translate('hi', 'reading.limit.hour_dollars')).toBe('आपकी एक घंटे की सीमा पूरी हो गई है।')
    expect(translate('hi', 'reading.limit.day_drafts')).toBe('आपकी आज की सीमा पूरी हो गई है।')
    expect(translate('hi', 'reading.limit_stopped_plain')).toBe('आपकी एक सीमा पूरी हो गई है।')
    expect(translate('hi', 'reading.stopped_until', { time: 'आधी रात को' }))
      .toBe('आगे बढ़ना आधी रात को (भारतीय समय) संभव होगा।')
    expect(translate('hi', 'reading.stopped_from', { date: '22 दिसंबर 2026' }))
      .toBe('आगे बढ़ना 22 दिसंबर 2026 से संभव होगा।')
    expect(translate('hi', 'reading.limit_stopped_until', { limit: 'आपकी एक घंटे की सीमा पूरी हो गई है।', time: 'आधी रात को' }))
      .toBe('रुक गया: आपकी एक घंटे की सीमा पूरी हो गई है। आगे बढ़ना आधी रात को (भारतीय समय) संभव होगा।')
    expect(translate('hi', 'reading.limit_stopped_from', { limit: 'आपकी आज की सीमा पूरी हो गई है।', date: '22 दिसंबर 2026' }))
      .toBe('रुक गया: आपकी आज की सीमा पूरी हो गई है। आगे बढ़ना 22 दिसंबर 2026 से संभव होगा।')
  })
})
