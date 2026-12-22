# Translator check list

This list shows every interface word whose Hindi waits for a check by a certified translator, a native speaker or a practising advocate. Each row gives the key, the English and the Hindi the app uses now. Write the confirmed Hindi in the last column. Words are grouped by the marked source file. A key with its own mark is listed first, even when its file is marked as a whole, and is not listed twice.

The separate list in docs/hindi-translator-questions.md covers the words printed in court papers. Those words are not in the interface catalogues and are not listed here.

Total rows: 1742.

## Keys marked on their own

Count: 2.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| reading.reference_label | Second paper to compare (optional) | तुलना के लिए दूसरा काग़ज़ (वैकल्पिक) |  |
| reading.reference_preview | Second paper | दूसरा काग़ज़ |  |

## packages/core/src/i18n-areas/admin.ts

Count: 9.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| admin.announcement.show_until | Show until | कब तक दिखाएँ |  |
| admin.announcement.no_end_date | No end date | अंतिम तिथि नहीं |  |
| admin.announcement.shown_until | Shown until {date} | {date} तक दिखाया जाएगा |  |
| admin.announcement.none | No announcement set | कोई घोषणा सेट नहीं |  |
| admin.announcement.invalid_date | Enter a real date, or leave Show until empty. | असली तिथि दर्ज करें, या "कब तक दिखाएँ" को खाली छोड़ दें। |  |
| admin.announcement.until_out_of_range | Choose a date from today up to {days} days ahead. | आज से {days} दिन आगे तक की तिथि चुनें। |  |
| admin.override.cap_reached | That value is above the cap, or the list of advocates who may hold an override is full. | यह मान सीमा से अधिक है, या ओवरराइड रखने वाले अधिवक्ताओं की सूची भरी हुई है। |  |
| admin.override.limits_line | Overrides may be up to {factor}× the base limit; at most {max} accounts can hold one. | ओवरराइड आधार सीमा के अधिकतम {factor}× तक हो सकते हैं; एक समय अधिकतम {max} खाते ही ओवरराइड रख सकते हैं। |  |
| admin.caps.largest_call_unknown | Largest call unknown, so the low-limit warning can't be checked. | सबसे बड़ी कॉल की राशि पता नहीं है, इसलिए सीमा कम होने की चेतावनी जाँची नहीं जा सकती। |  |

## packages/core/src/i18n-areas/allowance.ts

Count: 25.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| allowance.title | Drafting allowance | मसौदों की सीमा |  |
| allowance.near | You have used {percent}% of your drafting allowance. | आपने मसौदों की सीमा का {percent}% इस्तेमाल कर लिया है। |  |
| allowance.ended | Your drafting allowance is used up. You can still open, edit and download your drafts. | मसौदों की आपकी सीमा पूरी हो गई है। आप अपने मसौदे अब भी खोल सकते हैं, संपादित कर सकते हैं और डाउनलोड कर सकते हैं। |  |
| allowance.document | This document has reached its safety limit. Your finished parts are saved. Ask for more if you need to go on. | यह दस्तावेज़ अपनी सुरक्षा सीमा तक पहुँच गया है। आपके तैयार हुए भाग सहेजे गए हैं। आगे बढ़ना हो तो और माँगें। |  |
| allowance.hour | You have reached the limit for one hour. Your finished parts are saved. You can go on at {time}. | आप एक घंटे की सीमा तक पहुँच गए हैं। आपके तैयार हुए भाग सहेजे गए हैं। आप {time} आगे बढ़ सकते हैं। |  |
| allowance.day | You have reached today's limit. Your finished parts are saved. You can go on from {date}. | आप आज की सीमा तक पहुँच गए हैं। आपके तैयार हुए भाग सहेजे गए हैं। आप {date} से आगे बढ़ सकते हैं। |  |
| allowance.document_closed | This document has reached its safety limit. Ask for more if you need to go on. | यह दस्तावेज़ अपनी सुरक्षा सीमा तक पहुँच गया है। आगे बढ़ना हो तो और माँगें। |  |
| allowance.hour_closed | You have reached the limit for one hour. You can go on at {time}. | आप एक घंटे की सीमा तक पहुँच गए हैं। आप {time} आगे बढ़ सकते हैं। |  |
| allowance.day_closed | You have reached today's limit. You can go on from {date}. | आप आज की सीमा तक पहुँच गए हैं। आप {date} से आगे बढ़ सकते हैं। |  |
| allowance.request_more | Request more | और माँगें |  |
| allowance.note_label | Note | टिप्पणी |  |
| allowance.note_count | {count} of {max} | {max} में से {count} |  |
| allowance.note_hint | Do not enter client names or case details. | मुवक्किल के नाम या मामले का विवरण न लिखें। |  |
| allowance.send_request | Send request | अनुरोध भेजें |  |
| allowance.cancel | Cancel | रद्द करें |  |
| allowance.sent | Your request was sent. You will be able to go on once it is approved. | आपका अनुरोध भेज दिया गया है। मंज़ूरी मिलने पर आप आगे बढ़ सकेंगे। |  |
| allowance.failed | The request could not be sent. Please try again. | अनुरोध नहीं भेजा जा सका। कृपया फिर कोशिश करें। |  |
| allowance.cost_title | This document has {pages} pages | इस दस्तावेज़ में {pages} पृष्ठ हैं |  |
| allowance.cost_about | Reading it will use about {estimate} of your {left} left. | इसे पढ़ने में आपके बचे हुए {left} में से लगभग {estimate} लगेंगे। |  |
| allowance.cost_no_limit | This reading will cost about {estimate}. | इसे पढ़ने में लगभग {estimate} खर्च होंगे। |  |
| allowance.cost_unknown | The cost of this reading could not be worked out in advance. | इसे पढ़ने का खर्च पहले से नहीं आँका जा सका। |  |
| allowance.cost_too_much | This is more than you have left. Only a part may be read. | यह आपकी बची हुई राशि से ज़्यादा है। शायद इसका एक भाग ही पढ़ा जा सकेगा। |  |
| allowance.cost_check | Please check that this is the right document. | कृपया जाँच लें कि यह सही दस्तावेज़ है। |  |
| allowance.cost_choose_another | Choose another | दूसरा चुनें |  |
| allowance.cost_read | Read the document | दस्तावेज़ पढ़ें |  |

## packages/core/src/i18n-areas/annexure_rule_settings.ts

Count: 6.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| annexure_rules.settings.heading | Checks for {court} | {court} के लिए जाँचें |  |
| annexure_rules.settings.value | Missing numbers allowed | छूटे हुए अंकों की अनुमति |  |
| annexure_rules.settings.save | Save these checks | ये जाँचें सहेजें |  |
| annexure_rules.settings.reset | Back to the standard values | मानक मानों पर वापस जाएँ |  |
| annexure_rules.settings.note | These defaults are not confirmed by a lawyer. Each check counts only what you entered. | ये मानक किसी वकील से पुष्ट नहीं हैं। हर जाँच केवल वही गिनती करती है जो आपने दर्ज की है। |  |
| annexure_rules.settings.value_out_of_range | A missing numbers allowed value is out of range. | छूटे हुए अंकों की अनुमति का मान सीमा से बाहर है। |  |

## packages/core/src/i18n-areas/annexure_rules.ts

Count: 44.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| annexure_rules.rule.number_duplicate | Two annexures carry one number | दो अनुलग्नकों पर एक ही अंक है |  |
| annexure_rules.rule.number_skipped | A number is missing from the list | सूची में एक अंक छूटा हुआ है |  |
| annexure_rules.rule.order_of_mention | The order of the numbers is not the order of the list | अंकों का क्रम सूची के क्रम से अलग है |  |
| annexure_rules.rule.pages_missing | Page numbers are not recorded | पृष्ठ संख्या दर्ज नहीं है |  |
| annexure_rules.rule.pages_overlap | Two annexures are recorded on the same page | दो अनुलग्नक एक ही पृष्ठ पर दर्ज हैं |  |
| annexure_rules.rule.pages_index_step | Page numbers do not rise with the index | पृष्ठ संख्याएँ सूची के क्रम में नहीं बढ़तीं |  |
| annexure_rules.rule.translation_missing | A copy in another language has no translation recorded | दूसरी भाषा की प्रति के साथ अनुवाद दर्ज नहीं है |  |
| annexure_rules.rule.true_copy_missing | A true copy marking is not recorded | सत्य प्रतिलिपि का अंकन दर्ज नहीं है |  |
| annexure_rules.rule.page_illegible | A page is recorded as illegible or missing | एक पृष्ठ अपठनीय या अनुपलब्ध दर्ज है |  |
| annexure_rules.warn.number_duplicate | {label} and {other} carry the same number. | {label} और {other} पर एक ही अंक है। |  |
| annexure_rules.warn.number_skipped | {label} is missing from the list. | सूची में {label} छूटा हुआ है। |  |
| annexure_rules.warn.order_of_mention | The text first names {label} after {other}, but the list has {label} before it. | पाठ में {label} का ज़िक्र {other} के बाद है, पर सूची में {label} उससे पहले है। |  |
| annexure_rules.warn.pages_missing | No page numbers are recorded for {label}. | {label} के पृष्ठ दर्ज नहीं हैं। |  |
| annexure_rules.warn.pages_overlap | {label} and {other} are both recorded on page {page}. | {label} और {other} दोनों पृष्ठ {page} पर दर्ज हैं। |  |
| annexure_rules.warn.pages_index_step | The pages of {label} start at {page}, which is not after {before} of {other} on the list. | {label} के पृष्ठ {page} से शुरू होते हैं, जो सूची में {other} के {before} के बाद नहीं है। |  |
| annexure_rules.warn.translation_missing | No translation is recorded for {label}. The translation must be made by a certified translator, of the district court or another person certified in the field. | {label} के लिए कोई अनुवाद दर्ज नहीं है। अनुवाद जिला न्यायालय के प्रमाणित अनुवादक से या इस क्षेत्र में प्रमाणित किसी अन्य व्यक्ति से करवाना होगा। |  |
| annexure_rules.warn.true_copy_missing | No true copy marking is recorded for {label}. | {label} पर सत्य प्रतिलिपि का अंकन दर्ज नहीं है। |  |
| annexure_rules.warn.page_illegible | Page {page} of {label} is recorded as illegible or missing. | {label} का पृष्ठ {page} अपठनीय या अनुपलब्ध दर्ज है। |  |
| annexure_rules.not_recorded.pages | No page numbers are recorded for any annexure in this draft. | इस मसौदे के किसी भी अनुलग्नक के पृष्ठ दर्ज नहीं हैं। |  |
| annexure_rules.not_recorded.translation | No language or translation is recorded for any annexure in this draft. | इस मसौदे के किसी भी अनुलग्नक की भाषा या अनुवाद दर्ज नहीं है। |  |
| annexure_rules.not_recorded.true_copy | No true copy marking is recorded for any annexure in this draft. | इस मसौदे के किसी भी अनुलग्नक पर सत्य प्रतिलिपि का अंकन दर्ज नहीं है। |  |
| annexure_rules.panel.heading | Annexure warnings | अनुलग्नक की चेतावनियाँ |  |
| annexure_rules.panel.show | Show annexure warnings | अनुलग्नक की चेतावनियाँ दिखाएँ |  |
| annexure_rules.panel.hide | Hide annexure warnings | अनुलग्नक की चेतावनियाँ छिपाएँ |  |
| annexure_rules.panel.none | Nothing to warn about in this draft. | इस मसौदे में चेतावनी देने जैसा कुछ नहीं है। |  |
| annexure_rules.panel.not_a_stop | A warning never stops the download. Read it and correct the draft if it is right. | चेतावनी डाउनलोड कभी नहीं रोकती। इसे पढ़ें और सही हो तो मसौदा ठीक करें। |  |
| annexure_rules.panel.dismiss | Dismiss for this draft | इस मसौदे के लिए हटाएँ |  |
| annexure_rules.panel.restore | Show again | फिर दिखाएँ |  |
| annexure_rules.panel.dismissed | Dismissed in this draft | इस मसौदे में हटाई गई |  |
| annexure_rules.panel.rules_heading | Checks that run | जो जाँचें चलती हैं |  |
| annexure_rules.panel.open_settings | Open the settings for this court | इस न्यायालय की सेटिंग खोलें |  |
| annexure_rules.panel.on | On | चालू |  |
| annexure_rules.panel.off | Off | बंद |  |
| annexure_rules.panel.not_confirmed | These defaults are not confirmed by a lawyer. Change them for this court in the settings. | ये मानक किसी वकील से पुष्ट नहीं हैं। इस न्यायालय के लिए इन्हें सेटिंग में बदलें। |  |
| annexure_rules.panel.records_heading | Annexure details | अनुलग्नक का विवरण |  |
| annexure_rules.panel.records_note | What you record here is used by these checks only. Nothing is sent anywhere. | यहाँ दर्ज किया गया केवल इन जाँचों के लिए है। कहीं कुछ नहीं भेजा जाता। |  |
| annexure_rules.records.language | Language | भाषा |  |
| annexure_rules.records.language_en | English | अंग्रेज़ी |  |
| annexure_rules.records.language_other | Another language | कोई दूसरी भाषा |  |
| annexure_rules.records.translation | Translation attached | अनुवाद संलग्न है |  |
| annexure_rules.records.true_copy | True copy marked | सत्य प्रतिलिपि अंकित है |  |
| annexure_rules.records.pages | Pages, such as 12 to 14 | पृष्ठ, जैसे 12 से 14 |  |
| annexure_rules.records.pages_range | {from} to {to} | {from} से {to} |  |
| annexure_rules.records.illegible | Illegible or missing pages, such as 3, 5 | अपठनीय या अनुपलब्ध पृष्ठ, जैसे 3, 5 |  |

## packages/core/src/i18n-areas/annexures.ts

Count: 51.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| annexures.list.empty | No annexures yet | अभी कोई अनुलग्नक नहीं है |  |
| annexures.list.description | Description | विवरण |  |
| annexures.list.filed_with | Filed with | किसके साथ दायर |  |
| annexures.list.main_petition | Main petition | मुख्य याचिका |  |
| annexures.list.application.stay | Stay application | स्थगन आवेदन |  |
| annexures.list.application.misc_application | Miscellaneous application | विविध आवेदन |  |
| annexures.list.application.condonation_application | Condonation of delay | विलंब की क्षमा |  |
| annexures.list.application.early_hearing_application | Early hearing application | शीघ्र सुनवाई आवेदन |  |
| annexures.list.application.amendment_application | Amendment application | संशोधन आवेदन |  |
| annexures.list.application.substitution_application | Substitution application | प्रतिस्थापन आवेदन |  |
| annexures.list.application.interim_relief_application | Interim relief application | अंतरिम राहत आवेदन |  |
| annexures.list.application.injunction_application | Application for temporary injunction | अस्थायी निषेधाज्ञा आवेदन |  |
| annexures.list.impugned | This is the impugned order or decree | यह आक्षेपित आदेश या डिक्री है |  |
| annexures.list.date | Date | दिनांक |  |
| annexures.list.attached | Attached | संलग्न |  |
| annexures.list.scanned | Scanned | स्कैन किया गया |  |
| annexures.list.move_up | Move up | ऊपर ले जाएँ |  |
| annexures.list.move_down | Move down | नीचे ले जाएँ |  |
| annexures.list.remove | Remove | हटाएँ |  |
| annexures.list.add | Add annexure | अनुलग्नक जोड़ें |  |
| annexures.list.labels_in_force | The numbers stay as they are, because the text refers to them. | अंक वैसे ही रहेंगे, क्योंकि पाठ में उनका ज़िक्र है। |  |
| annexures.list.number_again | Number again in this order | इसी क्रम में फिर से अंक दें |  |
| annexures.list.places_none | No text was found that names an annexure. Read the draft for one yourself first. | ऐसा कोई पाठ नहीं मिला जिसमें किसी अनुलग्नक का नाम हो। पहले मसौदा खुद पढ़कर देखें। |  |
| annexures.list.places_heading | The text refers to these places. Correct those sentences yourself first. | पाठ इन जगहों का ज़िक्र करता है। पहले वे वाक्य खुद ठीक करें। |  |
| annexures.list.places_note | Then press “Number again in this order” a second time to number the list in this order. | फिर सूची को इसी क्रम में अंक देने के लिए “इसी क्रम में फिर से अंक दें” दूसरी बार दबाएँ। |  |
| annexures.list.check_heading | These places must be checked: their number now belongs to another annexure. | ये जगहें जाँची जानी चाहिए: इनका अंक अब किसी दूसरे अनुलग्नक का है। |  |
| annexures.list.check_note | The draft still prints the old wording. Read each sentence and correct it before the draft is downloaded. | मसौदे में अब भी पुराने शब्द छपेंगे। मसौदा डाउनलोड करने से पहले हर वाक्य पढ़कर उसे ठीक करें। |  |
| annexures.list.place_named | {label} is named in {place} | {label} का ज़िक्र {place} में है |  |
| annexures.list.place_unnamed | An annexure is mentioned in {place} | {place} में एक अनुलग्नक का ज़िक्र है |  |
| annexures.import.heading | Import text | पाठ आयात करें |  |
| annexures.import.intro | Paste the text of an order, or choose a file. The file stays on this device and is not sent anywhere. A .pdf file is read here, in this browser, and is also listed as an annexure; the file itself is never kept. | किसी आदेश का पाठ चिपकाएँ, या फ़ाइल चुनें। फ़ाइल इसी डिवाइस पर रहती है और कहीं नहीं भेजी जाती। .pdf फ़ाइल यहीं, इसी ब्राउज़र में पढ़ी जाती है, और अनुलग्नक के रूप में भी सूची में जुड़ती है; फ़ाइल खुद कभी नहीं रखी जाती। |  |
| annexures.import.pdf_scanned | This PDF gave no text, so it is probably a scan. Paste the text you need, or check the file yourself. | इस PDF से कोई पाठ नहीं मिला, इसलिए यह शायद स्कैन की हुई है। जो पाठ चाहिए वह चिपकाएँ, या फ़ाइल खुद जाँच लें। |  |
| annexures.import.paste_label | Paste text | पाठ चिपकाएँ |  |
| annexures.import.paste_hint | Blank space on its own is not imported. | अकेली खाली जगह आयात नहीं होती। |  |
| annexures.import.import_pasted | Import pasted text | चिपकाया पाठ आयात करें |  |
| annexures.import.choose_file | Choose a file | फ़ाइल चुनें |  |
| annexures.import.accepted_types | Accepted types: {types}. | स्वीकार किए जाने वाले प्रकार: {types}। |  |
| annexures.import.pdf_not_stored | The app does not keep the PDF. It adds a line to the list of annexures; attach the file yourself when you file. | ऐप PDF नहीं रखता। यह अनुलग्नकों की सूची में एक पंक्ति जोड़ता है; दायर करते समय फ़ाइल आप खुद जोड़ें। |  |
| annexures.import.waiting_heading | Text waiting | पाठ प्रतीक्षा में है |  |
| annexures.import.waiting_hint | Keep the imported text, or discard it and go back to what was there before? The next text can be read after that. | आयात किया हुआ पाठ रखें, या उसे हटाकर पहले जैसा कर दें? उसके बाद अगला पाठ पढ़ा जा सकेगा। |  |
| annexures.import.keep | Keep imported text | आयात किया पाठ रखें |  |
| annexures.import.discard | Discard imported text | आयात किया पाठ हटाएँ |  |
| annexures.check.heading | Annexure check | अनुलग्नक की जाँच |  |
| annexures.check.empty | No annexures to check. | जाँचने के लिए कोई अनुलग्नक नहीं है। |  |
| annexures.check.col_annexure | Annexure | अनुलग्नक |  |
| annexures.check.col_status | Status | स्थिति |  |
| annexures.check.col_query | Query | प्रश्न |  |
| annexures.check.open | Open annexures | अनुलग्नक खोलें |  |
| annexures.check.defects | Registry defects | रजिस्ट्री की त्रुटियाँ |  |
| annexures.check.severity_stop | Stop | रोकें |  |
| annexures.check.severity_fix | Fix | ठीक करें |  |

## packages/core/src/i18n-areas/authorities.ts

Count: 70.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| authorities.search.heading | Search Indian Kanoon | इंडियन कानून में खोजें |  |
| authorities.search.placeholder | Case name, section or words | मुकदमे का नाम, धारा या शब्द |  |
| authorities.search.submit | Search | खोजें |  |
| authorities.search.results | Search results | खोज के परिणाम |  |
| authorities.search.no_results | No results on this page. | इस पेज पर कोई परिणाम नहीं है। |  |
| authorities.search.no_results_first | No judgment was found. Try fewer or other words. | कोई निर्णय नहीं मिला। कम या दूसरे शब्द आज़माएँ। |  |
| authorities.search.next_page | Next page | अगला पेज |  |
| authorities.search.add | Add | जोड़ें |  |
| authorities.search.model_blocked | Text may not be sent to the model | पाठ मॉडल को नहीं भेजा जा सकता |  |
| authorities.search.not_cached | Results are not kept after this session | इस सत्र के बाद परिणाम नहीं रखे जाते |  |
| authorities.search.remove_names | Remove party names from the search | खोज से पक्षकारों के नाम हटाएँ |  |
| authorities.search.failed | The search could not run. Try again. | खोज नहीं चल सकी। दोबारा कोशिश करें। |  |
| authorities.search.held_name_one | Part of a party's name is still visible in the search: {word}. Tick below to search with it as typed. | खोज में किसी पक्ष के नाम का एक हिस्सा अभी दिख रहा है: {word}। उसे वैसे ही लेकर खोजने के लिए नीचे निशान लगाएँ। |  |
| authorities.search.held_name_many | Parts of a party's names are still visible in the search: {words}. Tick below to search with them as typed. | खोज में किसी पक्ष के नामों के कुछ हिस्से अभी दिख रहे हैं: {words}। उन्हें वैसे ही लेकर खोजने के लिए नीचे निशान लगाएँ। |  |
| authorities.link.heading | Add from a link | लिंक से जोड़ें |  |
| authorities.link.label | Indian Kanoon link | इंडियन कानून लिंक |  |
| authorities.link.submit | Add link | लिंक जोड़ें |  |
| authorities.link.empty | Paste an Indian Kanoon link first. | पहले इंडियन कानून लिंक चिपकाएँ। |  |
| authorities.link.added | Authority added. | प्राधिकार जोड़ दिया गया। |  |
| authorities.link.duplicate | This judgment is already on the list. | यह निर्णय पहले से सूची में है। |  |
| authorities.link.failed | The link could not be read. Try again. | लिंक पढ़ा नहीं जा सका। दोबारा कोशिश करें। |  |
| authorities.title | Authorities | प्राधिकार |  |
| authorities.empty | No authorities yet. | अभी कोई प्राधिकार नहीं है। |  |
| authorities.open | Open | खोलें |  |
| authorities.remove | Remove | हटाएँ |  |
| authorities.retry | Retry | दोबारा कोशिश करें |  |
| authorities.identity.pending | Checking | जाँच हो रही है |  |
| authorities.identity.found | Found | मिल गया |  |
| authorities.identity.details_differ | Details differ | विवरण मेल नहीं खाते |  |
| authorities.identity.not_found | Not found | नहीं मिला |  |
| authorities.identity.lookup_failed | Lookup failed | जाँच विफल रही |  |
| authorities.identity.not_checked | Not checked yet | अभी जाँचा नहीं गया |  |
| authorities.viewer.text | Judgment text | निर्णय का पाठ |  |
| authorities.viewer.loading | Loading judgment | निर्णय लोड हो रहा है |  |
| authorities.viewer.lookup_failed | Lookup failed | जाँच विफल रही |  |
| authorities.viewer.not_found | Not found | नहीं मिला |  |
| authorities.viewer.not_permitted | The terms do not permit showing this text | शर्तें यह पाठ दिखाने की अनुमति नहीं देतीं |  |
| authorities.viewer.retry | Retry | दोबारा कोशिश करें |  |
| authorities.viewer.mark | Mark passage | अंश चिह्नित करें |  |
| authorities.viewer.mark_hint | Select a passage in the judgment text, then choose {action}. The text can take the focus: Tab to it and use the arrow keys with Shift to select a passage, then {action}. | निर्णय के पाठ में कोई अंश चुनें, फिर {action}। पाठ पर फ़ोकस जा सकता है: टैब दबाकर उस पर जाएँ, फिर शिफ़्ट के साथ तीर कुंजियाँ दबाकर अंश चुनें और {action}। |  |
| authorities.viewer.marked | Marked passages | चिह्नित अंश |  |
| authorities.viewer.remove | Remove passage | अंश हटाएँ |  |
| authorities.viewer.limit.one | The limit of {max} marked passage is reached. | {max} चिह्नित अंश की सीमा पूरी हो गई है। |  |
| authorities.viewer.limit.many | The limit of {max} marked passages is reached. | {max} चिह्नित अंशों की सीमा पूरी हो गई है। |  |
| authorities.viewer.not_found_hint | Check the citation or add the judgment by link. | हवाला जाँचें या निर्णय को लिंक से जोड़ें। |  |
| authorities.viewer.permitted_hint | Only the citation and the details above are shown. | केवल ऊपर दिया हवाला और विवरण दिखाए गए हैं। |  |
| authorities.manual.open | Confirm a judgment manually | निर्णय की स्वयं पुष्टि करें |  |
| authorities.manual.heading | Confirm a judgment that is not on Indian Kanoon | उस निर्णय की पुष्टि करें जो इंडियन कानून पर नहीं है |  |
| authorities.manual.citation | Citation | हवाला |  |
| authorities.manual.passage | Supporting passage | समर्थक अंश |  |
| authorities.manual.passage_hint | Paste the passage from the judgment. At most 4000 characters. It stays in this browser and is not sent to the server. | निर्णय से अंश चिपकाएँ। अधिकतम 4000 अक्षर। यह इसी ब्राउज़र में रहता है और सर्वर को नहीं भेजा जाता। |  |
| authorities.manual.passage_count | {count} of 4000 characters | 4000 में से {count} अक्षर |  |
| authorities.manual.paragraph | Paragraph number | अनुच्छेद संख्या |  |
| authorities.manual.source | Source link (https) | स्रोत लिंक (एचटीटीपीएस) |  |
| authorities.manual.source_hint | An https link to the page where you read the passage, for example an SCC Online or LiveLaw page. | जिस पृष्ठ पर आपने अंश पढ़ा उसका एचटीटीपीएस लिंक, जैसे किसी विधि रिपोर्ट या वेबसाइट का पृष्ठ। |  |
| authorities.manual.affirm | I have read this passage in the judgment and it states the point as the court's own view | मैंने यह अंश निर्णय में पढ़ा है और यह बात न्यायालय के अपने मत के रूप में कहता है |  |
| authorities.manual.save | Save confirmation | पुष्टि सहेजें |  |
| authorities.manual.cancel | Cancel | रद्द करें |  |
| authorities.manual.problem.citation | Write the citation. | हवाला लिखें। |  |
| authorities.manual.problem.passage | Paste the supporting passage. | समर्थक अंश चिपकाएँ। |  |
| authorities.manual.problem.passage_too_long | The passage may be at most 4000 characters. | अंश अधिकतम 4000 अक्षरों का हो सकता है। |  |
| authorities.manual.problem.paragraph | Write the paragraph number. | अनुच्छेद संख्या लिखें। |  |
| authorities.manual.problem.source_url | Enter an https source link. | एचटीटीपीएस स्रोत लिंक डालें। |  |
| authorities.manual.problem.not_affirmed | Tick the box to say what you are confirming. | आप क्या पुष्टि कर रहे हैं, यह बताने के लिए बॉक्स पर निशान लगाएँ। |  |
| authorities.manual.problem.ik_listed | This judgment is already on your Indian Kanoon list. Use that entry instead. | यह निर्णय आपकी इंडियन कानून सूची में पहले से है। उसी प्रविष्टि का उपयोग करें। |  |
| authorities.manual.problem.failed | The confirmation could not be saved. Try again. | पुष्टि सहेजी नहीं जा सकी। फिर से कोशिश करें। |  |
| authorities.manual.badge_confirmed | Confirmed by advocate | वकील द्वारा पुष्ट |  |
| authorities.manual.not_app_checked | The advocate confirmed this judgment. The app did not check it. | वकील ने इस निर्णय की पुष्टि की। ऐप ने इसे नहीं जाँचा। |  |
| authorities.manual.paragraph_line | Paragraph {paragraph} | अनुच्छेद {paragraph} |  |
| authorities.manual.source_open | Open source | स्रोत खोलें |  |

## packages/core/src/i18n-areas/backup.ts

Count: 73.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| backup.export_heading | Export a backup | बैकअप निर्यात करें |  |
| backup.export_intro | Save every draft to one encrypted file, so a cleared browser cannot lose your work. | हर मसौदे को एक एन्क्रिप्टेड फ़ाइल में सहेजें, ताकि ब्राउज़र साफ़ होने पर भी आपका काम न खोए। |  |
| backup.password_label | Password | पासवर्ड |  |
| backup.password_hint_one | At least {count} character. | कम से कम {count} अक्षर। |  |
| backup.password_hint_many | At least {count} characters. | कम से कम {count} अक्षर। |  |
| backup.confirm_password_label | Confirm password | पासवर्ड दोबारा लिखें |  |
| backup.export_button | Export backup | बैकअप निर्यात करें |  |
| backup.error_password_short_one | Use a password of at least {count} character. | कम से कम {count} अक्षर का पासवर्ड रखें। |  |
| backup.error_password_short_many | Use a password of at least {count} characters. | कम से कम {count} अक्षरों का पासवर्ड रखें। |  |
| backup.error_password_mismatch | The two passwords do not match. | दोनों पासवर्ड एक जैसे नहीं हैं। |  |
| backup.error_export_failed | The backup could not be prepared. Try again. | बैकअप तैयार नहीं हो सका। फिर कोशिश करें। |  |
| backup.export_ready | Your backup is ready. | आपका बैकअप तैयार है। |  |
| backup.download_link | Download backup | बैकअप डाउनलोड करें |  |
| backup.keep_password_note | Keep the password somewhere safe. Without it the file cannot be opened. | पासवर्ड कहीं सुरक्षित रखें। इसके बिना फ़ाइल नहीं खुलेगी। |  |
| backup.import_heading | Import a backup | बैकअप आयात करें |  |
| backup.import_intro | You are asked before anything is added. A draft changed in both places is kept as a second copy, so no work is lost. | कुछ भी जोड़ने से पहले आपसे पूछा जाता है। जो मसौदा दोनों जगह बदला है, वह दूसरी प्रति के रूप में रखा जाता है, इसलिए कोई काम नहीं खोता। |  |
| backup.import_question | Add the drafts in {file} to this device? A draft that is already here is updated when the backup holds a newer save of it. If both were changed, yours is kept as a second copy. | {file} के मसौदे इस डिवाइस में जोड़ें? जो मसौदा यहाँ पहले से है, वह तब बदला जाता है जब बैकअप में उसकी नई प्रति हो। यदि दोनों बदले हैं, तो आपका मसौदा दूसरी प्रति के रूप में रखा जाता है। |  |
| backup.import_yes | Yes, add these drafts | हाँ, ये मसौदे जोड़ें |  |
| backup.import_cancel | Cancel | रद्द करें |  |
| backup.file_label | Backup file | बैकअप फ़ाइल |  |
| backup.import_password_label | Backup password | बैकअप का पासवर्ड |  |
| backup.import_button | Import backup | बैकअप आयात करें |  |
| backup.error_no_file | Choose a backup file first. | पहले बैकअप फ़ाइल चुनें। |  |
| backup.error_no_password | Enter the backup password. | बैकअप का पासवर्ड लिखें। |  |
| backup.error_wrong_password | Wrong password. Check the password and try again. If the password is right, the file may be damaged, so try another copy of the backup. | पासवर्ड ग़लत है। पासवर्ड जाँचकर फिर कोशिश करें। अगर पासवर्ड सही है तो फ़ाइल खराब हो सकती है, इसलिए बैकअप की दूसरी प्रति चुनें। |  |
| backup.error_newer_version | This backup was made by a newer version of Arzi. Update the app and try again. | यह बैकअप Arzi के नए संस्करण से बना है। ऐप को अपडेट करके फिर कोशिश करें। |  |
| backup.error_duplicate_drafts | This file is damaged: two different drafts in it are marked as one draft. They are named {titles}. Nothing on this device was changed. Choose another backup file. | यह फ़ाइल खराब है: इसमें दो अलग मसौदे एक ही मसौदा बताए गए हैं। उनके नाम {titles} हैं। इस डिवाइस पर कुछ नहीं बदला। कोई दूसरी बैकअप फ़ाइल चुनें। |  |
| backup.draft_without_title | a draft with no name | बिना नाम का मसौदा |  |
| backup.titles_and | and | और |  |
| backup.default_paper_note | No paper size was saved for {titles}, so A4 was used. You can change the paper size on the Check and download stage. | {titles} के लिए पेपर का आकार सहेजा नहीं गया था, इसलिए A4 इस्तेमाल किया गया। आप पेपर का आकार जाँच और डाउनलोड चरण पर बदल सकते हैं। |  |
| backup.error_invalid_backup | That file is not an Arzi backup. Choose a backup file and try again. | यह फ़ाइल Arzi का बैकअप नहीं है। बैकअप फ़ाइल चुनकर फिर कोशिश करें। |  |
| backup.error_import_failed | The backup could not be imported. Check the file and the password. | बैकअप आयात नहीं हो सका। फ़ाइल और पासवर्ड जाँचें। |  |
| backup.imported_one | Imported {count} draft. | {count} मसौदा आयात हुआ। |  |
| backup.imported_many | Imported {count} drafts. | {count} मसौदे आयात हुए। |  |
| backup.conflict_one | {count} conflict copy was kept as a separate draft. | टकराव वाली {count} प्रति अलग मसौदे के रूप में रखी गई। |  |
| backup.conflict_many | {count} conflict copies were kept as a separate draft. | टकराव वाली {count} प्रतियाँ अलग मसौदे के रूप में रखी गईं। |  |
| backup.storage_heading | Storage | भंडारण |  |
| backup.storage_granted | Storage is protected. The browser will not clear your drafts to free space. | भंडारण सुरक्षित है। जगह खाली करने के लिए ब्राउज़र आपके मसौदे नहीं मिटाएगा। |  |
| backup.storage_denied | The browser can clear your drafts when space runs low. Ask it to keep them, and export a backup now and then. | जगह कम होने पर ब्राउज़र आपके मसौदे मिटा सकता है। ब्राउज़र से इन्हें रखने के लिए कहें, और समय-समय पर बैकअप निर्यात करते रहें। |  |
| backup.storage_unsupported | This browser cannot protect storage from cleanup. Export a backup regularly. | यह ब्राउज़र भंडारण को सफ़ाई से नहीं बचा सकता। नियमित रूप से बैकअप निर्यात करें। |  |
| backup.storage_unknown | The browser has not said yet whether it will keep your drafts. You can ask it to keep them. | ब्राउज़र ने अभी नहीं बताया कि वह आपके मसौदे रखेगा या नहीं। आप उससे इन्हें रखने के लिए कह सकते हैं। |  |
| backup.request_storage_button | Request persistent storage | पक्का भंडारण माँगें |  |
| backup.sign_in_heading | Sign in to Arzi | Arzi में साइन इन करें |  |
| backup.sign_in_checking | Checking your session... | आपका सत्र जाँचा जा रहा है... |  |
| backup.sign_in_use_approved_account | Use the Google account the office has approved for you. | वही Google खाता इस्तेमाल करें जो दफ़्तर ने आपके लिए मंज़ूर किया है। |  |
| backup.sign_in_not_allowed | This account is not on the approved list. Ask the office to add it, then sign in again. | यह खाता मंज़ूर सूची में नहीं है। दफ़्तर से इसे जोड़ने के लिए कहें, फिर दोबारा साइन इन करें। |  |
| backup.sign_in_other_account | Sign in with another account, or sign out of this one. | किसी दूसरे खाते से साइन इन करें, या इस खाते से साइन आउट करें। |  |
| backup.sign_in_sign_out | Sign out | साइन आउट |  |
| backup.sign_in_error | Sign in did not finish. Please try again. | साइन इन पूरा नहीं हुआ। कृपया फिर कोशिश करें। |  |
| backup.sign_in_continue_google | Continue with Google | Google के साथ जारी रखें |  |
| backup.sign_in_drive_only_own | Arzi can see and save only its own files in your Google Drive. | Arzi आपके Google Drive में केवल अपनी ही फ़ाइलें देख और सहेज सकता है। |  |
| backup.sign_in_device_only | Save on this device only | केवल इसी डिवाइस पर सहेजें |  |
| backup.sign_in_use_another_account | Use another Google account | कोई दूसरा Google खाता इस्तेमाल करें |  |
| backup.page_about | About Arzi | Arzi के बारे में |  |
| backup.page_privacy | Privacy policy | गोपनीयता नीति |  |
| backup.sign_in_try_again | Try again | फिर कोशिश करें |  |
| backup.sign_in_notice_refused | Google did not finish the sign-in. Try again. | Google ने साइन इन पूरा नहीं किया। फिर कोशिश करें। |  |
| backup.sign_in_notice_mismatch | That sign-in was too old or did not start here. Try again. | वह साइन इन बहुत पुराना था या यहाँ से शुरू नहीं हुआ था। फिर कोशिश करें। |  |
| backup.sign_in_notice_unavailable | The sign-in service could not be reached. Try again in a minute. | साइन इन सेवा तक पहुँचा नहीं जा सका। एक मिनट में फिर कोशिश करें। |  |
| backup.sign_in_notice_storage_blocked | Your browser is blocking storage for this site, so Google's answer could not be matched. Allow site data for Arzi or leave private browsing, then try again. | आपका ब्राउज़र इस साइट के लिए भंडारण रोक रहा है, इसलिए Google का उत्तर मिलान नहीं हो सका। Arzi के लिए साइट डेटा की अनुमति दें या निजी ब्राउज़िंग छोड़ें, फिर कोशिश करें। |  |
| backup.disconnect_drive | Disconnect Google Drive | Google Drive डिस्कनेक्ट करें |  |
| backup.disconnect_confirm | Arzi will stop saving to your Google Drive on every device, and Google will ask you to sign in again on each device. Drafts on this device stay here. | Arzi हर डिवाइस पर आपके Google Drive में सहेजना बंद कर देगा, और Google हर डिवाइस पर आपसे फिर से साइन इन करने को कहेगा। इस डिवाइस के मसौदे यहीं रहेंगे। |  |
| backup.disconnect_button | Disconnect | डिस्कनेक्ट करें |  |
| backup.disconnect_keep | Keep it | रहने दें |  |
| backup.disconnect_working | Disconnecting… | डिस्कनेक्ट हो रहा है… |  |
| backup.disconnect_done | Google Drive is disconnected. | Google Drive डिस्कनेक्ट हो गया। |  |
| backup.disconnect_failed | Google Drive could not be disconnected. Try again. | Google Drive डिस्कनेक्ट नहीं हो सका। फिर कोशिश करें। |  |
| backup.disconnect_google | Disconnect Google | Google डिस्कनेक्ट करें |  |
| backup.disconnect_confirm_google | Arzi will stop using your Google account on every device, and Google will ask you to sign in again on each device. Drafts on this device stay here. | Arzi हर डिवाइस पर आपका Google खाता इस्तेमाल करना बंद कर देगा, और Google हर डिवाइस पर आपसे फिर से साइन इन करने को कहेगा। इस डिवाइस के मसौदे यहीं रहेंगे। |  |
| backup.disconnect_done_google | Google is disconnected. | Google डिस्कनेक्ट हो गया। |  |
| backup.disconnect_failed_google | Google could not be disconnected. Try again. | Google डिस्कनेक्ट नहीं हो सका। फिर कोशिश करें। |  |
| backup.disconnect_try_again | Try again | फिर कोशिश करें |  |
| backup.disconnect_nothing | Nothing was found to withdraw here. You can remove Arzi in your Google Account under Security, third-party access. | यहाँ वापस लेने के लिए कुछ नहीं मिला। आप Google खाते में सुरक्षा, तृतीय-पक्ष पहुँच के अंतर्गत Arzi हटा सकते हैं। |  |

## packages/core/src/i18n-areas/calendar.ts

Count: 15.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| calendar.heading | Calendar file | कैलेंडर फ़ाइल |  |
| calendar.intro | The calendar file is made in this browser and is not sent anywhere. The app does not connect to any calendar. | कैलेंडर फ़ाइल इसी ब्राउज़र में बनती है और कहीं भेजी नहीं जाती। ऐप किसी कैलेंडर से नहीं जुड़ता। |  |
| calendar.names_question | What the file shows | फ़ाइल में क्या दिखे |  |
| calendar.names_reference | Only the case reference | केवल मुक़दमे का संदर्भ |  |
| calendar.names_parties | The case reference and the party names | मुक़दमे का संदर्भ और पक्षकारों के नाम |  |
| calendar.names_note | A calendar sits on a phone others may see, so the party names and the draft title are not written into the file unless you choose them. | कैलेंडर ऐसे फ़ोन पर रहता है जिसे दूसरे भी देख सकते हैं, इसलिए आपके चुनने तक पक्षकारों के नाम और मसौदे का शीर्षक फ़ाइल में नहीं लिखे जाते। |  |
| calendar.dates_question | Dates to save | सहेजने की तिथियाँ |  |
| calendar.kind.hearing | hearing | सुनवाई |  |
| calendar.kind.next_date | next date | अगली तिथि |  |
| calendar.kind.due_date | due date | देय तिथि |  |
| calendar.save | Save as a calendar file | कैलेंडर फ़ाइल के रूप में सहेजें |  |
| calendar.saved | The calendar file is saved. Opening it again updates the same dates and adds no second copy. | कैलेंडर फ़ाइल सहेजी गई। इसे दोबारा खोलने पर वही तिथियाँ अद्यतन होती हैं और दूसरी प्रति नहीं जुड़ती। |  |
| calendar.choose_one | Choose at least one date. | कम से कम एक तिथि चुनें। |  |
| calendar.none | There is no date to save yet. Add a hearing in the case diary, or a due date in the drafts list. | अभी सहेजने के लिए कोई तिथि नहीं है। केस डायरी में सुनवाई जोड़ें, या मसौदों की सूची में देय तिथि लिखें। |  |
| calendar.remind_day_before | Remind me at 9 AM the day before | एक दिन पहले सुबह 9 बजे याद दिलाएँ |  |

## packages/core/src/i18n-areas/citations.ts

Count: 65.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| citations.title | Citations | हवाले |  |
| citations.check_all | Check all | सभी जाँचें |  |
| citations.none | This draft cites no judgment on the authorities list. | यह मसौदा प्राधिकार सूची के किसी निर्णय का हवाला नहीं देता। |  |
| citations.list_label | Citation checks | हवालों की जाँचें |  |
| citations.proposition | Proposition | प्रतिपाद्य |  |
| citations.passage | Passage | अंश |  |
| citations.passage_unread | This passage could not be read in this session. | यह अंश इस सत्र में पढ़ा नहीं जा सका। |  |
| citations.passage_missing | Passage not available | अंश उपलब्ध नहीं है |  |
| citations.table_caption | Checks for this citation | इस हवाले की जाँचें |  |
| citations.col_check | Check | जाँच |  |
| citations.col_result | Result | नतीजा |  |
| citations.row_identity | Identity | पहचान |  |
| citations.row_quotation | Exact quotation | अक्षरशः उद्धरण |  |
| citations.row_support | Support for the point | प्रतिपाद्य का समर्थन |  |
| citations.row_later | Later judicial treatment | बाद के निर्णयों का रुख |  |
| citations.later_not_checked | Not checked by the app | ऐप ने जाँचा नहीं |  |
| citations.identity.found | Found | मिला |  |
| citations.identity.details_differ | Found but details differ | मिला पर ब्यौरा अलग है |  |
| citations.identity.not_found | Not found | नहीं मिला |  |
| citations.identity.lookup_failed | Lookup failed | खोज विफल रही |  |
| citations.identity.not_checked | Not checked yet | अभी जाँचा नहीं गया |  |
| citations.quotation.exact | Matches | मिलता है |  |
| citations.quotation.differs | Does not match | नहीं मिलता |  |
| citations.quotation.not_checked | Not checked (source text unavailable) | जाँचा नहीं गया (स्रोत का पाठ उपलब्ध नहीं) |  |
| citations.quotation.not_applicable | Not applicable (no quotation) | लागू नहीं (कोई उद्धरण नहीं) |  |
| citations.support.supported | Supports | समर्थन देता है |  |
| citations.support.unsupported | Does not support | समर्थन नहीं देता |  |
| citations.support.not_checked | Not checked yet | अभी जाँचा नहीं गया |  |
| citations.status.found | Found | मिला |  |
| citations.status.found_details_differ | Found but details differ | मिला पर ब्यौरा अलग है |  |
| citations.status.found_passage_unsupported | Found, passage does not support | मिला, पर अंश समर्थन नहीं देता |  |
| citations.status.not_found | Not found | नहीं मिला |  |
| citations.status.lookup_failed | Lookup failed | खोज विफल रही |  |
| citations.status.not_checked | Not checked yet | अभी जाँचा नहीं गया |  |
| citations.overall | Overall: {status} | कुल मिलाकर: {status} |  |
| citations.badge.confirmed | Confirmed | पुष्ट |  |
| citations.confirmed_note | You confirmed this proposition against the passage above. | आपने ऊपर के अंश के सामने इस प्रतिपाद्य की पुष्टि की है। |  |
| citations.badge.lapsed | Lapsed | पुष्टि टूट गई |  |
| citations.lapsed_note | The text changed since you confirmed. Read the passage again and confirm once more. | पुष्टि के बाद पाठ बदल गया है। अंश दोबारा पढ़ें और फिर से पुष्टि करें। |  |
| citations.hint.lookup_failed | The lookup failed, so the app cannot check identity or quotation yet. Recheck the citation. | खोज विफल रही, इसलिए ऐप अभी पहचान या उद्धरण की जाँच नहीं कर सकता। हवाले की दोबारा जाँच करें। |  |
| citations.hint.passage_changed | The passage in the judgment text changed after it was marked, so the app cannot use it for this citation. Read it again and confirm once more. | चिह्नित करने के बाद निर्णय के पाठ में यह अंश बदल गया, इसलिए ऐप इस हवाले के लिए उसका इस्तेमाल नहीं कर सकता। इसे दोबारा पढ़ें और फिर से पुष्टि करें। |  |
| citations.hint.passage_unread | This passage could not be read in this session, so it is not shown and the download stays blocked until it is read again. Recheck the citation. | यह अंश इस सत्र में पढ़ा नहीं जा सका, इसलिए यह नहीं दिख रहा और जब तक इसे दोबारा न पढ़ा जाए, डाउनलोड रुका रहेगा। हवाले की दोबारा जाँच करें। |  |
| citations.hint.unlocatable | The app cannot locate this passage in the fetched text, so it cannot confirm this citation. Recheck the citation, or replace it. | ऐप लाए गए पाठ में यह अंश नहीं खोज पाता, इसलिए यह हवाले की पुष्टि नहीं कर सकता। हवाले की दोबारा जाँच करें, या उसे बदल दें। |  |
| citations.hint.confirm_blocked | Correct this problem before you can confirm. | पुष्टि से पहले इस गड़बड़ी को ठीक करें। |  |
| citations.confirm | Confirm | पुष्टि करें |  |
| citations.recheck | Recheck | दोबारा जाँचें |  |
| citations.check_support | Check support | समर्थन जाँचें |  |
| citations.see_sent | See what is sent | देखें क्या भेजा जाता है |  |
| citations.support.held_name_one | Part of a party's name is still visible in the claim: {word}. Tick below to send it as typed. | दावे में किसी पक्ष के नाम का एक हिस्सा अभी दिख रहा है: {word}। उसे वैसे ही भेजने के लिए नीचे निशान लगाएँ। |  |
| citations.support.held_name_many | Parts of a party's names are still visible in the claim: {words}. Tick below to send them as typed. | दावे में किसी पक्ष के नामों के कुछ हिस्से अभी दिख रहे हैं: {words}। उन्हें वैसे ही भेजने के लिए नीचे निशान लगाएँ। |  |
| citations.support.skipped_one | Check all did not send 1 held check because part of a name or a number is still visible in its claim: {citations}. Tick it and press Check support. | सभी जाँचें ने 1 रुकी हुई जाँच नहीं भेजी क्योंकि उसके दावे में किसी नाम का हिस्सा या कोई नंबर अभी दिख रहा है: {citations}। उस पर निशान लगाकर समर्थन जाँचें दबाएँ। |  |
| citations.support.skipped_many | Check all did not send {count} held checks because part of a name or a number is still visible in their claims: {citations}. Tick each and press Check support. | सभी जाँचें ने {count} रुकी हुई जाँचें नहीं भेजीं क्योंकि उनके दावों में किसी नाम का हिस्सा या कोई नंबर अभी दिख रहा है: {citations}। हर एक पर निशान लगाकर समर्थन जाँचें दबाएँ। |  |
| citations.gate | Download check | डाउनलोड की जाँच |  |
| citations.gate_allowed | Download allowed | डाउनलोड की अनुमति है |  |
| citations.gate_nothing | No citations to check in the drafted sections | तैयार किए गए खंडों में जाँचने के लिए कोई हवाला नहीं |  |
| citations.gate_export_note | This covers the citations in the drafted sections only. The Check and download stage also checks citations elsewhere in the file and shows the other checks. | यह केवल तैयार किए गए खंडों के हवालों के बारे में है। जाँच और डाउनलोड चरण फ़ाइल में अन्य जगहों के हवालों की भी जाँच करता है और बाकी जाँचें दिखाता है। |  |
| citations.gate_blocked | Download blocked | डाउनलोड रुका हुआ है |  |
| citations.attention.none | No citation needs attention | किसी हवाले पर ध्यान देने की ज़रूरत नहीं |  |
| citations.attention.one | 1 citation needs attention | 1 हवाले पर ध्यान देना है |  |
| citations.attention.many | {count} citations need attention | {count} हवालों पर ध्यान देना है |  |
| citations.unlisted.none | No unlisted citations | ऐसा कोई हवाला नहीं जो सूची में न हो |  |
| citations.unlisted.one | 1 unlisted citation in the text. Remove it, or cite a marked passage of a listed judgment instead. | पाठ में 1 ऐसा हवाला है जो सूची में नहीं है। उसे हटाएँ, या सूची में शामिल निर्णय के चिह्नित अंश का हवाला दें। |  |
| citations.unlisted.many | {count} unlisted citations in the text. Remove each, or cite a marked passage of a listed judgment instead. | पाठ में {count} ऐसे हवाले हैं जो सूची में नहीं हैं। इन्हें हटाएँ, या सूची में शामिल निर्णय के चिह्नित अंश का हवाला दें। |  |
| citations.gate_allowed_note | Every citation in the text is on the authorities list and confirmed. | पाठ में हर हवाला प्राधिकार सूची में है और पुष्ट है। |  |
| citations.gate_blocked_note | Download stays blocked until each citation is confirmed against a passage from the identified judgment. | जब तक हर हवाले की पुष्टि पहचाने गए निर्णय के किसी अंश के सामने नहीं हो जाती, डाउनलोड रुका रहेगा। |  |

## packages/core/src/i18n-areas/compare.ts

Count: 21.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| compare.heading | Compare | तुलना |  |
| compare.intro | Removed words are struck through and added words are underlined. Nothing here changes the draft. | हटाए गए शब्द काटकर दिखाए जाते हैं और जोड़े गए शब्द रेखांकित दिखाए जाते हैं। यहाँ से मसौदे में कुछ नहीं बदलता। |  |
| compare.legend_removed | Removed | हटाया गया |  |
| compare.legend_added | Added | जोड़ा गया |  |
| compare.section | Section | खंड |  |
| compare.against | Compare against | इसके सामने तुलना करें |  |
| compare.against_revision | The revision before the chosen one | चुने हुए संस्करण से पहले का संस्करण |  |
| compare.against_copy | A conflict copy of this draft | इस मसौदे की टकराव प्रति |  |
| compare.revision | Revision | संस्करण |  |
| compare.copy | Conflict copy | टकराव प्रति |  |
| compare.no_sections | No section has a draft yet, so there is nothing to compare. | अभी किसी खंड का मसौदा नहीं है, इसलिए तुलना के लिए कुछ नहीं है। |  |
| compare.first_revision | This is the first revision of the section. There is nothing before it. | यह खंड का पहला संस्करण है। इससे पहले कुछ नहीं है। |  |
| compare.no_copies | This draft has no conflict copy. A copy appears when the same draft is saved on two devices and both texts differ. | इस मसौदे की कोई टकराव प्रति नहीं है। जब एक ही मसौदा दो उपकरणों पर सहेजा जाता है और दोनों का पाठ अलग होता है, तब प्रति बनती है। |  |
| compare.counts | {added} words added, {removed} words removed | {added} शब्द जोड़े गए, {removed} शब्द हटाए गए |  |
| compare.no_change | No word changed here. | यहाँ कोई शब्द नहीं बदला। |  |
| compare.no_paragraphs | This section has no paragraphs on one side yet. | इस खंड में अभी एक ओर कोई अनुच्छेद नहीं है। |  |
| compare.take | Take this paragraph into the draft | यह अनुच्छेद मसौदे में लें |  |
| compare.taken | The paragraph was added to the draft as a new revision. | अनुच्छेद मसौदे में नए संस्करण के रूप में जोड़ दिया गया। |  |
| compare.copy_stays | The copy stays as it is and every earlier revision is kept. Taking adds the paragraph, it deletes nothing. | प्रति जैसी है वैसी रहती है और हर पुराना संस्करण बना रहता है। लेने से अनुच्छेद जुड़ता है, कुछ हटता नहीं। |  |
| compare.in_draft | This paragraph is already in the draft. | यह अनुच्छेद मसौदे में पहले से है। |  |
| compare.load_failed | The copies of this draft could not be read. The draft is as it was. | इस मसौदे की प्रतियाँ पढ़ी नहीं जा सकीं। मसौदा जैसा था वैसा है। |  |

## packages/core/src/i18n-areas/defect_checks.ts

Count: 21.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| defect_checks.heading | Registry defect checks | रजिस्ट्री दोषों की जाँचें |  |
| defect_checks.note | Built-in checks come with the app and you can switch any of them off. Your own checks are reminders you tick yourself in the checklist before download. | अंतर्निहित जाँचें ऐप के साथ आती हैं और आप उनमें से कोई भी बंद कर सकते हैं। आपकी अपनी जाँचें केवल अनुस्मारक हैं, जिन्हें आप डाउनलोड से पहले जाँच सूची में स्वयं निशान लगाते हैं। |  |
| defect_checks.built_in_heading | Built-in checks | अंतर्निहित जाँचें |  |
| defect_checks.built_in_empty | This version has no built-in checks. | इस संस्करण में कोई अंतर्निहित जाँच नहीं है। |  |
| defect_checks.built_in_toggle | Show this check: {title} | यह जाँच दिखाएँ: {title} |  |
| defect_checks.own_heading | Your own checks | आपकी अपनी जाँचें |  |
| defect_checks.own_empty | You have not added any checks. | आपने कोई जाँच नहीं जोड़ी है। |  |
| defect_checks.title_label | Short title | छोटा शीर्षक |  |
| defect_checks.description_label | Description | विवरण |  |
| defect_checks.add | Add check | जाँच जोड़ें |  |
| defect_checks.add_heading | Add a check | एक जाँच जोड़ें |  |
| defect_checks.save | Save | सहेजें |  |
| defect_checks.cancel | Cancel | रद्द करें |  |
| defect_checks.edit | Edit | संपादित करें |  |
| defect_checks.delete | Delete | हटाएँ |  |
| defect_checks.edit_title | Edit {title} | {title} को संपादित करें |  |
| defect_checks.delete_title | Delete {title} | {title} को हटाएँ |  |
| defect_checks.enabled | Show in the checklist | सूची में दिखाएँ |  |
| defect_checks.title_required | Enter a short title first. | पहले एक छोटा शीर्षक लिखें। |  |
| defect_checks.list_label | Registry defect checks | रजिस्ट्री दोषों की जाँचें |  |
| defect_checks.own_list_label | Your own defect checks | आपकी अपनी दोषों की जाँचें |  |

## packages/core/src/i18n-areas/design_a.ts

Count: 1.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_a.new_draft | + New draft | + नया मसौदा |  |

## packages/core/src/i18n-areas/design_d.ts

Count: 5.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_d.drafts.edit_dates | Edit dates | तिथियाँ बदलें |  |
| design_d.due.group_overdue | Overdue | अतिदेय |  |
| design_d.due.group_today | Today | आज |  |
| design_d.due.group_this_week | This week | इस सप्ताह |  |
| design_d.due.group_later | Later | बाद में |  |

## packages/core/src/i18n-areas/design_e.ts

Count: 2.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_e.filters | Filters ({count}) | फ़िल्टर ({count}) |  |
| design_e.week_empty | No drafts due this week. | इस सप्ताह कोई मसौदा देय नहीं है। |  |

## packages/core/src/i18n-areas/design_ff.ts

Count: 2.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_ff.role_not_chosen | Role not chosen | भूमिका नहीं चुनी |  |
| design_ff.choose_role_prompt | Choose a role | भूमिका चुनें |  |

## packages/core/src/i18n-areas/design_g.ts

Count: 3.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_g.cite_broken | A citation in the box has a cut code: {name}. Nothing is saved until you choose. | बॉक्स में एक उद्धरण का कोड कटा हुआ है: {name}। आपके चुनने तक कुछ सहेजा नहीं जाएगा। |  |
| design_g.cite_removed | The citation is out of the box: {name}. Check the paragraph, then save. | उद्धरण बॉक्स से हट गया है: {name}। अनुच्छेद देख लें, फिर सहेजें। |  |
| design_g.cite_unsure | Arzi could not tell for certain which characters are left of {name}, so that text is unchanged. Change it by hand, then save. | Arzi पक्का नहीं बता सका कि {name} के कौन-से अक्षर बचे हैं, इसलिए वह पाठ नहीं बदला गया। उसे स्वयं ठीक करें, फिर सहेजें। |  |

## packages/core/src/i18n-areas/design_g2.ts

Count: 4.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_g2.change_dates | Change dates | तारीखें बदलें |  |
| design_g2.dates_not_saved | These dates were not saved. They are still in the boxes: try again before you close. | ये तारीखें सहेजी नहीं गईं। वे अभी भी बॉक्स में हैं: बंद करने से पहले फिर कोशिश करें। |  |
| design_g2.dates_try_again | Try again | फिर कोशिश करें |  |
| design_g2.dates_saved | Saved | सहेजा गया |  |

## packages/core/src/i18n-areas/design_g8.ts

Count: 1.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_g8.due_row_not_saved | Not saved | सहेजा नहीं गया |  |

## packages/core/src/i18n-areas/design_h.ts

Count: 2.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_h.hindi.options | Typing options | टाइपिंग विकल्प |  |
| design_h.file.none | No file chosen | कोई फ़ाइल नहीं चुनी |  |

## packages/core/src/i18n-areas/design_k3.ts

Count: 3.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_k3.status.parties_need_role | Choose a role for every party | हर पक्षकार के लिए भूमिका चुनें |  |
| design_k3.choose_role_for | Choose a role for {party} | {party} के लिए भूमिका चुनें |  |
| design_k3.party_roles_places | Parties without a role | बिना भूमिका वाले पक्षकार |  |

## packages/core/src/i18n-areas/design_m.ts

Count: 41.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_m.review_masked_text | Check what will be sent | जो भेजा जाएगा उसे जाँचें |  |
| design_m.add_party | Add a party | एक पक्षकार जोड़ें |  |
| design_m.party_register | Party register | पक्षकार रजिस्टर |  |
| design_m.blockers_label | To fix before Download | डाउनलोड से पहले ठीक करने की बातें |  |
| design_m.repair_in | Repair in {tab} | {tab} में ठीक करें |  |
| design_m.optional_items_one | 1 optional item | 1 वैकल्पिक बात |  |
| design_m.optional_items_many | {count} optional items | {count} वैकल्पिक बातें |  |
| design_m.review_section | Review {section} | {section} की समीक्षा करें |  |
| design_m.approve_wait_editor | Save or cancel the paragraph you are changing before you approve {section}. | {section} स्वीकृत करने से पहले, जिस अनुच्छेद को आप बदल रहे हैं उसे सहेजें या रद्द करें। |  |
| design_m.go_to_open_paragraph | Go to the paragraph | अनुच्छेद पर जाएँ |  |
| design_m.cite_gone | A citation in this paragraph is gone or broken: {name}. Nothing is saved until you choose. | इस अनुच्छेद का एक उद्धरण हट गया है या टूट गया है: {name}। आपके चुनने तक कुछ सहेजा नहीं जाएगा। |  |
| design_m.cite_put_back | Put it back | वापस लगाएँ |  |
| design_m.cite_remove | Remove citation | उद्धरण हटाएँ |  |
| design_m.cite_put_back_done | The citation is back in the box. Check where it stands, then save. | उद्धरण बॉक्स में वापस लग गया है। देख लें कि वह सही जगह है, फिर सहेजें। |  |
| design_m.cites_in_paragraph | Citations in this paragraph: | इस अनुच्छेद के उद्धरण: |  |
| design_m.cite_check | Not saved. Check the citations in this paragraph: | सहेजा नहीं गया। इस अनुच्छेद के उद्धरण जाँचें: |  |
| design_m.cite_problem_gone | {name}: its citation code is no longer whole in the box. | {name}: इसका उद्धरण कोड अब बॉक्स में पूरा नहीं है। |  |
| design_m.cite_problem_malformed | Broken citation code: “{code}”. | टूटा हुआ उद्धरण कोड: “{code}”। |  |
| design_m.cite_problem_malformed_named | {name}: broken citation code “{code}”. | {name}: टूटा हुआ उद्धरण कोड “{code}”। |  |
| design_m.cite_problem_unknown_passage | {name}: “{code}” is not a passage on the Authorities list. | {name}: “{code}” प्राधिकार सूची का कोई अंश नहीं है। |  |
| design_m.cite_problem_unknown_authority | “{code}” names no authority on the Authorities list. | “{code}” प्राधिकार सूची के किसी प्राधिकार का नाम नहीं है। |  |
| design_m.cite_keep_editing | Keep editing | बदलाव जारी रखें |  |
| design_m.cite_undo_changes | Undo my changes to this paragraph | इस अनुच्छेद में मेरे बदलाव पलटें |  |
| design_m.cite_undo_ask | Undo all your changes to this paragraph? | इस अनुच्छेद में आपके सभी बदलाव पलटें? |  |
| design_m.cite_save_without | Save without {name} | {name} के बिना सहेजें |  |
| design_m.cite_undone | The paragraph is back as it was saved. | अनुच्छेद वैसा ही वापस है जैसा सहेजा गया था। |  |
| design_m.more_choices_summary | {paper} · {language} | {paper} · भाषा: {language} |  |
| design_m.more | More | और दिखाएँ |  |
| design_m.less | Less | कम दिखाएँ |  |
| design_m.word_waits | Hide this word or clear the box before sending. | भेजने से पहले यह शब्द छिपाएँ या बॉक्स खाली करें। |  |
| design_m.back_due | Due | देय |  |
| design_m.back_due_label | Back to Due | देय सूची पर वापस |  |
| design_m.due_work | Work due {date} | काम की अंतिम तारीख {date} |  |
| design_m.due_in_days | in {days} days | {days} दिन में |  |
| design_m.due_today | today | आज |  |
| design_m.due_tomorrow | tomorrow | कल |  |
| design_m.dates_title | Dates: {title} | तारीखें: {title} |  |
| design_m.dates_save | Save dates | तारीखें सहेजें |  |
| design_m.dates_close | Close | बंद करें |  |
| design_m.due_row_not_saved | Not saved — open to try again | सहेजा नहीं गया — फिर से कोशिश के लिए खोलें |  |
| design_m.dates_discard | Discard changes | बदलाव छोड़ दें |  |

## packages/core/src/i18n-areas/design_n.ts

Count: 5.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_n.preview_replaced_nothing_sent | That preview was replaced, so nothing was sent. | वह पूर्वावलोकन बदल दिया गया था, इसलिए कुछ भेजा नहीं गया। |  |
| design_n.preview_cancelled_nothing_sent | That preview was cancelled, so nothing was sent. | वह पूर्वावलोकन रद्द कर दिया गया था, इसलिए कुछ भेजा नहीं गया। |  |
| design_n.drafting_section_type_again | Arzi is drafting this section. You can type again when it finishes. | Arzi इस खंड का मसौदा लिख रहा है। उसके पूरा होने पर आप फिर से टाइप कर सकते हैं। |  |
| design_n.answer_open_question_first | Answer the open question first. | पहले खुले प्रश्न का उत्तर दें। |  |
| design_n.continue_stage | Continue · {stage} | जारी रखें · {stage} |  |

## packages/core/src/i18n-areas/design_p.ts

Count: 5.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_p.reading | Reading | पढ़ना |  |
| design_p.edit | Edit | संपादन |  |
| design_p.hindi_how_it_works | How it works | यह कैसे काम करता है |  |
| design_p.masked | Masked | छिपाया गया |  |
| design_p.draft_view | Draft view | ड्राफ़्ट का रूप |  |

## packages/core/src/i18n-areas/design_q.ts

Count: 3.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_q.citation_checks | Citation checks | हवालों की जाँचें |  |
| design_q.citation_checks_passed | Citation checks passed | हवालों की जाँचें पूरी हुईं |  |
| design_q.open_paragraph | Open the paragraph | पैराग्राफ खोलें |  |

## packages/core/src/i18n-areas/design_u.ts

Count: 6.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_u.save.saving | Saving | सहेजा जा रहा है |  |
| design_u.save.saved | Saved | सहेजा गया |  |
| design_u.save.saved_at | Saved {time} | {time} पर सहेजा गया |  |
| design_u.save.not_saved | Not saved | सहेजा नहीं गया |  |
| design_u.save.not_saved_why | Not saved, see why | सहेजा नहीं गया, कारण देखें |  |
| design_u.backup_line_drive_granted | Saved in this browser. Drive copies are kept when Arzi syncs. | इसी ब्राउज़र में सहेजा है। जब Arzi सिंक करता है, Drive में भी प्रतियाँ रहती हैं। |  |

## packages/core/src/i18n-areas/design_v.ts

Count: 1.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_v.save_refused_busy | Arzi is drafting this section. Save when it finishes. | Arzi यह खंड लिख रहा है। उसके पूरा होने पर सहेजें। |  |

## packages/core/src/i18n-areas/design_w.ts

Count: 20.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_w.actions | Draft actions | मसौदे की कार्रवाइयाँ |  |
| design_w.continue_to | Continue to {tab} | {tab} पर जाएँ |  |
| design_w.entry.case_title | Case and court details | मुकदमे और न्यायालय का विवरण |  |
| design_w.entry.case_filled | Court and case number filled | न्यायालय और मुकदमा संख्या भर गई |  |
| design_w.entry.case_needed | Court and case number needed | न्यायालय और मुकदमा संख्या चाहिए |  |
| design_w.entry.parties_title | Parties | पक्षकार |  |
| design_w.entry.parties_none | No parties yet | अभी कोई पक्षकार नहीं |  |
| design_w.entry.parties_one | 1 party | 1 पक्षकार |  |
| design_w.entry.parties_many | {count} parties | {count} पक्षकार |  |
| design_w.entry.import_title | Import | आयात |  |
| design_w.entry.import_filled | Order text or a paper is added | आदेश का पाठ या एक कागज़ जुड़ा है |  |
| design_w.entry.import_needed | Nothing imported yet | अभी कुछ आयात नहीं हुआ |  |
| design_w.entry.facts_title | Facts and dates | तथ्य और तिथियाँ |  |
| design_w.entry.facts_none | No facts or dates yet | अभी कोई तथ्य या तिथि नहीं |  |
| design_w.entry.facts_count | {facts} facts, {dates} dates | {facts} तथ्य, {dates} तिथियाँ |  |
| design_w.entry.status_filled | Filled | भर गया |  |
| design_w.entry.status_open | Needs input | इनपुट चाहिए |  |
| design_w.return_to_checks | Return to checks | जाँचों पर लौटें |  |
| design_w.entry.case_all_filled | Case details filled | मुकदमे का विवरण भर गया |  |
| design_w.entry.case_all_needed | Case details needed | मुकदमे का विवरण चाहिए |  |

## packages/core/src/i18n-areas/design_x.ts

Count: 4.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_x.export.fix_in | Fix this in {tab} | {tab} में ठीक करें |  |
| design_x.export.details_fold_one | Show 1 empty case detail field | 1 खाली मुकदमे की जानकारी फ़ील्ड दिखाएँ |  |
| design_x.export.details_fold_many | Show {count} empty case detail fields | {count} खाली मुकदमे की जानकारी फ़ील्ड दिखाएँ |  |
| design_x.undo_paragraph_named | Undo paragraph {label} | अनुच्छेद {label} पूर्ववत करें |  |

## packages/core/src/i18n-areas/design_y.ts

Count: 1.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| design_y.preview_remade_after_save | Your words are saved, so the draft has changed. What will be sent was made again from it. Read it, then press Confirm and send again. | आपके शब्द सहेज लिए गए हैं, इसलिए मसौदा बदल गया है। जो भेजा जाएगा, वह उसी से फिर से बनाया गया है। उसे पढ़ें, फिर दोबारा पुष्टि करके भेजें दबाएँ। |  |

## packages/core/src/i18n-areas/dictation.ts

Count: 57.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| dictation.button.dictate | Dictate | बोलकर लिखें |  |
| dictation.button.stop | Stop | रोकें |  |
| dictation.language.label | Language | भाषा |  |
| dictation.language.en | English | अंग्रेज़ी |  |
| dictation.language.hi | Hindi (beta) | हिंदी (बीटा) |  |
| dictation.language.mix | Mixed | मिली-जुली |  |
| dictation.notice.title | Before you start | शुरू करने से पहले |  |
| dictation.notice.text | Your speech is sent in short parts through Arzi's server to Cloudflare's speech service to be turned into text. Arzi does not store the sound. Names you speak are not masked in the sound. Personal words you save for dictation are kept in this browser for this account and sent with each dictated piece to help the speech service in English and Hindi. Arzi's server counts the seconds used each day. Cloudflare handles the sound under its own terms for that service. Please check the text. | आपकी बोली छोटे हिस्सों में Arzi के सर्वर से होकर Cloudflare की वाणी सेवा को पाठ में बदलने के लिए भेजी जाती है। Arzi आवाज़ संग्रहीत नहीं करता। आप जो नाम बोलते हैं, वे आवाज़ में छिपाए नहीं जाते। बोलकर लिखने के लिए आप जो व्यक्तिगत शब्द सहेजते हैं, वे इसी ब्राउज़र में इस खाते के लिए रखे जाते हैं और अंग्रेज़ी और हिंदी में वाणी सेवा की सहायता के लिए बोलकर लिखे गए हर हिस्से के साथ भेजे जाते हैं। Arzi का सर्वर हर दिन इस्तेमाल हुए सेकंड गिनता है। Cloudflare उस सेवा के अपने नियमों के तहत आवाज़ संभालता है। कृपया पाठ की जाँच करें। |  |
| dictation.notice.continue | Continue | आगे बढ़ें |  |
| dictation.notice.short_1 | Your voice goes through Arzi to Cloudflare's speech service to become text. | आपकी आवाज़ पाठ में बदलने के लिए Arzi से होकर Cloudflare की वाणी सेवा तक जाती है। |  |
| dictation.notice.short_2 | Arzi does not keep the sound. | Arzi आवाज़ नहीं रखता। |  |
| dictation.notice.short_3 | Names you say, and personal words you save, go to the speech service as they are. | आप जो नाम बोलते हैं और जो व्यक्तिगत शब्द सहेजते हैं, वे वैसे ही वाणी सेवा तक जाते हैं। |  |
| dictation.mic.no_box | Click in a box in the draft first, then press Dictate. | पहले ड्राफ़्ट के किसी बॉक्स में क्लिक करें, फिर “बोलकर लिखें” दबाएँ। |  |
| dictation.mic.no_box_header_touch | Tap a box in the draft first, then tap Dictate. | पहले ड्राफ़्ट के किसी बॉक्स पर टैप करें, फिर “बोलकर लिखें” पर टैप करें। |  |
| dictation.mic.no_box_touch | Tap a box in the draft first, then tap the mic. | पहले ड्राफ़्ट के किसी बॉक्स पर टैप करें, फिर माइक पर टैप करें। |  |
| dictation.mic.not_a_box | Dictate does not write in this box. Use it in a box for words, such as Bare facts. | “बोलकर लिखें” इस बॉक्स में नहीं लिखता। इसे शब्दों वाले बॉक्स में इस्तेमाल करें, जैसे “मूल तथ्य”। |  |
| dictation.notice.read_more | Read more | और पढ़ें |  |
| dictation.notice.read_less | Show less | कम दिखाएँ |  |
| dictation.notice.not_now | Not now | अभी नहीं |  |
| dictation.minutes_left | Dictation: {minutes} min left today | बोलकर लिखना: आज {minutes} मिनट शेष |  |
| dictation.minutes_left_one | Dictation: 1 min left today | बोलकर लिखना: आज 1 मिनट शेष |  |
| dictation.error.mic_denied | The microphone is not allowed. Allow it for this page and try again. | माइक्रोफ़ोन की अनुमति नहीं है। इस पृष्ठ के लिए अनुमति दें और फिर कोशिश करें। |  |
| dictation.error.no_microphone | No microphone was found on this device. | इस डिवाइस पर कोई माइक्रोफ़ोन नहीं मिला। |  |
| dictation.error.paused | Your time for dictation today is used up. Come back tomorrow. | आज बोलकर लिखने का समय पूरा हो गया है। कल फिर आएँ। |  |
| dictation.error.offline | There is no connection. Check the internet and try again. | कनेक्शन नहीं है। इंटरनेट जाँचें और फिर कोशिश करें। |  |
| dictation.error.signed_out | You are signed out. Sign in again to dictate. | आपका साइन-इन समाप्त हो गया है। बोलकर लिखने के लिए फिर साइन-इन करें। |  |
| dictation.error.unavailable | Dictation is not available right now. Try again later. | बोलकर लिखना अभी उपलब्ध नहीं है। बाद में फिर कोशिश करें। |  |
| dictation.error.unsupported | This browser cannot record sound. | यह ब्राउज़र आवाज़ रिकॉर्ड नहीं कर सकता। |  |
| dictation.preview.insert | Insert | जोड़ें |  |
| dictation.preview.discard | Discard | छोड़ दें |  |
| dictation.error.too_long | That part was longer than the time left today. Try a shorter part. | वह हिस्सा आज बचे समय से लंबा था। छोटा हिस्सा बोलकर कोशिश करें। |  |
| dictation.error.not_allowed | Dictation is not allowed for this account. | इस खाते के लिए बोलकर लिखने की अनुमति नहीं है। |  |
| dictation.error.service_busy | The speech service is busy. Try again in a little while. | बोलकर लिखने की सेवा अभी व्यस्त है। थोड़ी देर बाद दोबारा कोशिश करें। |  |
| dictation.less_than_a_minute | Dictation: less than a minute left today | बोलकर लिखना: आज एक मिनट से कम शेष |  |
| dictation.bar.dictate_into | Dictate into {label} | {label} में बोलकर लिखें |  |
| dictation.bar.choose_target | Click where you want the words to go. | जहाँ आप शब्द रखना चाहते हैं, वहाँ क्लिक करें। |  |
| dictation.bar.choose_target_touch | Tap where you want the words to go. | जहाँ आप शब्द रखना चाहते हैं, वहाँ टैप करें। |  |
| dictation.bar.show_target | Show {label} | {label} दिखाएँ |  |
| dictation.bar.listening | Listening | सुन रहा है |  |
| dictation.bar.mic_starting | Starting the microphone… | माइक्रोफ़ोन चालू हो रहा है… |  |
| dictation.bar.writing | Writing what you said… | आपकी बात लिखी जा रही है… |  |
| dictation.bar.ready_review | Ready to review | जाँच के लिए तैयार |  |
| dictation.bar.gap_missing | {start}–{end} missing | {start}–{end} छूटा हुआ |  |
| dictation.bar.retry_gap | Retry (counts again) | फिर कोशिश करें (फिर गिना जाएगा) |  |
| dictation.bar.type_instead | Type instead | इसके बजाय टाइप करें |  |
| dictation.bar.insert_into | Insert into {label} | {label} में जोड़ें |  |
| dictation.bar.into | Into {label} | {label} में |  |
| dictation.bar.dictate_more | Dictate more | और बोलकर लिखें |  |
| dictation.bar.undo_insert | Undo insert | जोड़ना वापस लें |  |
| dictation.bar.undo_insert_into | Undo insert into {label} | {label} में जोड़ना वापस लें |  |
| dictation.bar.jump_latest | Jump to latest | नवीनतम पर जाएँ |  |
| dictation.bar.text_label | Dictated text to check | जाँचने के लिए बोलकर लिखा पाठ |  |
| dictation.error.still_recording | Stop first, then try that part again. | पहले रोकें, फिर उस हिस्से पर फिर कोशिश करें। |  |
| dictation.error.no_speech | Nothing was heard. Check that the microphone is not muted or used by another app, then press Dictate to try again. | कुछ सुनाई नहीं दिया। जाँचें कि माइक्रोफ़ोन म्यूट न हो और किसी दूसरे ऐप में इस्तेमाल न हो रहा हो, फिर दोबारा कोशिश करने के लिए बोलकर लिखें दबाएँ। |  |
| dictation.bar.this_box | this box | इस बॉक्स |  |
| dictation.bar.switched_off | Dictation is switched off. | बोलकर लिखना बंद है। |  |
| dictation.bar.box_unavailable | This box is unavailable right now. | यह बॉक्स अभी उपलब्ध नहीं है। |  |

## packages/core/src/i18n-areas/dictationBoxes.ts

Count: 0.

## packages/core/src/i18n-areas/dictationWordsBox.ts

Count: 4.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| dictation_words_box.title | Words you dictate | बोलकर लिखे जाने वाले शब्द |  |
| dictation_words_box.label | Personal words | व्यक्तिगत शब्द |  |
| dictation_words_box.help | Words the speech service should expect: local courts, places, your surname. One per line, up to 40 words and 400 characters. Kept in this browser for this account and sent with each dictated piece to help the speech service in English and Hindi. | वे शब्द जिनकी आपकी बोली में अपेक्षा है: स्थानीय न्यायालय, स्थान, आपका उपनाम। हर पंक्ति में एक, अधिकतम ४० शब्द और ४०० अक्षर। इसी ब्राउज़र में इस खाते के लिए रखे जाते हैं और अंग्रेज़ी और हिंदी में वाणी सेवा की सहायता के लिए बोलकर लिखे गए हर हिस्से के साथ भेजे जाते हैं। |  |
| dictation_words_box.clear | Clear | साफ़ करें |  |

## packages/core/src/i18n-areas/export_panel.ts

Count: 83.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| export_panel.heading | Export | निर्यात |  |
| export_panel.document_label | Document | दस्तावेज़ |  |
| export_panel.document.petition | Petition | याचिका |  |
| export_panel.document.stay | Stay application | स्थगन आवेदन |  |
| export_panel.paper_size | Paper size | पेपर का आकार |  |
| export_panel.own_paper | Own size: {width} x {height} mm | अपना आकार: {width} x {height} mm |  |
| export_panel.margins | Margins (inches) | हाशिए (इंच) |  |
| export_panel.margin_top | Top | ऊपर |  |
| export_panel.margin_bottom | Bottom | नीचे |  |
| export_panel.margin_left | Left | बाएँ |  |
| export_panel.margin_right | Right | दाएँ |  |
| export_panel.margin_reset | Reset to court default | न्यायालय के मानक पर लौटें |  |
| export_panel.margin_range | Enter 0.25 to 3 inches. | 0.25 से 3 इंच तक दर्ज करें। |  |
| export_panel.margin_dropped | The margins you entered leave too little room for the text, so the file prints with the margins from the page settings. | आपके दर्ज किए हाशिए पाठ के लिए बहुत कम जगह छोड़ते हैं, इसलिए फ़ाइल पृष्ठ सेटिंग के हाशियों से छपेगी। |  |
| export_panel.margin_not_saved | Your margin change was not saved. The draft still prints with the last margins saved. | हाशिए का बदलाव सहेजा नहीं गया। मसौदा अभी भी पिछले सहेजे गए हाशियों से छपेगा। |  |
| export_panel.margin_outside_range | A saved margin of {value} in was outside 0.25 to 3 in, so the court default is used. | सहेजा गया हाशिया {value} इंच का था, जो 0.25 से 3 इंच के बाहर है, इसलिए न्यायालय का मानक हाशिया लिया जाता है। |  |
| export_panel.checks_heading | Before the file is written | फ़ाइल लिखने से पहले |  |
| export_panel.checks_label | Export checks | निर्यात की जाँचें |  |
| export_panel.status.pass | Pass | ठीक |  |
| export_panel.status.warn | Warning | चेतावनी |  |
| export_panel.status.block | Blocked | रुका हुआ |  |
| export_panel.check.citations | Citations | हवाले |  |
| export_panel.check.sworn_basis | Basis of sworn paragraphs | शपथ वाले अनुच्छेदों का आधार |  |
| export_panel.check.appeal_particulars | Court fee and particulars | न्यायालय शुल्क और विवरण |  |
| export_panel.check.revision_missing | Approved text of each section | हर खंड का स्वीकृत पाठ |  |
| export_panel.check.impugned_order_missing | Impugned order or decree | आक्षेपित आदेश या डिक्री |  |
| export_panel.check.annexures | Annexures | अनुलग्नक |  |
| export_panel.check.details_missing | Case details | मुकदमे की जानकारी |  |
| export_panel.check.filed_under_missing | Filed under | किसके अंतर्गत दायर |  |
| export_panel.check.required_answer_missing | Required answers | ज़रूरी उत्तर |  |
| export_panel.check.party_role_missing | Party roles | पक्षकारों की भूमिका |  |
| export_panel.check.sections_missing | Required sections | ज़रूरी खंड |  |
| export_panel.check.verification_missing | Verification | सत्यापन |  |
| export_panel.check.verification_numbers | Verification paragraph numbers | सत्यापन के अनुच्छेद नंबर |  |
| export_panel.check.dates_unconfirmed | Dates on the list | सूची की तारीखें |  |
| export_panel.check.dates_not_printed | Dates in the text | पाठ में तारीखें |  |
| export_panel.check.format_unconfirmed | Layout settings | लेआउट सेटिंग |  |
| export_panel.check.import_pending | Imported text | आयातित पाठ |  |
| export_panel.check.registry_defects | Registry checklist | रजिस्ट्री जाँच सूची |  |
| export_panel.check.doctype_unknown | Document type | दस्तावेज़ का प्रकार |  |
| export_panel.check.template_invalid | Format of the file | फ़ाइल का प्रारूप |  |
| export_panel.check.refs_missing | References to other paragraphs | दूसरे अनुच्छेदों के संदर्भ |  |
| export_panel.check.token_unknown | Names in the text | पाठ में नाम |  |
| export_panel.check.placeholder_left | Placeholders in the text | पाठ में रिक्त चिह्न |  |
| export_panel.check_passed | 1 check passed | 1 जाँच ठीक मिली |  |
| export_panel.checks_passed | {count} checks passed | {count} जाँचें ठीक मिलीं |  |
| export_panel.passed_label | Checks that passed | जो जाँचें ठीक मिलीं |  |
| export_panel.import_waiting | The text has been read. Press "Keep imported text" to keep it, or "Discard imported text" to drop it, then export again. | पाठ पढ़ा जा चुका है। उसे रखने के लिए "आयात किया पाठ रखें" या हटाने के लिए "आयात किया पाठ हटाएँ" दबाएँ, फिर दोबारा निर्यात करें। |  |
| export_panel.annexure_not_attached_unreferenced | The annexure is on the list, but no file is attached and the text does not name it. Add the file and mention it in the text. | अनुलग्नक सूची में है, पर कोई फ़ाइल संलग्न नहीं है और पाठ में उसका ज़िक्र नहीं है। फ़ाइल जोड़ें और पाठ में उसका ज़िक्र करें। |  |
| export_panel.places.citations | Where each citation stands | हर हवाले की स्थिति |  |
| export_panel.places.details_missing | Case details still to fill in | मुकदमे की जो जानकारी अभी भरनी है |  |
| export_panel.places.refs_missing | Where a reference will print a blank line | जहाँ संदर्भ की जगह खाली पंक्ति छपेगी |  |
| export_panel.places.token_unknown | Where a name is missing | जहाँ नाम छूट गया है |  |
| export_panel.places.placeholder_left | Where a placeholder would print | जहाँ रिक्त-चिह्न छपेगा |  |
| export_panel.places.dates_not_printed | Dates that are not in the text | जो तारीखें पाठ में नहीं हैं |  |
| export_panel.places.sworn_basis | Sections to open and choose a basis in | जिन खंडों को खोलकर आधार चुनना है |  |
| export_panel.places.sections_missing | Sections still to write | जिन खंडों को अभी लिखना है |  |
| export_panel.places.required_answer_missing | Questions still to answer | जिन प्रश्नों के उत्तर अभी देने हैं |  |
| export_panel.places.verification_numbers | Numbers the paragraphs now have | अनुच्छेदों के अभी के नंबर |  |
| export_panel.detail.preliminary_numbers | Preliminary submissions: {numbers} | प्रारंभिक बातें: {numbers} |  |
| export_panel.detail.parawise_numbers | Para-wise reply to the writ petition: {numbers} | लिखित याचिका का पैरा-वार उत्तर: {numbers} |  |
| export_panel.detail.no_numbers | none | कोई नहीं |  |
| export_panel.detail.role_not_printed_one | {count} party whose role is not printed | {count} पक्षकार जिसकी भूमिका फ़ाइल पर नहीं छपती |  |
| export_panel.detail.role_not_printed_many | {count} parties whose role is not printed | {count} पक्षकार जिनकी भूमिका फ़ाइल पर नहीं छपती |  |
| export_panel.blocked_note | The file cannot be written until the blocked items above are cleared. Nothing is saved while a check blocks. | जब तक ऊपर बताई रुकी हुई चीज़ें पूरी नहीं होतीं, तब तक फ़ाइल नहीं लिखी जा सकती। जब तक कोई जाँच रुकी है, कुछ भी सहेजा नहीं जाता। |  |
| export_panel.unconfirmed_heading | Not confirmed | पुष्ट नहीं |  |
| export_panel.unconfirmed_sentence | The layout "{template_name}" (revision {template_revision}) has not been confirmed by an advocate yet. Check the printed file against your court's format. | लेआउट "{template_name}" (संस्करण {template_revision}) को अभी तक किसी अधिवक्ता ने पुष्ट नहीं किया है। छपी फ़ाइल को अपने न्यायालय के प्रारूप से मिलाकर जाँचें। |  |
| export_panel.show_layout_settings | Show the {count} layout settings | {count} लेआउट सेटिंग दिखाएँ |  |
| export_panel.hide_layout_settings | Hide the layout settings | लेआउट सेटिंग छिपाएँ |  |
| export_panel.unconfirmed_label | Not confirmed values | जो मान पुष्ट नहीं हैं |  |
| export_panel.index_heading | Index | अनुक्रमणिका |  |
| export_panel.download_heading | Download | डाउनलोड |  |
| export_panel.backup_note | Keep a backup first. The export lives in the browser until you move it, and a cleared browser loses it. | पहले बैकअप रख लें। जब तक आप इसे कहीं और नहीं ले जाते, निर्यात ब्राउज़र में ही रहता है, और ब्राउज़र साफ़ होने पर वह मिट जाता है। |  |
| export_panel.backup_first | Back up first | पहले बैकअप लें |  |
| export_panel.file_name_label | File name: | फ़ाइल का नाम: |  |
| export_panel.download_button | Download | डाउनलोड करें |  |
| export_panel.download_off_blocked | Download is off until the blocked points above are cleared. | ऊपर बताई रुकी हुई चीज़ें पूरी होने तक डाउनलोड बंद है। |  |
| export_panel.download_off_busy | The file is being made. Download is off until it is ready. | फ़ाइल बन रही है। तैयार होने तक डाउनलोड बंद है। |  |
| export_panel.last_export | Last export: {when} | पिछला निर्यात: {when} |  |
| export_panel.warnings_heading | The file was written. It still needs this before you file it: | फ़ाइल लिख दी गई। दायर करने से पहले यह अभी बाकी है: |  |
| export_panel.warnings_label | Export warnings | निर्यात की चेतावनियाँ |  |
| export_panel.warning_once | {text} This came up {count} time. | {text} यह {count} बार आया। |  |
| export_panel.warning_many | {text} This came up {count} times. | {text} यह {count} बार आया। |  |

## packages/core/src/i18n-areas/fact_details.ts

Count: 15.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| fact_details.heading | These details are in your facts but not in this draft | ये विवरण आपके तथ्यों में हैं, पर इस मसौदे में नहीं |  |
| fact_details.intro | The draft may say each of them again. Nothing on this page changes the draft by itself. | मसौदा इनमें से हर विवरण फिर से लिख सकता है। इस पृष्ठ से अपने आप मसौदे में कुछ नहीं बदलता। |  |
| fact_details.from_fact | From this fact: {text} | इस तथ्य से: {text} |  |
| fact_details.from_notes | From your notes | आपके नोट्स से |  |
| fact_details.kind.date | date | तिथि |  |
| fact_details.kind.amount | amount | राशि |  |
| fact_details.kind.number | number | संख्या |  |
| fact_details.kind.place | place | स्थान |  |
| fact_details.kind.person | person | व्यक्ति |  |
| fact_details.leave_out | Leave it out | इसे छोड़ दें |  |
| fact_details.revise_hint | To keep a detail, ask for a revision in the card below and name it in your instruction. | कोई विवरण रखना हो तो नीचे के कार्ड में संशोधन माँगें और अपने निर्देश में उसे लिखें। |  |
| fact_details.left_out_one | One detail is left out of this draft. | एक विवरण इस मसौदे से छोड़ा गया है। |  |
| fact_details.left_out_many | {count} details are left out of this draft. | {count} विवरण इस मसौदे से छोड़े गए हैं। |  |
| fact_details.bring_back | Show them again | फिर दिखाएँ |  |
| fact_details.nothing_changed | This check runs on this device. Your facts and names are never sent for it. | यह जाँच इसी डिवाइस पर होती है। इसके लिए आपके तथ्य और नाम कहीं नहीं भेजे जाते। |  |

## packages/core/src/i18n-areas/facts.ts

Count: 39.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| facts.heading | Facts | तथ्य |  |
| facts.fact_label | Fact | तथ्य |  |
| facts.confirm | Confirm | पुष्ट करें |  |
| facts.confirmed | Confirmed | पुष्ट |  |
| facts.delete | Delete | हटाएँ |  |
| facts.no_facts | No facts yet | अभी कोई तथ्य नहीं है। |  |
| facts.add_fact | Add fact | तथ्य जोड़ें |  |
| facts.dates_heading | List of dates | तारीखों की सूची |  |
| facts.date_as_written | Date as written | तिथि जैसी लिखी है |  |
| facts.date_label | Date | तिथि |  |
| facts.event_label | Event | घटना |  |
| facts.no_dates | No dates yet | अभी कोई तिथि नहीं है। |  |
| facts.add_date | Add date | तिथि जोड़ें |  |
| facts.count | {confirmed} of {total} facts confirmed | {total} में से {confirmed} तथ्य पुष्ट |  |
| facts.count_one_unconfirmed | 1 fact, not confirmed yet | 1 तथ्य, अभी पुष्ट नहीं |  |
| facts.count_one_confirmed | 1 fact, confirmed | 1 तथ्य, पुष्ट |  |
| facts.month.january | January | जनवरी |  |
| facts.month.february | February | फरवरी |  |
| facts.month.march | March | मार्च |  |
| facts.month.april | April | अप्रैल |  |
| facts.month.may | May | मई |  |
| facts.month.june | June | जून |  |
| facts.month.july | July | जुलाई |  |
| facts.month.august | August | अगस्त |  |
| facts.month.september | September | सितंबर |  |
| facts.month.october | October | अक्टूबर |  |
| facts.month.november | November | नवंबर |  |
| facts.month.december | December | दिसंबर |  |
| facts.paste_heading | Paste the matter | मुकदमा चिपकाएँ |  |
| facts.paste_intro | Paste the impugned order and the bare facts as you have them. The interview follows. | आक्षेपित आदेश और जो मूल तथ्य आपके पास हैं, उन्हें चिपकाएँ। इसके बाद सवाल-जवाब का दौर चलेगा। |  |
| facts.need_party | Add at least one party to the register. | रजिस्टर में कम से कम एक पक्ष जोड़ें। |  |
| facts.stale_preview | The preview is out of date. Refresh it before you send. | पूर्वावलोकन पुराना हो गया है। भेजने से पहले उसे ताज़ा करें। |  |
| facts.impugned_order | Impugned order | आक्षेपित आदेश |  |
| facts.bare_facts | Bare facts | मूल तथ्य |  |
| facts.names_found | Names found in the text | पाठ में मिले नाम |  |
| facts.add_name_to_register | Add {name} to register | {name} को रजिस्टर में जोड़ें |  |
| facts.refresh_preview | Refresh preview | पूर्वावलोकन ताज़ा करें |  |
| facts.send | Send | भेजें |  |
| facts.changed_since_preview | The text changed after the preview was made. Refresh it to see the current wording. | पूर्वावलोकन बनने के बाद पाठ बदल गया है। मौजूदा शब्द देखने के लिए उसे ताज़ा करें। |  |

## packages/core/src/i18n-areas/filing.ts

Count: 19.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| filing.heading | Before filing | दायर करने से पहले |  |
| filing.own_tag | Your own check | आपकी अपनी जाँच |  |
| filing.for_document | Document: {document} | दस्तावेज़: {document} |  |
| filing.not_checked | This list is only a reminder. A lawyer has not checked it yet, so go through each point yourself. | यह सूची केवल एक स्मरण है। किसी वकील ने इसे अभी जाँचा नहीं है, इसलिए हर बिंदु स्वयं देख लें। |  |
| filing.item.signed_by_advocate | Signed by the advocate | अधिवक्ता के हस्ताक्षर लगे |  |
| filing.item.affidavit_sworn | Affidavit sworn | शपथपत्र शपथ के साथ बना |  |
| filing.item.copies_for_other_side | Copies for the other side | दूसरे पक्ष के लिए प्रतियाँ |  |
| filing.item.annexures_paginated | Annexures paginated | अनुलग्नकों पर पृष्ठ संख्या लगी |  |
| filing.item.court_fee_checked | Court fee checked | न्यायालय शुल्क जाँचा गया |  |
| filing.item.limitation_checked_by_advocate | Limitation checked by the advocate | परिसीमा अधिवक्ता ने जाँची |  |
| filing.item.names_checked | Names and addresses checked | नाम और पते जाँचे गए |  |
| filing.item.page_numbers_checked | Page numbers checked | पृष्ठ संख्याएँ जाँची गईं |  |
| filing.item.documents_attached | Documents the draft refers to are attached | मसौदे में जिन दस्तावेज़ों का उल्लेख है वे संलग्न हैं |  |
| filing.item.dispatch_proof_kept | Proof of dispatch kept | प्रेषण का प्रमाण रखा गया |  |
| filing.item.earlier_pleading_attached | Copy of the pleading being answered attached | जिस अभिवचन का उत्तर दिया गया है उसकी प्रति संलग्न है |  |
| filing.item.order_copy_attached | Copy of the order under appeal attached | जिस आदेश के विरुद्ध अपील है उसकी प्रति संलग्न है |  |
| filing.item.pdf_signed_digital_signature | Each PDF signed with the advocate's digital signature (e-filing) | हर पीडीएफ पर अधिवक्ता के डिजिटल हस्ताक्षर हैं (ई-फाइलिंग) |  |
| filing.item.court_fee_paid | Court fee worked out and paid | न्यायालय शुल्क निकाल कर भुगतान किया गया |  |
| filing.item.ex_parte_rule_3_notice_reasons_checked | Reasons for not giving notice first checked by the advocate where an ex parte order is sought | एकपक्षीय आदेश माँगे जाने पर पहले नोटिस न देने के कारण अधिवक्ता ने जाँचे |  |

## packages/core/src/i18n-areas/frame.ts

Count: 41.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| frame.due.overdue | Overdue | अतिदेय |  |
| frame.due.today | Due today | आज देय |  |
| frame.due.tomorrow | Due tomorrow | कल देय |  |
| frame.due.in_days | Due in {days} days | {days} दिन में देय |  |
| frame.due.nothing | Nothing due | कुछ भी देय नहीं |  |
| frame.due.urgent | Urgent | अत्यावश्यक |  |
| frame.usage.loading | Loading usage… | उपयोग लोड हो रहा है… |  |
| frame.usage.not_available | Usage is not available yet. | उपयोग अभी उपलब्ध नहीं है। |  |
| frame.usage.drafts_one | {used} of {limit} drafts used, {left} left | {limit} में से {used} मसौदा इस्तेमाल हुआ, {left} शेष |  |
| frame.usage.drafts_many | {used} of {limit} drafts used, {left} left | {limit} में से {used} मसौदे इस्तेमाल हुए, {left} शेष |  |
| frame.usage.summaries_one | {used} of {limit} summaries and reviews used | {limit} में से {used} सारांश और समीक्षा इस्तेमाल हुई |  |
| frame.usage.summaries_many | {used} of {limit} summaries and reviews used | {limit} में से {used} सारांश और समीक्षाएँ इस्तेमाल हुईं |  |
| frame.usage.drafts_at_limit | Draft limit reached for this month. New drafts wait until next month. | इस महीने मसौदों की सीमा पूरी हो गई है। नए मसौदे अगले महीने तक रुकेंगे। |  |
| frame.usage.summaries_at_limit | Summary and review limit reached for this month. | इस महीने सारांश और समीक्षाओं की सीमा पूरी हो गई है। |  |
| frame.sync.not_connected | Google Drive is not connected. Drafts stay on this device until you connect. | Google Drive जुड़ा नहीं है। जब तक आप नहीं जोड़ते, मसौदे इसी डिवाइस पर रहते हैं। |  |
| frame.sync.connect | Connect Google Drive | Google Drive जोड़ें |  |
| frame.sync.different_account | Google Drive is signed in with a different account. | Google Drive किसी दूसरे खाते से जुड़ा है। |  |
| frame.sync.check_failed | Google Drive could not be checked for this account. Try connecting again. | इस खाते के लिए Google Drive की जाँच नहीं हो सकी। फिर से जोड़ने की कोशिश करें। |  |
| frame.sync.unreachable | Google Drive could not be reached. Nothing on this device was changed. | Google Drive तक नहीं पहुँचा जा सका। इस डिवाइस पर कुछ नहीं बदला। |  |
| frame.sync.failed_safe | Sync failed. Your drafts are safe on this device. | सिंक नहीं हो सका। आपके मसौदे इसी डिवाइस पर सुरक्षित हैं। |  |
| frame.unsaved.kept | {label}, kept here so you can copy it: | {label}, यहाँ रखा गया है ताकि आप इसे कॉपी कर सकें: |  |
| frame.unsaved.field | Your change, not saved | आपका बदलाव, सहेजा नहीं गया |  |
| frame.sync.never | Not synced yet | अभी सिंक नहीं हुआ |  |
| frame.sync.last_synced | Last synced {time} | अंतिम सिंक {time} |  |
| frame.sync.failed | Sync failed. Your drafts are safe on this device, try again. | सिंक नहीं हो सका। आपके मसौदे इसी डिवाइस पर सुरक्षित हैं, फिर कोशिश करें। |  |
| frame.sync.offline | Offline. Drafts will sync when the connection returns. | ऑफ़लाइन। कनेक्शन लौटने पर मसौदे सिंक हो जाएँगे। |  |
| frame.sync.syncing | Syncing… | सिंक हो रहा है… |  |
| frame.sync.now | Sync now | अभी सिंक करें |  |
| frame.sync.line_saved | Saved to Drive {time} | Google Drive में सहेजा गया {time} |  |
| frame.sync.line_saved_plain | Saved to Drive | Google Drive में सहेजा गया |  |
| frame.sync.line_saving | Saving to Drive | Google Drive में सहेजा जा रहा है |  |
| frame.sync.line_waiting | Saved on this device, going to Drive | इसी डिवाइस पर सहेजा गया, Google Drive में जा रहा है |  |
| frame.sync.line_offline | Offline, will sync | ऑफ़लाइन, सिंक होगा |  |
| frame.sync.line_device_only | Saved on this device only | केवल इसी डिवाइस पर सहेजा गया |  |
| frame.sync.line_failed | Could not save to Drive | Google Drive में सहेजा नहीं जा सका |  |
| frame.sync.try_again | Try again | फिर कोशिश करें |  |
| frame.layout.menu | Menu | मेन्यू |  |
| frame.layout.sign_out | Sign out | साइन आउट |  |
| frame.sign_in_again.ended | Your Google sign-in has ended. Your draft stays open. | आपका Google साइन इन समाप्त हो गया है। आपका मसौदा खुला रहता है। |  |
| frame.sign_in_again.button | Sign in again | फिर से साइन इन करें |  |
| frame.sign_in_again.unsaved | Your open draft could not be saved. Try again. | आपका खुला मसौदा सहेजा नहीं जा सका। फिर कोशिश करें। |  |

## packages/core/src/i18n-areas/hindi_sound.ts

Count: 42.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| hindi.switch.label | Type Hindi by sound | आवाज़ से हिन्दी लिखें |  |
| hindi.switch.on | On | चालू |  |
| hindi.switch.off | Off | बंद |  |
| hindi.switch.hint | Type a Hindi word in English letters and it turns into Devanagari as you type. Masks, placeholders, addresses and file names stay as they are. | हिन्दी शब्द अंग्रेज़ी अक्षरों में लिखें और वह लिखते ही देवनागरी में बदल जाता है। मास्क, प्लेसहोल्डर, पते और फ़ाइल के नाम जैसे हैं वैसे ही रहते हैं। |  |
| hindi.switch.shortcut | Press Alt and H to turn it on or off. | इसे चालू या बंद करने के लिए Alt और H दबाएँ। |  |
| hindi.switch.convert | Convert the pasted text | चिपकाया हुआ पाठ देवनागरी में बदलें |  |
| hindi.help.open | Sound key | ध्वनि तालिका |  |
| hindi.help.close | Close the sound key | ध्वनि तालिका बंद करें |  |
| hindi.help.typed | You type | आप लिखते हैं |  |
| hindi.help.result | It gives | यह बनता है |  |
| hindi.help.rules | How it reads a word | शब्द कैसे पढ़ा जाता है |  |
| hindi.help.rule.consonants | Each consonant letter is one sound and one letter in Devanagari. | हर व्यंजन अक्षर एक ध्वनि है: k तो क, sh तो श। |  |
| hindi.help.rule.vowels | A vowel letter after a consonant is its vowel sign: one a is short, aa is long, i is the short i. | व्यंजन के बाद का स्वर अक्षर उसका मात्रा चिह्न है: ka तो क, kaa तो का, ki तो कि। |  |
| hindi.help.rule.join | Two consonants with no vowel between them join with a halant, a small stroke under the first. | बीच में स्वर न हो तो दो व्यंजन हलंत से जुड़ते हैं: ny तो न्य, st तो स्त, ksh तो क्ष। |  |
| hindi.help.rule.end | A word that ends in a consonant keeps the short a sound. | व्यंजन पर खत्म होने वाले शब्द में छोटा अ रहता है: kal तो कल। |  |
| hindi.help.rule.ya | A ya inside a word takes the long aa, and a ya at the end of a word stays short. | शब्द के बीच का ya वही लंबा आ है जो न्याय में सुनाई देता है, और अंत का ya छोटा रहता है: nyayalaya तो न्यायालय, laya तो लय। |  |
| hindi.help.rule.english | A word with a capital letter stays in English, and so does an email address, a web address, a file name or a mask: type a word in small letters to have it changed. | जिस शब्द में कोई बड़ा अक्षर हो वह अंग्रेज़ी में ही रहता है, और ईमेल पता, वेब पता, फ़ाइल का नाम और मास्क भी: बदलवाने के लिए शब्द छोटे अक्षरों में लिखें। |  |
| hindi.help.rule.danda | A typed \| becomes a danda, the full stop of Hindi. Numbers follow the draft: Latin digits, or Devanagari digits when the draft asks for them. | लिखा हुआ \| दंड । बन जाता है। अंक मसौदे के अनुसार रहते हैं: लैटिन अंक, या देवनागरी अंक जब मसौदा उन्हें माँगता है। |  |
| hindi.choices.title | Choose the form | रूप चुनें |  |
| hindi.choice.as_typed | As typed | जैसा लिखा |  |
| hindi.choice.long | Long vowels | दीर्घ स्वर |  |
| hindi.choice.halant | Halant at the end | अंत में हलंत |  |
| hindi.choice.anusvara | Anusvara | अनुस्वार |  |
| hindi.choice.chandrabindu | Chandrabindu | चंद्रबिंदु |  |
| hindi.choice.nukta | Nukta | नुक़्ता |  |
| hindi.choice.retroflex | Retroflex letters | मूर्धन्य अक्षर |  |
| hindi.shusha.switch.label | Type Hindi with Shusha keys | शुशा कीबोर्ड से हिन्दी लिखें |  |
| hindi.shusha.switch.on | Shusha: On | शुशा: चालू |  |
| hindi.shusha.switch.off | Shusha: Off | शुशा: बंद |  |
| hindi.shusha.switch.hint | The Shusha typewriter key layout: the short i matra is typed before its consonant and the reph after its syllable. The draft is saved in Unicode Devanagari (Mangal). | शुशा टाइपराइटर कीबोर्ड: छोटी इ की मात्रा व्यंजन से पहले और रेफ अक्षर के बाद लिखा जाता है। मसौदा यूनिकोड देवनागरी (मंगल) में ही सुरक्षित रहता है। |  |
| hindi.shusha.switch.shortcut | Press Alt and J to turn it on or off. | इसे चालू या बंद करने के लिए Alt और J दबाएँ। |  |
| hindi.shusha.switch.convert | Convert the pasted text with Shusha keys | चिपकाया हुआ पाठ शुशा कीबोर्ड से देवनागरी में बदलें |  |
| hindi.shusha.help.open | Shusha key chart | शुशा कीबोर्ड तालिका |  |
| hindi.shusha.help.close | Close the Shusha key chart | शुशा कीबोर्ड तालिका बंद करें |  |
| hindi.shusha.help.typed | You type | आप लिखते हैं |  |
| hindi.shusha.help.result | It gives | यह बनता है |  |
| hindi.shusha.help.sources | Where the key mapping comes from | कीबोर्ड मैपिंग के स्रोत |  |
| hindi.shusha.help.rules | Comma and full stop rules | कॉमा और पूर्ण विराम के नियम |  |
| hindi.shusha.help.rule.comma | A comma after a letter that takes a nukta (k, K, ga, ja, D, Z, f) adds the nukta; anywhere else it types a plain comma. | क, ख, ग, ज, ड, ढ या फ के बाद कॉमा दबाने पर नुक़्ता लगता है; कहीं और यह साधारण कॉमा लिखता है। |  |
| hindi.shusha.help.rule.comma_again | A second comma straight after that nukta removes the nukta and leaves the plain letter followed by a plain comma (ek,, ends with the letter and a comma). | उस नुक़्ते के तुरंत बाद दूसरा कॉमा दबाने पर नुक़्ता हट जाता है और साधारण अक्षर के बाद साधारण कॉमा लिखा जाता है (ek,, से एक, बनता है)। |  |
| hindi.shusha.help.rule.fullstop | A full stop after a letter becomes a danda; after a digit or anywhere else it stays a plain full stop (1.5 and 1.). | किसी अक्षर के बाद फुल स्टॉप दंड । बन जाता है; किसी अंक के बाद या कहीं और वह साधारण फुल स्टॉप (.) ही रहता है (1.5 और 1.)। |  |
| hindi.shusha.help.rule.fullstop_again | A second full stop straight after a freshly typed danda replaces it with a plain full stop. | नए लिखे दंड के तुरंत बाद दूसरा फुल स्टॉप दबाने पर वह साधारण फुल स्टॉप (.) से बदल जाता है। |  |

## packages/core/src/i18n-areas/interview.ts

Count: 32.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| interview.heading | The interview | प्रश्नोत्तर |  |
| interview.mode.full_form | Show full form | पूरा फ़ॉर्म दिखाएँ |  |
| interview.mode.interview | Show interview | प्रश्नोत्तर दिखाएँ |  |
| interview.topic_of | Topic {current} of {total} | विषय {current} / {total} |  |
| interview.previous | Previous | पिछला |  |
| interview.next | Next | अगला |  |
| interview.not_applicable | Not applicable | लागू नहीं |  |
| interview.topic.territorial_jurisdiction | Territorial jurisdiction | क्षेत्रीय अधिकारिता |  |
| interview.topic.maintainability_alternative_remedy | Maintainability and alternative remedy | ग्राह्यता और वैकल्पिक उपचार |  |
| interview.topic.delay | Delay | देरी |  |
| interview.topic.earlier_proceedings | Earlier proceedings | पूर्व कार्यवाहियाँ |  |
| interview.topic.necessary_parties | Necessary parties | आवश्यक पक्षकार |  |
| interview.topic.urgency | Urgency | तात्कालिकता |  |
| interview.topic.deponent_authority | Deponent's authority | शपथकर्ता का अधिकार |  |
| interview.stay | Stay | स्थगन |  |
| interview.stay_sought | Stay sought | स्थगन माँगा गया |  |
| interview.interim_relief | Interim relief | अंतरिम राहत |  |
| interview.questions_label | Questions | प्रश्न |  |
| interview.questions_count | Questions: {used} of {total} | प्रश्न: {used} / {total} |  |
| interview.questions_left_one | {left} question left before the limit | सीमा तक {left} प्रश्न बाकी है |  |
| interview.questions_left_many | {left} questions left before the limit | सीमा तक {left} प्रश्न बाकी हैं |  |
| interview.no_open_questions | No open questions | कोई खुला प्रश्न नहीं है |  |
| interview.open_questions_label | Open questions | खुले प्रश्न |  |
| interview.needed_in | Needed in: {sections} | इन खंडों में ज़रूरी: {sections} |  |
| interview.answer | Answer | उत्तर |  |
| interview.save_answer | Save answer | उत्तर सहेजें |  |
| interview.dismiss | Dismiss | खारिज करें |  |
| interview.answered_questions | Answered questions | उत्तर दिए गए प्रश्न |  |
| interview.answer_of | Answer: {answer} | उत्तर: {answer} |  |
| interview.contradictions | Contradictions | अंतर्विरोध |  |
| interview.contradiction_place | {section}, paragraph {paragraph} | {section}, पैराग्राफ {paragraph} |  |
| interview.no_contradictions | No contradictions found in the drafted paragraphs | तैयार किए गए अनुच्छेदों में कोई अंतर्विरोध नहीं मिला |  |

## packages/core/src/i18n-areas/masking.ts

Count: 46.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| masking.heading | Masked text | छिपाया गया पाठ |  |
| masking.intro | This is the exact text that leaves the browser. Names are replaced by tokens and restored on the way back. | यह ठीक वही पाठ है जो ब्राउज़र से बाहर जाता है। नामों की जगह संकेत रखे जाते हैं और लौटते समय नाम फिर लगा दिए जाते हैं। |  |
| masking.confirm | Confirm and send | पुष्टि करें और भेजें |  |
| masking.refresh | Refresh preview | पूर्वावलोकन ताज़ा करें |  |
| masking.cancel | Cancel | रद्द करें |  |
| masking.not_masked_title | Names not masked | नाम छिपे नहीं हैं |  |
| masking.not_masked_help | These names would be sent as they are. Add each one to the register, then refresh the preview. | ये नाम जैसे हैं वैसे ही भेजे जाएँगे। हर नाम रजिस्टर में जोड़ें, फिर पूर्वावलोकन ताज़ा करें। |  |
| masking.stale | The register changed after this preview was made. Refresh the preview before sending. | यह पूर्वावलोकन बनने के बाद रजिस्टर बदल गया। भेजने से पहले पूर्वावलोकन ताज़ा करें। |  |
| masking.warnings_heading | Check before sending | भेजने से पहले जाँचें |  |
| masking.warnings_label | Warnings | चेतावनी |  |
| masking.warning.phone | Phone number: It is not masked. Remove it from the text before sending. | फ़ोन नंबर: यह छिपा नहीं है। भेजने से पहले इसे पाठ में से हटाएँ। |  |
| masking.warning.aadhaar_like | Aadhaar-like number: It is not masked. Remove it from the text before sending. | आधार जैसा नंबर: यह छिपा नहीं है। भेजने से पहले इसे पाठ में से हटाएँ। |  |
| masking.checked | I have checked this | मैंने इसे जाँच लिया है |  |
| masking.checked_help | Part of a name or a number is still visible above. You can send once you tick this box. | ऊपर किसी नाम का हिस्सा या कोई नंबर अभी दिख रहा है। इस बॉक्स पर निशान लगाने के बाद ही भेजा जा सकता है। |  |
| masking.suggestions_heading | Names found in the text | पाठ में मिले नाम |  |
| masking.suggestions_help | These names are not in the party register. Add the ones that are parties, so they are masked too. | ये नाम पक्ष रजिस्टर में नहीं हैं। जो पक्ष हैं उन्हें जोड़ें, ताकि वे भी छिप जाएँ। |  |
| masking.add_to_register | Add {name} to register | {name} को रजिस्टर में जोड़ें |  |
| masking.visible_one | Part of a party's name is still visible: {word}. Press Hide to add it as another name of that party. | किसी पक्ष के नाम का एक हिस्सा अभी दिख रहा है: {word}। उसे उस पक्ष के दूसरे नाम के रूप में जोड़ने के लिए छिपाएँ दबाएँ। |  |
| masking.visible_many | Parts of a party's names are still visible: {words}. Press Hide to add each as another name of that party. | किसी पक्ष के नामों के कुछ हिस्से अभी दिख रहे हैं: {words}। हर हिस्से को उस पक्ष के दूसरे नाम के रूप में जोड़ने के लिए छिपाएँ दबाएँ। |  |
| masking.hidden_all | A visible part of a name was hidden. | नाम का एक दिखता हिस्सा छिपा दिया गया। |  |
| masking.hide | Hide | छिपाएँ |  |
| masking.hide_word | Hide {word} | {word} छिपाएँ |  |
| masking.hide_word_one_party | Hide {word} for one party | किसी एक पक्ष के लिए {word} छिपाएँ |  |
| masking.hidden_now | {word} is now hidden. The preview is made again below. | {word} अब छिपा दिया गया है। नीचे पूर्वावलोकन फिर से बनाया जाएगा। |  |
| masking.possible_names_heading | Possible names in your text | आपके पाठ में संभावित नाम |  |
| masking.possible_names_help | These words may be names. Press Hide to hide a word everywhere in this request. This list can miss a name, so still read your text before you send it. | ये शब्द नाम हो सकते हैं। इस अनुरोध में हर जगह शब्द छिपाने के लिए छिपाएँ दबाएँ। इस सूची में कोई नाम छूट सकता है, इसलिए भेजने से पहले अपना पाठ पढ़ें। |  |
| masking.possible_name | Possible name | संभावित नाम |  |
| masking.possible_names_more | and {count} more | और {count} अन्य |  |
| masking.hide_another_heading | Hide another word | एक और शब्द छिपाएँ |  |
| masking.word_label | Word or name to hide | छिपाने के लिए शब्द या नाम |  |
| masking.hide_it | Hide it | इसे छिपाएँ |  |
| masking.hidden_ok | "{word}" is hidden now. | "{word}" अब छिपा दिया गया है। |  |
| masking.hidden_not_found | It was not found in this text, but it will be hidden wherever it appears. | यह इस पाठ में नहीं मिला, पर जहाँ भी आएगा वहाँ छिपा रहेगा। |  |
| masking.hidden_heading | Words you hid | आपने जो शब्द छिपाए |  |
| masking.show_again | Show again | फिर दिखाएँ |  |
| masking.show_word_again | Show again: {name} | फिर दिखाएँ: {name} |  |
| masking.problem.too_short | A word to hide needs at least two letters. | छिपाने के लिए कम से कम दो अक्षर चाहिए। |  |
| masking.problem.common_word | That is a common word and hiding it would hide it everywhere in your text. | यह एक आम शब्द है और इसे छिपाने से यह आपके पाठ में हर जगह छिप जाएगा। |  |
| masking.problem.already_hidden | That word is already hidden. | यह शब्द पहले से छिपा हुआ है। |  |
| masking.problem.looks_like_code | That looks like a number or a code, so hiding it would change figures in the text. | यह किसी अंक या कोड जैसा दिखता है और इसे छिपाने से पाठ के आँकड़े बदल जाएँगे। |  |
| masking.places_heading | Places and offices found in the text | पाठ में मिली जगहें और दफ़्तर |  |
| masking.places_help | The model will see these as typed. Hide the ones that could point to your client. | मॉडल इन्हें वैसे ही देखेगा जैसे ये लिखे हैं। जो जगहें आपके मुवक्किल की ओर इशारा कर सकती हैं उन्हें छिपाएँ। |  |
| masking.which_party | Which party has {word} | {word} किस पक्ष का है |  |
| masking.shared_word | More than one party has the word {word}: {names}. Choose the party it belongs to. | एक से अधिक पक्षों में {word} शब्द है: {names}। चुनें कि यह किस पक्ष का है। |  |
| masking.add_to_party | Add to {name} | {name} में जोड़ें |  |
| masking.that_party | that party | उस पक्ष |  |

## packages/core/src/i18n-areas/pages_check.ts

Count: 7.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| pages_check.not_a_number | Write a number here. | यहाँ कोई संख्या लिखें। |  |
| pages_check.too_small | Use a number from {min} to {max} {unit}. | {min} से {max} {unit} तक की संख्या लिखें। |  |
| pages_check.too_large | Use a number from {min} to {max} {unit}. | {min} से {max} {unit} तक की संख्या लिखें। |  |
| pages_check.unknown_choice | Choose one of the values offered. | दिए गए मानों में से एक चुनें। |  |
| pages_check.font_name | Use only letters, digits, spaces or hyphens in the font name. | फ़ॉन्ट के नाम में केवल अक्षर, अंक, स्पेस या हाइफ़न लिखें। |  |
| pages_check.text_too_narrow | The margins leave {room} mm across for the text. At least {need} mm is needed. | हाशियों के बाद पाठ के लिए {room} mm चौड़ाई बचती है। कम से कम {need} mm चाहिए। |  |
| pages_check.text_too_short | The margins leave {room} mm down for the text. At least {need} mm is needed. | हाशियों के बाद पाठ के लिए {room} mm ऊँचाई बचती है। कम से कम {need} mm चाहिए। |  |

## packages/core/src/i18n-areas/pages_draft.ts

Count: 15.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| pages_draft.summary | Page settings of this draft | इस मसौदे की पृष्ठ सेटिंग |  |
| pages_draft.set | Set of page values | पेज के मानों का सेट |  |
| pages_draft.standard | Standard values | मानक मान |  |
| pages_draft.using_standard | This draft prints with the standard values. | यह मसौदा मानक मानों के साथ छपता है। |  |
| pages_draft.own_values | This draft prints with the standard values and the changes made here. | इस मसौदे पर मानक मान लागू हैं, साथ में यहाँ किए गए बदलाव भी। |  |
| pages_draft.using_set | This draft prints with the values of {name}. | यह मसौदा {name} के मानों के साथ छपता है। |  |
| pages_draft.set_changed | The set {name} was changed after this draft took a copy of its values. | {name} के मान इस मसौदे की प्रतिलिपि बनने के बाद बदल गए हैं। |  |
| pages_draft.set_missing | The set {name} is not on this device. This draft keeps printing with its own copy of the values. | इस डिवाइस पर {name} नाम का सेट नहीं है। यह मसौदा अपनी प्रतिलिपि के मानों से छपता रहेगा। |  |
| pages_draft.take_new | Take the set's new values | सेट के नए मान लें |  |
| pages_draft.custom_paper | The file prints on your own paper size, {width} × {height} mm, not on the paper size chosen below. | फ़ाइल आपके अपने काग़ज़ के आकार {width} × {height} mm पर छपेगी, नीचे चुने आकार पर नहीं। |  |
| pages_draft.values_dropped | Some of your page values do not fit this paper, so the file prints with the standard ones instead. Check the page settings of this draft. | आपके कुछ पेज मान इस काग़ज़ पर नहीं बैठते, इसलिए फ़ाइल उनकी जगह मानक मानों से छपेगी। इस मसौदे की पृष्ठ सेटिंग जाँचें। |  |
| pages_draft.hindi_font | The font you chose applies to English letters. Hindi text prints in {font}. | आपका चुना फ़ॉन्ट अंग्रेज़ी अक्षरों पर लागू होता है। हिंदी पाठ {font} में छपता है। |  |
| pages_draft.text_unchanged | Changing the page never changes approved text. | पेज बदलने से स्वीकृत पाठ कभी नहीं बदलता। |  |
| pages_draft.values_legend | Values for this draft | इस मसौदे के लिए मान |  |
| pages_draft.back_to_set | Back to the set's values | सेट के मानों पर वापस जाएँ |  |

## packages/core/src/i18n-areas/pages_form.ts

Count: 32.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| pages_form.paper | Paper | काग़ज़ |  |
| pages_form.paper_size | Size of the page | पृष्ठ का आकार |  |
| pages_form.paper_custom | Custom size | अपना आकार |  |
| pages_form.paper_width | Width (mm) | चौड़ाई (mm) |  |
| pages_form.paper_height | Height (mm) | ऊँचाई (mm) |  |
| pages_form.margins | Margins | हाशिए |  |
| pages_form.top | Top margin (mm) | ऊपर का हाशिया (mm) |  |
| pages_form.bottom | Bottom margin (mm) | नीचे का हाशिया (mm) |  |
| pages_form.left | Left margin (mm) | बायाँ हाशिया (mm) |  |
| pages_form.right | Right margin (mm) | दायाँ हाशिया (mm) |  |
| pages_form.header | Header distance (mm) | हैडर की ऊपर से दूरी (mm) |  |
| pages_form.footer | Footer distance (mm) | फ़ुटर की नीचे से दूरी (mm) |  |
| pages_form.text | Text | लेख |  |
| pages_form.font | Font | फ़ॉन्ट |  |
| pages_form.font_other | Another font | कोई दूसरा फ़ॉन्ट |  |
| pages_form.font_size | Font size (pt) | फ़ॉन्ट का आकार (pt) |  |
| pages_form.line_spacing | Line spacing (times) | पंक्तियों में दूरी (गुना) |  |
| pages_form.space_after | Space after a paragraph (pt) | पैराग्राफ़ के बाद जगह (pt) |  |
| pages_form.first_line_indent | First-line indent (mm) | पहली पंक्ति का हाशिया (mm) |  |
| pages_form.alignment | Alignment | संरेखण |  |
| pages_form.align_justify | Justified | दोनों ओर बराबर |  |
| pages_form.align_left | Left | बाईं ओर |  |
| pages_form.page_numbering | Page numbers | पृष्ठ संख्या |  |
| pages_form.page_numbers | Show page numbers | पृष्ठ संख्या दिखाएँ |  |
| pages_form.page_number_place | Place of the page number | पृष्ठ संख्या का स्थान |  |
| pages_form.place_header_left | Top left | ऊपर बाईं ओर |  |
| pages_form.place_header_center | Top centre | ऊपर बीच में |  |
| pages_form.place_header_right | Top right | ऊपर दाईं ओर |  |
| pages_form.place_footer_left | Bottom left | नीचे बाईं ओर |  |
| pages_form.place_footer_center | Bottom centre | नीचे बीच में |  |
| pages_form.place_footer_right | Bottom right | नीचे दाईं ओर |  |
| pages_form.reset | Back to the standard values | मानक मानों पर लौटें |  |

## packages/core/src/i18n-areas/pages_sets.ts

Count: 23.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| pages_sets.heading | Page settings for courts and forums | न्यायालयों और अधिकरणों के लिए पृष्ठ सेटिंग |  |
| pages_sets.none_yet | No sets yet. Make one above. | अभी कोई सेट नहीं है। ऊपर एक बनाएँ। |  |
| pages_sets.new_name | Name of the new set | नए सेट का नाम |  |
| pages_sets.create | Make set | सेट बनाएँ |  |
| pages_sets.edit | Change values | मान बदलें |  |
| pages_sets.values_legend | Page values of {name} | {name} के पृष्ठ मान |  |
| pages_sets.rename | Rename | नाम बदलें |  |
| pages_sets.rename_label | New name for {name} | {name} का नया नाम |  |
| pages_sets.rename_confirm | Save the name | नाम सहेजें |  |
| pages_sets.copy | Copy | प्रतिलिपि |  |
| pages_sets.copy_name | {name} (copy) | {name} की प्रतिलिपि |  |
| pages_sets.cancel | Cancel | रद्द करें |  |
| pages_sets.remove | Remove | हटाएँ |  |
| pages_sets.remove_note | Drafts that took their values from this set keep the values they copied. They do not change. | जिन मसौदों ने इस सेट से मान लिए थे, उनमें वे मान जैसे थे वैसे ही रहते हैं। उनमें कुछ नहीं बदलता। |  |
| pages_sets.remove_confirm | Yes, remove it | हाँ, हटा दें |  |
| pages_sets.defaults_heading | Default set for each document type | हर दस्तावेज़ प्रकार के लिए डिफ़ॉल्ट सेट |  |
| pages_sets.default_for | Default for {doc_type} | {doc_type} के लिए डिफ़ॉल्ट |  |
| pages_sets.no_default | No default | कोई डिफ़ॉल्ट नहीं |  |
| pages_sets.name_empty | Give the set a name. | सेट को एक नाम दें। |  |
| pages_sets.name_too_long | The name can have at most {max} characters. | नाम में अधिक से अधिक {max} अक्षर हो सकते हैं। |  |
| pages_sets.name_taken | A set with this name is already there. | इस नाम का सेट पहले से मौजूद है। |  |
| pages_sets.too_many_sets | There are already {max} sets. Remove one to make another. | पहले से {max} सेट हैं। नया बनाने के लिए पहले एक हटाएँ। |  |
| pages_sets.no_such_set | This set is not there any more. | यह सेट अब नहीं है। |  |

## packages/core/src/i18n-areas/paragraph_edit.ts

Count: 18.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| paragraph_edit.edit | Edit | संपादित करें |  |
| paragraph_edit.save | Save | सहेजें |  |
| paragraph_edit.cancel | Cancel | रद्द करें |  |
| paragraph_edit.undo | Undo | पूर्ववत करें |  |
| paragraph_edit.edited_by_you | Edited by you | आपने संपादित किया |  |
| paragraph_edit.text_label | Paragraph text | अनुच्छेद का पाठ |  |
| paragraph_edit.dictation_label | Paragraph {label} | अनुच्छेद {label} |  |
| paragraph_edit.dictation_section_label | {section}: paragraph {label} | {section}: अनुच्छेद {label} |  |
| paragraph_edit.dictation_position_label | {section}: paragraph {position} | {section}: अनुच्छेद {position} |  |
| paragraph_edit.dictation_closing_label | {section}: closing paragraph | {section}: अंतिम अनुच्छेद |  |
| paragraph_edit.new_paragraph_note | A blank line starts a new numbered paragraph. | खाली पंक्ति से नया क्रमांकित अनुच्छेद शुरू होता है। |  |
| paragraph_edit.blank | Write the paragraph. An empty paragraph cannot be saved. | अनुच्छेद लिखें। खाली अनुच्छेद सहेजा नहीं जा सकता। |  |
| paragraph_edit.marks_kept | Marks of an authority and of a paragraph stay in the text. | प्राधिकार और अनुच्छेद के चिह्न पाठ में बने रहते हैं। |  |
| paragraph_edit.lapse_note | New words lapse the approval and the citation checks made on this paragraph. | नए शब्द इस अनुच्छेद पर दी गई स्वीकृति और हवाले की जाँच को समाप्त कर देते हैं। |  |
| paragraph_edit.ask_heading | This section holds your own words | इस खंड में आपके अपने शब्द हैं |  |
| paragraph_edit.ask_body | A new draft by the model will replace the paragraphs you wrote. Do you want to go ahead? | मॉडल का नया मसौदा आपके लिखे अनुच्छेदों को बदल देगा। क्या आप आगे बढ़ना चाहते हैं? |  |
| paragraph_edit.ask_go | Go ahead | आगे बढ़ें |  |
| paragraph_edit.ask_stay | Keep my words | मेरे शब्द रहने दें |  |

## packages/core/src/i18n-areas/parties.ts

Count: 47.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| parties.register.mask_note | Every name and alias here is always masked in anything sent out. | यहाँ का हर नाम और उपनाम बाहर भेजी जाने वाली हर चीज़ में हमेशा छिपाया जाता है। |  |
| parties.register.empty | No parties yet | अभी कोई पक्षकार नहीं है |  |
| parties.register.add | Add party | पक्षकार जोड़ें |  |
| parties.register.name | Name | नाम |  |
| parties.register.aliases | Aliases | अन्य नाम |  |
| parties.register.role | Role | भूमिका |  |
| parties.register.description | Description | विवरण |  |
| parties.register.move_up | Move up | ऊपर ले जाएँ |  |
| parties.register.move_down | Move down | नीचे ले जाएँ |  |
| parties.register.remove | Remove | हटाएँ |  |
| parties.role.petitioner | Petitioner | याचिकाकर्ता |  |
| parties.role.respondent | Respondent | प्रतिवादी |  |
| parties.role.proforma_respondent | Proforma respondent | प्रपत्र प्रतिवादी |  |
| parties.role.deponent | Deponent | शपथकर्ता |  |
| parties.role.other_person | Other person | अन्य व्यक्ति |  |
| parties.side.appellant | Appellant | अपीलार्थी |  |
| parties.case.heading | Case details | मुकदमे का विवरण |  |
| parties.case.intro | These values are printed on the file. They stay in this browser, and a field left empty prints as a line to fill in by hand. | ये जानकारियाँ फ़ाइल पर छपती हैं। ये इसी ब्राउज़र में रहती हैं, और खाली छोड़ा गया खाना हाथ से भरने के लिए एक खाली पंक्ति के रूप में छपता है। |  |
| parties.case.court | Court | न्यायालय |  |
| parties.case.court_hint | The court the file goes to, in the words the court uses. | वह न्यायालय जहाँ फ़ाइल जाती है, उन्हीं शब्दों में जो न्यायालय खुद इस्तेमाल करता है। |  |
| parties.case.bench | Bench | न्यायपीठ |  |
| parties.case.bench_hint | The bench, if the court sits in more than one. | न्यायपीठ, अगर न्यायालय की एक से ज़्यादा पीठें हों। |  |
| parties.case.case_number | Case number | वाद संख्या |  |
| parties.case.case_number_hint | The number on the file, if the registry has given one. | फ़ाइल पर लिखी संख्या, अगर रजिस्ट्री ने कोई संख्या दी हो। |  |
| parties.case.advocate_name | Advocate name | अधिवक्ता का नाम |  |
| parties.case.advocate_name_hint | Your name as it should appear on the file. | आपका नाम जैसा वह फ़ाइल पर दिखना चाहिए। |  |
| parties.case.advocate_enrolment | Advocate enrolment | अधिवक्ता का नामांकन |  |
| parties.case.advocate_enrolment_hint | Your enrolment number, as your certificate shows it. | आपका नामांकन क्रमांक, जैसा आपका प्रमाणपत्र दिखाता है। |  |
| parties.case.counsel_for | Counsel for | किसकी ओर से |  |
| parties.case.counsel_for_hint | The side you appear for, in your own words. | जिस पक्ष की ओर से आप उपस्थित होते हैं, आपके अपने शब्दों में। |  |
| parties.case.deponent | Deponent | शपथकर्ता |  |
| parties.case.deponent_hint | The person who signs the affidavit. | जो व्यक्ति हलफ़नामे पर हस्ताक्षर करता है। |  |
| parties.case.application_number | Stay application number | स्थगन प्रार्थना-पत्र संख्या |  |
| parties.case.application_number_hint | The number on the stay application, if the registry has given one. | स्थगन प्रार्थना-पत्र की संख्या, यदि रजिस्ट्री ने दी हो। |  |
| parties.case.earlier | Earlier petition on this cause | इस वाद-कारण पर पूर्व याचिका |  |
| parties.case.earlier_hint | Answered here, the file states it; left unanswered, the file states nothing. | यहाँ उत्तर देने पर फ़ाइल में वही लिखा जाता है; उत्तर न देने पर फ़ाइल कुछ नहीं कहती। |  |
| parties.case.earlier_unanswered | Not answered yet | अभी उत्तर नहीं दिया |  |
| parties.case.earlier_none | No earlier petition was filed | पहले कोई याचिका दाख़िल नहीं हुई |  |
| parties.case.earlier_filed | An earlier petition was filed | पहले एक याचिका दाख़िल हुई थी |  |
| parties.register.age | Age | आयु |  |
| parties.register.parentage | Parentage (for example son of ...) | माता-पिता का नाम (जैसे पुत्र श्री ...) |  |
| parties.register.address | Address | पता |  |
| parties.register.particulars_hint | These print only in the deponent's affidavit line. | केवल शपथपत्र में छपता है। |  |
| parties.case.place | Place | स्थान |  |
| parties.case.place_hint | The place written above the signature. | हस्ताक्षर के ऊपर लिखा गया स्थान। |  |
| parties.case.date | Date | दिनांक |  |
| parties.case.date_hint | The date written above the signature, as you want it written. | हस्ताक्षर के ऊपर लिखी गई तिथि, जैसे आप उसे लिखना चाहते हैं। |  |

## packages/core/src/i18n-areas/pdf_join.ts

Count: 107.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| pdf_join.open | One PDF for e-filing | ई फाइलिंग के लिए एक पीडीएफ |  |
| pdf_join.intro | This joins the files here in this browser. Nothing is uploaded and nothing is sent to the service. | यह फ़ाइलों को इसी ब्राउज़र में जोड़ता है। कुछ भी अपलोड नहीं होता और सेवा को कुछ नहीं भेजा जाता। |  |
| pdf_join.files_lost | The files are not saved with the draft. After a reload, add them again. The order you chose is kept. | फ़ाइलें मसौदे के साथ सहेजी नहीं जातीं। पेज दोबारा लोड होने पर उन्हें फिर से जोड़ें। आपका चुना क्रम बना रहता है। |  |
| pdf_join.main_file | The finished Word file, saved as PDF | तैयार वर्ड फ़ाइल, पीडीएफ में सहेजी हुई |  |
| pdf_join.annexure_file | The file of {label} | {label} की फ़ाइल |  |
| pdf_join.not_accepted | That file is not a PDF, a JPEG or a PNG. Save it in one of those kinds and add it again. | वह फ़ाइल पीडीएफ, जेपीईजी या पीएनजी नहीं है। उसे इनमें से किसी रूप में सहेजकर दोबारा जोड़ें। |  |
| pdf_join.not_accepted_kept | The file {refused} was refused because it is not a PDF, a JPEG or a PNG. {kept} is still used. Press Keep this file to go on with it, or choose another file. | {refused} फ़ाइल स्वीकार नहीं हुई क्योंकि वह पीडीएफ, जेपीईजी या पीएनजी नहीं है। {kept} ही अब भी उपयोग में है। इसी फ़ाइल के साथ आगे बढ़ने के लिए यही फ़ाइल रखने का बटन दबाएँ, या दूसरी फ़ाइल चुनें। |  |
| pdf_join.keep_old | Keep this file | यही फ़ाइल रखें |  |
| pdf_join.device_refused | The chosen files would be more than {mb} MB in all, so this device cannot hold them in memory. That file was not read. | चुनी गई फ़ाइलें मिलकर {mb} एमबी से अधिक हो जातीं, इसलिए यह डिवाइस उन्हें स्मृति में नहीं रख सकता। वह फ़ाइल पढ़ी नहीं गई। |  |
| pdf_join.device_refused_kept | The file {refused} was refused because the chosen files would be more than {mb} MB in all, so this device cannot hold them in memory. {kept} is still used. Press Keep this file to go on with it, or choose another file. | {refused} फ़ाइल स्वीकार नहीं हुई क्योंकि चुनी गई फ़ाइलें मिलकर {mb} एमबी से अधिक हो जातीं, इसलिए यह डिवाइस उन्हें स्मृति में नहीं रख सकता। {kept} ही अब भी उपयोग में है। इसी फ़ाइल के साथ आगे बढ़ने के लिए यही फ़ाइल रखने का बटन दबाएँ, या दूसरी फ़ाइल चुनें। |  |
| pdf_join.filed_with | Filed with | किसके साथ दायर |  |
| pdf_join.main_petition | Main petition | मुख्य याचिका |  |
| pdf_join.application.stay | Stay application | स्थगन आवेदन |  |
| pdf_join.application.misc_application | Miscellaneous application | विविध आवेदन |  |
| pdf_join.application.condonation_application | Condonation of delay | विलंब की क्षमा |  |
| pdf_join.application.early_hearing_application | Early hearing application | शीघ्र सुनवाई आवेदन |  |
| pdf_join.application.amendment_application | Amendment application | संशोधन आवेदन |  |
| pdf_join.application.substitution_application | Substitution application | प्रतिस्थापन आवेदन |  |
| pdf_join.application.interim_relief_application | Interim relief application | अंतरिम राहत आवेदन |  |
| pdf_join.application.injunction_application | Application for temporary injunction | अस्थायी निषेधाज्ञा आवेदन |  |
| pdf_join.order | Order in the joined file | जुड़ी फ़ाइल में क्रम |  |
| pdf_join.order_note | The paper is always first, then the annexures in this order. Drag an annexure, or use the buttons to move it. | मुख्य दस्तावेज़ सदा पहले रहता है, फिर अनुलग्नक इसी क्रम में। किसी अनुलग्नक को खींचें, या उसे ऊपर या नीचे ले जाने के लिए बटन दबाएँ। |  |
| pdf_join.move_up | Move up | ऊपर ले जाएँ |  |
| pdf_join.move_down | Move down | नीचे ले जाएँ |  |
| pdf_join.impugned_first | Impugned order or decree: filed first. | आक्षेपित आदेश या डिक्री: सबसे पहले दायर। |  |
| pdf_join.impugned_missing | No annexure is ticked as the impugned order or decree. Tick it in the annexure list; the appeal cannot be exported until you do. | किसी अनुलग्नक पर आक्षेपित आदेश या डिक्री का टिक नहीं है। उसे अनुलग्नक सूची में टिक करें; जब तक आप ऐसा नहीं करते, अपील निर्यात नहीं होगी। |  |
| pdf_join.impugned_elsewhere | The impugned order or decree {list} is filed with another application. In one PDF per application, change Filed with for it to the application of the appeal's main paper. | आक्षेपित आदेश या डिक्री {list} किसी दूसरे आवेदन के साथ दायर है। हर आवेदन के लिए एक पीडीएफ़ में, उसका किसके साथ दायर विकल्प अपील के मुख्य काग़ज़ वाले आवेदन पर बदलें। |  |
| pdf_join.missing | No file is added for {label}. | {label} के लिए कोई फ़ाइल नहीं जोड़ी गई। |  |
| pdf_join.unmatched | A file was added for an annexure this draft no longer has, so it is left out. | ऐसे अनुलग्नक के लिए फ़ाइल जोड़ी गई जो अब इस मसौदे में नहीं है, इसलिए उसे छोड़ दिया गया है। |  |
| pdf_join.settings | Settings for this filing | इस फाइलिंग की सेटिंग |  |
| pdf_join.one_file | One file for the whole filing | पूरी फाइलिंग के लिए एक ही फ़ाइल |  |
| pdf_join.one_per_application | One PDF per application | हर आवेदन के लिए एक पीडीएफ |  |
| pdf_join.principal_file | The principal paper of the {application}, saved as PDF | {application} का मुख्य काग़ज़, पीडीएफ में सहेजा हुआ |  |
| pdf_join.add_application_paper | Add an application paper | आवेदन का काग़ज़ जोड़ें |  |
| pdf_join.add_application_placeholder | Choose an application | आवेदन चुनें |  |
| pdf_join.remove_paper | Remove the {application} paper | {application} का काग़ज़ हटाएँ |  |
| pdf_join.without_paper | The {list} has annexures filed with it but no principal paper, so those annexures go with the main petition PDF. Add its principal paper to make its own PDF. | {list} के साथ अनुलग्नक दर्ज हैं पर उसका मुख्य काग़ज़ नहीं है, इसलिए वे अनुलग्नक मुख्य याचिका की पीडीएफ़ के साथ जाएँगे। उसकी अपनी पीडीएफ़ के लिए उसका मुख्य काग़ज़ जोड़ें। |  |
| pdf_join.make_missing | The PDF is not made yet: choose the file of every annexure and of the main paper first. | पीडीएफ़ अभी नहीं बनी: पहले हर अनुलग्नक और मुख्य काग़ज़ की फ़ाइल चुनें। |  |
| pdf_join.make_reading | The PDF is not made yet: a file is still being read. | पीडीएफ़ अभी नहीं बनी: एक फ़ाइल अभी पढ़ी जा रही है। |  |
| pdf_join.make_refused | The PDF is not made yet: a file was refused. Keep the old file or choose another. | पीडीएफ़ अभी नहीं बनी: एक फ़ाइल अस्वीकार हुई। पुरानी फ़ाइल रखें या दूसरी चुनें। |  |
| pdf_join.unassigned_warning | These annexures have no application of their own, so they go with the main petition PDF. Assign each one to an application: {list} | इन अनुलग्नकों का अपना कोई आवेदन नहीं है, इसलिए ये मुख्य याचिका की पीडीएफ़ के साथ जाएँगे। हर एक को किसी आवेदन को सौंपें: {list} |  |
| pdf_join.no_principal_paper | This filing would make a PDF with annexures and no principal paper: {list}. Assign each one to an application that has a paper, or open the petition and make its PDF there, or turn off One PDF per application. | इस फ़ाइलिंग से अनुलग्नकों की एक पीडीएफ़ बनेगी जिसका कोई मुख्य काग़ज़ नहीं होगा: {list}। हर एक को ऐसे आवेदन को सौंपें जिसका काग़ज़ मौजूद है, या याचिका खोलें और वहाँ उसकी पीडीएफ़ बनाएँ, या हर आवेदन के लिए एक पीडीएफ़ बंद करें। |  |
| pdf_join.bookmarks | Add a bookmark for each paper | हर काग़ज़ के लिए बुकमार्क जोड़ें |  |
| pdf_join.page_numbers | Print a page number on every page | हर पृष्ठ पर पृष्ठ संख्या छापें |  |
| pdf_join.number_place | Place of the page number | पृष्ठ संख्या का स्थान |  |
| pdf_join.number_start | Number printed on the first page | पहले पृष्ठ पर छपने वाली संख्या |  |
| pdf_join.label_annexures | Print the label of an annexure on its first page | अनुलग्नक का लेबल उसके पहले पृष्ठ पर छापें |  |
| pdf_join.check_paper | Check that every page is the same size | जाँचें कि हर पृष्ठ एक ही आकार का है |  |
| pdf_join.size_limit | Size limit in MB | आकार की सीमा, एमबी में |  |
| pdf_join.size_limit_none | No size limit is set. The limit belongs to the court portal and is not confirmed here, so nothing is refused for size. | आकार की कोई सीमा तय नहीं है। यह सीमा न्यायालय के पोर्टल की होती है और यहाँ पुष्ट नहीं है, इसलिए आकार के कारण कुछ नहीं रोका जाता। |  |
| pdf_join.checks | Checks before the file is made | फ़ाइल बनने से पहले की जाँच |  |
| pdf_join.status.pass | Pass | ठीक |  |
| pdf_join.status.warn | Check this | इसे जाँचें |  |
| pdf_join.status.block | Cannot file | दायर नहीं हो सकता |  |
| pdf_join.pages | Pages {pages} | पृष्ठ {pages} |  |
| pdf_join.download | Make the PDF | पीडीएफ बनाएँ |  |
| pdf_join.blocked | Fix what is listed before making the file. | फ़ाइल बनाने से पहले सूची में दिया सुधारें। |  |
| pdf_join.busy | Making the file. | फ़ाइल बन रही है। |  |
| pdf_join.waiting | The app is waiting for the previous read of this part to finish before it reads this file. | ऐप इस हिस्से की पिछली फ़ाइल पढ़े जाने की प्रतीक्षा कर रहा है, उसके बाद यह फ़ाइल पढ़ी जाएगी। |  |
| pdf_join.changed_while_making | The settings or the files changed while the file was being made, so nothing was saved. Press Make the PDF again. | फ़ाइल बनते समय सेटिंग या फ़ाइलें बदल गईं, इसलिए कुछ भी सहेजा नहीं गया। पीडीएफ बनाएँ फिर से दबाएँ। |  |
| pdf_join.error | The file could not be made. Add the files again and try once more. | फ़ाइल नहीं बन सकी। फ़ाइलें दोबारा जोड़कर एक बार और कोशिश करें। |  |
| pdf_join.made_too_large | The made file for {part} is {over} bytes larger than the {limit} MB size limit. | {part} की बनी फ़ाइल {limit} एमबी की आकार सीमा से {over} बाइट बड़ी है। |  |
| pdf_join.made_too_large_one | The made file for {part} is 1 byte larger than the {limit} MB size limit. | {part} की बनी फ़ाइल {limit} एमबी की आकार सीमा से 1 बाइट बड़ी है। |  |
| pdf_join.made_nothing_saved | Nothing was saved. Change the files or the size limit and try again. | कुछ भी सहेजा नहीं गया। फ़ाइलें या आकार की सीमा बदलकर फिर कोशिश करें। |  |
| pdf_join.whole_filing | the whole filing | पूरी फाइलिंग |  |
| pdf_join.saved | Files made: {count} | बनी फ़ाइलें: {count} |  |
| pdf_join.sign_notice | Sign each PDF with your own digital signature before e-filing. Arzi does not sign files. | ई-फाइलिंग से पहले हर पीडीएफ पर अपने डिजिटल हस्ताक्षर लगाएँ। आरज़ी फ़ाइलों पर हस्ताक्षर नहीं करता है। |  |
| pdf_join.read_before | Look through the finished PDF page by page before you file it. Check every page, every label and every signature yourself. The app cannot check them for you. | दायर करने से पहले बनी पीडीएफ को पन्ना दर पन्ना देख लें। हर पृष्ठ, हर लेबल और हर हस्ताक्षर स्वयं जाँच लें। ऐप उन्हें आपके लिए जाँच नहीं सकता। |  |
| pdf_join.limits_parts | This filing has {count} parts. This version joins at most {most}. | इस फाइलिंग में {count} हिस्से हैं। यह संस्करण अधिकतम {most} जोड़ता है। |  |
| pdf_join.limits_pages | The filing would have {count} pages. This version joins at most {most}. | फाइलिंग में {count} पृष्ठ होंगे। यह संस्करण अधिकतम {most} जोड़ता है। |  |
| pdf_join.over_limits | This filing is over a limit of this version, so it cannot be made here. Remove a part or fewer pages and try again. | यह फाइलिंग इस संस्करण की सीमा से बड़ी है, इसलिए यहाँ नहीं बन सकती। कोई हिस्सा या कुछ पृष्ठ हटाकर फिर कोशिश करें। |  |
| pdf_join.cannot_open | The file {file} could not be opened. {why} | {file} की फ़ाइल खोली नहीं जा सकी। {why} |  |
| pdf_join.cannot_open.encrypted | It needs a password. | इसे खोलने के लिए पासवर्ड चाहिए। |  |
| pdf_join.cannot_open.damaged | It is damaged, or it is not really a PDF. | यह ख़राब है, या यह असल में पीडीएफ नहीं है। |  |
| pdf_join.device | This device can join up to {mb} MB in one go. | यह डिवाइस एक बार में {mb} एमबी तक जोड़ सकता है। |  |
| pdf_join.check.no_files | No file is added yet. | अभी कोई फ़ाइल नहीं जोड़ी गई। |  |
| pdf_join.check.missing_file | An annexure of the list has no file, so the joined file would leave a paper out. | सूची के एक अनुलग्नक की फ़ाइल नहीं है, इसलिए जुड़ी फ़ाइल में एक काग़ज़ छूट जाएगा। |  |
| pdf_join.check.unmatched_file | A file names an annexure this draft does not have. | एक फ़ाइल ऐसे अनुलग्नक का नाम लेती है जो इस मसौदे में नहीं है। |  |
| pdf_join.check.no_principal_paper | An application has annexures but no principal paper, so its PDF would hold annexures alone. | एक आवेदन के साथ अनुलग्नक हैं पर उसका मुख्य काग़ज़ नहीं है, इसलिए उसकी पीडीएफ़ में अकेले अनुलग्नक होंगे। |  |
| pdf_join.check.impugned_elsewhere | The ticked impugned order or decree is filed with another application, not with the appeal. | आक्षेपित आदेश या डिक्री को टिक किया गया है और वह अपील के साथ नहीं, किसी दूसरे आवेदन के साथ दायर है। |  |
| pdf_join.check.encrypted | A file needs a password, so it cannot be read. | एक फ़ाइल के लिए पासवर्ड चाहिए, इसलिए उसे पढ़ा नहीं जा सकता। |  |
| pdf_join.check.damaged | A file is damaged and could not be read to the end. | एक फ़ाइल ख़राब है और पूरी नहीं पढ़ी जा सकी। |  |
| pdf_join.check.over_limit | The total is larger than the size limit you set. | कुल आकार आपकी तय सीमा से बड़ा है। |  |
| pdf_join.check.too_large_for_device | The total is more than this device can hold in memory while joining. | कुल आकार उतना है जितना यह डिवाइस जोड़ते समय स्मृति में नहीं रख सकता। |  |
| pdf_join.check.paper_unchecked | The size of a page could not be measured, so the sizes were not all compared. | किसी पृष्ठ का आकार मापा नहीं जा सका, इसलिए सब आकारों की तुलना नहीं हो सकी। |  |
| pdf_join.check.paper_differs | Some pages are a different size from the first page. They are joined as they are. | कुछ पृष्ठ पहले पृष्ठ से भिन्न आकार के हैं। उन्हें जैसा है वैसा ही जोड़ा जाता है। |  |
| pdf_join.check.no_text | Some pages have no searchable text, which is usual for a scan. No text is read from a picture and no OCR is done here. | कुछ पृष्ठों में खोजा जा सकने वाला पाठ नहीं है, जो स्कैन में सामान्य है। यहाँ चित्र से पाठ नहीं पढ़ा जाता और ओसीआर नहीं होती। |  |
| pdf_join.check.text_unknown | The text of some pages could not be checked here, so it is unknown whether they can be searched. | कुछ पृष्ठों का पाठ यहाँ जाँचा नहीं जा सका, इसलिए पता नहीं कि उनमें खोज हो सकती है या नहीं। |  |
| pdf_join.check.rotated | Some pages are turned. They are joined turned as they are. | कुछ पृष्ठ घुमे हुए हैं। उन्हें घुमा हुआ ही जोड़ा जाता है। |  |
| pdf_join.check.signature_lost | A file holds a digital signature. Joining the pages into a new file does not carry that signature, so it will not be valid after this. File the signed copy separately if the signature must stand. | एक फ़ाइल में डिजिटल हस्ताक्षर है। पृष्ठों को नई फ़ाइल में जोड़ने से वह हस्ताक्षर नहीं जाता, इसलिए इसके बाद वह मान्य नहीं रहेगा। हस्ताक्षर बने रहना ज़रूरी हो तो हस्ताक्षर वाली प्रति अलग से दायर करें। |  |
| pdf_join.check.form_fields_lost | A file holds a form field with something filled in. Joining the pages into a new file does not carry the form, so what is filled in will not show after this. Write the details into the page itself before adding the file. | एक फ़ाइल में भरा हुआ फ़ॉर्म फ़ील्ड है। पृष्ठों को नई फ़ाइल में जोड़ने से फ़ॉर्म नहीं जाता, इसलिए इसके बाद भरा हुआ हिस्सा नहीं दिखेगा। फ़ाइल जोड़ने से पहले वे विवरण पृष्ठ पर ही लिख लें। |  |
| pdf_join.check_ok.no_files | At least one file is added. | कम से कम एक फ़ाइल जोड़ी गई है। |  |
| pdf_join.check_ok.missing_file | Every annexure of the list has a file. | सूची के हर अनुलग्नक की फ़ाइल है। |  |
| pdf_join.check_ok.unmatched_file | Every file names an annexure of this draft. | हर फ़ाइल इस मसौदे के किसी अनुलग्नक का नाम लेती है। |  |
| pdf_join.check_ok.no_principal_paper | Every application PDF has its principal paper. | हर आवेदन की पीडीएफ़ में उसका मुख्य काग़ज़ है। |  |
| pdf_join.check_ok.impugned_elsewhere | The ticked impugned order or decree is filed with the appeal. | आक्षेपित आदेश या डिक्री अपील के साथ दायर है। |  |
| pdf_join.check_ok.encrypted | No file needs a password. | किसी फ़ाइल को पासवर्ड नहीं चाहिए। |  |
| pdf_join.check_ok.damaged | No file is damaged. | कोई फ़ाइल ख़राब नहीं है। |  |
| pdf_join.check_ok.over_limit | The total is within the size limit you set. | कुल आकार आपकी तय सीमा के भीतर है। |  |
| pdf_join.check_ok.too_large_for_device | The total fits in the memory of this device. | कुल आकार इस डिवाइस की स्मृति में आ जाता है। |  |
| pdf_join.check_ok.paper_unchecked | Every page was measured, so all sizes were compared. | हर पृष्ठ मापा गया, इसलिए सभी आकारों की तुलना हुई। |  |
| pdf_join.check_ok.paper_differs | Every page is the size of the first page. | हर पृष्ठ पहले पृष्ठ के आकार का है। |  |
| pdf_join.check_ok.no_text | Every checked page has searchable text. | जाँचे गए हर पृष्ठ में खोजा जा सकने वाला पाठ है। |  |
| pdf_join.check_ok.text_unknown | The text of every page was checked. | हर पृष्ठ का पाठ जाँचा गया। |  |
| pdf_join.check_ok.rotated | No page is turned. | कोई पृष्ठ घुमा हुआ नहीं है। |  |
| pdf_join.check_ok.signature_lost | No file holds a digital signature. | किसी फ़ाइल में डिजिटल हस्ताक्षर नहीं हैं। |  |
| pdf_join.check_ok.form_fields_lost | No file holds a filled form field. | किसी फ़ाइल में भरा हुआ फ़ॉर्म फ़ील्ड नहीं है। |  |

## packages/core/src/i18n-areas/polish_due_drafts.ts

Count: 9.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| polish_due_drafts.due.event_due | Due | अंतिम तारीख |  |
| polish_due_drafts.due.event_next | Next hearing | अगली पेशी |  |
| polish_due_drafts.due.no_date | No date set | कोई तारीख तय नहीं |  |
| polish_due_drafts.due.add_date | Add date | तारीख जोड़ें |  |
| polish_due_drafts.drafts.dates | Dates | तारीखें |  |
| polish_due_drafts.form.panel | New draft | नया मसौदा |  |
| polish_due_drafts.form.case_title | Case title | मुकदमे का शीर्षक |  |
| polish_due_drafts.form.more_choices | More choices | अधिक विकल्प |  |
| polish_due_drafts.form.cancel | Cancel | रद्द करें |  |

## packages/core/src/i18n-areas/polish_entry.ts

Count: 14.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| polish_entry.overview.add_order | Add order and facts | आदेश और तथ्य जोड़ें |  |
| polish_entry.overview.facts_waiting | Facts drafted · Awaiting review | तथ्य तैयार · जाँच बाकी |  |
| polish_entry.overview.review_facts | Review Facts | तथ्य जाँचें |  |
| polish_entry.status.needed | Needed for drafting | मसौदे के लिए ज़रूरी |  |
| polish_entry.status.optional | Optional | वैकल्पिक |  |
| polish_entry.step.facts | Check facts and dates | तथ्य और तारीखें जाँचें |  |
| polish_entry.continue_to | Continue to {step} | {step} पर आगे बढ़ें |  |
| polish_entry.upload_order | Upload the order | आदेश अपलोड करें |  |
| polish_entry.check_sent | Check what will be sent | जो भेजा जाएगा उसे जाँचें |  |
| polish_entry.nothing_sent | Nothing is sent until you confirm. | आपकी पुष्टि से पहले कुछ नहीं भेजा जाता। |  |
| polish_entry.masked | masked | छिपाया गया |  |
| polish_entry.mask_code | Sent as {code} | {code} के रूप में भेजा जाता है |  |
| polish_entry.order_in_list | Place in the list | सूची में स्थान |  |
| polish_entry.remove_party_confirm | Remove this party? | यह पक्षकार हटाएँ? |  |

## packages/core/src/i18n-areas/polish_paper.ts

Count: 23.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| polish_paper.section_not_drafted | {section}: not drafted yet | {section}: अभी तैयार नहीं |  |
| polish_paper.draft_named | Draft {section} | {section} तैयार करें |  |
| polish_paper.draft_next | Draft the next section: {section} | अगला खंड तैयार करें: {section} |  |
| polish_paper.no_dates | No dates to include | शामिल करने के लिए कोई तारीख नहीं |  |
| polish_paper.add_dates | Add dates | तारीखें जोड़ें |  |
| polish_paper.dates_date | Date | तारीख |  |
| polish_paper.dates_event | Event | घटना |  |
| polish_paper.tell_change | Tell Arzi what to change | बताएँ कि क्या बदलना है |  |
| polish_paper.redraft | Redraft | फिर से तैयार करें |  |
| polish_paper.sworn_on | Sworn on | किस आधार पर सत्यापित |  |
| polish_paper.choose | choose | चुनें |  |
| polish_paper.basis_hint | Sworn on these paragraphs: {sworn}. Choose a basis for each before you draft it. | इन अनुच्छेदों पर सत्यापन: {sworn}। तैयार करने से पहले हर एक का आधार चुनें। |  |
| polish_paper.earlier_versions | Earlier versions | पहले के संस्करण |  |
| polish_paper.hide_earlier_versions | Hide earlier versions | पहले के संस्करण छिपाएँ |  |
| polish_paper.approve_named | Approve {section} | {section} स्वीकृत करें |  |
| polish_paper.basis_of_verification | Basis of verification | सत्यापन का आधार |  |
| polish_paper.dates_waiting | {count} dates waiting for your check | {count} तारीखें आपकी जाँच की प्रतीक्षा में हैं |  |
| polish_paper.dates_waiting_one | 1 date waiting for your check | 1 तारीख आपकी जाँच की प्रतीक्षा में है |  |
| polish_paper.check_dates | Check dates | तारीखें जाँचें |  |
| polish_paper.change_section | Change this section | यह खंड बदलें |  |
| polish_paper.choose_basis | Choose… | चुनें… |  |
| polish_paper.basis_hint_one | {sworn} swears to these paragraphs. Choose a basis for each before drafting it. | इन अनुच्छेदों का उपयोग {sworn} में होता है। उसे तैयार करने से पहले हर अनुच्छेद का आधार चुनें। |  |
| polish_paper.basis_hint_many | {sworn} swear to these paragraphs. Choose a basis for each before drafting them. | इन अनुच्छेदों का उपयोग {sworn} में होता है। उन्हें तैयार करने से पहले हर अनुच्छेद का आधार चुनें। |  |

## packages/core/src/i18n-areas/polish_q.ts

Count: 5.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| polish_q.check_all_citations | Check all citations | सभी हवालों की जाँच करें |  |
| polish_q.mark_helper | Select words in the judgment, then press Mark passage. | निर्णय में शब्द चुनें, फिर "अंश चिह्नित करें" दबाएँ। |  |
| polish_q.back_to | Back to {section} ¶{n} | {section} ¶{n} पर वापस |  |
| polish_q.view_citations | View citations | हवाले देखें |  |
| polish_q.signin_mask_line | Names are masked before anything leaves this device. | इस डिवाइस से कुछ भी जाने से पहले नाम छिपाए जाते हैं। |  |

## packages/core/src/i18n-areas/polish_q2.ts

Count: 9.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| polish_q2.verdict.ready | Ready to download. | डाउनलोड के लिए तैयार। |  |
| polish_q2.verdict.things_one | Ready to download. 1 thing to look at first. | डाउनलोड के लिए तैयार। पहले 1 बात देख लें। |  |
| polish_q2.verdict.things_many | Ready to download. {count} things to look at first. | डाउनलोड के लिए तैयार। पहले {count} बातें देख लें। |  |
| polish_q2.notes.heading_one | 1 item to review · You can still download | जाँचने के लिए 1 बात · आप फिर भी डाउनलोड कर सकते हैं |  |
| polish_q2.notes.heading_many | {count} items to review · You can still download | जाँचने के लिए {count} बातें · आप फिर भी डाउनलोड कर सकते हैं |  |
| polish_q2.notes.edit | Edit {target} | {target} संपादित करें |  |
| polish_q2.notes.leave_blank | Leave blank | खाली छोड़ें |  |
| polish_q2.backup_line | Saved in this browser only | केवल इसी ब्राउज़र में सहेजा है |  |
| polish_q2.backup_action | Back up | बैकअप लें |  |

## packages/core/src/i18n-areas/polish_q5.ts

Count: 9.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| polish_q5.sheet_title | This is what will be sent | यही भेजा जाएगा |  |
| polish_q5.sheet_intro | This text is sent through Arzi's server to the drafting model. Only the text below will be sent. Check for any names still visible. | यह पाठ आरज़ी के सर्वर से होकर ड्राफ़्टिंग मॉडल को भेजा जाता है। नीचे लिखा पाठ ही भेजा जाएगा। देखें कि कोई नाम अब भी दिख तो नहीं रहा। |  |
| polish_q5.readable_heading | Readable view | पठनीय रूप |  |
| polish_q5.exact_heading | Exact text that will be sent | ठीक वही पाठ जो भेजा जाएगा |  |
| polish_q5.hide_this_word | Hide this word | यह शब्द छिपाएँ |  |
| polish_q5.stale | The register changed after this preview was made. Making the preview again before sending. | यह पूर्वावलोकन बनने के बाद रजिस्टर बदल गया। भेजने से पहले पूर्वावलोकन फिर से बनाया जा रहा है। |  |
| polish_q5.try_again | Try again | फिर कोशिश करें |  |
| polish_q5.sheet_intro_exact | This text is sent through Arzi's server to the drafting model. Only the exact text below is sent. The readable view names each mask by role. Check for any names still visible. | यह पाठ आरज़ी के सर्वर से होकर ड्राफ़्टिंग मॉडल को भेजा जाता है। केवल नीचे लिखा ठीक वही पाठ भेजा जाता है। पठनीय रूप हर छिपे नाम को उसकी भूमिका से बताता है। देखें कि कोई नाम अब भी दिख तो नहीं रहा। |  |
| polish_q5.stale_try_again | The register changed after this preview was made. Press Try again before sending. | यह पूर्वावलोकन बनने के बाद रजिस्टर बदल गया। भेजने से पहले “फिर कोशिश करें” दबाएँ। |  |

## packages/core/src/i18n-areas/polish_shell.ts

Count: 10.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| polish_shell.back_drafts | Drafts | मसौदे |  |
| polish_shell.back_drafts_label | Back to drafts | मसौदों पर वापस |  |
| polish_shell.more | More | अधिक |  |
| polish_shell.stage_download | Download | डाउनलोड |  |
| polish_shell.back_up | Back up | बैकअप लें |  |
| polish_shell.drafts_left_one | 1 draft left | 1 मसौदा बाकी |  |
| polish_shell.drafts_left_many | {count} drafts left | {count} मसौदे बाकी |  |
| polish_shell.drafts_left_none | No drafts left | कोई मसौदा बाकी नहीं |  |
| polish_shell.account_heading | Account | खाता |  |
| polish_shell.signed_in_as | Signed in as {email} | {email} से साइन इन |  |

## packages/core/src/i18n-areas/reading.ts

Count: 97.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| reading.open | Read a document | दस्तावेज़ पढ़ें |  |
| reading.heading | Read a document | दस्तावेज़ पढ़ें |  |
| reading.close | Close this panel | यह पैनल बंद करें |  |
| reading.intro | The file is read in this browser. Only the masked pages you approve are sent for reading. | फ़ाइल इसी ब्राउज़र में पढ़ी जाती है। केवल वे छिपाए गए पृष्ठ भेजे जाते हैं जिन्हें आप स्वीकृति दें। |  |
| reading.file | Document to read | पढ़ने के लिए दस्तावेज़ |  |
| reading.file_hint | A PDF, a Word file or a text file, up to {pages} pages and {size} MB. | पीडीएफ़, वर्ड फ़ाइल या टेक्स्ट फ़ाइल, अधिकतम {pages} पृष्ठ और {size} एमबी। |  |
| reading.reading | Reading the file | फ़ाइल पढ़ी जा रही है |  |
| reading.unread | {places} was not read | {places} नहीं पढ़ा गया |  |
| reading.unread_many | {places} were not read | {places} नहीं पढ़े गए |  |
| reading.place.page_one | Page {n} | पृष्ठ {n} |  |
| reading.place.page_many | Pages {list} | पृष्ठ {list} |  |
| reading.place.para_one | Para {n} | अनुच्छेद {n} |  |
| reading.place.para_many | Paras {list} | अनुच्छेद {list} |  |
| reading.list.pair | {first} and {second} | {first} और {second} |  |
| reading.task.label | What to do with it | इसका क्या किया जाए |  |
| reading.task.summary | Summary | सारांश |  |
| reading.task.review | Review of the other side's draft | दूसरे पक्ष के मसौदे की समीक्षा |  |
| reading.task.summary_hint | What the document says, point by point, with the place each point comes from. | दस्तावेज़ में क्या लिखा है, बिंदुवार, हर बिंदु के स्थान के साथ। |  |
| reading.task.review_hint | What the other side claims in this paper, checked against the paper itself. | इस काग़ज़ में दूसरे पक्ष के दावे, काग़ज़ से ही मिलाकर जाँचे गए। |  |
| reading.focus_label | What is your case about? (the nature of your suit or the point you need) | आपका मामला किस बारे में है? (वाद की प्रकृति या आपका आवश्यक बिंदु) |  |
| reading.focus_hint | Optional, up to {max} characters. When given, the summary starts with the ratio on this point. | वैकल्पिक, अधिकतम {max} अक्षर। देने पर सारांश इस बिंदु पर निर्णायक आधार से शुरू होता है। |  |
| reading.focus_preview | Your case (masked) | आपका मामला (छिपा हुआ) |  |
| reading.focus_warn.doubtful | These words in your case note could name a person: {words}. Tick that you have checked them, or hide them with the word box. | आपके मामला नोट में ये शब्द किसी व्यक्ति का नाम हो सकते हैं: {words}। निशान लगाएँ कि आपने इन्हें जाँच लिया है, या शब्द वाले बॉक्स से इन्हें छिपाएँ। |  |
| reading.focus_warn.visible | Parts of a party's name are still visible in your case note: {words}. Tick that you have checked them before sending. | आपके मामला नोट में किसी पक्ष के नाम के कुछ हिस्से अभी दिख रहे हैं: {words}। भेजने से पहले निशान लगाएँ कि आपने इन्हें जाँच लिया है। |  |
| reading.focus_warn.phone | The description of your case contains a phone number. | आपका मामला बताने वाला विवरण में एक फ़ोन नंबर है। |  |
| reading.focus_warn.aadhaar_like | The description of your case contains an Aadhaar-like number. | आपका मामला बताने वाला विवरण में आधार जैसा नंबर है। |  |
| reading.reference_remove | Remove second paper | दूसरा काग़ज़ हटाएँ |  |
| reading.reference_failed_block | The second paper was not read, so a review cannot be prepared yet. Choose another file, or remove the second paper, before you preview or confirm. | दूसरा काग़ज़ पढ़ा नहीं जा सका, इसलिए अभी समीक्षा तैयार नहीं की जा सकती। देखने या पुष्टि करने से पहले कोई दूसरी फ़ाइल चुनें, या दूसरा काग़ज़ हटाएँ। |  |
| reading.hide_word | Word to hide in this document | इस दस्तावेज़ में छिपाने वाला शब्द |  |
| reading.hide_hint | A name or a place that must not leave this browser. It is hidden for this document only, not in the party list. | ऐसा नाम या स्थान जो इस ब्राउज़र से बाहर नहीं जाना चाहिए। यह केवल इस दस्तावेज़ के लिए छिपता है, पक्ष सूची में नहीं। |  |
| reading.hide_it | Hide this word | यह शब्द छिपाएँ |  |
| reading.hidden_heading | Hidden in this document | इस दस्तावेज़ में छिपाए गए शब्द |  |
| reading.hide_remove | Show it again | फिर दिखाएँ |  |
| reading.preview | See what will be sent | देखें क्या भेजा जाएगा |  |
| reading.what_is_sent | What will be sent | क्या भेजा जाएगा |  |
| reading.preview_hint | This is exactly the text that leaves the browser. Nothing else from the file is sent. | यही पाठ ब्राउज़र से बाहर जाता है। फ़ाइल से और कुछ नहीं भेजा जाता। |  |
| reading.preview_empty | Nothing in this document can be sent. | इस दस्तावेज़ से कुछ भी भेजा नहीं जा सकता। |  |
| reading.not_previewed | See what will be sent before you confirm. | पुष्टि से पहले देखें कि क्या भेजा जाएगा। |  |
| reading.unmasked | These words are still in the text: {words}. Confirm stays off until every name is hidden. | ये शब्द अभी भी पाठ में हैं: {words}। जब तक हर नाम नहीं छिपता, पुष्टि बंद रहती है। |  |
| reading.number_warning_heading | Numbers in these pages | इन पृष्ठों में नंबर |  |
| reading.number_warning.phone | Phone number on {places}. | {places} पर फ़ोन नंबर है। |  |
| reading.number_warning.aadhaar_like | Aadhaar-like number on {places}. | {places} पर आधार जैसा नंबर है। |  |
| reading.number_warning_help | Names that are not in the register, addresses and numbers are not hidden by themselves. Hide them with the word box. | पंजी में नहीं लिखे नाम, पते और नंबर अपने आप नहीं छिपते। इन्हें शब्द वाले बॉक्स से छिपाएँ। |  |
| reading.surname_heading | Names that look shortened | छोटे लिखे नाम |  |
| reading.surname_warn | These words look like a name of a party, a surname or a first name, standing alone or behind an initial: {words}. A shortened name still points to the person it names. | ये शब्द किसी पक्ष के नाम जैसे लगते हैं, उपनाम या पहला नाम, अकेले या किसी आद्याक्षर के साथ: {words}। छोटा लिखा नाम भी उसी व्यक्ति की ओर संकेत करता है। |  |
| reading.surname_hide_all | Hide all of these | ये सब छिपाएँ |  |
| reading.over_limit | This document has {pages} pages and the limit is {max}. Nothing is sent. | इस दस्तावेज़ में {pages} पृष्ठ हैं और सीमा {max} पृष्ठ है। कुछ नहीं भेजा जाता। |  |
| reading.confirm | Confirm and send | पुष्टि करें और भेजें |  |
| reading.cancel | Cancel | रद्द करें |  |
| reading.working | Sending, please wait | भेजा जा रहा है, प्रतीक्षा करें |  |
| reading.error.password | This file is locked with a password, so it was not read. Open it, remove the password, then choose it again. | यह फ़ाइल पासवर्ड से बंद है, इसलिए पढ़ी नहीं गई। इसे खोलें, पासवर्ड हटाएँ, फिर दोबारा चुनें। |  |
| reading.error.damaged | This file is not a PDF, or it is damaged, so it was not read. Save a fresh copy, or choose another file, then choose it again. | यह फ़ाइल पीडीएफ़ नहीं है, या यह खराब है, इसलिए पढ़ी नहीं गई। नई प्रति सहेजें, या कोई दूसरी फ़ाइल चुनें, फिर दोबारा चुनें। |  |
| reading.error.too_large | This file is larger than {size} MB and was not read. | यह फ़ाइल {size} एमबी से बड़ी है और पढ़ी नहीं गई। |  |
| reading.error.too_many_pages | This document has {pages} pages and the limit is {max}. Nothing was sent. | इस दस्तावेज़ में {pages} पृष्ठ हैं और सीमा {max} पृष्ठ है। कुछ नहीं भेजा गया। |  |
| reading.error.too_many_pages_no_count | This document has more pages than the limit. Nothing was sent. | इस दस्तावेज़ में सीमा से अधिक पृष्ठ हैं। कुछ नहीं भेजा गया। |  |
| reading.error.unsupported | This kind of file cannot be read here. Choose a PDF, a Word file or a text file. | यह तरह की फ़ाइल यहाँ नहीं पढ़ी जा सकती। पीडीएफ़, वर्ड फ़ाइल या टेक्स्ट फ़ाइल चुनें। |  |
| reading.error.empty | This file has nothing in it. | इस फ़ाइल में कुछ नहीं है। |  |
| reading.error.nothing_readable | No part of this file has text the app can read. A scan of a paper page cannot be read here. | इस फ़ाइल के किसी भाग में ऐसा पाठ नहीं जो ऐप पढ़ सके। काग़ज़ के पन्ने का स्कैन यहाँ नहीं पढ़ा जा सकता। |  |
| reading.error.reference_too_long | The second paper is longer than the limit for a comparison. Choose a shorter second paper, or leave it out. | दूसरा काग़ज़ तुलना की सीमा से बड़ा है। छोटा दूसरा काग़ज़ चुनें, या उसे छोड़ दें। |  |
| reading.error.focus_too_long | The description of your case is too long after names are hidden. Shorten it before sending. | नाम छिपाने के बाद आपका मामला बताने वाला विवरण बहुत लंबा हो गया है। भेजने से पहले इसे छोटा करें। |  |
| reading.error.too_many_parts | This document cannot be sent: it needs more parts than one reading allows. Only {pages} pages fit in one reading, so nothing was sent. | यह दस्तावेज़ भेजा नहीं जा सकता: इसमें एक बार में पढ़े जा सकने वाले भागों से अधिक भाग चाहिए। एक बार में केवल {pages} पृष्ठ पढ़े जा सकते हैं, इसलिए कुछ नहीं भेजा गया। |  |
| reading.error.too_many_parts_one | This document cannot be sent: it needs more parts than one reading allows. Only {pages} page fits in one reading, so nothing was sent. | यह दस्तावेज़ भेजा नहीं जा सकता: इसमें एक बार में पढ़े जा सकने वाले भागों से अधिक भाग चाहिए। एक बार में केवल {pages} पृष्ठ पढ़ा जा सकता है, इसलिए कुछ नहीं भेजा गया। |  |
| reading.error.page_too_long | Page {page} has more text than one part can carry. Shorten that page or leave it out, then try again with the rest. | पृष्ठ {page} में एक भाग से अधिक पाठ है। उस पृष्ठ को छोटा करें या छोड़ दें, फिर बाकी पृष्ठों के साथ दोबारा भेजें। |  |
| reading.run_failed | The reading could not be made this time. Any part already read is kept; if you try again without changes, it will not be sent again. Try again, or have a look at your usage. | इस बार दस्तावेज़ पढ़ा नहीं जा सका। पहले पढ़ा जा चुका हर भाग सहेजा गया है; बिना कुछ बदले फिर से कोशिश करने पर वह दोबारा नहीं भेजा जाएगा। फिर से कोशिश करें, या अपना उपयोग देख लें। |  |
| reading.run_unmasked | A word that must stay hidden is still in the text, so nothing was sent. Hide it for this document, then try again. | एक शब्द जो छिपा रहना चाहिए, पाठ में अभी भी है, इसलिए कुछ नहीं भेजा गया। उसे इस दस्तावेज़ के लिए छिपाएँ, फिर कोशिश करें। |  |
| reading.run_document_used_up | The reading of this document is complete: its parts, their join and its follow-up questions are used up. Read a new copy to read it again. | इस दस्तावेज़ का पढ़ना पूरा हो चुका है: इसके हिस्से, उनका जोड़ और आगे के सवाल सब खर्च हो चुके हैं। फिर पढ़ने के लिए दस्तावेज़ की नई प्रति पढ़ें। |  |
| reading.run_no_document | The text of a document is not kept after it is read, so a question can only be asked while the document is still open here. Read the file again to ask one. | पढ़े जाने के बाद दस्तावेज़ का पाठ सहेजा नहीं रहता, इसलिए प्रश्न तभी पूछा जा सकता है जब दस्तावेज़ अभी यहाँ खुला हो। पूछने के लिए फ़ाइल फिर पढ़ें। |  |
| reading.month_used_up | All summaries and reviews for this month are used. The count starts again on {date} at half past five in the morning. | इस महीने के सारे सारांश और समीक्षाएँ इस्तेमाल हो चुकी हैं। गिनती {date} को सुबह साढ़े पाँच बजे फिर शुरू होगी। |  |
| reading.month_used_up_no_date | All summaries and reviews for this month are used. The count starts again on the first day of next month, at half past five in the morning. | इस महीने के सारे सारांश और समीक्षाएँ इस्तेमाल हो चुकी हैं। गिनती अगले महीने के पहले दिन सुबह साढ़े पाँच बजे फिर शुरू होगी। |  |
| reading.month_used_up_plain | All summaries and reviews for this month are used. The count starts again on the first day of next month, at half past five in the morning. | इस महीने के सारे सारांश और समीक्षाएँ इस्तेमाल हो चुकी हैं। गिनती अगले महीने के पहले दिन सुबह साढ़े पाँच बजे फिर शुरू होगी। |  |
| reading.earlier_result | This is the earlier result. The last run failed, so nothing here has changed. | यह पहले का नतीजा है। पिछली कोशिश विफल रही, इसलिए यहाँ कुछ नहीं बदला है। |  |
| reading.question_sent_folded | Text as it was sent | जैसा भेजा गया वही पाठ |  |
| reading.limit.period_dollars | Your allowance is used up. | आपकी सीमा पूरी हो गई है। |  |
| reading.limit.period_drafts | Your allowance is used up. | आपकी सीमा पूरी हो गई है। |  |
| reading.limit.period_days | Your allowance is used up. | आपकी सीमा पूरी हो गई है। |  |
| reading.limit.paper_dollars | This document has reached its limit. | यह दस्तावेज़ अपनी सीमा तक पहुँच गया है। |  |
| reading.limit.hour_dollars | You have reached the limit for one hour. | आप एक घंटे की सीमा तक पहुँच गए हैं। |  |
| reading.limit.day_dollars | You have reached the limit for one day. | आप एक दिन की सीमा तक पहुँच गए हैं। |  |
| reading.limit.day_drafts | You have reached the limit for one day. | आप एक दिन की सीमा तक पहुँच गए हैं। |  |
| reading.stopped | Stopped: {limit} What was read is kept ({done} of {of} parts). | रुक गया: {limit} जो पढ़ा गया वह सहेजा गया है ({of} में से {done} भाग)। |  |
| reading.stopped_until | You can go on at {time} India time. | आप {time} (भारतीय समय) आगे बढ़ सकते हैं। |  |
| reading.stopped_from | You can go on from {date}. | आप {date} से आगे बढ़ सकते हैं। |  |
| reading.stopped_ask_admin | This stays so until your administrator renews it. | यह तब तक रहेगा जब तक आपका व्यवस्थापक इसे नवीनीकृत न कर दे। |  |
| reading.stopped_go_on | Go on | आगे बढ़ें |  |
| reading.stopped_go_on_admin | Go on (once your administrator has renewed it) | आगे बढ़ें (जब आपका व्यवस्थापक इसे नवीनीकृत कर दे) |  |
| reading.stopped_again | Choose the document again to read it; it will be read from the start. | पढ़ने के लिए दस्तावेज़ फिर से चुनें; उसे शुरू से पढ़ा जाएगा। |  |
| reading.stopped_request_more | Request more | और माँगें |  |
| reading.stopped_more_sent | Your request was sent on {date}. | आपका अनुरोध {date} को भेजा गया। |  |
| reading.limit_stopped_plain | You have reached one of your limits. | आप अपनी एक सीमा तक पहुँच गए हैं। |  |
| reading.limit_stopped_until | Stopped: {limit} You can go on at {time} India time. | रुक गया: {limit} आप {time} (भारतीय समय) आगे बढ़ सकते हैं। |  |
| reading.limit_stopped_from | Stopped: {limit} You can go on from {date}. | रुक गया: {limit} आप {date} से आगे बढ़ सकते हैं। |  |
| reading.limit_stopped_admin | Stopped: {limit} This stays so until your administrator renews it. | रुक गया: {limit} यह तब तक रहेगा जब तक आपका व्यवस्थापक इसे नवीनीकृत न कर दे। |  |
| reading.stopped_note_label | Note (optional) | टिप्पणी (वैकल्पिक) |  |
| reading.stopped_note_hint | Do not enter client names or case details. | मुवक्किल के नाम या मामले का विवरण न लिखें। |  |
| reading.stopped_note_count | {count} of {max} | {max} में से {count} |  |
| reading.stopped_more_send | Send request | अनुरोध भेजें |  |
| reading.stopped_more_failed | The request could not be sent. Please try again. | अनुरोध नहीं भेजा जा सका। कृपया फिर कोशिश करें। |  |

## packages/core/src/i18n-areas/reading_result.ts

Count: 60.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| reading_result.heading | Reading result | पढ़ने का नतीजा |  |
| reading_result.document | Document | दस्तावेज़ |  |
| reading_result.ai_note | An AI made working note. Check every point against the document before you rely on it. | यह कृत्रिम बुद्धि से बनी कामचलाऊ टिप्पणी है। हर बिंदु को दस्तावेज़ से मिलाकर जाँच लें। |  |
| reading_result.unread | Pages {numbers} were not read | पृष्ठ {numbers} नहीं पढ़े गए |  |
| reading_result.unread_places | {places} were not read | {places} नहीं पढ़े जा सके |  |
| reading_result.incomplete | This result is not complete because the answer was cut off before its end. | जवाब अपने अंत से पहले काट दिया गया था, इसलिए यह नतीजा पूरा नहीं है। |  |
| reading_result.place.page_one | page {n} | पृष्ठ {n} |  |
| reading_result.place.page_many | pages {numbers} | पृष्ठ {numbers} |  |
| reading_result.place.para_one | para {n} | अनुच्छेद {n} |  |
| reading_result.place.para_many | paragraphs {numbers} | अनुच्छेद {numbers} |  |
| reading_result.and | and | और |  |
| reading_result.points | Points | बिंदु |  |
| reading_result.not_found | Not found in the document | दस्तावेज़ में नहीं मिले |  |
| reading_result.no_points | No point was found in the pages that were read. | जो पृष्ठ पढ़े गए उनमें कोई बिंदु नहीं मिला। |  |
| reading_result.nothing_found | Nothing was found in the document. | दस्तावेज़ में कुछ नहीं मिला। |  |
| reading_result.quote | Quote | उद्धरण |  |
| reading_result.reference_place | In the second paper: {places} | दूसरे काग़ज़ में: {places} |  |
| reading_result.heading.ratio | Ratio for your point | आपके बिंदु का निर्णायक आधार |  |
| reading_result.heading.facts | Facts | तथ्य |  |
| reading_result.heading.issues | Issues | विवाद के बिंदु |  |
| reading_result.heading.findings | Findings | निष्कर्ष |  |
| reading_result.heading.order | Order | आदेश |  |
| reading_result.heading.admitted | Admitted | स्वीकार किया गया |  |
| reading_result.heading.denied | Denied | इनकार किया गया |  |
| reading_result.heading.unanswered | Not answered | जवाब नहीं दिया गया |  |
| reading_result.heading.contradiction | Contradictions | आपसी विरोध |  |
| reading_result.heading.missing_document | Missing documents | छूटे हुए दस्तावेज़ |  |
| reading_result.heading.citation_to_check | Citations to check | जाँचने योग्य हवाले |  |
| reading_result.heading.answer | Answer | जवाब |  |
| reading_result.heading.other | Other points | दूसरे बिंदु |  |
| reading_result.heading_empty | Nothing was found under this heading. | इस शीर्षक के अंतर्गत कुछ नहीं मिला। |  |
| reading_result.heading_not_assessed | This heading may not have been assessed, because the answer was cut off. | जवाब बीच में कट गया, इसलिए हो सकता है कि इस शीर्षक की जाँच न हुई हो। |  |
| reading_result.stopped_parts | Stopped by a limit: {done} of {of} parts were read. | एक सीमा के कारण रुका: {of} में से {done} भाग पढ़े गए। |  |
| reading_result.stopped_review | {done} of {of} parts were read. The headings without a point were not assessed. | {of} में से {done} भाग पढ़े गए। जिन शीर्षकों के अंतर्गत कोई बिंदु नहीं है, उनकी जाँच नहीं हुई। |  |
| reading_result.kind.summary | Summary | सार |  |
| reading_result.kind.review | Review of the other side's draft | दूसरे पक्ष के मसौदे की समीक्षा |  |
| reading_result.kind.followup | Follow-up answer | पूछे गए सवाल का जवाब |  |
| reading_result.your_question | Your question: {question} | आपका सवाल: {question} |  |
| reading_result.looked_at | Looked at {places} | {places} देखे गए |  |
| reading_result.follow_up | Ask a follow-up question | आगे का सवाल पूछें |  |
| reading_result.question | Your question | आपका सवाल |  |
| reading_result.ask | Ask | पूछें |  |
| reading_result.left_one | 1 question left | 1 सवाल बाकी |  |
| reading_result.left | {count} questions left | {count} सवाल बाकी |  |
| reading_result.few_left | Only {count} questions left for this document. Ask what matters most. | इस दस्तावेज़ के लिए सिर्फ़ {count} सवाल बाकी हैं। जो सबसे ज़रूरी हो वही पूछें। |  |
| reading_result.no_left | No questions left for this document. | इस दस्तावेज़ के लिए कोई सवाल नहीं बचा। |  |
| reading_result.busy | Reading the document. Wait for the answer. | दस्तावेज़ पढ़ा जा रहा है। जवाब का इंतज़ार करें। |  |
| reading_result.copy | Copy | कॉपी करें |  |
| reading_result.download | Download as Word | वर्ड फ़ाइल के रूप में डाउनलोड करें |  |
| reading_result.copy_this | Copy this answer | यह जवाब कॉपी करें |  |
| reading_result.download_this | Save this answer as Word | यह जवाब वर्ड में सहेजें |  |
| reading_result.summary_pair | These two buttons give the summary or review, not the answer below | ये दोनों बटन सारांश या समीक्षा देते हैं, नीचे का जवाब नहीं |  |
| reading_result.ask_preview | This is how your question would go out | आपका सवाल ऐसे जाएगा |  |
| reading_result.ask_doubtful | These words could name a person: {words}. Hide them for this document, or send the question as it is. | ये शब्द किसी व्यक्ति का नाम हो सकते हैं: {words}। इन्हें इस दस्तावेज़ में छिपाएँ, या सवाल जैसा है वैसा भेजें। |  |
| reading_result.ask_visible_one | Part of a party's name is still visible in your question: {word}. Tick that you have checked it before sending. | आपके सवाल में किसी पक्ष के नाम का एक हिस्सा अभी दिख रहा है: {word}। भेजने से पहले निशान लगाएँ कि आपने इसे जाँच लिया है। |  |
| reading_result.ask_visible_many | Parts of a party's names are still visible in your question: {words}. Tick that you have checked them before sending. | आपके सवाल में किसी पक्ष के नामों के कुछ हिस्से अभी दिख रहे हैं: {words}। भेजने से पहले निशान लगाएँ कि आपने इन्हें जाँच लिया है। |  |
| reading_result.ask_hide_send | Hide them and send | इन्हें छिपाकर भेजें |  |
| reading_result.ask_send | Send it as it is | जैसा है वैसा भेजें |  |
| reading_result.ask_cancel | Do not send | न भेजें |  |
| reading_result.asked_as_sent | Your question, as it was sent: {question} | आपका सवाल, जैसा भेजा गया: {question} |  |

## packages/core/src/i18n-areas/s2cite.ts

Count: 40.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| s2cite.form.open | I checked this citation myself | मैंने यह हवाला स्वयं जाँचा |  |
| s2cite.form.heading | Record your own check | अपनी जाँच दर्ज करें |  |
| s2cite.form.where | Where you checked it | आपने कहाँ जाँचा |  |
| s2cite.form.where.book | A printed report or book | छपी रिपोर्ट या पुस्तक |  |
| s2cite.form.where.website | A website | एक वेबसाइट |  |
| s2cite.form.where.certified_copy | A certified copy | प्रमाणित प्रति |  |
| s2cite.form.reference | Page or paragraph | पृष्ठ या अनुच्छेद |  |
| s2cite.form.date | Date you checked it | जाँच की तारीख |  |
| s2cite.form.affirm | I have read this judgment myself and it says what this paragraph relies on it for | मैंने यह निर्णय स्वयं पढ़ा है और यह वही कहता है जिसके लिए यह अनुच्छेद इस पर निर्भर है |  |
| s2cite.form.save | Save my check | मेरी जाँच सहेजें |  |
| s2cite.form.cancel | Cancel | रद्द करें |  |
| s2cite.form.problem.where | Choose where you checked it. | चुनें कि आपने कहाँ जाँचा। |  |
| s2cite.form.problem.reference | Write the page or paragraph in one short line. | पृष्ठ या अनुच्छेद एक छोटी पंक्ति में लिखें। |  |
| s2cite.form.problem.date | Enter the date you checked it. | जाँच की तारीख डालें। |  |
| s2cite.form.problem.future_date | The date cannot be after today. | तारीख आज के बाद की नहीं हो सकती। |  |
| s2cite.form.problem.not_affirmed | Tick the box to say what you are confirming. | आप क्या पुष्टि कर रहे हैं, यह बताने के लिए बॉक्स पर निशान लगाएँ। |  |
| s2cite.status.self_checked | Checked by you, not by the app | आपने जाँचा, ऐप ने नहीं |  |
| s2cite.status.self_lapsed | Your own check no longer applies because the text changed. Check it again. | पाठ बदल गया है, इसलिए आपकी जाँच अब लागू नहीं है। फिर से जाँचें। |  |
| s2cite.status.problem | The lookup found a problem with this citation, so your own check cannot be used for it. | खोज में इस हवाले में एक समस्या मिली, इसलिए इसके लिए आपकी जाँच का उपयोग नहीं हो सकता। |  |
| s2cite.status.recorded | Checked in {where}, {reference}, on {date} | {date} को {where}, {reference} में जाँचा |  |
| s2cite.export.self_checked | Some citations were checked by you, not by the app. The court paper does not say so. | कुछ हवाले आपने जाँचे, ऐप ने नहीं। अदालत के कागज़ में यह नहीं लिखा जाता। |  |
| s2cite.checklist.self_checked | {count} citations checked by you, not by the app | {count} हवाले आपने जाँचे, ऐप ने नहीं |  |
| s2cite.ik.not_connected | Search of Indian Kanoon is not connected yet. | इंडियन कानून की खोज अभी जुड़ी नहीं है। |  |
| s2cite.ik.meanwhile | Meanwhile you can type a citation yourself and record that you checked it in a book, a website or a certified copy. | तब तक आप हवाला स्वयं लिख सकते हैं और दर्ज कर सकते हैं कि आपने उसे पुस्तक, वेबसाइट या प्रमाणित प्रति में जाँचा। |  |
| s2cite.ik.credit | Powered by Indian Kanoon | इंडियन कानून द्वारा संचालित |  |
| s2cite.ik.logo_alt | Powered by IKanoon | इंडियन कानून द्वारा संचालित |  |
| s2cite.ik.credits_link | Credits | श्रेय |  |
| s2cite.ik.credits_heading | Credits | श्रेय |  |
| s2cite.ik.credits_line | Case law data powered by IKanoon (Indian Kanoon) | केस विधि का डेटा इंडियन कानून (Indian Kanoon) द्वारा संचालित है |  |
| s2cite.ik.credits_source | The judgments and the passages shown in this app come from Indian Kanoon and so do the ones given to the AI as context. | इस ऐप में दिखाए गए और एआई को संदर्भ के रूप में दिए गए निर्णय और अंश इंडियन कानून से आते हैं। |  |
| s2cite.ik.credits_no_endorsement | Indian Kanoon does not endorse Arzi and did not write any draft. | इंडियन कानून अरज़ी का समर्थन नहीं करता और उसने कोई मसौदा नहीं लिखा। |  |
| s2cite.ik.party_first | Enter a party in the register first. A search needs a name in the register, so that no name leaves this browser. | पहले रजिस्टर में पक्षकार दर्ज करें। खोज के लिए रजिस्टर में एक नाम होना चाहिए, ताकि कोई नाम इस ब्राउज़र से बाहर न जाए। |  |
| s2cite.support.refused.cap | The monthly allowance for checks is used up. | जाँच की मासिक सीमा पूरी हो गई है। |  |
| s2cite.support.refused.not_configured | Support checks are not set up yet. | समर्थन जाँच अभी तैयार नहीं है। |  |
| s2cite.support.refused.signed_out | You are signed out. Sign in and try again. | आप साइन आउट हैं। साइन इन करके दोबारा कोशिश करें। |  |
| s2cite.support.refused.not_allowed | This account may not run support checks. | यह खाता समर्थन जाँच नहीं चला सकता। |  |
| s2cite.support.refused.unmasked | A name in the text is not hidden yet, so nothing was sent. | पाठ में एक नाम अभी छिपा नहीं है, इसलिए कुछ नहीं भेजा गया। |  |
| s2cite.support.refused.network | The internet connection failed. Try again. | इंटरनेट कनेक्शन विफल रहा। दोबारा कोशिश करें। |  |
| s2cite.support.refused.service | The checking service did not answer. Try again later. | जाँच सेवा ने उत्तर नहीं दिया। बाद में कोशिश करें। |  |
| s2cite.support.refused.too_long | The text is too long to check in one go. | पाठ एक बार में जाँचने के लिए बहुत लंबा है। |  |

## packages/core/src/i18n-areas/sections.ts

Count: 80.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| sections.doc.petition | Petition | याचिका |  |
| sections.doc.stay | Stay application | स्थगन आवेदन |  |
| sections.documents_label | Document | दस्तावेज़ |  |
| sections.title.cause_title | Cause title | पक्षों का शीर्ष |  |
| sections.title.synopsis | Synopsis | संक्षेप |  |
| sections.title.list_of_dates | List of dates | तारीखों की सूची |  |
| sections.title.facts | Facts | तथ्य |  |
| sections.title.grounds | Grounds | आधार |  |
| sections.title.grounds_of_appeal | Grounds of appeal | अपील के आधार |  |
| sections.title.questions_of_law | Questions of law | विधि के प्रश्न |  |
| sections.title.para_wise_reply | Para-wise reply to the writ petition | रिट याचिका का पैरा-वार उत्तर |  |
| sections.title.prayer | Prayer | प्रार्थना |  |
| sections.title.affidavit | Affidavit | शपथपत्र |  |
| sections.title.verification | Verification | सत्यापन |  |
| sections.title.application | Application | आवेदन |  |
| sections.title.brief_facts | Brief facts | संक्षिप्त तथ्य |  |
| sections.title.prima_facie_case | Prima facie case | प्रथम दृष्टया मामला |  |
| sections.title.balance_of_convenience | Balance of convenience | सुविधा का संतुलन |  |
| sections.title.irreparable_injury | Irreparable injury | अपूरणीय क्षति |  |
| sections.title.urgency_and_ex_parte_relief | Urgency and ex parte relief | तात्कालिकता और एकपक्षीय राहत |  |
| sections.title.application_for_stay | Application for stay | स्थगन के लिए आवेदन |  |
| sections.title.affidavit_in_support | Affidavit in support | समर्थन में शपथपत्र |  |
| sections.title.closing_of_the_affidavit | Closing of the affidavit | शपथपत्र का समापन |  |
| sections.title.affidavit_in_support_of_the_stay_application | Affidavit in support of the stay application | स्थगन आवेदन के समर्थन में शपथपत्र |  |
| sections.title.affidavit_in_support_of_the_rejoinder | Affidavit in support of the rejoinder | पुनः उत्तर के समर्थन में शपथपत्र |  |
| sections.title.the_deponent_and_their_particulars | The deponent and their particulars | शपथकर्ता और उसका विवरण |  |
| sections.title.statement_of_the_deponent | Statement of the deponent | शपथकर्ता का कथन |  |
| sections.title.documents_relied_on | Documents relied on | जिन दस्तावेज़ों पर भरोसा है |  |
| sections.title.subject_of_the_notice | Subject of the notice | नोटिस का विषय |  |
| sections.title.body_of_the_notice | Body of the notice | नोटिस का मुख्य भाग |  |
| sections.title.reply_to_the_written_statement | Reply to the written statement | लिखित कथन का उत्तर |  |
| sections.title.reply_to_the_replication | Reply to the replication | प्रत्युत्तर का उत्तर |  |
| sections.title.preliminary_submissions | Preliminary submissions | प्रारंभिक प्रस्तुतियाँ |  |
| sections.title.para_wise_reply_to_the_writ_petition | Para-wise reply to the writ petition | रिट याचिका का पैरा-वार उत्तर |  |
| sections.title.appeal_particulars | Appeal particulars | अपील के विवरण |  |
| sections.check_contradictions | Check for contradictions | अंतर्विरोध जाँचें |  |
| sections.contradictions_one | 1 contradiction found | 1 अंतर्विरोध मिला |  |
| sections.contradictions_many | {count} contradictions found | {count} अंतर्विरोध मिले |  |
| sections.contradictions_not_covered | The check for contradictions reads only some sections of this draft. Read the other sections yourself. | अंतर्विरोधों की जाँच इस मसौदे के केवल कुछ खंड पढ़ती है। बाकी खंड स्वयं पढ़ें। |  |
| sections.contradictions_none_read | The check for contradictions reads none of the sections of this draft. Read the whole draft yourself. | अंतर्विरोधों की जाँच इस मसौदे का कोई खंड नहीं पढ़ती। पूरा मसौदा स्वयं पढ़ें। |  |
| sections.contradictions_open | See them in the questions in the Draft stage | मसौदा चरण के प्रश्नों में देखें |  |
| sections.no_sections | No sections in this document | इस दस्तावेज़ में कोई खंड नहीं है |  |
| sections.grounding_reason.unsupported_amount | It gave an amount that its facts do not carry. | उसने ऐसी राशि दी जो उसके तथ्यों में नहीं है। |  |
| sections.grounding_reason.unsupported_date | It gave a date that its facts do not carry. | उसने ऐसी तिथि दी जो उसके तथ्यों में नहीं है। |  |
| sections.doubtful_amount_one | This paragraph says {figure}. Your facts do not show this figure. Please check it. | इस अनुच्छेद में {figure} लिखा है। आपके तथ्यों में यह आंकड़ा नहीं है। कृपया इसे जाँच लें। |  |
| sections.doubtful_amount_many | This paragraph says {figures}. Your facts do not show these figures. Please check it. | इस अनुच्छेद में {figures} लिखे हैं। आपके तथ्यों में ये आंकड़े नहीं हैं। कृपया इन्हें जाँच लें। |  |
| sections.no_draft | No draft yet | अभी कोई मसौदा नहीं |  |
| sections.app_fills_in | The app fills this in from the Brief when the file is made. | ऐप इसे फ़ाइल बनाते समय सार से भर देता है। |  |
| sections.stale | Stale | पुराना |  |
| sections.generate | Generate | तैयार करें |  |
| sections.revision | Revision | संस्करण |  |
| sections.revision_number | Revision {rev} | संस्करण {rev} |  |
| sections.revision_instruction | Revision instruction | संस्करण के लिए निर्देश |  |
| sections.dictation_instruction | {section}: what to change | {section}: क्या बदलना है |  |
| sections.revise | Revise | संशोधित करें |  |
| sections.approve | Approve | स्वीकृत करें |  |
| sections.approved | Approved | स्वीकृत |  |
| sections.basis | Basis | आधार |  |
| sections.basis_not_set | Not set | तय नहीं |  |
| sections.basis.personal_knowledge | Personal knowledge | निजी जानकारी |  |
| sections.basis.records | Records | अभिलेख |  |
| sections.basis.legal_advice | Legal advice | कानूनी सलाह |  |
| sections.basis_choose | Choose a basis | आधार चुनें |  |
| sections.basis_set_all | Set every paragraph that has no basis to | जिन पैराग्राफ़ों का आधार तय नहीं है, उन सबका आधार रखें |  |
| sections.basis_hint | Sworn on these paragraphs: {sworn}. Choose a basis for each before you generate it. | इन पैराग्राफ़ों पर शपथ ली जाती है: {sworn}। उसे तैयार करने से पहले हर पैराग्राफ़ का आधार चुनें। |  |
| sections.list_and | and | और |  |
| sections.preview.heading | What will be sent | क्या भेजा जाएगा |  |
| sections.preview.masked_note | Party names are masked. Nothing is sent until you press Confirm and send. | पक्षकारों के नाम छिपे हुए हैं। जब तक आप पुष्टि करके भेजें न दबाएँ, कुछ नहीं भेजा जाता। |  |
| sections.preview.out_of_date | The matter changed after this preview was made. Make the preview again before sending. | यह पूर्वावलोकन बनने के बाद मामला बदल गया। भेजने से पहले पूर्वावलोकन फिर से बनाएँ। |  |
| sections.preview.body | Body to be sent | भेजा जाने वाला पाठ |  |
| sections.preview.language_hi | This request asks for the text in Hindi. | यह अनुरोध पाठ हिंदी में लिखने के लिए कहता है। |  |
| sections.preview.omitted_one | {count} marked passage is not included because {reason}. | {count} चिह्नित अंश शामिल नहीं है क्योंकि {reason}। |  |
| sections.preview.omitted_many | {count} marked passages are not included because {reason}. | {count} चिह्नित अंश शामिल नहीं हैं क्योंकि {reason}। |  |
| sections.preview.omitted_reason.changed | its text changed after it was marked | उसका पाठ चिह्नित करने के बाद बदल गया |  |
| sections.preview.omitted_reason.unreadable | the judgment could not be read in this session | इस सत्र में निर्णय पढ़ा नहीं जा सका |  |
| sections.preview.omitted_reason.unread | it has not been read in this session. Open the Authorities stage to read it | इसे इस सत्र में पढ़ा नहीं गया। इसे पढ़ने के लिए नज़ीरें चरण खोलें |  |
| sections.preview.omitted_reason.not_permitted | the terms of use do not allow its text to be sent to a model | उपयोग की शर्तें उसका पाठ मॉडल को भेजने की अनुमति नहीं देतीं |  |
| sections.preview.confirm | Confirm and send | पुष्टि करके भेजें |  |
| sections.preview.make_again | Make the preview again | पूर्वावलोकन फिर बनाएँ |  |
| sections.cancel | Cancel | रद्द करें |  |

## packages/core/src/i18n-areas/stagesix_brief.ts

Count: 23.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_brief.step.overview | Overview | एक नज़र में |  |
| stagesix_brief.step.order | The order and the facts | आदेश और तथ्य |  |
| stagesix_brief.step.parties | Parties | पक्षकार |  |
| stagesix_brief.step.questions | Questions about the case | मामले के प्रश्न |  |
| stagesix_brief.step.court | Court and counsel | न्यायालय और अधिवक्ता |  |
| stagesix_brief.step.annexures | Annexures | संलग्नक |  |
| stagesix_brief.step.facts | Facts and dates | तथ्य और तिथियाँ |  |
| stagesix_brief.step.diary | Hearing diary | सुनवाई डायरी |  |
| stagesix_brief.status.done | Done | पूरा |  |
| stagesix_brief.status.started | Started | शुरू किया |  |
| stagesix_brief.status.not_started | Not started | शुरू नहीं हुआ |  |
| stagesix_brief.status.facts_need_check | Facts need checking | तथ्यों की जाँच बाकी है |  |
| stagesix_brief.rail_label | Steps of the brief | सार के चरण |  |
| stagesix_brief.next | Next: {step} | आगे: {step} |  |
| stagesix_brief.back | Back | पीछे |  |
| stagesix_brief.confirm_this_fact | Confirm this fact | इस तथ्य की पुष्टि करें |  |
| stagesix_brief.go_to_drafting | Go to drafting | मसौदा लिखने जाएँ |  |
| stagesix_brief.overview.next_date | Next court date: {date} | अगली पेशी: {date} |  |
| stagesix_brief.overview.sections_drafted | {done} of {total} sections drafted | {total} में से {done} खंड तैयार |  |
| stagesix_brief.overview.continue | Continue: {target} | आगे बढ़ें: {target} |  |
| stagesix_brief.overview.empty_order | Give the order and the facts. | आदेश और तथ्य दीजिए। |  |
| stagesix_brief.overview.empty_work | Arzi drafts each section; you correct it. | Arzi हर खंड तैयार करता है; आप सुधारते हैं। |  |
| stagesix_brief.overview.empty_download | Download the Word file. | Word फ़ाइल डाउनलोड करें। |  |

## packages/core/src/i18n-areas/stagesix_check.ts

Count: 8.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_check.verdict.ready | Ready to download | डाउनलोड के लिए तैयार |  |
| stagesix_check.verdict.fix_one | 1 thing to fix before download | डाउनलोड से पहले 1 बात ठीक करनी है |  |
| stagesix_check.verdict.fix_many | {count} things to fix before download | डाउनलोड से पहले {count} बातें ठीक करनी हैं |  |
| stagesix_check.passed_fold_one | Show 1 passed check | 1 पूरी हुई जाँच दिखाएँ |  |
| stagesix_check.passed_fold_many | Show {count} passed checks | {count} पूरी हुई जाँचें दिखाएँ |  |
| stagesix_check.download_button | Download Word file | Word फ़ाइल डाउनलोड करें |  |
| stagesix_check.receipt.started | Download started. Look in Downloads. | डाउनलोड शुरू हो गया है। फ़ाइल Downloads में देखें। |  |
| stagesix_check.receipt.not_filed | This document has not been filed in court. | यह दस्तावेज़ न्यायालय में दाख़िल नहीं हुआ है। |  |

## packages/core/src/i18n-areas/stagesix_entry.ts

Count: 9.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_entry.heading | The order and the facts | आदेश और तथ्य |  |
| stagesix_entry.source_group | How to give the order | आदेश कैसे दें |  |
| stagesix_entry.choice_type | Type or paste | लिखें या चिपकाएँ |  |
| stagesix_entry.choice_file | Choose a file | फ़ाइल चुनें |  |
| stagesix_entry.needed | Needed for the file | फ़ाइल के लिए ज़रूरी |  |
| stagesix_entry.later | Will appear blank in Word | Word में खाली छपेगा |  |
| stagesix_entry.change | Change | बदलें |  |
| stagesix_entry.hindi_switch_label | Type Hindi with English letters | अंग्रेज़ी अक्षरों से हिन्दी लिखें |  |
| stagesix_entry.hindi_switch_example | Example: {typed} → {result} | उदाहरण: {typed} → {result} |  |

## packages/core/src/i18n-areas/stagesix_header.ts

Count: 4.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_header.stage.brief | Brief | सार |  |
| stagesix_header.stage.draft | Draft | मसौदा |  |
| stagesix_header.stage.authorities | Authorities | नज़ीरें |  |
| stagesix_header.stage.check | Check and download | जाँच और डाउनलोड |  |

## packages/core/src/i18n-areas/stagesix_home.ts

Count: 14.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_home.continue | Continue: {title} | जारी रखें: {title} |  |
| stagesix_home.start_first | Start your first draft | अपना पहला मसौदा बनाएँ |  |
| stagesix_home.type.petition | Writ petition | रिट याचिका |  |
| stagesix_home.type.stay | Stay application only | केवल स्थगन प्रार्थना-पत्र |  |
| stagesix_home.type.other | Other document types | अन्य दस्तावेज़ |  |
| stagesix_home.form.create | Create and open draft | मसौदा बनाकर खोलें |  |
| stagesix_home.court.label | Court | न्यायालय |  |
| stagesix_home.court.lucknow | Lucknow Bench (provisional) | लखनऊ बेंच (अनंतिम) |  |
| stagesix_home.court.delhi_hc | Delhi High Court | दिल्ली उच्च न्यायालय |  |
| stagesix_home.edited.today | Edited today | आज संपादित |  |
| stagesix_home.edited.yesterday | Edited yesterday | कल संपादित |  |
| stagesix_home.edited.days_ago | Edited {days} days ago | {days} दिन पहले संपादित |  |
| stagesix_home.due.work_due_by | Work due by {date} | काम पूरा करने की तारीख {date} |  |
| stagesix_home.due.next_court_date | Next court date: {date} | अगली पेशी: {date} |  |

## packages/core/src/i18n-areas/stagesix_paper.ts

Count: 12.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_paper.reading_label | Reading view, not the final Word layout | पढ़ने का रूप, अंतिम Word प्रारूप नहीं |  |
| stagesix_paper.view_reading | Reading view | पढ़ने का रूप |  |
| stagesix_paper.view_edit | Edit sections | खंड संपादित करें |  |
| stagesix_paper.outline | Outline | रूपरेखा |  |
| stagesix_paper.check_facts | Check the facts | तथ्यों की जाँच करें |  |
| stagesix_paper.draft_section | Draft this section | यह खंड तैयार करें |  |
| stagesix_paper.not_drafted_yet | Not drafted yet | अभी तैयार नहीं |  |
| stagesix_paper.status_drafted | Drafted | तैयार |  |
| stagesix_paper.status_not_drafted | Not drafted | तैयार नहीं |  |
| stagesix_paper.edit_paragraph | Edit paragraph | अनुच्छेद संपादित करें |  |
| stagesix_paper.edit_paragraph_named | Edit paragraph {label} | अनुच्छेद {label} संपादित करें |  |
| stagesix_paper.code_section_note | The app fills this in when the file is made. | ऐप इसे फ़ाइल बनाते समय भर देता है। |  |

## packages/core/src/i18n-areas/stagesix_parties.ts

Count: 9.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_parties.name_in_court | Name as it should appear in court | न्यायालय में छपने वाला नाम |  |
| stagesix_parties.choose_role | Choose the role | भूमिका चुनें |  |
| stagesix_parties.other_spellings | Other spellings of this name | इस नाम की दूसरी वर्तनियाँ |  |
| stagesix_parties.add_spelling | Add another spelling | एक और वर्तनी जोड़ें |  |
| stagesix_parties.remove_spelling | Remove spelling | यह वर्तनी हटाएँ |  |
| stagesix_parties.address_details | Address and other details | पता और अन्य विवरण |  |
| stagesix_parties.edit | Edit | संपादित करें |  |
| stagesix_parties.close | Close | बंद करें |  |
| stagesix_parties.new_party | New party | नया पक्षकार |  |

## packages/core/src/i18n-areas/stagesix_questions.ts

Count: 12.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_questions.questions_head | Questions ({count}) | प्रश्न ({count}) |  |
| stagesix_questions.question.territorial_jurisdiction | Where did the events in this case take place? | इस मामले की घटनाएँ कहाँ हुईं? |  |
| stagesix_questions.question.maintainability_alternative_remedy | Is any other remedy open to the petitioner, and why is this petition proper? | क्या याची के पास कोई दूसरा उपचार खुला है, और यह याचिका क्यों उचित है? |  |
| stagesix_questions.question.delay | Why is the petition being filed now and not earlier? | यह याचिका अभी क्यों दायर की जा रही है, पहले क्यों नहीं? |  |
| stagesix_questions.question.earlier_proceedings | Has the order been challenged in any earlier proceeding? | क्या इस आदेश को किसी पूर्व कार्यवाही में चुनौती दी गई है? |  |
| stagesix_questions.question.necessary_parties | Is any person who should be a party left out of this case? | क्या इस मामले में कोई ऐसा व्यक्ति छूट गया है जो पक्षकार होना चाहिए? |  |
| stagesix_questions.question.urgency | Is there any urgency that needs the court's early attention? | क्या कोई ऐसी तात्कालिकता है जिस पर न्यायालय का शीघ्र ध्यान चाहिए? |  |
| stagesix_questions.question.deponent_authority | How does the deponent know the facts stated in the affidavit? | शपथकर्ता को शपथ-पत्र में दिए तथ्यों का ज्ञान कैसे है? |  |
| stagesix_questions.answer_later | Answer later | बाद में उत्तर दें |  |
| stagesix_questions.previous_topic | Previous topic | पिछला विषय |  |
| stagesix_questions.next_topic | Next topic | अगला विषय |  |
| stagesix_questions.topics_label | Topics | विषय |  |

## packages/core/src/i18n-areas/stagesix_sheet.ts

Count: 17.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_sheet.section | Section to prepare | तैयार किया जाने वाला खंड |  |
| stagesix_sheet.facts | Facts being sent | भेजे जाने वाले तथ्य |  |
| stagesix_sheet.instructions | Your instructions | आपके निर्देश |  |
| stagesix_sheet.passages | Quoted passages | उद्धृत अंश |  |
| stagesix_sheet.exact_body | View exact technical text | पूरा तकनीकी पाठ देखें |  |
| stagesix_sheet.parties | Parties as described | पक्षकारों का विवरण |  |
| stagesix_sheet.interview | Your interview answers | साक्षात्कार में आपके उत्तर |  |
| stagesix_sheet.answers | Answers to questions | प्रश्नों के उत्तर |  |
| stagesix_sheet.order | Order under challenge | चुनौती दिया गया आदेश |  |
| stagesix_sheet.relief | Relief sought | माँगी गई राहत |  |
| stagesix_sheet.interim | Interim relief | अंतरिम राहत |  |
| stagesix_sheet.annexures | Annexures | अनुलग्नक |  |
| stagesix_sheet.current | Current text of this section | इस खंड का वर्तमान पाठ |  |
| stagesix_sheet.context | Other section, for context | संदर्भ के लिए अन्य खंड |  |
| stagesix_sheet.also | Also sent | यह भी भेजा जाएगा |  |
| stagesix_sheet.type_not_sent | shown here only, not sent | केवल यहाँ दिखाया गया, भेजा नहीं जाता |  |
| stagesix_sheet.possible_names | Possible names, please check | संभावित नाम, कृपया जाँचें |  |

## packages/core/src/i18n-areas/stagesix_unsaved.ts

Count: 12.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_unsaved.unfinished | You have an unfinished edit. | आपका बदलाव अभी सहेजा नहीं गया है। |  |
| stagesix_unsaved.save | Save changes | बदलाव सहेजें |  |
| stagesix_unsaved.keep | Keep editing | लिखना जारी रखें |  |
| stagesix_unsaved.discard | Discard changes | बदलाव छोड़ें |  |
| stagesix_unsaved.about_label | Unsaved: {label} | सहेजा नहीं गया: {label} |  |
| stagesix_unsaved.kind.paragraph | Unsaved: a paragraph | सहेजा नहीं गया: एक अनुच्छेद |  |
| stagesix_unsaved.kind.question | Unsaved: an answer to a question | सहेजा नहीं गया: एक प्रश्न का उत्तर |  |
| stagesix_unsaved.kind.instruction | Unsaved: a revision instruction | सहेजा नहीं गया: एक संशोधन निर्देश |  |
| stagesix_unsaved.kind.edit | Unsaved: an edit | सहेजा नहीं गया: एक बदलाव |  |
| stagesix_unsaved.count | {count} unfinished edits. This choice is about the first; the others follow. | {count} बदलाव अभी सहेजे नहीं गए हैं। यह विकल्प पहले के बारे में है; बाकी इसके बाद पूछे जाएँगे। |  |
| stagesix_unsaved.save_all | Save all {count} edits | सभी {count} बदलाव सहेजें |  |
| stagesix_unsaved.discard_all | Discard all {count} edits | सभी {count} बदलाव छोड़ें |  |

## packages/core/src/i18n-areas/stagesix_wiring.ts

Count: 1.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| stagesix_wiring.parties_versus | versus | बनाम |  |

## packages/core/src/i18n-areas/workspace.ts

Count: 127.

| Key | English | Hindi | Corrected Hindi |
| --- | --- | --- | --- |
| workspace.label | Workspace | कार्यस्थान |  |
| workspace.tab.entry | Brief | सार |  |
| workspace.tab.preview | Review masked text | छिपाया गया पाठ देखें |  |
| workspace.tab.sections | Draft | मसौदा |  |
| workspace.tab.questions | Draft | मसौदा |  |
| workspace.tab.authorities | Authorities | नज़ीरें |  |
| workspace.tab.export | Check and download | जाँच और डाउनलोड |  |
| workspace.close | Back to drafts | मसौदों पर वापस |  |
| workspace.saving | Saving… | सहेजा जा रहा है… |  |
| workspace.opening | Opening draft… | मसौदा खुल रहा है… |  |
| workspace.load_failed | This draft could not be read. Try again. | यह मसौदा पढ़ा नहीं जा सका। फिर से कोशिश करें। |  |
| workspace.close_unsaved | Your last change was not saved. The draft is still open. | आपका पिछला बदलाव सहेजा नहीं गया। मसौदा अभी भी खुला है। |  |
| workspace.try_again | Try again | फिर से कोशिश करें |  |
| workspace.close_without_saving | Close without saving the last change | पिछला बदलाव सहेजे बिना बंद करें |  |
| workspace.last_request_label | Result of the last request | पिछले अनुरोध का परिणाम |  |
| workspace.unreadable | This draft was saved in a form this version cannot read. It is left exactly as it is and cannot be edited here. Update the app, or open another draft. | यह मसौदा ऐसे रूप में सहेजा गया है जिसे ऐप का यह संस्करण पढ़ नहीं सकता। इसे जैसा है वैसा ही रखा गया है और यहाँ संपादित नहीं किया जा सकता। ऐप को अद्यतन करें, या कोई दूसरा मसौदा खोलें। |  |
| workspace.conflict_copy_kept | The words you typed here that were not saved yet are kept in a draft of their own. Its title ends in "(conflict copy)". | यहाँ आपने जो शब्द लिखे थे और जो अभी सहेजे नहीं गए थे, वे एक अलग मसौदे में रखे गए हैं। उसके शीर्षक के अंत में "(conflict copy)" है। |  |
| workspace.moved_to_copy | This draft was deleted elsewhere. Your text was kept as a new draft, and you are working in that one. | यह मसौदा कहीं और से हटा दिया गया। आपका पाठ एक नए मसौदे में रखा गया है, और आप उसी में काम कर रहे हैं। |  |
| workspace.changed_elsewhere | This draft changed elsewhere. Your version was kept as a conflict copy, and you are now on the newer one. | यह मसौदा कहीं और से बदल गया। आपका संस्करण टकराव की प्रतिलिपि के रूप में रखा गया है, और आप अब नए संस्करण पर हैं। |  |
| workspace.document.petition | Petition | याचिका |  |
| workspace.document.stay | Stay application | स्थगन आवेदन |  |
| workspace.questions_heading | Questions | प्रश्न |  |
| workspace.check_citations | Check citations | हवाले जाँचें |  |
| workspace.export.heading | Export | निर्यात |  |
| workspace.export.paper_size | Paper size | पेपर का आकार |  |
| workspace.export.checks_heading | Before the file is written | फ़ाइल लिखने से पहले |  |
| workspace.export.checks_label | Export checks | निर्यात की जाँचें |  |
| workspace.export.status.pass | Pass | ठीक |  |
| workspace.export.status.warn | Warning | चेतावनी |  |
| workspace.export.status.block | Blocked | रुका हुआ |  |
| workspace.export.blocked_note | The file cannot be written until the blocked items above are cleared. Nothing is saved while a check blocks. | जब तक ऊपर बताई रुकी हुई चीज़ें पूरी नहीं होतीं, तब तक फ़ाइल नहीं लिखी जा सकती। जब तक कोई जाँच रुकी है, कुछ भी सहेजा नहीं जाता। |  |
| workspace.export.file_name | File name: | फ़ाइल का नाम: |  |
| workspace.export.backup_first | Back up first | पहले बैकअप लें |  |
| workspace.export.download | Download | डाउनलोड करें |  |
| workspace.export.last_export | Last export: {when} | पिछला निर्यात: {when} |  |
| workspace.export.warnings_heading | The file was written. It still needs this before you file it: | फ़ाइल लिख दी गई। दायर करने से पहले यह अभी बाकी है: |  |
| workspace.export.warnings_label | Export warnings | निर्यात की चेतावनियाँ |  |
| workspace.export.warned_once | {text} This came up {count} time. | {text} यह {count} बार आया। |  |
| workspace.export.warned_many | {text} This came up {count} times. | {text} यह {count} बार आया। |  |
| workspace.export.backup_note | Back up from the Backup view before you clear this browser. Nothing leaves this device. | इस ब्राउज़र को साफ़ करने से पहले बैकअप दृश्य से बैकअप ले लें। कुछ भी इस डिवाइस से बाहर नहीं जाता। |  |
| workspace.msg.section_failed | That section could not be drafted. Try again. | वह खंड तैयार नहीं किया जा सका। फिर से कोशिश करें। |  |
| workspace.msg.basis_missing | A sworn paragraph has no basis yet. Choose a basis for each paragraph of this section and, for the verification, of the facts and the affidavit. Then try again. | शपथ वाले किसी अनुच्छेद का आधार अभी नहीं चुना गया है। इस खंड के हर अनुच्छेद का और सत्यापन के लिए तथ्यों तथा शपथपत्र के हर अनुच्छेद का आधार चुनें। फिर दोबारा कोशिश करें। |  |
| workspace.msg.facts_not_read | The facts could not be read out of the order and facts you entered. Try again. | जो आदेश और तथ्य आपने लिखे थे, उनसे तथ्य पढ़े नहीं जा सके। फिर से कोशिश करें। |  |
| workspace.msg.no_register | No party name is in the register yet, so no request can be sent. | पक्ष रजिस्टर में अभी कोई नाम नहीं है, इसलिए कोई अनुरोध नहीं भेजा जा सकता। |  |
| workspace.msg.register_moved | Nothing was sent. Names or hidden words were changed on another device, or this draft could not be read. Check the preview and send again. | कुछ भी नहीं भेजा गया। किसी दूसरे उपकरण पर नाम या छिपाए गए शब्द बदले गए हैं, या यह ड्राफ़्ट पढ़ा नहीं जा सका। पूर्वावलोकन देखें और फिर भेजें। |  |
| workspace.msg.preview_out_of_date | The matter or a marked passage changed after this preview was made. Make the preview again before sending. | यह पूर्वावलोकन बनने के बाद मामला या कोई चिह्नित अंश बदल गया। भेजने से पहले पूर्वावलोकन फिर से बनाएँ। |  |
| workspace.msg.wait_for_extraction | The facts are being read out of the order. Wait for that to finish, then send this section. | आदेश से तथ्य पढ़े जा रहे हैं। उसके पूरा होने की प्रतीक्षा करें, फिर यह खंड भेजें। |  |
| workspace.msg.wait_for_section | A section is being drafted. Wait for that to finish before the facts are read. | एक खंड तैयार किया जा रहा है। तथ्य पढ़ने से पहले उसके पूरा होने की प्रतीक्षा करें। |  |
| workspace.msg.section_drafted | The section was drafted. Read it before you approve it. | खंड तैयार हो गया। स्वीकृति देने से पहले उसे पढ़ लें। |  |
| workspace.msg.section_drafted_stale | The section was drafted, but what it was drafted from changed meanwhile. Check it, or draft it again. | खंड तैयार हुआ, पर इस बीच वह सामग्री बदल गई जिससे वह बना था। उसे जाँच लें, या फिर से तैयार करें। |  |
| workspace.msg.section_nothing_new | Nothing new came back, so the section is as it was. | कुछ नया नहीं आया, इसलिए खंड जैसा था वैसा ही है। |  |
| workspace.msg.confirm_fact_first | Confirm at least one fact in the Brief step Facts and dates first. | पहले सार के तथ्य और तिथियाँ चरण में कम से कम एक तथ्य की पुष्टि करें। |  |
| workspace.msg.open_entry_tab | Open Facts and dates | तथ्य और तिथियाँ खोलें |  |
| workspace.msg.open_questions_tab | Open the questions | प्रश्न खोलें |  |
| workspace.msg.left_out.no_fact | A paragraph was left out because it gave no fact to stand on. See the questions in the Draft stage. | एक अनुच्छेद छोड़ दिया गया क्योंकि उसने कोई ऐसा तथ्य नहीं दिया जिस पर वह टिक सके। मसौदा चरण के प्रश्न देखें। |  |
| workspace.msg.left_out.unknown_fact | A paragraph was left out because it relied on a fact that is not confirmed in this matter. See the questions in the Draft stage. | एक अनुच्छेद छोड़ दिया गया क्योंकि वह किसी ऐसे तथ्य पर आधारित था जिसकी इस मामले में पुष्टि नहीं है। मसौदा चरण के प्रश्न देखें। |  |
| workspace.msg.left_out.unsupported_date | A paragraph was left out because it gave a date that your facts do not hold. See the questions in the Draft stage. | एक अनुच्छेद छोड़ दिया गया क्योंकि उसमें ऐसी तिथि दी गई थी जो आपके तथ्यों में नहीं है। मसौदा चरण के प्रश्न देखें। |  |
| workspace.msg.left_out.unsupported_amount | A paragraph was left out because it gave an amount that your facts do not hold. See the questions in the Draft stage. | एक अनुच्छेद छोड़ दिया गया क्योंकि उसमें ऐसी राशि दी गई थी जो आपके तथ्यों में नहीं है। मसौदा चरण के प्रश्न देखें। |  |
| workspace.msg.left_out.unknown_token | A paragraph was left out because it used a placeholder that this matter does not define. See the questions in the Draft stage. | एक अनुच्छेद छोड़ दिया गया क्योंकि उसमें ऐसा प्लेसहोल्डर था जिसे यह मामला परिभाषित नहीं करता। मसौदा चरण के प्रश्न देखें। |  |
| workspace.msg.left_out.citation_not_listed | A paragraph was left out because its citation is not on the authorities list. See the questions in the Draft stage. | एक अनुच्छेद छोड़ दिया गया क्योंकि उसका हवाला प्राधिकार सूची में नहीं है। मसौदा चरण के प्रश्न देखें। |  |
| workspace.msg.left_out.citation_marker | A paragraph was left out because its citation could not be checked. See the questions in the Draft stage. | एक अनुच्छेद छोड़ दिया गया क्योंकि उसके हवाले की जाँच नहीं हो सकी। मसौदा चरण के प्रश्न देखें। |  |
| workspace.msg.section_drafted_citation_one | The section was drafted. 1 citation was taken out and the question waits in the Draft stage. Read it before you approve it. | खंड तैयार हो गया। 1 हवाला हटाया गया और वह प्रश्न मसौदा चरण में है। स्वीकृति देने से पहले उसे पढ़ लें। |  |
| workspace.msg.section_drafted_citation_many | The section was drafted. {count} citations were taken out and the questions wait in the Draft stage. Read it before you approve it. | खंड तैयार हो गया। {count} हवाले हटाए गए और वे प्रश्न मसौदा चरण में हैं। स्वीकृति देने से पहले उसे पढ़ लें। |  |
| workspace.msg.section_drafted_stale_citation_one | The section was drafted, but what it was drafted from changed meanwhile. 1 citation was taken out and the question waits in the Draft stage. Check it, or draft it again. | खंड तैयार हुआ, पर इस बीच वह सामग्री बदल गई जिससे वह बना था। 1 हवाला हटाया गया और वह प्रश्न मसौदा चरण में है। उसे जाँच लें, या फिर से तैयार करें। |  |
| workspace.msg.section_drafted_stale_citation_many | The section was drafted, but what it was drafted from changed meanwhile. {count} citations were taken out and the questions wait in the Draft stage. Check it, or draft it again. | खंड तैयार हुआ, पर इस बीच वह सामग्री बदल गई जिससे वह बना था। {count} हवाले हटाए गए और वे प्रश्न मसौदा चरण में हैं। उसे जाँच लें, या फिर से तैयार करें। |  |
| workspace.export.citation_question_one | A citation was taken out and its question is still open in the Draft stage. Add the judgment to the authorities list or take the reference out. | एक हवाला हटाया गया और उसका प्रश्न अब भी मसौदा चरण में खुला है। निर्णय को प्राधिकार सूची में जोड़ें या उसका उल्लेख हटाएँ। |  |
| workspace.export.citation_question_many | {count} citations were taken out and their questions are still open in the Draft stage. Add each judgment to the authorities list or take the reference out. | {count} हवाले हटाए गए और उनके प्रश्न अब भी मसौदा चरण में खुले हैं। हर निर्णय को प्राधिकार सूची में जोड़ें या उसका उल्लेख हटाएँ। |  |
| workspace.msg.fact_one | 1 fact | 1 तथ्य |  |
| workspace.msg.facts_many | {count} facts | {count} तथ्य |  |
| workspace.msg.date_one | 1 date | 1 तिथि |  |
| workspace.msg.dates_many | {count} dates | {count} तिथि |  |
| workspace.msg.added_both | {facts} and {dates} were added | {facts} और {dates} जोड़े गए |  |
| workspace.msg.added_one | {what} was added | {what} जोड़ा गया |  |
| workspace.msg.added_many | {what} were added | {what} जोड़े गए |  |
| workspace.msg.added_one_dates | {what} was added | {what} जोड़ी गई |  |
| workspace.msg.added_many_dates | {what} were added | {what} जोड़ी गईं |  |
| workspace.msg.check_one | {what}. Open Facts and dates to check it. | {what}। जाँचने के लिए तथ्य और तिथियाँ खोलें। |  |
| workspace.msg.check_many | {what}. Open Facts and dates to check them. | {what}। जाँचने के लिए तथ्य और तिथियाँ खोलें। |  |
| workspace.msg.try_again | Try again. | फिर से कोशिश करें। |  |
| workspace.msg.try_generate | Try Generate again. | फिर से बनाएँ दबाएँ। |  |
| workspace.msg.question_added_one | 1 question was added to the questions in the Draft stage. | मसौदा चरण के प्रश्नों में 1 प्रश्न जोड़ा गया। |  |
| workspace.msg.question_added_many | {count} questions were added to the questions in the Draft stage. | मसौदा चरण के प्रश्नों में {count} प्रश्न जोड़े गए। |  |
| workspace.msg.answer_to_copy | The answer was added to your conflict copy, because this draft now shows the other version. | उत्तर आपकी टकराव प्रतिलिपि में जोड़ा गया, क्योंकि यह मसौदा अब दूसरा संस्करण दिखा रहा है। |  |
| workspace.msg.answer_gone | The draft changed to another version while this was written, so the answer was not added. | यह लिखे जाते समय मसौदा दूसरे संस्करण में बदल गया, इसलिए उत्तर नहीं जोड़ा गया। |  |
| workspace.msg.answer_not_written | The answer could not be added to this draft, which is as it was. Try again. | यह उत्तर इस मसौदे में नहीं जोड़ा जा सका, जो जैसा था वैसा ही है। फिर से कोशिश करें। |  |
| workspace.msg.extract_nothing_new | No new facts or dates were added. Open Facts and dates to check the text. | कोई नया तथ्य या तिथि नहीं जोड़ी गई। पाठ जाँचने के लिए तथ्य और तिथियाँ खोलें। |  |
| workspace.msg.link_failed | That link is not an Indian Kanoon judgment | यह लिंक भारतीय कानून का निर्णय नहीं है |  |
| workspace.msg.doc_failed | Lookup failed | खोज विफल रही |  |
| workspace.msg.lookup_failed | Lookup failed | खोज विफल रही |  |
| workspace.msg.not_found | That judgment was not found | वह निर्णय नहीं मिला |  |
| workspace.msg.checks_failed | The citation check could not be run. Try again. | हवालों की जाँच नहीं चलाई जा सकी। फिर से कोशिश करें। |  |
| workspace.msg.already_running | A check is already running. Wait for it to finish before starting another. | एक जाँच पहले से चल रही है। दूसरी शुरू करने से पहले उसके पूरा होने की प्रतीक्षा करें। |  |
| workspace.msg.preview_failed | The app could not prepare this claim to send. | ऐप इस दावे को भेजने के लिए तैयार नहीं कर सका। |  |
| workspace.msg.preview_not_permitted | The service permissions do not allow sending this passage to the model, so nothing would be sent. | सेवा की अनुमतियाँ इस अंश को मॉडल तक भेजने की इजाज़त नहीं देतीं, इसलिए कुछ भी नहीं भेजा जाएगा। |  |
| workspace.msg.checking | Checking the stored passages. This citation is decided once they are read. | सहेजे गए अंश जाँचे जा रहे हैं। उनके पढ़े जाने पर ही इस हवाले का निर्णय होता है। |  |
| workspace.msg.passage_gone | The passage this marker points at is no longer in the list of marked passages. Mark it again in the judgment to check this citation. | जिस अंश की ओर यह चिह्न संकेत करता है वह अब चिह्नित अंशों की सूची में नहीं है। इस हवाले को जाँचने के लिए निर्णय में उसे फिर से चिह्नित करें। |  |
| workspace.msg.search_failed | The search could not be made. Try again. | खोज नहीं की जा सकी। फिर से कोशिश करें। |  |
| workspace.msg.autosave_failed | Your change was not saved. Your draft is as it was before. Try again. | आपका बदलाव सहेजा नहीं गया। आपका मसौदा पहले जैसा ही है। फिर से कोशिश करें। |  |
| workspace.msg.autosave_copy_failed | Your change was not saved: the conflict copy could not be written. This draft is as it was before. Try again. | आपका बदलाव सहेजा नहीं गया: टकराव की प्रतिलिपि नहीं लिखी जा सकी। यह मसौदा पहले जैसा ही है। फिर से कोशिश करें। |  |
| workspace.msg.autosave_unreadable | This draft was saved by a newer version of the app, so it cannot be opened here. It has not been changed. | यह मसौदा ऐप के नए संस्करण ने सहेजा है, इसलिए यहाँ नहीं खोला जा सकता। इसे बदला नहीं गया है। |  |
| workspace.msg.autosave_elsewhere | This draft was changed on another device. Your words stay as you typed them, and nothing you typed is lost. | यह मसौदा किसी दूसरे उपकरण पर बदला गया। आपके शब्द जैसे लिखे थे वैसे ही रहेंगे, और आपका लिखा कुछ भी नहीं खोएगा। |  |
| workspace.msg.draft_gone | This draft is no longer on this device, so it may have been deleted elsewhere. Your text was kept as a new draft, and you are now editing that copy. | यह मसौदा अब इस डिवाइस पर नहीं है, इसलिए हो सकता है इसे कहीं और से हटाया गया हो। आपका पाठ एक नए मसौदे में रखा गया है, और अब आप उसी प्रतिलिपि को संपादित कर रहे हैं। |  |
| workspace.export.build_failed | The file could not be put together. Check the draft and the template, then try again. | फ़ाइल तैयार नहीं की जा सकी। मसौदा और प्रारूप जाँचें, फिर कोशिश करें। |  |
| workspace.export.index_blank | The index leaves the page column blank, so nothing has to be updated in Word. | अनुक्रमणिका में पृष्ठ वाला कॉलम खाली रहता है, इसलिए Word में कुछ भी अद्यतन नहीं करना पड़ता। |  |
| workspace.contradiction.date_not_in_chronology | This paragraph uses the date {date}, which the chronology does not list. | यह अनुच्छेद {date} तिथि का प्रयोग करता है, जो तिथिक्रम में दर्ज नहीं है। |  |
| workspace.contradiction.party_role_mismatch | This paragraph describes a party as the {claimed} but the register lists that party as the {registered}. | यह अनुच्छेद एक पक्ष को {claimed} बताता है, पर रजिस्टर उस पक्ष को {registered} बताता है। |  |
| workspace.contradiction.annexure_unknown | This paragraph calls the document {label}, which is not an annexure label under this template. | यह अनुच्छेद उस दस्तावेज़ को {label} कहता है, जो इस प्रारूप में अनुलग्नक का चिह्न नहीं है। |  |
| workspace.contradiction.para_ref_unknown | This paragraph refers to paragraph {ref}, which does not exist in the matter. | यह अनुच्छेद अनुच्छेद {ref} का उल्लेख करता है, जो मामले में मौजूद नहीं है। |  |
| workspace.role.petitioner | petitioner | याचिकाकर्ता |  |
| workspace.role.respondent | respondent | प्रत्यर्थी |  |
| workspace.role.proforma_respondent | proforma respondent | प्रोफ़ॉर्मा प्रत्यर्थी |  |
| workspace.role.deponent | deponent | शपथकर्ता |  |
| workspace.role.other_person | other person | अन्य व्यक्ति |  |
| workspace.annexure.not_attached | {label} is on the list, but no copy is attached. Attach a copy before the draft is downloaded. | {label} सूची में है, पर उसकी कोई प्रति संलग्न नहीं है। मसौदा डाउनलोड करने से पहले प्रति संलग्न करें। |  |
| workspace.annexure.scanned_not_read | {label} is attached as a scanned file, so its text could not be read. Check the page it belongs to by hand. | {label} स्कैन की गई फ़ाइल के रूप में संलग्न है, इसलिए उसका पाठ पढ़ा नहीं जा सका। जिस पृष्ठ का यह है उसे हाथ से जाँच लें। |  |
| workspace.annexure.referenced_not_listed | The text refers to {label}, which is not on the annexure list. Add it to the list with its copy, or take the reference out of the text. | पाठ में {label} का उल्लेख है, जो अनुलग्नक सूची में नहीं है। उसे उसकी प्रति के साथ सूची में जोड़ें, या पाठ से उसका उल्लेख हटा दें। |  |
| workspace.annexure.listed_not_referenced | {label} is on the annexure list, but no section refers to it. Refer to it in the text, or take it off the list. | {label} अनुलग्नक सूची में है, पर किसी खंड में उसका उल्लेख नहीं है। पाठ में उसका उल्लेख करें, या उसे सूची से हटा दें। |  |
| workspace.citation_unknown | citation not on the list | यह हवाला सूची में नहीं है |  |
| workspace.nav.main | Main | मुख्य |  |
| workspace.app.usage_unavailable | The relay cannot check your usage right now. Your drafts are safe on this device. | रिले अभी आपका उपयोग नहीं जाँच सकता। आपके मसौदे इस डिवाइस पर सुरक्षित हैं। |  |
| workspace.app.part_of_backup_lost | The backup was restored only in part: not every draft could be saved. The rest are on this device. | बैकअप केवल आंशिक रूप से वापस आया: हर मसौदा सहेजा नहीं जा सका। बाकी इस डिवाइस पर हैं। |  |
| workspace.app.checking_account | Checking your account… | आपका खाता जाँचा जा रहा है… |  |
| workspace.app.account_unchecked | Your account could not be checked with the office. Check the connection, then retry. | कार्यालय से आपका खाता जाँचा नहीं जा सका। कनेक्शन जाँचें, फिर दोबारा कोशिश करें। |  |
| workspace.app.deleted_elsewhere | This draft was deleted in another tab. Your change was not saved. | यह मसौदा किसी दूसरे टैब में हटा दिया गया। आपका बदलाव सहेजा नहीं गया। |  |
| workspace.app.first_draft_note | Every output is a first draft. Read it through and check it before you rely on it. | हर नतीजा एक पहला मसौदा है। उस पर भरोसा करने से पहले उसे पूरा पढ़ें और जाँच लें। |  |
| workspace.app.sign_in_heading | Sign in to Arzi | Arzi में साइन इन करें |  |
| workspace.app.google_sign_in_failed | Google sign-in could not start. Check the connection and reload the page. | Google से साइन इन शुरू नहीं हो सका। कनेक्शन जाँचें और पेज फिर से लोड करें। |  |
