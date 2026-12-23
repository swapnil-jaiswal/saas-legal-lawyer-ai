// The client question list. Every key starts with "client_questions.".
import type { UiCatalogue } from '../signaturesNext'

export const clientQuestionsWords: UiCatalogue = {
  // translator: check
  'client_questions.open': { en: 'Questions for my client', hi: 'मेरे मुवक्किल के लिए प्रश्न' },
  // translator: check
  'client_questions.intro': { en: 'Choose the questions, read them once and copy them into a message to your client. Arzi does not send them.', hi: 'प्रश्न चुनें, एक बार पढ़ लें और अपने मुवक्किल को भेजने के संदेश में कॉपी करें। Arzi इन्हें नहीं भेजता।' },
  // translator: check
  'client_questions.choose': { en: 'Open questions of this draft', hi: 'इस मसौदे के खुले प्रश्न' },
  // translator: check
  'client_questions.for_you': { en: 'More for you than for your client', hi: 'मुवक्किल से अधिक आपके लिए' },
  // translator: check
  'client_questions.stand_in': {
    en: 'A name is missing in this question, so it will not go into the message. You can edit the question to put the name in.',
    hi: 'इस प्रश्न में एक नाम छूटा हुआ है, इसलिए यह संदेश में नहीं जाएगा। नाम डालने के लिए आप प्रश्न को संपादित कर सकते हैं।',
  },
  // translator: check
  'client_questions.tick_one': { en: 'Tick at least one question.', hi: 'कम से कम एक प्रश्न चुनें।' },
  // translator: check
  'client_questions.opening': { en: 'First line of the message', hi: 'संदेश की पहली पंक्ति' },
  // translator: check
  'client_questions.opening_text': { en: 'Please answer these questions about your case:', hi: 'कृपया अपने मामले के बारे में इन प्रश्नों के उत्तर दें:' },
  // translator: check
  'client_questions.preview': { en: 'The message', hi: 'संदेश' },
  // translator: check
  'client_questions.copy': { en: 'Copy the message', hi: 'संदेश कॉपी करें' },
  // translator: check
  'client_questions.copied': { en: 'Copied', hi: 'कॉपी हो गया' },
  // translator: check
  'client_questions.copy_failed': { en: 'The browser did not allow copying. Select the message and copy it.', hi: 'ब्राउज़र ने कॉपी करने की अनुमति नहीं दी। संदेश चुनकर कॉपी करें।' },
  // translator: check
  'client_questions.none': { en: 'This draft has no open question.', hi: 'इस मसौदे में कोई खुला प्रश्न नहीं है।' },
  // translator: check
  'client_questions.close': { en: 'Close the questions', hi: 'प्रश्न बंद करें' },
}
