// "Dates under section 138". Every key starts with "cheque.". The English is the lawyer's wording to check, not a
// promise of what a court will accept; the Hindi is a first draft for a translator to check.
import type { UiCatalogue } from '../signaturesNext'

export const chequeDatesWords: UiCatalogue = {
  // translator: check
  'cheque.heading': { en: 'Dates under section 138', hi: 'धारा 138 के अंतर्गत तिथियाँ' },
  // translator: check
  'cheque.intro': { en: 'Arzi counts these days from the dates you type. Check each one before you rely on it.', hi: 'Arzi आपकी टाइप की गई तिथियों से ये दिन गिनता है। किसी भी तिथि पर भरोसा करने से पहले उसकी जाँच कर लें।' },
  // translator: check
  // translator: check
  'cheque.unconfirmed': { en: 'A lawyer has not yet confirmed these rules: how the 30 days for the notice are counted, the use of the return memo when the information date is blank, and the {days}-day margin. Do your own count too and send the notice early.', hi: 'किसी अधिवक्ता ने अभी तक इन नियमों की पुष्टि नहीं की है: माँग नोटिस के 30 दिन कैसे गिने जाते हैं, सूचना की तिथि खाली हो तो वापसी मेमो का उपयोग, और {days} दिन का अंतर। अपनी ओर से भी गिनती कर लें और नोटिस जल्दी भेजें।' },
  // translator: check
  'cheque.unconfirmed_no_margin': { en: 'A lawyer has not yet confirmed these rules: how the 30 days for the notice are counted and the use of the return memo when the information date is blank. Do your own count too and send the notice early.', hi: 'किसी अधिवक्ता ने अभी तक इन नियमों की पुष्टि नहीं की है: माँग नोटिस के 30 दिन कैसे गिने जाते हैं, और सूचना की तिथि खाली हो तो वापसी मेमो का उपयोग। अपनी ओर से भी गिनती कर लें और नोटिस जल्दी भेजें।' },
  // translator: check
  'cheque.field.cheque_date': { en: 'the date on the cheque', hi: 'चेक की तिथि' },
  // translator: check
  'cheque.field.presentation_date': { en: 'the date the cheque was presented', hi: 'चेक प्रस्तुत करने की तिथि' },
  // translator: check
  'cheque.field.return_memo_date': { en: 'the date of the return memo', hi: 'वापसी मेमो की तिथि' },
  // translator: check
  'cheque.field.notice_date': { en: 'the date of the notice', hi: 'नोटिस की तिथि' },
  // translator: check
  'cheque.field.bank_information_date': { en: 'the date the bank’s information was received', hi: 'बैंक की सूचना प्राप्त होने की तिथि' },
  // translator: check
  'cheque.field.notice_received_date': { en: 'the date the notice was received', hi: 'चेक जारी करने वाले को माँग नोटिस मिलने की तिथि' },
  // translator: check
  'cheque.field.notice_return_date': { en: 'the day the notice came back', hi: 'माँग नोटिस वापस आने का दिन' },
  // translator: check
  'cheque.field.notice_refusal_date': { en: 'the day the notice was refused', hi: 'माँग नोटिस लेने से इनकार करने का दिन' },
  // translator: check
  'cheque.label.bank_information_date': { en: 'Date the bank’s information was received (optional)', hi: 'बैंक की सूचना प्राप्त होने की तिथि (वैकल्पिक)' },
  // translator: check
  'cheque.label.notice_received_date': { en: 'Date the drawer received the notice (optional)', hi: 'चेक जारी करने वाले को माँग नोटिस मिलने की तिथि (वैकल्पिक)' },
  // translator: check
  'cheque.label.notice_return_date': { en: 'Date the notice came back unclaimed (optional)', hi: 'माँग नोटिस बिना दावे के वापस आने की तिथि (वैकल्पिक)' },
  // translator: check
  'cheque.label.notice_refusal_date': { en: 'Date the notice was refused (optional)', hi: 'माँग नोटिस से इनकार की तिथि (वैकल्पिक)' },
  // translator: check
  'cheque.refused_note': { en: 'If the notice came back unclaimed, Arzi counts the 15 days from the day it came back. If it was refused, the 15 days are waited out from the day it came back, and the last day for the complaint is counted from the day of the refusal.', hi: 'यदि माँग नोटिस बिना दावे के वापस आया है, तो Arzi वापस आने के दिन से 15 दिन गिनता है। यदि इनकार किया गया है, तो 15 दिन वापस आने के दिन से पूरे गिने जाते हैं, और परिवाद का अंतिम दिन इनकार के दिन से गिना जाता है।' },
  // translator: check
  'cheque.problem.not_a_date': { en: 'Check {field}: this is not a real date.', hi: '{field} की जाँच करें: यह सही तिथि नहीं है।' },
  // translator: check
  'cheque.problem.after_today': { en: 'Check {field}: it is after today, so the later dates can\'t be worked out yet.', hi: '{field} की जाँच करें: यह आज के बाद की तिथि है, इसलिए आगे की तिथियाँ अभी नहीं निकाली जा सकतीं।' },
  // translator: check
  'cheque.problem.before_earlier_step': { en: 'Check {field}: it is before {than}.', hi: '{field} की जाँच करें: यह {than} से पहले की तिथि है।' },
  // translator: check
  'cheque.late': { en: 'The cheque was presented or the notice was sent after its last day, going by the dates you typed. Section 142(1)(b) lets the court excuse a late complaint only, not a late presentation or a late notice. A complaint on these dates may fail.', hi: 'आपकी टाइप की गई तिथियों के अनुसार चेक या माँग नोटिस अपने अंतिम दिन के बाद प्रस्तुत किया या भेजा गया। धारा 142(1)(b) के अंतर्गत अदालत केवल परिवाद का विलंब माफ़ कर सकती है, चेक प्रस्तुत करने या माँग नोटिस भेजने का नहीं। इन तिथियों के आधार पर दाखिल परिवाद विफल हो सकता है।' },
  // translator: check
  'cheque.status.held': { en: 'Do not rely on this day: an earlier step was late.', hi: 'इस दिन पर भरोसा न करें: इससे पहले का एक चरण विलंब से हुआ।' },
  // translator: check
  'cheque.status.held_date_problem': { en: 'Do not rely on this day yet: one of the dates needs correcting.', hi: 'इस दिन पर अभी भरोसा न करें: तिथियों में से एक को सुधारना होगा।' },
  // translator: check
  'cheque.status.held_maybe_late': { en: 'Do not rely on this day yet: an earlier step may be late.', hi: 'इस दिन पर अभी भरोसा न करें: इससे पहले का एक चरण विलंब से हो सकता है।' },
  // translator: check
  'cheque.status.held_not_shown': { en: 'Do not rely on this day yet: an earlier step is not shown as done in time.', hi: 'इस दिन पर अभी भरोसा न करें: इससे पहले का एक चरण समय पर पूरा हुआ नहीं दिखता।' },
  // translator: check
  'cheque.status.held_missing': { en: 'Do not rely on this day yet: type the earlier dates first.', hi: 'इस दिन पर अभी भरोसा न करें: पहले पिछली तिथियाँ टाइप करें।' },
  // translator: check
  'cheque.status.held_dates_order': { en: 'Do not rely on this day yet: the first day to file a complaint falls after the last day. Check the receipt dates.', hi: 'इस दिन पर अभी भरोसा न करें: परिवाद दाखिल करने का पहला दिन अंतिम दिन के बाद पड़ता है। प्राप्ति तिथियों की जाँच कर लें।' },
  // translator: check
  'cheque.date_problem': { en: 'One of the dates you typed cannot be used. Correct it before you rely on the days shown.', hi: 'आपकी टाइप की गई तिथियों में से एक का उपयोग नहीं किया जा सकता। दिखाए गए दिनों पर भरोसा करने से पहले उसे सुधारें।' },
  // translator: check
  'cheque.maybe_late': { en: 'An earlier step may be late, going by the dates you typed. Check it before you rely on the days below.', hi: 'आपकी टाइप की गई तिथियों के अनुसार एक पिछला चरण विलंब से हो सकता है। नीचे की तिथियों पर भरोसा करने से पहले उसकी जाँच कर लें।' },
  // translator: check
  'cheque.not_shown': { en: 'The last day to present the cheque or to send the notice has passed, and no date here shows it was done in time. Type that date before you rely on the days below.', hi: 'चेक प्रस्तुत करने या नोटिस भेजने का अंतिम दिन बीत चुका है, और यहाँ कोई तिथि नहीं दिखाती कि यह समय पर किया गया था। नीचे की तिथियों पर भरोसा करने से पहले वह तिथि टाइप करें।' },
  // translator: check
  'cheque.missing_earlier': { en: 'Type the cheque, presentation, memo and notice dates before you rely on the complaint days below.', hi: 'नीचे दिए परिवाद के दिनों पर भरोसा करने से पहले चेक की तिथि, चेक प्रस्तुत करने की तिथि, वापसी मेमो की तिथि और नोटिस की तिथि टाइप करें।' },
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
  'cheque.status.done_late_memo': { en: 'You typed {date}, which is late if counted from the return memo.', hi: 'आपने {date} टाइप किया है, जो वापसी मेमो से गिनने पर विलंब है।' },
  // translator: check
  'cheque.status.done_disputed': { en: 'You typed {date}. Whether that is in time is disputed.', hi: 'आपने {date} टाइप किया है। वह समय पर है या नहीं, यह विवादित है।' },
  // translator: check
  'cheque.status.disputed': { en: 'This day has passed. It may still be open until {date}, but that is disputed.', hi: 'यह दिन बीत चुका है। यह {date} तक खुला हो सकता है, पर यह विवादित है।' },
  // translator: check
  'cheque.status.complaint_disputed': { en: 'The safe day has passed and the calendar month may still be running. Check at once: the last day may be {date}.', hi: 'सुरक्षित दिन बीत चुका है और कैलेंडर महीना अभी चल सकता है। तुरंत जाँचें: अंतिम दिन {date} हो सकता है।' },
  // translator: check
  'cheque.status.closed': { en: 'The time to file has closed: see the last day below.', hi: 'परिवाद दाखिल करने का समय बंद हो चुका है: नीचे अंतिम दिन देखें।' },
  // translator: check
  'cheque.memo_note': { en: 'Counted from the return memo, because the date of the bank’s information is blank.', hi: 'वापसी मेमो से गिनती, क्योंकि बैंक की सूचना की तिथि खाली है।' },
  // translator: check
  'cheque.disputed_note': { en: 'Some may count this month to {date}. Use the earlier day.', hi: 'कुछ लोग इस महीने की गिनती {date} तक मानते हैं। पहला वाला दिन इस्तेमाल करें।' },
  // translator: check
  'cheque.present_note': { en: 'The cheque must reach the drawer’s own bank within its period of validity, by this day. Giving it to your bank on this day may be too late.', hi: 'चेक इसी दिन तक, अपनी वैधता अवधि के भीतर, चेक जारी करने वाले के अपने बैंक तक पहुँचना चाहिए। इस दिन अपने बैंक को देने पर देर हो सकती है।' },
  // translator: check
  'cheque.warning.information_before_memo': { en: 'The bank’s information is dated before the return memo. Arzi counts from the information. Check both dates.', hi: 'बैंक की सूचना वापसी मेमो से पहले की तिथि की है। Arzi सूचना से गिनती करता है। दोनों तिथियों की जाँच कर लें।' },
  // translator: check
  'cheque.warning.notice_planned_late': { en: 'The notice is dated after its last day. Send it earlier.', hi: 'माँग नोटिस की तिथि उसके अंतिम दिन के बाद की है। इसे पहले भेजें।' },
  // translator: check
  'cheque.warning.notice_planned_late_passed': { en: 'The notice is dated after the last day shown, and that day has passed. Check the dates you typed.', hi: 'माँग नोटिस की तिथि नीचे दिखाए गए अंतिम दिन के बाद की है, और वह दिन बीत चुका है। टाइप की गई तिथियों की जाँच कर लें।' },
  // translator: check
  'cheque.warning.notice_refusal_no_day': { en: 'The notice came back so late that the earliest day to file falls after the last day counted from the refusal. The two counts leave no day safe on both views: the advocate must decide.', hi: 'नोटिस इतनी देर से वापस आया कि परिवाद दाखिल करने का सबसे पहला दिन इनकार से गिने गए अंतिम दिन के बाद पड़ता है। दोनों गिनतियों से ऐसा कोई दिन नहीं बचता जो दोनों मतों पर सुरक्षित हो: यह निर्णय अधिवक्ता को करना है।' },
  // translator: check
  'cheque.warning.notice_refusal_few_days': { en: 'The earliest day to file and the last day counted from the refusal are only a few days (three or fewer) apart. Check these dates carefully.', hi: 'परिवाद दाखिल करने का सबसे पहला दिन और इनकार से गिना गया अंतिम दिन केवल कुछ दिन (तीन या कम) के अंतर पर हैं। इन तिथियों को ध्यान से जाँचें।' },
  // translator: check
  'cheque.warning.receipt_dates_order': { en: 'The first day to file is after the last day, going by the receipt dates you typed. Check those dates before you rely on the complaint days.', hi: 'आपकी टाइप की गई प्राप्ति तिथियों के अनुसार परिवाद दाखिल करने का पहला दिन अंतिम दिन के बाद पड़ता है। परिवाद के दिनों पर भरोसा करने से पहले उन तिथियों की जाँच कर लें।' },
  // translator: check
  'cheque.sunday_notice': { en: 'This is a Sunday. Send the notice before it.', hi: 'यह रविवार है। नोटिस इससे पहले भेज दें।' },
  // translator: check
  'cheque.status.notice_in_time': { en: 'The notice is dated {date}, which is within time. Check that it was also sent by the last day.', hi: 'माँग नोटिस की तिथि {date} है, जो समय के भीतर है। जाँच लें कि वह अंतिम दिन तक भेजा भी गया था।' },
  // translator: check
  'cheque.status.not_yet': { en: 'A complaint filed before this day is premature.', hi: 'इस दिन से पहले दाखिल परिवाद समय-पूर्व होगा।' },
  // translator: check
  'cheque.status.from': { en: 'A complaint can be filed from this day if the amount has not been paid.', hi: 'यदि राशि का भुगतान नहीं हुआ है, तो इस दिन से परिवाद दाखिल किया जा सकता है।' },
  // translator: check
  'cheque.status.from_disputed': { en: 'The time to file may be over: see the last day below.', hi: 'परिवाद दाखिल करने का समय बीत चुका हो सकता है: नीचे अंतिम दिन देखें।' },
  // translator: check
  'cheque.status.notice_received_by_then': { en: 'The notice was received by this day, going by the date you typed, so it was sent in time.', hi: 'आपकी टाइप की गई तिथि के अनुसार नोटिस इस दिन तक मिल गया था, इसलिए वह समय पर भेजा गया था।' },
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
  'cheque.count.return_memo': { en: 'You have not typed the date the bank’s information was received, so the return memo date is used.', hi: 'आपने बैंक की सूचना प्राप्त होने की तिथि नहीं लिखी है, इसलिए वापसी मेमो की तिथि इस्तेमाल की गई है।' },
  // translator: check
  'cheque.count.month_end': { en: 'The last month has no such day, so its last day is used.', hi: 'अंतिम महीने में ऐसा दिन नहीं है, इसलिए उसका अंतिम दिन इस्तेमाल किया गया है।' },
  // translator: check
  'cheque.count.refusal': { en: 'On the refusal view the 15 days start on the refusal on {date}, so the cause of action arises on {cause}. The last day is the earlier of 30 days and one calendar month from that day.', hi: 'इनकार के मत से 15 दिन {date} को इनकार से शुरू होते हैं, इसलिए वाद हेतुक {cause} को उत्पन्न होता है। अंतिम दिन उस दिन से 30 दिन और एक कैलेंडर महीने में से जो पहले आता है, वह है।' },
  // translator: check
  'cheque.count.cause': { en: 'The cause of action arises on {date}, the day after the 15 days end.', hi: 'वाद हेतुक {date} को उत्पन्न होता है, जो 15 दिन समाप्त होने के अगले दिन है।' },
  // translator: check
  'cheque.rule.present': { en: 'Section 138, proviso (a), with the Reserve Bank’s circular of 4 November 2011: three months from the date on the cheque. Arzi does not know of a shorter validity printed on the cheque: check that yourself.', hi: 'धारा 138, परंतुक (a), भारतीय रिज़र्व बैंक के 4 नवंबर 2011 के परिपत्र सहित: चेक पर लिखी तिथि से तीन महीने। Arzi को चेक पर छपी कम वैधता की जानकारी नहीं है: इसे स्वयं जाँच लें।' },
  // translator: check
  'cheque.rule.present_old': { en: 'Section 138, proviso (a): six months from the date on the cheque, because it is dated before 1 April 2012. Arzi does not know of a shorter validity printed on the cheque: check that yourself.', hi: 'धारा 138, परंतुक (a): चेक पर लिखी तिथि से छह महीने, क्योंकि चेक 1 अप्रैल 2012 से पहले की तिथि का है। Arzi को चेक पर छपी कम वैधता की जानकारी नहीं है: इसे स्वयं जाँच लें।' },
  // translator: check
  'cheque.rule.notice': { en: 'Section 138, proviso (b): 30 days from the bank’s information that the cheque was returned unpaid.', hi: 'धारा 138, परंतुक (b): चेक बिना भुगतान लौटने की बैंक की सूचना प्राप्त होने से 30 दिन।' },
  // translator: check
  'cheque.rule.pay': { en: 'Section 138, proviso (c): 15 days from the day the notice was received.', hi: 'धारा 138, परंतुक (c): माँग नोटिस प्राप्त होने के दिन से 15 दिन।' },
  // translator: check
  'cheque.rule.complaint_from': { en: 'A complaint filed before the 15 days end is premature.', hi: '15 दिन समाप्त होने से पहले दाखिल परिवाद समय-पूर्व है।' },
  // translator: check
  'cheque.rule.complaint_by': { en: 'Section 142(1)(b): the earlier of 30 days and one month from the cause of action. The first day is left out.', hi: 'धारा 142(1)(b): वाद हेतुक उत्पन्न होने से 30 दिन और एक महीना, इनमें जो पहले हो। पहला दिन गिनती से बाहर रखा जाता है।' },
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
