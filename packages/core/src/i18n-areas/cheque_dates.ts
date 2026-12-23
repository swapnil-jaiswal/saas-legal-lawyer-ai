// "Dates under section 138". Every key starts with "cheque.". The English is the lawyer's wording to check, not a
// promise of what a court will accept; the Hindi is a first draft for a translator to check.
import type { UiCatalogue } from '../signaturesNext'

export const chequeDatesWords: UiCatalogue = {
  // translator: check
  'cheque.heading': { en: 'Dates under section 138', hi: 'धारा 138 के अंतर्गत तिथियाँ' },
  // translator: check
  'cheque.intro': { en: 'Arzi counts these days from the dates you type. Check each one before you rely on it.', hi: 'Arzi आपकी टाइप की गई तिथियों से ये दिन गिनता है। किसी भी तिथि पर भरोसा करने से पहले उसकी जाँच कर लें।' },
  // translator: check
  'cheque.unconfirmed': { en: 'A lawyer has not yet confirmed how Arzi counts the 30 days for the notice. Do your own count too and send it early.', hi: 'किसी अधिवक्ता ने अभी तक पुष्टि नहीं की है कि Arzi माँग नोटिस के 30 दिन कैसे गिनता है। अपनी ओर से भी गिनती कर लें और नोटिस जल्दी भेजें।' },
  // translator: check
  'cheque.field.cheque_date': { en: 'the date on the cheque', hi: 'चेक पर लिखी तिथि' },
  // translator: check
  'cheque.field.presentation_date': { en: 'the date the cheque was presented', hi: 'चेक प्रस्तुत करने की तिथि' },
  // translator: check
  'cheque.field.return_memo_date': { en: 'the date of the return memo', hi: 'वापसी ज्ञापन की तिथि' },
  // translator: check
  'cheque.field.notice_date': { en: 'the date of the notice', hi: 'माँग नोटिस की तिथि' },
  // translator: check
  'cheque.field.bank_information_date': { en: 'the date the bank’s information was received', hi: 'बैंक की सूचना प्राप्त होने की तिथि' },
  // translator: check
  'cheque.field.notice_received_date': { en: 'the date the notice was received', hi: 'माँग नोटिस प्राप्त होने की तिथि' },
  // translator: check
  'cheque.label.bank_information_date': { en: 'Date the bank’s information was received (optional)', hi: 'बैंक की सूचना प्राप्त होने की तिथि (वैकल्पिक)' },
  // translator: check
  'cheque.label.notice_received_date': { en: 'Date the drawer received the notice (optional)', hi: 'चेक जारी करने वाले को माँग नोटिस मिलने की तिथि (वैकल्पिक)' },
  // translator: check
  'cheque.refused_note': { en: 'If the notice was refused or came back unclaimed, courts look at the facts to decide the day of receipt. Type the day you rely on. Arzi does not work it out.', hi: 'यदि माँग नोटिस लेने से इनकार किया गया या बिना दावे के लौट आया, तो प्राप्ति का दिन तय करने के लिए अदालतें तथ्य देखती हैं। जिस दिन पर आप भरोसा करते हैं, वह दिन टाइप करें। Arzi इसकी गणना नहीं करता।' },
  // translator: check
  'cheque.problem.not_a_date': { en: 'Check {field}: this is not a real date.', hi: '{field} की जाँच करें: यह सही तिथि नहीं है।' },
  // translator: check
  'cheque.problem.after_today': { en: 'Check {field}: it is after today.', hi: '{field} की जाँच करें: यह आज के बाद की तिथि है।' },
  // translator: check
  'cheque.problem.before_earlier_step': { en: 'Check {field}: it is before {than}.', hi: '{field} की जाँच करें: यह {than} से पहले की तिथि है।' },
  // translator: check
  'cheque.late': { en: 'The cheque was presented or the notice was sent after its last day, going by the dates you typed. Section 142(1)(b) lets the court excuse a late complaint only, not a late presentation or a late notice. A complaint on these dates may fail.', hi: 'आपकी टाइप की गई तिथियों के अनुसार चेक या माँग नोटिस अपने अंतिम दिन के बाद प्रस्तुत किया या भेजा गया। धारा 142(1)(b) के अंतर्गत अदालत केवल परिवाद का विलंब माफ़ कर सकती है, चेक प्रस्तुत करने या माँग नोटिस भेजने का नहीं। इन तिथियों पर दाखिल परिवाद विफल हो सकता है।' },
  // translator: check
  'cheque.status.held': { en: 'Do not rely on this day: an earlier step was late.', hi: 'इस दिन पर भरोसा न करें: इससे पहले का एक चरण विलंब से हुआ।' },
  // translator: check
  'cheque.needs': { en: 'Type or correct {field} to see this day.', hi: 'यह दिन देखने के लिए {field} टाइप करें या सुधारें।' },
  // translator: check
  'cheque.step.present': { en: 'Last day to present the cheque', hi: 'चेक प्रस्तुत करने का अंतिम दिन' },
  // translator: check
  'cheque.step.notice': { en: 'Last day to send the notice', hi: 'माँग नोटिस भेजने का अंतिम दिन' },
  // translator: check
  'cheque.step.notice_received': { en: 'Last day for the notice to be received', hi: 'माँग नोटिस प्राप्त होने का अंतिम दिन' },
  // translator: check
  'cheque.step.pay': { en: 'Last day for the drawer to pay', hi: 'चेक जारी करने वाले के भुगतान का अंतिम दिन' },
  // translator: check
  'cheque.step.complaint_from': { en: 'First day to file a complaint', hi: 'परिवाद दाखिल करने का पहला दिन' },
  // translator: check
  'cheque.step.complaint_by': { en: 'Last day to file the complaint', hi: 'परिवाद दाखिल करने का अंतिम दिन' },
  // translator: check
  'cheque.safe_day': { en: 'Aim for {date} at the latest.', hi: 'इसे {date} तक पूरा करने का लक्ष्य रखें।' },
  // translator: check
  'cheque.status.ahead': { en: 'This day has not passed.', hi: 'यह दिन अभी बीता नहीं है।' },
  // translator: check
  'cheque.status.near': { en: 'This day is very close.', hi: 'यह दिन बहुत निकट है।' },
  // translator: check
  'cheque.status.passed': { en: 'This day has passed.', hi: 'यह दिन बीत चुका है।' },
  // translator: check
  'cheque.status.passed_complaint': { en: 'This day has passed. Section 142(1)(b) lets the court accept a late complaint if you show sufficient cause for the delay.', hi: 'यह दिन बीत चुका है। धारा 142(1)(b) के अंतर्गत यदि आप विलंब का पर्याप्त कारण दिखाएँ, तो अदालत विलंब से दाखिल परिवाद स्वीकार कर सकती है।' },
  // translator: check
  'cheque.status.done_in_time': { en: 'You typed {date}, which is within time.', hi: 'आपने {date} टाइप किया है, जो समय के भीतर है।' },
  // translator: check
  'cheque.status.done_late': { en: 'You typed {date}, which is after this day.', hi: 'आपने {date} टाइप किया है, जो इस दिन के बाद है।' },
  // translator: check
  'cheque.status.notice_in_time': { en: 'The notice is dated {date}, which is within time. Check that it was also sent by the last day.', hi: 'माँग नोटिस की तिथि {date} है, जो समय के भीतर है। जाँच लें कि वह अंतिम दिन तक भेजा भी गया था।' },
  // translator: check
  'cheque.status.not_yet': { en: 'A complaint filed before this day is premature.', hi: 'इस दिन से पहले दाखिल परिवाद समय-पूर्व होगा।' },
  // translator: check
  'cheque.status.from': { en: 'A complaint can be filed from this day if the amount has not been paid.', hi: 'यदि राशि का भुगतान नहीं हुआ है, तो इस दिन से परिवाद दाखिल किया जा सकता है।' },
  // translator: check
  'cheque.status.pay_running': { en: 'The drawer still has time to pay.', hi: 'चेक जारी करने वाले के पास अभी भुगतान का समय है।' },
  // translator: check
  'cheque.status.pay_over': { en: 'The time to pay is over.', hi: 'भुगतान का समय बीत चुका है।' },
  // translator: check
  'cheque.only_if_unpaid': { en: 'This applies only if the amount was not paid in time.', hi: 'यह तभी लागू होता है जब राशि समय पर नहीं चुकाई गई हो।' },
  // translator: check
  'cheque.sunday': { en: 'This is a Sunday. Section 10 of the General Clauses Act may allow the next day the court is open, but do not plan on it.', hi: 'यह रविवार है। साधारण खंड अधिनियम की धारा 10 अगले ऐसे दिन की अनुमति दे सकती है जब अदालत खुली हो, किंतु इसके भरोसे न रहें।' },
  // translator: check
  'cheque.how': { en: 'How this was counted', hi: 'यह कैसे गिना गया' },
  // translator: check
  'cheque.count.from': { en: 'Counted from {field}: {date}.', hi: '{field} से गिनती: {date}।' },
  // translator: check
  'cheque.count.left_out': { en: '{date} is left out, so the first day counted is {first}.', hi: '{date} गिनती से बाहर रखा गया है, इसलिए गिना गया पहला दिन {first} है।' },
  // translator: check
  'cheque.count.included': { en: '{date} is counted as the first day.', hi: '{date} को पहला दिन गिना गया है।' },
  // translator: check
  'cheque.count.return_memo': { en: 'You have not typed the date the bank’s information was received, so the return memo date is used.', hi: 'आपने बैंक की सूचना प्राप्त होने की तिथि नहीं लिखी है, इसलिए वापसी ज्ञापन की तिथि इस्तेमाल की गई है।' },
  // translator: check
  'cheque.count.month_end': { en: 'The last month has no such day, so its last day is used.', hi: 'अंतिम महीने में ऐसा दिन नहीं है, इसलिए उसका अंतिम दिन इस्तेमाल किया गया है।' },
  // translator: check
  'cheque.count.cause': { en: 'The cause of action arises on {date}, the day after the 15 days end.', hi: 'वाद हेतुक {date} को उत्पन्न होता है, जो 15 दिन समाप्त होने के अगले दिन है।' },
  // translator: check
  'cheque.rule.present': { en: 'Section 138, proviso (a), with the Reserve Bank’s circular of 4 November 2011: three months from the date on the cheque. A shorter validity printed on the cheque comes first.', hi: 'धारा 138, परंतुक (a), भारतीय रिज़र्व बैंक के 4 नवंबर 2011 के परिपत्र सहित: चेक पर लिखी तिथि से तीन महीने। चेक पर छपी कम वैधता पहले लागू होती है।' },
  // translator: check
  'cheque.rule.notice': { en: 'Section 138, proviso (b): 30 days from the bank’s information that the cheque was returned unpaid.', hi: 'धारा 138, परंतुक (b): चेक बिना भुगतान लौटने की बैंक की सूचना प्राप्त होने से 30 दिन।' },
  // translator: check
  'cheque.rule.pay': { en: 'Section 138, proviso (c): 15 days from the day the notice was received.', hi: 'धारा 138, परंतुक (c): माँग नोटिस प्राप्त होने के दिन से 15 दिन।' },
  // translator: check
  'cheque.rule.complaint_from': { en: 'Yogendra Pratap Singh v. Savitri Pandey (Supreme Court, 2014): a complaint filed before the 15 days end is premature.', hi: 'योगेंद्र प्रताप सिंह बनाम सावित्री पांडेय (सर्वोच्च न्यायालय, 2014): 15 दिन समाप्त होने से पहले दाखिल परिवाद समय-पूर्व है।' },
  // translator: check
  'cheque.rule.complaint_by': { en: 'Section 142(1)(b): one month from the cause of action. Econ Antri v. Rom Industries (Supreme Court, 2013): the first day is left out.', hi: 'धारा 142(1)(b): वाद हेतुक उत्पन्न होने से एक महीना। Econ Antri बनाम Rom Industries (सर्वोच्च न्यायालय, 2013): पहला दिन गिनती से बाहर रखा जाता है।' },
  // translator: check
  'cheque.copy': { en: 'Copy this date', hi: 'यह तिथि कॉपी करें' },
  // translator: check
  'cheque.copied': { en: 'Copied: {date}.', hi: 'कॉपी हो गई: {date}।' },
  // translator: check
  'cheque.copy_failed': { en: 'The date could not be copied. Select it and copy it yourself.', hi: 'तिथि कॉपी नहीं हो सकी। उसे चुनकर स्वयं कॉपी करें।' },
  // translator: check
  'cheque.calendar': { en: 'Save the coming dates for my calendar', hi: 'आने वाली तिथियाँ मेरे कैलेंडर के लिए सहेजें' },
  // translator: check
  'cheque.calendar_saved': { en: 'A calendar file was downloaded. Open it to add the dates. If you correct a date later, delete the old events yourself.', hi: 'कैलेंडर फ़ाइल डाउनलोड हो गई। तिथियाँ जोड़ने के लिए उसे खोलें। बाद में कोई तिथि सुधारें, तो पुराने कार्यक्रम कैलेंडर से स्वयं हटाएँ।' },
  // translator: check
  'cheque.event_safe': { en: 'Aim to finish by today: {step}', hi: 'आज तक पूरा करने का लक्ष्य रखें: {step}' },
}
