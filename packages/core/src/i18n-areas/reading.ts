// Reading a document: the panel. Every key starts with "reading.". Owner: piece S1-9-PANEL. Merged into the catalogue
// by the wiring piece. The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'
import { DOCUMENT_USED_UP_WORDS } from '../reading/docUsedUp'

export const readingWords: UiCatalogue = {
  // The panel, closed behind one button.
  'reading.open': { en: 'Summarise a document', hi: 'दस्तावेज़ का सारांश बनाएँ' }, // translator: check
  'reading.heading': { en: 'Summarise a document', hi: 'दस्तावेज़ का सारांश बनाएँ' }, // translator: check
  'reading.close': { en: 'Close this panel', hi: 'यह पैनल बंद करें' },
  'reading.intro': {
    en: 'The file is read in this browser. Only the masked pages you approve are sent for reading.',
    hi: 'फ़ाइल इसी ब्राउज़र में पढ़ी जाती है। केवल वे छिपाए गए पृष्ठ भेजे जाते हैं जिन्हें आप स्वीकृति दें।',
  },

  // Choosing the file.
  'reading.file': { en: 'Document to read', hi: 'पढ़ने के लिए दस्तावेज़' },
  'reading.file_hint': {
    en: 'A PDF, a Word file or a text file, up to {pages} pages and {size} MB.',
    hi: 'पीडीएफ़, वर्ड फ़ाइल या टेक्स्ट फ़ाइल, अधिकतम {pages} पृष्ठ और {size} एमबी।',
  },
  'reading.reading': { en: 'Reading the file', hi: 'फ़ाइल पढ़ी जा रही है' },

  // Places not read. One place reads "Page 2 was not read", many read "Pages 2 and 9 were not read"; the same pair of
  // keys carries a paragraph of a Word or text file.
  'reading.unread': { en: '{places} was not read', hi: '{places} नहीं पढ़ा गया' },
  'reading.unread_many': { en: '{places} were not read', hi: '{places} नहीं पढ़े गए' },
  // A page of the second paper whose damaged Hindi part was left out, the readable text kept.
  'reading.ref_left_out': {
    en: 'On {places} of the second paper, a damaged Hindi part was left out; the readable text of the page was kept.',
    hi: 'दूसरे काग़ज़ के {places} पर खराब हिंदी वाला भाग छोड़ दिया गया; पृष्ठ का पढ़ने योग्य पाठ रखा गया है।', // to confirm
  },
  'reading.place.page_one': { en: 'Page {n}', hi: 'पृष्ठ {n}' },
  'reading.place.page_many': { en: 'Pages {list}', hi: 'पृष्ठ {list}' },
  'reading.place.para_one': { en: 'Para {n}', hi: 'अनुच्छेद {n}' },
  'reading.place.para_many': { en: 'Paras {list}', hi: 'अनुच्छेद {list}' },
  'reading.list.pair': { en: '{first} and {second}', hi: '{first} और {second}' },

  // What to do with the document. Two choices, summary first.
  'reading.task.label': { en: 'What to do with it', hi: 'इसका क्या किया जाए' },
  'reading.task.summary': { en: 'Summary', hi: 'सारांश' },
  'reading.task.review': { en: "Review of the other side's draft", hi: 'दूसरे पक्ष के मसौदे की समीक्षा' },
  'reading.task.summary_hint': {
    en: 'What the document says, point by point, with the place each point comes from.',
    hi: 'दस्तावेज़ में क्या लिखा है, बिंदुवार, हर बिंदु के स्थान के साथ।',
  },
  'reading.task.review_hint': {
    en: 'What the other side claims in this paper, checked against the paper itself.',
    hi: 'इस काग़ज़ में दूसरे पक्ष के दावे, काग़ज़ से ही मिलाकर जाँचे गए।',
  },
  // An optional focus for a summary: the nature of the suit, so the ratio on that point comes first.
  'reading.focus_label': {
    en: 'What is your case about? (the nature of your suit or the point you need)',
    hi: 'आपका मामला किस बारे में है? (वाद की प्रकृति या आपका आवश्यक बिंदु)',
  },
  'reading.focus_hint': {
    en: 'Optional, up to {max} characters. When given, the summary starts with the ratio on this point.',
    hi: 'वैकल्पिक, अधिकतम {max} अक्षर। देने पर सारांश इस बिंदु पर निर्णायक आधार से शुरू होता है।',
  },
  'reading.focus_preview': { en: 'Your case (masked)', hi: 'आपका मामला (छिपा हुआ)' },
  'reading.focus_warn.doubtful': {
    en: 'These words in your case note could name a person: {words}. Tick that you have checked them, or hide them with the word box.',
    hi: 'आपके मामले के नोट में ये शब्द किसी व्यक्ति का नाम हो सकते हैं: {words}। निशान लगाएँ कि आपने इन्हें जाँच लिया है, या शब्द वाले बॉक्स से इन्हें छिपाएँ।',
  },
  'reading.focus_warn.visible': {
    en: "Parts of a party's name are still visible in your case note: {words}. Tick that you have checked them before sending.",
    hi: 'आपके मामले के नोट में किसी पक्ष के नाम के कुछ हिस्से अभी दिख रहे हैं: {words}। भेजने से पहले निशान लगाएँ कि आपने इन्हें जाँच लिया है।',
  },
  'reading.focus_warn.phone': {
    en: 'The description of your case contains a phone number.',
    hi: 'आपके मामले के विवरण में एक फ़ोन नंबर है।',
  },
  'reading.focus_warn.aadhaar_like': {
    en: 'The description of your case contains an Aadhaar-like number.',
    hi: 'आपके मामले के विवरण में आधार जैसा नंबर है।',
  },

  // Decision 10: an optional second paper under Review only, compared with the first. The Hindi waits for a check by
  // a native speaker, as every other key in this area does.
  'reading.reference_label': { en: 'Second paper to compare (optional)', hi: 'तुलना के लिए दूसरा काग़ज़ (वैकल्पिक)' },
  'reading.reference_preview': { en: 'Second paper', hi: 'दूसरा काग़ज़' },
  // A second paper that was chosen and could not be read: a Review waits until it is replaced or removed.
  'reading.reference_remove': { en: 'Remove second paper', hi: 'दूसरा काग़ज़ हटाएँ' },
  'reading.reference_failed_block': {
    en: 'The second paper was not read, so a review cannot be prepared yet. Choose another file, or remove the second paper, before you preview or confirm.',
    hi: 'दूसरा काग़ज़ पढ़ा नहीं जा सका, इसलिए अभी समीक्षा तैयार नहीं की जा सकती। देखने या पुष्टि करने से पहले कोई दूसरी फ़ाइल चुनें, या दूसरा काग़ज़ हटाएँ।',
  },

  // Words hidden for this document only: never the party list.
  'reading.hide_word': { en: 'Word to hide in this document', hi: 'इस दस्तावेज़ में छिपाने वाला शब्द' },
  'reading.hide_hint': {
    en: 'A name or a place that must not leave this browser. It is hidden for this document only, not in the party list.',
    hi: 'ऐसा नाम या स्थान जो इस ब्राउज़र से बाहर नहीं जाना चाहिए। यह केवल इस दस्तावेज़ के लिए छिपता है, पक्ष सूची में नहीं।',
  },
  'reading.hide_it': { en: 'Hide this word', hi: 'यह शब्द छिपाएँ' },
  'reading.hidden_heading': { en: 'Hidden in this document', hi: 'इस दस्तावेज़ में छिपाए गए शब्द' },
  'reading.hide_remove': { en: 'Show it again', hi: 'फिर दिखाएँ' },

  // The masked pages exactly as they will be sent, then the one button that sends them.
  'reading.preview': { en: 'See what will be sent', hi: 'देखें क्या भेजा जाएगा' },
  'reading.what_is_sent': { en: 'What will be sent', hi: 'क्या भेजा जाएगा' },
  'reading.preview_hint': {
    en: 'This is exactly the text that leaves the browser. Nothing else from the file is sent.',
    hi: 'यही पाठ ब्राउज़र से बाहर जाता है। फ़ाइल से और कुछ नहीं भेजा जाता।',
  },
  'reading.preview_empty': { en: 'Nothing in this document can be sent.', hi: 'इस दस्तावेज़ से कुछ भी भेजा नहीं जा सकता।' },
  'reading.not_previewed': {
    en: 'See what will be sent before you confirm.',
    hi: 'पुष्टि से पहले देखें कि क्या भेजा जाएगा।',
  },
  'reading.unmasked': {
    en: 'These words are still in the text: {words}. Confirm stays off until every name is hidden.',
    hi: 'ये शब्द अभी भी पाठ में हैं: {words}। जब तक हर नाम नहीं छिपता, पुष्टि बंद रहती है।',
  },
  // A phone or an Aadhaar-like number is only reported, never hidden by itself. The number itself is never repeated.
  'reading.number_warning_heading': { en: 'Numbers in these pages', hi: 'इन पृष्ठों में नंबर' },
  'reading.number_warning.phone': {
    en: 'Phone number on {places}.',
    hi: '{places} पर फ़ोन नंबर है।',
  },
  'reading.number_warning.aadhaar_like': {
    en: 'Aadhaar-like number on {places}.',
    hi: '{places} पर आधार जैसा नंबर है।',
  },
  'reading.number_warning_help': {
    en: 'Names that are not in the register, addresses and numbers are not hidden by themselves. Hide them with the word box.',
    hi: 'पंजी में नहीं लिखे नाम, पते और नंबर अपने आप नहीं छिपते। इन्हें शब्द वाले बॉक्स से छिपाएँ।',
  },
  // A surname or a first name that stands alone, or behind an initial: not hidden by itself, listed here, and hidden
  // in one press.
  'reading.surname_heading': { en: 'Names that look shortened', hi: 'छोटे लिखे नाम' },
  'reading.surname_warn': {
    en: 'These words look like a name of a party, a surname or a first name, standing alone or behind an initial: {words}. A shortened name still points to the person it names.',
    hi: 'ये शब्द किसी पक्ष के नाम जैसे लगते हैं, उपनाम या पहला नाम, अकेले या किसी आद्याक्षर के साथ: {words}। छोटा लिखा नाम भी उसी व्यक्ति की ओर संकेत करता है।',
  },
  'reading.surname_hide_all': { en: 'Hide all of these', hi: 'ये सब छिपाएँ' },
  'reading.over_limit': {
    en: 'This document has {pages} pages and the limit is {max}. Nothing is sent.',
    hi: 'इस दस्तावेज़ में {pages} पृष्ठ हैं और सीमा {max} पृष्ठ है। कुछ नहीं भेजा जाता।',
  },
  'reading.confirm': { en: 'Confirm and send', hi: 'पुष्टि करें और भेजें' },
  'reading.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'reading.working': { en: 'Sending, please wait', hi: 'भेजा जा रहा है, प्रतीक्षा करें' },

  // One plain sentence for each reason a file was not read at all.
  'reading.error.password': {
    en: 'This file is locked with a password, so it was not read. Open it, remove the password, then choose it again.',
    hi: 'यह फ़ाइल पासवर्ड से बंद है, इसलिए पढ़ी नहीं गई। इसे खोलें, पासवर्ड हटाएँ, फिर दोबारा चुनें।',
  },
  'reading.error.damaged': {
    en: 'This file is not a PDF, or it is damaged, so it was not read. Save a fresh copy, or choose another file, then choose it again.',
    hi: 'यह फ़ाइल पीडीएफ़ नहीं है, या यह खराब है, इसलिए पढ़ी नहीं गई। नई प्रति सहेजें, या कोई दूसरी फ़ाइल चुनें, फिर दोबारा चुनें।',
  },
  'reading.error.too_large': {
    en: 'This file is larger than {size} MB and was not read.',
    hi: 'यह फ़ाइल {size} एमबी से बड़ी है और पढ़ी नहीं गई।',
  },
  'reading.error.too_many_pages': {
    en: 'This document has {pages} pages and the limit is {max}. Nothing was sent.',
    hi: 'इस दस्तावेज़ में {pages} पृष्ठ हैं और सीमा {max} पृष्ठ है। कुछ नहीं भेजा गया।',
  },
  'reading.error.too_many_pages_no_count': {
    en: 'This document has more pages than the limit. Nothing was sent.',
    hi: 'इस दस्तावेज़ में सीमा से अधिक पृष्ठ हैं। कुछ नहीं भेजा गया।',
  },
  'reading.error.unsupported': {
    en: 'This kind of file cannot be read here. Choose a PDF, a Word file or a text file.',
    hi: 'इस तरह की फ़ाइल यहाँ नहीं पढ़ी जा सकती। पीडीएफ़, वर्ड फ़ाइल या टेक्स्ट फ़ाइल चुनें।',
  },
  'reading.error.empty': { en: 'This file has nothing in it.', hi: 'इस फ़ाइल में कुछ नहीं है।' },
  'reading.error.nothing_readable': {
    en: 'No part of this file has text the app can read. A scan of a paper page cannot be read here.',
    hi: 'इस फ़ाइल के किसी भाग में ऐसा पाठ नहीं जो ऐप पढ़ सके। काग़ज़ के पन्ने का स्कैन यहाँ नहीं पढ़ा जा सकता।',
  },
  'reading.error.reader_missing': {
    en: 'The PDF reader could not be loaded, so this file was not read. This does not mean that the file is damaged. Check your internet connection and choose it again. If that does not help, reload this page.',
    hi: 'पीडीएफ़ पढ़ने वाला भाग लोड नहीं हो सका, इसलिए यह फ़ाइल पढ़ी नहीं गई। इसका अर्थ यह नहीं कि फ़ाइल ख़राब है। अपना इंटरनेट कनेक्शन जाँचें और इसे दोबारा चुनें। इससे काम न बने तो यह पृष्ठ फिर से लोड करें।',
  },
  // Decision 10: the second paper of a review is longer than the comparison limit; nothing was sent.
  'reading.error.reference_too_long': {
    en: 'The second paper is longer than the limit for a comparison. Choose a shorter second paper, or leave it out.',
    hi: 'दूसरा काग़ज़ तुलना की सीमा से बड़ा है। छोटा दूसरा काग़ज़ चुनें, या उसे छोड़ दें।',
  },
  // P7: the focus of a summary became longer than the relay's cap once names were hidden.
  'reading.error.focus_too_long': {
    en: 'The description of your case is too long after names are hidden. Shorten it before sending.',
    hi: 'नाम छिपाने के बाद आपके मामले का विवरण बहुत लंबा हो गया है। भेजने से पहले इसे छोटा करें।',
  },
  'reading.error.question_too_long': {
    en: 'The question is too long, counting the marks that hide names. Shorten it and ask again.',
    hi: 'प्रश्न बहुत लंबा है। इसमें नाम छिपाने वाले चिह्न भी गिने जाते हैं। इसे छोटा करके फिर पूछें।',
  },
  // M2: the document cannot be sent in parts at all, so trying again cannot work. The number of pages that fit is
  // named (measured when the parts were planned); no Try again is offered for these two codes.
  'reading.error.too_many_parts': {
    en: 'This document cannot be sent: it needs more parts than one reading allows. Only {pages} pages fit in one reading, so nothing was sent.',
    hi: 'यह दस्तावेज़ भेजा नहीं जा सकता: इसमें एक बार में पढ़े जा सकने वाले भागों से अधिक भाग चाहिए। एक बार में केवल {pages} पृष्ठ पढ़े जा सकते हैं, इसलिए कुछ नहीं भेजा गया।',
  },
  'reading.error.too_many_parts_one': {
    en: 'This document cannot be sent: it needs more parts than one reading allows. Only {pages} page fits in one reading, so nothing was sent.',
    hi: 'यह दस्तावेज़ भेजा नहीं जा सकता: इसमें एक बार में पढ़े जा सकने वाले भागों से अधिक भाग चाहिए। एक बार में केवल {pages} पृष्ठ पढ़ा जा सकता है, इसलिए कुछ नहीं भेजा गया।',
  },
  'reading.error.page_too_long': {
    en: 'Page {page} has more text than one part can carry. Shorten that page or leave it out, then try again with the rest.',
    hi: 'पृष्ठ {page} में एक भाग से अधिक पाठ है। उस पृष्ठ को छोटा करें या छोड़ दें, फिर बाकी पृष्ठों के साथ दोबारा भेजें।',
  },

  // A reading that was asked for and did not come back. Added by the wiring piece (S1-11), in this area.
  'reading.run_failed': {
    en: 'The reading could not be made this time. Any part already read is kept; if you try again without changes, it will not be sent again. Try again, or have a look at your usage.',
    hi: 'इस बार दस्तावेज़ पढ़ा नहीं जा सका। पहले पढ़ा जा चुका हर भाग सहेजा गया है; बिना कुछ बदले फिर से कोशिश करने पर वह दोबारा नहीं भेजा जाएगा। फिर से कोशिश करें, या अपना उपयोग देख लें।',
  },
  'reading.run_unmasked': {
    en: 'A word that must stay hidden is still in the text, so nothing was sent. Hide it for this document, then try again.',
    hi: 'एक शब्द जो छिपा रहना चाहिए, पाठ में अभी भी है, इसलिए कुछ नहीं भेजा गया। उसे इस दस्तावेज़ के लिए छिपाएँ, फिर कोशिश करें।',
  },
  // The document's own calls are used up: not a spent month, and no run of the app failed. Its own words, both
  // languages (the same words the relay sends with the code, reading/docUsedUp.ts).
  'reading.run_document_used_up': { en: DOCUMENT_USED_UP_WORDS.en, hi: DOCUMENT_USED_UP_WORDS.hi },
  'reading.run_no_document': {
    en: 'The text of a document is not kept after it is read, so a question can only be asked while the document is still open here. Read the file again to ask one.',
    hi: 'पढ़े जाने के बाद दस्तावेज़ का पाठ सहेजा नहीं रहता, इसलिए प्रश्न तभी पूछा जा सकता है जब दस्तावेज़ अभी यहाँ खुला हो। पूछने के लिए फ़ाइल फिर पढ़ें।',
  },

  // All summaries and reviews of the month are used: Confirm stays off and the line says when the count begins again.
  'reading.month_used_up': {
    en: 'All summaries and reviews for this month are used. The count starts again on {date} at half past five in the morning.',
    hi: 'इस महीने के सारे सारांश और समीक्षाएँ इस्तेमाल हो चुकी हैं। गिनती {date} को सुबह साढ़े पाँच बजे फिर शुरू होगी।',
  },
  'reading.month_used_up_no_date': {
    en: 'All summaries and reviews for this month are used. The count starts again on the first day of next month, at half past five in the morning.',
    hi: 'इस महीने के सारे सारांश और समीक्षाएँ इस्तेमाल हो चुकी हैं। गिनती अगले महीने के पहले दिन सुबह साढ़े पाँच बजे फिर शुरू होगी।',
  },
  'reading.month_used_up_plain': {
    en: 'All summaries and reviews for this month are used. The count starts again on the first day of next month, at half past five in the morning.',
    hi: 'इस महीने के सारे सारांश और समीक्षाएँ इस्तेमाल हो चुकी हैं। गिनती अगले महीने के पहले दिन सुबह साढ़े पाँच बजे फिर शुरू होगी।',
  },
  // A failed run keeps the earlier result on the screen: the result itself says that it is the earlier one.
  'reading.earlier_result': {
    en: 'This is the earlier result. The last run failed, so nothing here has changed.',
    hi: 'यह पहले का नतीजा है। पिछली कोशिश विफल रही, इसलिए यहाँ कुछ नहीं बदला है।',
  },
  // The question of a follow-up is shown as typed, with the text as it was sent folded below it.
  'reading.question_sent_folded': {
    en: 'Text as it was sent',
    hi: 'जैसा भेजा गया वही पाठ',
  },

  // PLAN3 3b: a reading stopped by a limit keeps what was read. One plain sentence for each limit kind, in both
  // languages, with no money in it.
  'reading.limit.period_dollars': {
    en: 'Your allowance is used up.',
    hi: 'आपकी सीमा पूरी हो गई है।',
  },
  'reading.limit.period_drafts': {
    en: 'Your allowance is used up.',
    hi: 'आपकी सीमा पूरी हो गई है।',
  },
  'reading.limit.period_days': {
    en: 'Your allowance is used up.',
    hi: 'आपकी सीमा पूरी हो गई है।',
  },
  'reading.limit.paper_dollars': {
    en: 'This document has reached its limit.',
    hi: 'यह दस्तावेज़ अपनी सीमा तक पहुँच गया है।',
  },
  'reading.limit.hour_dollars': {
    en: 'You have reached the limit for one hour.',
    hi: 'आपकी एक घंटे की सीमा पूरी हो गई है।',
  },
  'reading.limit.day_dollars': {
    en: 'You have reached the limit for one day.',
    hi: 'आपकी आज की सीमा पूरी हो गई है।',
  },
  'reading.limit.day_drafts': {
    en: 'You have reached the limit for one day.',
    hi: 'आपकी आज की सीमा पूरी हो गई है।',
  },
  'reading.stopped': {
    en: 'Stopped: {limit} What was read is kept ({done} of {of} parts).',
    hi: 'रुक गया: {limit} जो पढ़ा गया वह सहेजा गया है ({of} में से {done} भाग)।',
  },
  'reading.stopped_until': {
    en: 'You can go on at {time} India time.',
    hi: 'आगे बढ़ना {time} (भारतीय समय) संभव होगा।',
  },
  // A day limit names the date from which one can go on, as the drafting banner does; the hour limit keeps its time.
  'reading.stopped_from': {
    en: 'You can go on from {date}.',
    hi: 'आगे बढ़ना {date} से संभव होगा।',
  },
  'reading.stopped_ask_admin': {
    en: 'This stays so until your administrator renews it.',
    hi: 'यह तब तक रहेगा जब तक आपका व्यवस्थापक इसे नवीनीकृत न कर दे।',
  },
  'reading.stopped_go_on': { en: 'Go on', hi: 'आगे बढ़ें' },
  // A stop with no time: Go on works once the administrator has renewed it (offered while the hook holds the run).
  'reading.stopped_go_on_admin': {
    en: 'Go on (once your administrator has renewed it)',
    hi: 'आगे बढ़ें (जब आपका व्यवस्थापक इसे नवीनीकृत कर दे)',
  },
  'reading.stopped_again': {
    en: 'Choose the document again to read it; it will be read from the start.',
    hi: 'पढ़ने के लिए दस्तावेज़ फिर से चुनें; उसे शुरू से पढ़ा जाएगा।',
  },
  'reading.stopped_request_more': { en: 'Request more', hi: 'और माँगें' },
  'reading.stopped_more_sent': {
    en: 'Your request was sent on {date}.',
    hi: 'आपका अनुरोध {date} को भेजा गया।',
  },
  // A refusal of the first part or of a follow-up: the limit's name and the time it gives, in one sentence.
  'reading.limit_stopped_plain': {
    en: 'You have reached one of your limits.',
    hi: 'आपकी एक सीमा पूरी हो गई है।',
  },
  'reading.limit_stopped_until': {
    en: 'Stopped: {limit} You can go on at {time} India time.',
    hi: 'रुक गया: {limit} आगे बढ़ना {time} (भारतीय समय) संभव होगा।',
  },
  'reading.limit_stopped_from': {
    en: 'Stopped: {limit} You can go on from {date}.',
    hi: 'रुक गया: {limit} आगे बढ़ना {date} से संभव होगा।',
  },
  'reading.limit_stopped_admin': {
    en: 'Stopped: {limit} This stays so until your administrator renews it.',
    hi: 'रुक गया: {limit} यह तब तक रहेगा जब तक आपका व्यवस्थापक इसे नवीनीकृत न कर दे।',
  },
  // Request more from a stopped reading: the note is asked for as the banner asks for it (the relay keeps one note).
  'reading.stopped_note_label': { en: 'Note (optional)', hi: 'टिप्पणी (वैकल्पिक)' },
  'reading.stopped_note_hint': {
    en: 'Do not enter client names or case details.',
    hi: 'मुवक्किल के नाम या मामले का विवरण न लिखें।',
  },
  'reading.stopped_note_count': { en: '{count} of {max}', hi: '{max} में से {count}' },
  'reading.stopped_more_send': { en: 'Send request', hi: 'अनुरोध भेजें' },
  'reading.stopped_more_failed': {
    en: 'The request could not be sent. Please try again.',
    hi: 'अनुरोध नहीं भेजा जा सका। कृपया फिर कोशिश करें।',
  },
}
