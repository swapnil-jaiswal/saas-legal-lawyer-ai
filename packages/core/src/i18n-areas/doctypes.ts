// Document types on the screen: the words of each type in English and Hindi, for the screens that show a draft's type
// or a short label of it. Every key starts with "doctype.title." or "doctype.short." and ends with the type's id.
// The Hindi is the usual Hindi court word followed by the English term in brackets, as advocates use it. The printed
// document and the stored type id are not touched here: this table is only what the screen shows.
import type { UiCatalogue } from '../signaturesNext'

export const doctypeWords: UiCatalogue = {
  // The names of the document types, one per definition in packages/core/src/doctypes/.
  'doctype.title.petition': { en: 'Writ petition', hi: 'रिट याचिका (Writ petition)' },
  'doctype.title.stay': { en: 'Stay application', hi: 'स्थगन आवेदन (Stay application)' },
  'doctype.title.misc_application': { en: 'Miscellaneous application', hi: 'विविध आवेदन (Miscellaneous application)' },
  'doctype.title.condonation_application': {
    en: 'Condonation of delay',
    hi: 'विलंब की क्षमा (Condonation of delay)',
  },
  'doctype.title.early_hearing_application': {
    en: 'Early hearing application',
    hi: 'शीघ्र सुनवाई आवेदन (Early hearing application)',
  },
  'doctype.title.amendment_application': { en: 'Amendment application', hi: 'संशोधन आवेदन (Amendment application)' },
  'doctype.title.substitution_application': {
    en: 'Substitution application',
    hi: 'प्रतिस्थापन आवेदन (Substitution application)',
  },
  'doctype.title.notice_tpa_106': {
    en: 'Notice under section 106 of the Transfer of Property Act',
    hi: 'संपत्ति अंतरण अधिनियम की धारा 106 का नोटिस (Notice under section 106 of the Transfer of Property Act)',
  },
  'doctype.title.notice_ni_138': {
    en: 'Notice under section 138 of the Negotiable Instruments Act',
    hi: 'परक्राम्य लिखत अधिनियम की धारा 138 का नोटिस (Notice under section 138 of the Negotiable Instruments Act)',
  },
  'doctype.title.replication': {
    en: 'Replication to a written statement',
    hi: 'लिखित कथन की प्रतिक्रिया (Replication to a written statement)',
  },
  'doctype.title.rejoinder': {
    en: 'Rejoinder to a replication',
    hi: 'पुनः उत्तर (Rejoinder to a replication)',
  },
  'doctype.title.evidence_affidavit': { en: 'Evidence affidavit', hi: 'साक्ष्य शपथपत्र (Evidence affidavit)' },
  'doctype.title.first_appeal': { en: 'First appeal', hi: 'प्रथम अपील (First appeal)' },
  'doctype.title.second_appeal': { en: 'Second appeal', hi: 'द्वितीय अपील (Second appeal)' },
  'doctype.title.fafo': { en: 'First appeal from order', hi: 'आदेश के विरुद्ध प्रथम अपील (First appeal from order)' },
  'doctype.title.special_appeal': { en: 'Special appeal', hi: 'विशेष अपील (Special appeal)' },

  // The short labels a draft row shows beside its title.
  'doctype.short.petition': { en: 'Writ', hi: 'रिट (Writ)' },
  'doctype.short.stay': { en: 'Stay', hi: 'स्थगन (Stay)' },
  'doctype.short.misc_application': { en: 'Misc', hi: 'विविध (Misc)' },
  'doctype.short.condonation_application': { en: 'Condonation', hi: 'विलंब क्षमा (Condonation)' },
  'doctype.short.early_hearing_application': { en: 'Early hearing', hi: 'शीघ्र सुनवाई (Early hearing)' },
  'doctype.short.amendment_application': { en: 'Amendment', hi: 'संशोधन (Amendment)' },
  'doctype.short.substitution_application': { en: 'Substitution', hi: 'प्रतिस्थापन (Substitution)' },
  'doctype.short.notice_tpa_106': { en: 'Legal', hi: 'लीगल नोटिस (Legal)' },
  'doctype.short.notice_ni_138': { en: 'Legal', hi: 'लीगल नोटिस (Legal)' },
  'doctype.short.replication': { en: 'Replication', hi: 'प्रतिक्रिया (Replication)' },
  'doctype.short.rejoinder': { en: 'Rejoinder', hi: 'पुनः उत्तर (Rejoinder)' },
  'doctype.short.evidence_affidavit': { en: 'Affidavit', hi: 'शपथपत्र (Affidavit)' },
  'doctype.short.first_appeal': { en: 'First appeal', hi: 'प्रथम अपील (First appeal)' },
  'doctype.short.second_appeal': { en: 'Second appeal', hi: 'द्वितीय अपील (Second appeal)' },
  'doctype.short.fafo': { en: 'FAFO', hi: 'आदेश अपील (FAFO)' },
  'doctype.short.special_appeal': { en: 'Special appeal', hi: 'विशेष अपील (Special appeal)' },
}
