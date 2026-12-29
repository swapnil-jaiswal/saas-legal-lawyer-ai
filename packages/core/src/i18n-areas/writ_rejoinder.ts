// The screen words of the rejoinder affidavit in a writ petition. Every key starts with "doctype.".
import type { UiCatalogue } from '../signaturesNext'

export const writRejoinderWords: UiCatalogue = {
  // translator: check
  'doctype.title.writ_rejoinder_affidavit': { en: 'Rejoinder affidavit', hi: 'प्रत्युत्तर शपथपत्र (Rejoinder affidavit)' },
  // translator: check
  'doctype.short.writ_rejoinder_affidavit': { en: 'Rejoinder', hi: 'प्रत्युत्तर (Rejoinder)' },
  // translator: check
  'doctype.date.counter_received_date': {
    en: 'Date the counter affidavit was received',
    hi: 'प्रति शपथपत्र प्राप्त होने की तिथि (Date the counter affidavit was received)',
  },
  // translator: check
  'doctype.question.writ_rejoinder_affidavit.reply_being_answered': {
    en: 'Whose counter affidavit does this answer?',
    hi: 'यह किसके प्रति शपथपत्र का उत्तर है (Whose counter affidavit does this answer?)',
  },
  // translator: check
  'doctype.question.writ_rejoinder_affidavit.deponent_authority': {
    en: 'Is the deponent the petitioner or a person authorised by the petitioner?',
    hi: 'क्या शपथकर्ता याचिकाकर्ता है या याचिकाकर्ता द्वारा अधिकृत व्यक्ति है (Is the deponent the petitioner or a person authorised by the petitioner?)',
  },
  // translator: check
  'doctype.question.writ_rejoinder_affidavit.delay': {
    en: 'Is this reply being filed late? If so, why?',
    hi: 'क्या यह जवाब देर से दाख़िल हो रहा है? यदि हाँ, तो क्यों?',
  },
  // translator: check
  'doctype.question.writ_rejoinder_affidavit.new_facts': {
    en: 'Does the counter affidavit raise any new fact that must be answered?',
    hi: 'क्या प्रति शपथपत्र में कोई नया तथ्य उठाया गया है जिसका उत्तर देना आवश्यक है (Does the counter affidavit raise any new fact that must be answered?)',
  },
}
