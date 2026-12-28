// Stream S2: the words of "I checked this citation myself", the Indian Kanoon notice and credit, and the plain reasons a
// support check was refused. Every key starts with "s2cite.". The Hindi text waits for a check by a native speaker.
// The wiring piece merges this into AREA_WORDS in one line; until then S2 screens read it through useS2T.
import type { UiCatalogue } from '../signaturesNext'

export const s2CiteWords: UiCatalogue = {
  // The self-check form, one citation at a time.
  's2cite.form.open': { en: 'I checked this citation myself', hi: 'मैंने यह हवाला स्वयं जाँचा' },
  's2cite.form.heading': { en: 'Record your own check', hi: 'अपनी जाँच दर्ज करें' },
  's2cite.form.where': { en: 'Where you checked it', hi: 'आपने कहाँ जाँचा' },
  's2cite.form.where.book': { en: 'A printed report or book', hi: 'छपी रिपोर्ट या पुस्तक' },
  's2cite.form.where.website': { en: 'A website', hi: 'एक वेबसाइट' },
  's2cite.form.where.certified_copy': { en: 'A certified copy', hi: 'प्रमाणित प्रति' },
  's2cite.form.reference': { en: 'Page or paragraph', hi: 'पृष्ठ या अनुच्छेद' },
  's2cite.form.date': { en: 'Date you checked it', hi: 'जाँच की तारीख' },
  's2cite.form.affirm': {
    en: 'I have read this judgment myself and it says what this paragraph relies on it for',
    hi: 'मैंने यह निर्णय स्वयं पढ़ा है और यह वही कहता है जिसके लिए यह अनुच्छेद इस पर निर्भर है',
  },
  's2cite.form.save': { en: 'Save my check', hi: 'मेरी जाँच सहेजें' },
  's2cite.form.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  's2cite.form.problem.where': { en: 'Choose where you checked it.', hi: 'चुनें कि आपने कहाँ जाँचा।' },
  's2cite.form.problem.reference': { en: 'Write the page or paragraph in one short line.', hi: 'पृष्ठ या अनुच्छेद एक छोटी पंक्ति में लिखें।' },
  's2cite.form.problem.date': { en: 'Enter the date you checked it.', hi: 'जाँच की तारीख डालें।' },
  's2cite.form.problem.future_date': { en: 'The date cannot be after today.', hi: 'तारीख आज के बाद की नहीं हो सकती।' },
  's2cite.form.problem.not_affirmed': { en: 'Tick the box to say what you are confirming.', hi: 'आप क्या पुष्टि कर रहे हैं, यह बताने के लिए बॉक्स पर निशान लगाएँ।' },

  // The status, wherever a citation is listed.
  's2cite.status.self_checked': { en: 'Checked by you, not by the app', hi: 'आपने जाँचा, ऐप ने नहीं' },
  's2cite.status.self_lapsed': {
    en: 'Your own check no longer applies because the text changed. Check it again.',
    hi: 'पाठ बदल गया है, इसलिए आपकी जाँच अब लागू नहीं है। फिर से जाँचें।',
  },
  's2cite.status.problem': {
    en: 'The lookup found a problem with this citation, so your own check cannot be used for it.',
    hi: 'खोज में इस हवाले में एक समस्या मिली, इसलिए इसके लिए आपकी जाँच का उपयोग नहीं हो सकता।',
  },
  's2cite.status.recorded': { en: 'Checked in {where}, {reference}, on {date}', hi: '{date} को {where}, {reference} में जाँचा' },

  // The download checks and the checklist.
  's2cite.export.self_checked': {
    en: 'Some citations were checked by you, not by the app. The court paper does not say so.',
    hi: 'कुछ हवाले आपने जाँचे, ऐप ने नहीं। अदालत के कागज़ में यह नहीं लिखा जाता।',
  },
  's2cite.checklist.self_checked_one': { en: '1 citation checked by you, not by the app', hi: '1 हवाला आपने जाँचा, ऐप ने नहीं' },
  's2cite.checklist.self_checked': { en: '{count} citations checked by you, not by the app', hi: '{count} हवाले आपने जाँचे, ऐप ने नहीं' },

  // Indian Kanoon not connected, and the credit.
  's2cite.ik.not_connected': {
    en: 'Search of Indian Kanoon is not connected yet.',
    hi: 'इंडियन कानून की खोज अभी जुड़ी नहीं है।',
  },
  's2cite.ik.meanwhile': {
    en: 'Meanwhile you can type a citation yourself and record that you checked it in a book, a website or a certified copy.',
    hi: 'तब तक आप हवाला स्वयं लिख सकते हैं और दर्ज कर सकते हैं कि आपने उसे पुस्तक, वेबसाइट या प्रमाणित प्रति में जाँचा।',
  },
  's2cite.ik.credit': { en: 'Powered by Indian Kanoon', hi: 'इंडियन कानून द्वारा संचालित' },
  // The logo's own words. The brand stays as the owner's file draws it: "IKanoon" in English, read in Hindi script.
  's2cite.ik.logo_alt': { en: 'Powered by IKanoon', hi: 'इंडियन कानून द्वारा संचालित' },
  // The Credits view: the small link at the foot of every signed-in screen, and what the view says.
  's2cite.ik.credits_link': { en: 'Credits', hi: 'श्रेय' },
  's2cite.ik.credits_heading': { en: 'Credits', hi: 'श्रेय' },
  's2cite.ik.credits_line': {
    en: 'Case law data powered by IKanoon (Indian Kanoon)',
    hi: 'केस विधि का डेटा इंडियन कानून (Indian Kanoon) द्वारा संचालित है',
  },
  // The address of their site is written as it is, in either language: it is a web address, not a word to translate.
  's2cite.ik.credits_source': {
    en: 'The judgments and the passages shown in this app come from Indian Kanoon and so do the ones given to the AI as context.',
    hi: 'इस ऐप में दिखाए गए और एआई को संदर्भ के रूप में दिए गए निर्णय और अंश इंडियन कानून से आते हैं।',
  },
  's2cite.ik.credits_no_endorsement': {
    en: 'Indian Kanoon does not endorse Arzi and did not write any draft.',
    hi: 'इंडियन कानून अरज़ी का समर्थन नहीं करता और उसने कोई मसौदा नहीं लिखा।',
  },
  // The search box with no party in the register: a search cannot be masked, so it would be refused before it was sent.
  's2cite.ik.party_first': {
    en: 'Enter a party in the register first. A search needs a name in the register, so that no name leaves this browser.',
    hi: 'पहले रजिस्टर में पक्षकार दर्ज करें। खोज के लिए रजिस्टर में एक नाम होना चाहिए, ताकि कोई नाम इस ब्राउज़र से बाहर न जाए।',
  },

  // Why a support check did not run, in plain words.
  's2cite.support.refused.cap': { en: 'The monthly allowance for checks is used up.', hi: 'जाँच की मासिक सीमा पूरी हो गई है।' },
  's2cite.support.refused.not_configured': { en: 'Support checks are not set up yet.', hi: 'समर्थन जाँच अभी तैयार नहीं है।' },
  's2cite.support.refused.signed_out': { en: 'You are signed out. Sign in and try again.', hi: 'आप साइन आउट हैं। साइन इन करके दोबारा कोशिश करें।' },
  's2cite.support.refused.not_allowed': { en: 'This account may not run support checks.', hi: 'यह खाता समर्थन जाँच नहीं चला सकता।' },
  's2cite.support.refused.unmasked': {
    en: 'A name in the text is not hidden yet, so nothing was sent.',
    hi: 'पाठ में एक नाम अभी छिपा नहीं है, इसलिए कुछ नहीं भेजा गया।',
  },
  's2cite.support.refused.network': { en: 'The internet connection failed. Try again.', hi: 'इंटरनेट कनेक्शन विफल रहा। दोबारा कोशिश करें।' },
  's2cite.support.refused.service': { en: 'The checking service did not answer. Try again later.', hi: 'जाँच सेवा ने उत्तर नहीं दिया। बाद में कोशिश करें।' },
  's2cite.support.refused.too_long': { en: 'The text is too long to check in one go.', hi: 'पाठ एक बार में जाँचने के लिए बहुत लंबा है।' },
}
