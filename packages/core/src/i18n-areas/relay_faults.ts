// N5: the words for every failed relay call, in English and Hindi. One entry per class of relayFaults.ts, plus the
// three fixed lines every fault shows. Plain words, no dashes, and the same meaning in both languages. No place here
// carries a name, a file name, an amount or any text from the advocate's matter: the class is chosen from the code.
import type { UiCatalogue } from '../signaturesNext'

export const relayFaultWords: UiCatalogue = {
  // What happened, for the codes that read the same on all three routes.
  'relay_fault.shared.busy.happened': {
    en: 'The service is busy at the moment, so it did not take this call.',
    hi: 'सेवा अभी व्यस्त है, इसलिए उसने यह कॉल नहीं ली।',
  },
  'relay_fault.shared.busy.now': {
    en: 'Press Try again in a few minutes.',
    hi: 'कुछ मिनट बाद "फिर कोशिश करें" दबाएँ।',
  },
  'relay_fault.shared.busy_uncertain.happened': {
    // Decision (bug 29): what happened says only that the call did not finish; the counted line below says
    // "cannot tell" in the route's own unit, and Arzi has no "notice" unit.
    en: 'The service was busy and did not finish this call.',
    // translator: check
    hi: 'सेवा व्यस्त थी और उसने यह कॉल पूरी नहीं की।',
  },
  'relay_fault.shared.busy_uncertain.now': {
    en: 'Try again in a minute.',
    hi: 'एक मिनट बाद दोबारा कोशिश करें।',
  },
  'relay_fault.shared.timeout.happened': {
    en: 'The service took too long to answer, so this call was stopped.',
    hi: 'सेवा ने जवाब देने में बहुत समय लिया, इसलिए यह कॉल रोक दी गई।',
  },
  'relay_fault.shared.timeout.now': {
    en: 'Press Try again. Nothing more is sent until you do.',
    hi: '"फिर कोशिश करें" दबाएँ। जब तक आप नहीं दबाते, आगे कुछ नहीं भेजा जाता।',
  },
  'relay_fault.shared.no_connection.happened': {
    en: 'This device could not reach the service. The connection is down or it dropped.',
    hi: 'यह डिवाइस सेवा तक नहीं पहुँच सका। कनेक्शन बंद है या टूट गया।',
  },
  'relay_fault.shared.no_connection.now': {
    en: 'Check the connection, then press Try again.',
    hi: 'कनेक्शन जाँचें, उसके बाद "फिर कोशिश करें" दबाएँ।',
  },
  'relay_fault.shared.signed_out.happened': {
    en: 'You are signed out, so the service did not take this call.',
    hi: 'आप साइन आउट हैं, इसलिए सेवा ने यह कॉल नहीं ली।',
  },
  'relay_fault.shared.signed_out.now': {
    en: 'Sign in again, then do this step once more. Nothing of yours was lost.',
    hi: 'फिर से साइन इन करें, फिर यह कदम दोबारा करें। आपका कुछ भी नहीं खोया।',
  },
  'relay_fault.shared.not_allowed.happened': {
    en: 'This account may not do this.',
    hi: 'यह खाता यह काम नहीं कर सकता।',
  },
  'relay_fault.shared.not_allowed.now': {
    en: 'Ask the person who runs the app to allow this for your account.',
    hi: 'ऐप चलाने वाले से कहें कि वह आपके खाते को इसकी अनुमति दे।',
  },
  'relay_fault.shared.wrong_address.happened': {
    en: 'The app and the service did not agree about this call.',
    hi: 'ऐप और सेवा के बीच इस कॉल को लेकर तालमेल नहीं बना।',
  },
  'relay_fault.shared.wrong_address.now': {
    en: 'Reload the page, open this draft again, and repeat the step.',
    hi: 'पेज को फिर से लोड करें, यह मसौदा दोबारा खोलें, और वही कदम दोहराएँ।',
  },
  'relay_fault.shared.unmasked.happened': {
    en: 'A real name could still be read in the text, so nothing was sent.',
    hi: 'पाठ में एक असली नाम अब भी पढ़ा जा सकता था, इसलिए कुछ नहीं भेजा गया।',
  },
  'relay_fault.shared.unmasked.now': {
    en: 'Mask every name, then send the call again yourself.',
    hi: 'हर नाम छिपाएँ, फिर खुद वह कॉल दोबारा भेजें।',
  },
  'relay_fault.shared.service.happened': {
    en: 'The app could not finish this call. Something went wrong on the app side.',
    hi: 'ऐप यह कॉल पूरी नहीं कर सका। ऐप की ओर से कुछ गड़बड़ हुई।',
  },
  'relay_fault.shared.service.now': {
    en: 'If it happens again, tell the person who runs the app what you were doing.',
    hi: 'अगर यह दोबारा हो तो ऐप चलाने वाले को बताएँ कि आप क्या कर रहे थे।',
  },
  'relay_fault.shared.paused.happened': {
    en: 'This service is paused for now by the person who runs the app, so this call was not made.',
    hi: 'ऐप चलाने वाले ने यह सेवा अभी रोकी हुई है, इसलिए यह कॉल नहीं हुई।',
  },
  'relay_fault.shared.paused.now': {
    en: 'Try again later, once it is running again.',
    hi: 'बाद में दोबारा कोशिश करें, जब यह फिर चालू हो।',
  },

  // Drafting: the monthly drafts, the spending limit, the setup, the length and an answer that could not be used.
  'relay_fault.model.allowance.happened': {
    en: 'You have used all the drafts your account allows this month.',
    hi: 'इस महीने के लिए आपके खाते के सारे मसौदे पूरे हो गए।',
  },
  'relay_fault.model.allowance.now': {
    en: 'Wait for the month to begin again, or ask the person who runs the app to raise the limit.',
    hi: 'अगले महीने की शुरुआत का इंतज़ार करें, या ऐप चलाने वाले से सीमा बढ़ाने को कहें।',
  },
  'relay_fault.model.spend.happened': {
    en: 'The app has reached its spending limit for this month, so this draft was not made.',
    hi: 'ऐप इस महीने की खर्च सीमा तक पहुँच गया है, इसलिए यह मसौदा नहीं बना।',
  },
  'relay_fault.model.spend.now': {
    en: 'Wait for next month, or ask the person who runs the app to raise the limit.',
    hi: 'अगले महीने का इंतज़ार करें, या ऐप चलाने वाले से सीमा बढ़ाने को कहें।',
  },
  'relay_fault.model.not_configured.happened': {
    en: 'Drafting is not set up for this app yet, so this call was not made.',
    hi: 'इस ऐप में मसौदा लिखना अभी सेट नहीं है, इसलिए यह कॉल नहीं हुई।',
  },
  'relay_fault.model.not_configured.now': {
    en: 'Tell the person who runs the app that drafting needs to be set up.',
    hi: 'ऐप चलाने वाले को बताएँ कि मसौदा लिखने का सेटअप करना है।',
  },
  'relay_fault.model.too_long.happened': {
    en: 'The text for this call is longer than the service accepts.',
    hi: 'इस कॉल का पाठ सेवा की सीमा से लंबा है।',
  },
  'relay_fault.model.too_long.now': {
    // No Try again button is shown for this code: pressing it again would send the same long text.
    en: 'Make the text shorter or split the work, then send it again.',
    hi: 'पाठ छोटा करें या काम बाँटें, फिर उसे दोबारा भेजें।',
  },
  'relay_fault.model.bad_answer.happened': {
    en: 'The answer that came back could not be used, so nothing was added to your draft.',
    hi: 'जो जवाब आया वह इस्तेमाल नहीं हो सका, इसलिए आपके मसौदे में कुछ नहीं जोड़ा गया।',
  },
  'relay_fault.model.bad_answer.now': {
    en: 'Press Try again. If it happens again on a section, ask for a shorter section.',
    hi: '"फिर कोशिश करें" दबाएँ। किसी भाग पर यह दोबारा हो, तो छोटा भाग माँगें।',
  },
  'relay_fault.model.cut_off.happened': {
    en: 'The answer was too long and was cut off, so it was not used. Ask for a shorter section.',
    hi: 'जवाब बहुत लंबा था और बीच में काट दिया गया, इसलिए उसे इस्तेमाल नहीं किया गया। छोटा भाग माँगें।',
  },
  'relay_fault.model.cut_off.now': {
    en: 'Press Try again and send a shorter section.',
    hi: '"फिर कोशिश करें" दबाएँ और छोटा भाग भेजें।',
  },
  // A facts reading has no section to shorten: its cut-off says what to do with the order itself.
  'relay_fault.model.cut_off_facts.happened': {
    en: 'The answer was cut off before it finished, so no facts or dates were read.',
    hi: 'जवाब पूरा होने से पहले काट दिया गया, इसलिए कोई तथ्य या तारीखें नहीं पढ़ी गईं।',
  },
  'relay_fault.model.cut_off_facts.now': {
    en: 'Press Try again, or paste a shorter order.',
    hi: '"फिर कोशिश करें" दबाएँ, या छोटा आदेश चिपकाएँ।',
  },

  // Reading a document: its own allowance and its own units.
  'relay_fault.reading.allowance.happened': {
    en: 'You have used all the summaries and reviews your account allows this month.',
    hi: 'इस महीने के लिए आपके खाते के सारे सारांश और समीक्षाएँ पूरे हो गए।',
  },
  'relay_fault.reading.allowance.now': {
    en: 'Wait for the month to begin again, or ask the person who runs the app to raise the limit.',
    hi: 'अगले महीने की शुरुआत का इंतज़ार करें, या ऐप चलाने वाले से सीमा बढ़ाने को कहें।',
  },
  // The follow-up questions of one document are used up (relay 429 quota_exceeded on a follow-up question). The
  // month's allowance is a different thing and keeps the words above.
  'relay_fault.reading.follow_up.happened': {
    en: 'You have used all the follow-up questions this reading of the document allows.',
    // translator: check
    hi: 'इस दस्तावेज़ को पढ़ने के साथ पूछे जा सकने वाले सारे आगे के प्रश्न पूरे हो गए हैं।',
  },
  'relay_fault.reading.follow_up.now': {
    en: 'Read the document again as a new reading to ask more questions of it.',
    // translator: check
    hi: 'और प्रश्न पूछने के लिए दस्तावेज़ को नए सिरे से पढ़ें।',
  },
  // A refused follow-up with no month count held by the app: the relay's quota_exceeded on a follow-up means either
  // a spent month or this reading's used-up questions (ledgerDoc.ts), so the words say what is true for both.
  'relay_fault.reading.follow_up_uncertain.happened': {
    en: 'This follow-up question could not be asked: either this reading has used all its follow-up questions or the month\'s allowance is used up. The monthly allowance is shown on the first page.',
    // translator: check
    hi: 'यह आगे का प्रश्न पूछा नहीं जा सका: या तो इस दस्तावेज़ को पढ़ने के साथ पूछे जा सकने वाले सारे आगे के प्रश्न पूरे हो गए हैं, या इस महीने की सीमा पूरी हो गई है। मासिक सीमा पहले पेज पर दिखती है।',
  },
  'relay_fault.reading.follow_up_uncertain.now': {
    en: 'Read the document again as a new reading to ask more questions of it, or wait for the month to begin again.',
    // translator: check
    hi: 'और प्रश्न पूछने के लिए दस्तावेज़ को नए सिरे से पढ़ें, या अगले महीने की शुरुआत का इंतज़ार करें।',
  },
  'relay_fault.reading.spend.happened': {
    en: 'The app has reached its spending limit for this month, so this document was not read.',
    hi: 'ऐप इस महीने की खर्च सीमा तक पहुँच गया है, इसलिए यह दस्तावेज़ नहीं पढ़ा गया।',
  },
  'relay_fault.reading.spend.now': {
    en: 'Wait for next month, or ask the person who runs the app to raise the limit.',
    hi: 'अगले महीने का इंतज़ार करें, या ऐप चलाने वाले से सीमा बढ़ाने को कहें।',
  },
  'relay_fault.reading.not_configured.happened': {
    en: 'Reading documents is not set up for this app yet, so nothing was read.',
    hi: 'इस ऐप में दस्तावेज़ पढ़ना अभी सेट नहीं है, इसलिए कुछ नहीं पढ़ा गया।',
  },
  'relay_fault.reading.not_configured.now': {
    en: 'Tell the person who runs the app that reading needs to be set up.',
    hi: 'ऐप चलाने वाले को बताएँ कि पढ़ने का सेटअप करना है।',
  },
  'relay_fault.reading.too_long.happened': {
    en: 'This document is longer than one reading call can take.',
    hi: 'यह दस्तावेज़ एक बार में पढ़े जाने की सीमा से लंबा है।',
  },
  'relay_fault.reading.too_long.now': {
    en: 'Read a shorter part of the document, or ask a question about one part instead.',
    hi: 'दस्तावेज़ का छोटा हिस्सा पढ़ें, या किसी एक हिस्से के बारे में सवाल पूछें।',
  },
  'relay_fault.reading.bad_answer.happened': {
    en: 'The answer that came back could not be used, so nothing was kept.',
    hi: 'जो जवाब आया वह इस्तेमाल नहीं हो सका, इसलिए कुछ नहीं रखा गया।',
  },
  'relay_fault.reading.bad_answer.now': {
    en: 'Press Try again, or use a shorter part of the document.',
    hi: '"फिर कोशिश करें" दबाएँ, या दस्तावेज़ का छोटा हिस्सा लें।',
  },
  'relay_fault.reading.cut_off.happened': {
    en: 'The answer was too long and was cut off, so this result is not complete.',
    hi: 'जवाब बहुत लंबा था और बीच में काट दिया गया, इसलिए यह नतीजा पूरा नहीं है।',
  },
  'relay_fault.reading.cut_off.now': {
    en: 'Read a shorter part of the document.',
    hi: 'दस्तावेज़ का छोटा हिस्सा पढ़ें।',
  },

  // Indian Kanoon: its monthly searches, its setup, the search words and an answer that could not be used.
  // The relay's only Indian Kanoon cap is the month's (ledger.ts claimIk), so the words say the month, not the day.
  'relay_fault.ik.cap.happened': {
    en: 'You have used all the research searches your account allows this month.',
    hi: 'इस महीने के लिए आपके खाते की सारी खोजें पूरी हो गई हैं।',
  },
  'relay_fault.ik.cap.now': {
    en: 'Wait for the month to begin again, or ask the person who runs the app to raise the limit.',
    hi: 'अगले महीने की शुरुआत का इंतज़ार करें, या ऐप चलाने वाले से सीमा बढ़ाने को कहें।',
  },
  'relay_fault.ik.not_configured.happened': {
    en: 'Indian Kanoon is not connected for your account, so no search was made.',
    hi: 'आपके खाते के लिए इंडियन कानून जुड़ा नहीं है, इसलिए कोई खोज नहीं हुई।',
  },
  'relay_fault.ik.not_configured.now': {
    en: 'Tell the person who runs the app that Indian Kanoon needs to be set up for you.',
    hi: 'ऐप चलाने वाले को बताएँ कि आपके लिए इंडियन कानून का सेटअप करना है।',
  },
  'relay_fault.ik.too_long.happened': {
    en: 'The search words are longer than the service accepts.',
    hi: 'खोज के शब्द सेवा की सीमा से लंबे हैं।',
  },
  'relay_fault.ik.too_long.now': {
    en: 'Use fewer words and search again.',
    hi: 'कम शब्द लिखकर दोबारा खोजें।',
  },
  'relay_fault.ik.bad_answer.happened': {
    en: 'The answer that came back could not be used, so nothing was added to your list.',
    hi: 'जो जवाब आया वह इस्तेमाल नहीं हो सका, इसलिए आपकी सूची में कुछ नहीं जोड़ा गया।',
  },
  'relay_fault.ik.bad_answer.now': {
    en: 'Press Try again, or search with other words.',
    hi: '"फिर कोशिश करें" दबाएँ, या दूसरे शब्दों से खोजें।',
  },

  // Whether the call counted, said in the unit of that route.
  'relay_fault.model.counted.not_counted': {
    en: 'This call did not use up one of your monthly drafts.',
    hi: 'इस कॉल से इस महीने का कोई मसौदा नहीं गया।',
  },
  'relay_fault.model.counted.unknown': {
    en: 'The app cannot tell whether this call used part of a monthly draft. Check the usage meter.',
    hi: 'ऐप नहीं बता सकता कि इस कॉल से इस महीने के मसौदे का कोई हिस्सा गया या नहीं। उपयोग मीटर देखें।',
  },
  'relay_fault.reading.counted.not_counted': {
    en: 'This did not use up one of your monthly summaries or reviews.',
    hi: 'इससे इस महीने का कोई सारांश या समीक्षा नहीं गई।',
  },
  'relay_fault.reading.counted.unknown': {
    en: 'The app cannot tell whether this used part of a monthly summary or review. Check the usage meter.',
    hi: 'ऐप नहीं बता सकता कि इससे इस महीने के किसी सारांश या समीक्षा का कोई हिस्सा गया या नहीं। उपयोग मीटर देखें।',
  },
  'relay_fault.ik.counted.not_counted': {
    en: 'This did not use one of your research searches.',
    hi: 'इससे आपकी कोई खोज नहीं गई।',
  },
  'relay_fault.ik.counted.unknown': {
    en: 'The app cannot tell whether this used one of your research searches.',
    hi: 'ऐप नहीं बता सकता कि इससे आपकी कोई खोज गई या नहीं।',
  },

  // The three lines every fault shows.
  'relay_fault.safe': {
    en: 'Your text is safe. Nothing you typed was changed or lost.',
    hi: 'आपका पाठ सुरक्षित है। आपने जो लिखा, उसमें कुछ नहीं बदला और कुछ नहीं खोया।',
  },
  'relay_fault.try_again': {
    en: 'Try again',
    hi: 'फिर कोशिश करें',
  },
  'relay_fault.no_auto': {
    en: 'The app will not repeat this call by itself. Nothing more is sent or charged until you choose.',
    hi: 'ऐप यह कॉल खुद नहीं दोहराएगा। जब तक आप न चुनें, आगे कुछ नहीं भेजा जाएगा और कोई खर्च नहीं होगा।',
  },
}
