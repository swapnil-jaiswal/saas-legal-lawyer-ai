// Interface words added by the final design polish (piece Q5): the confirmation sheet that opens before anything
// is sent. Every key holds English and Hindi. The Hindi is a proposal and waits for a check by a practising
// advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const polishQ5Words: UiCatalogue = {
  // The sheet's title in the side sheet bar.
  'polish_q5.sheet_title': { en: 'This is what will be sent', hi: 'यही भेजा जाएगा' },
  // The first line inside the sheet: the receiving service is named, then what is sent and what to check.
  'polish_q5.sheet_intro': {
    en: "This text is sent through Arzi's server to the drafting model. Only the text below will be sent. Check for any names still visible.",
    hi: 'यह पाठ आरज़ी के सर्वर से होकर ड्राफ़्टिंग मॉडल को भेजा जाता है। नीचे लिखा पाठ ही भेजा जाएगा। देखें कि कोई नाम अब भी दिख तो नहीं रहा।',
  },
  // The readable view of the masked text: each masked token is a chip in its role's words ("Petitioner 1").
  'polish_q5.readable_heading': { en: 'Readable view', hi: 'पठनीय रूप' },
  // The exact words that leave the browser, shown beside the readable view.
  'polish_q5.exact_heading': { en: 'Exact text that will be sent', hi: 'ठीक वही पाठ जो भेजा जाएगा' },
  // The button beside the box that hides a word of the advocate's own.
  'polish_q5.hide_this_word': { en: 'Hide this word', hi: 'यह शब्द छिपाएँ' },
  // The preview is out of date while the register catches up; it is made again by itself, so no button is named.
  'polish_q5.stale': {
    en: 'The register changed after this preview was made. Making the preview again before sending.',
    hi: 'यह पूर्वावलोकन बनने के बाद रजिस्टर बदल गया। भेजने से पहले पूर्वावलोकन फिर से बनाया जा रहा है।',
  },
  // Shown only when making the preview again by itself did not clear an out-of-date preview.
  'polish_q5.try_again': { en: 'Try again', hi: 'फिर कोशिश करें' },
  // The first line inside the sheet, telling the exact text apart from the readable view above it.
  'polish_q5.sheet_intro_exact': {
    en: "This text is sent through Arzi's server to the drafting model. Only the exact text below is sent. The readable view names each mask by role. Check for any names still visible.",
    hi: 'यह पाठ आरज़ी के सर्वर से होकर ड्राफ़्टिंग मॉडल को भेजा जाता है। केवल नीचे लिखा ठीक वही पाठ भेजा जाता है। पठनीय रूप हर छिपे नाम को उसकी भूमिका से बताता है। देखें कि कोई नाम अब भी दिख तो नहीं रहा।',
  },
  // The out-of-date line once making the preview again by itself has not cleared it: the Try again button is named.
  'polish_q5.stale_try_again': {
    en: 'The register changed after this preview was made. Press Try again before sending.',
    hi: 'यह पूर्वावलोकन बनने के बाद रजिस्टर बदल गया। भेजने से पहले “फिर कोशिश करें” दबाएँ।',
  },
}
