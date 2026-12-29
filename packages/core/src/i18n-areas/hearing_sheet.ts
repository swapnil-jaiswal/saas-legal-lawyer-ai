// The words of the hearing sheet: one page for the day in court. Every key starts with "hearing_sheet.". What the
// draft holds is data and is never a key.
import type { UiCatalogue } from '../signaturesNext'

export const hearingSheetWords: UiCatalogue = {
  // translator: check
  'hearing_sheet.open': { en: 'Hearing sheet', hi: 'सुनवाई का पन्ना' },
  // translator: check
  'hearing_sheet.intro': {
    en: 'One page for the day in court, with words this draft already holds. It is not saved or sent.',
    hi: 'अदालत के दिन के लिए एक पन्ना, उन्हीं शब्दों से जो इस मसौदे में हैं। इसे न सहेजा जाता है और न भेजा जाता है।',
  },
  // translator: check
  'hearing_sheet.case_number': { en: 'Case number', hi: 'मुकदमा संख्या' },
  // translator: check
  'hearing_sheet.court': { en: 'Court', hi: 'न्यायालय' },
  // translator: check
  'hearing_sheet.counsel_for': { en: 'Counsel for', hi: 'किसकी ओर से अधिवक्ता' },
  // translator: check
  'hearing_sheet.next_date': { en: 'Next date', hi: 'अगली तारीख' },
  // translator: check
  'hearing_sheet.last_order': { en: 'Last order', hi: 'पिछला आदेश' },
  // translator: check
  'hearing_sheet.impugned': { en: 'Impugned order', hi: 'आक्षेपित आदेश' },
  // translator: check
  'hearing_sheet.dates': { en: 'Key dates', hi: 'मुख्य तारीखें' },
  // translator: check
  'hearing_sheet.more_dates': { en: 'More dates in this draft: {count}', hi: 'इस मसौदे में और तारीखें: {count}' },
  // translator: check
  'hearing_sheet.relief': { en: 'Relief sought', hi: 'माँगी गई राहत' },
  // translator: check
  'hearing_sheet.interim': { en: 'Interim relief', hi: 'अंतरिम राहत' },
  // translator: check
  'hearing_sheet.annexures': { en: 'Annexures', hi: 'संलग्नक' },
  // translator: check
  'hearing_sheet.authorities': { en: 'Judgments', hi: 'निर्णय' },
  // translator: check
  'hearing_sheet.paragraph': { en: 'paragraph {number}', hi: 'पैराग्राफ {number}' },
  // translator: check
  'hearing_sheet.versus': { en: 'versus', hi: 'बनाम' },
  // translator: check
  'hearing_sheet.missing': { en: 'Not in this draft: {items}', hi: 'इस मसौदे में नहीं: {items}' },
  // translator: check
  'hearing_sheet.party_role': { en: 'Party role', hi: 'पक्षकार की भूमिका' },
  // translator: check
  'hearing_sheet.name_not_restored': { en: 'A hidden name could not be put back', hi: 'छिपाया गया नाम वापस नहीं रखा जा सका' },
  // translator: check
  'hearing_sheet.not_approved': { en: 'Not approved yet', hi: 'अभी स्वीकृत नहीं' },
  // translator: check
  'hearing_sheet.citation_not_checked': { en: 'Citation not yet checked', hi: 'उद्धरण की जाँच अभी नहीं हुई' },
  // translator: check
  'hearing_sheet.citation_not_found': { en: 'Citation not found in the check', hi: 'जाँच में उद्धरण नहीं मिला' },
  // translator: check
  'hearing_sheet.citation_details_differ': { en: 'Details differ from the judgment found', hi: 'मिले निर्णय से विवरण अलग हैं' },
  // translator: check
  'hearing_sheet.choose': { en: 'Choose up to {count} dates', hi: 'ज़्यादा से ज़्यादा {count} तारीखें चुनें' },
  // translator: check
  'hearing_sheet.print': { en: 'Print', hi: 'प्रिंट करें' },
  // translator: check
  'hearing_sheet.copy': { en: 'Copy as text', hi: 'टेक्स्ट के रूप में कॉपी करें' },
  // translator: check
  'hearing_sheet.copied': { en: 'Copied', hi: 'कॉपी हो गया' },
  // translator: check
  'hearing_sheet.copy_failed': {
    en: 'The browser did not allow the copy. Select the words on the sheet and copy them.',
    hi: 'ब्राउज़र ने कॉपी करने की अनुमति नहीं दी। पन्ने के शब्द चुनकर कॉपी करें।',
  },
  // translator: check
  'hearing_sheet.close': { en: 'Close', hi: 'बंद करें' },
}
