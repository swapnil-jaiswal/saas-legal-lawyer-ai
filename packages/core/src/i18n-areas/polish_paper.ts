// Interface words for the final polish of the paper sheet. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const polishPaperWords: UiCatalogue = {
  'polish_paper.section_not_drafted': { en: '{section}: not drafted yet', hi: '{section}: अभी तैयार नहीं' },
  'polish_paper.draft_named': { en: 'Draft {section}', hi: '{section} तैयार करें' },
  'polish_paper.draft_next': { en: 'Draft the next section: {section}', hi: 'अगला खंड तैयार करें: {section}' },
  'polish_paper.no_dates': { en: 'No dates to include', hi: 'शामिल करने के लिए कोई तारीख नहीं' },
  'polish_paper.add_dates': { en: 'Add dates', hi: 'तारीखें जोड़ें' },
  'polish_paper.dates_date': { en: 'Date', hi: 'तारीख' },
  'polish_paper.dates_event': { en: 'Event', hi: 'घटना' },
  'polish_paper.tell_change': { en: 'Tell Arzi what to change', hi: 'बताएँ कि क्या बदलना है' },
  'polish_paper.redraft': { en: 'Redraft', hi: 'फिर से तैयार करें' },
  'polish_paper.sworn_on': { en: 'Sworn on', hi: 'किस पर शपथ' },
  'polish_paper.choose': { en: 'choose', hi: 'चुनें' },
  'polish_paper.basis_hint': {
    en: 'Sworn on these paragraphs: {sworn}. Choose a basis for each before you draft it.',
    hi: 'इन अनुच्छेदों पर शपथ ली जाती है: {sworn}। तैयार करने से पहले हर एक का आधार चुनें।',
  },
  'polish_paper.earlier_versions': { en: 'Earlier versions', hi: 'पहले के संस्करण' },
  'polish_paper.hide_earlier_versions': { en: 'Hide earlier versions', hi: 'पहले के संस्करण छिपाएँ' },
  'polish_paper.approve_named': { en: 'Approve {section}', hi: '{section} स्वीकृत करें' },
  'polish_paper.basis_of_verification': { en: 'Basis of verification', hi: 'सत्यापन का आधार' },
  // translator: check
  'polish_paper.basis_rule_edited': {
    en: 'You changed this verification by hand, so choose its basis.',
    hi: 'आपने यह सत्यापन स्वयं बदला है, इसलिए इसका आधार चुनें।',
  },
  // Review 7: the list of dates says when rows wait for a check, the paper's way to a section names what it does, and
  // the basis field reads the same on card and paper.
  'polish_paper.dates_waiting': {
    en: '{count} dates waiting for your check',
    hi: '{count} तारीखें आपकी जाँच की प्रतीक्षा में हैं',
  },
  'polish_paper.dates_waiting_one': { en: '1 date waiting for your check', hi: '1 तारीख आपकी जाँच की प्रतीक्षा में है' },
  'polish_paper.check_dates': { en: 'Check dates', hi: 'तारीखें जाँचें' },
  'polish_paper.change_section': { en: 'Change this section', hi: 'यह खंड बदलें' },
  'polish_paper.choose_basis': { en: 'Choose…', hi: 'चुनें…' },
  'polish_paper.basis_hint_one': {
    en: '{sworn} swears to these paragraphs. Choose a basis for each before drafting it.',
    hi: 'इन अनुच्छेदों पर शपथ ली जाती है: {sworn}। उसे तैयार करने से पहले हर अनुच्छेद का आधार चुनें।',
  },
  'polish_paper.basis_hint_many': {
    en: '{sworn} swear to these paragraphs. Choose a basis for each before drafting them.',
    hi: 'इन अनुच्छेदों पर शपथ ली जाती है: {sworn}। उन्हें तैयार करने से पहले हर अनुच्छेद का आधार चुनें।',
  },
}
