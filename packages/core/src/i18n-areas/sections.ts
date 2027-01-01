// Sections and the send preview: the interface words of this area in English and Hindi. Every key starts with "sections.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const sectionsWords: UiCatalogue = {
  // The document tabs. The workspace may send its own labels, which are data and are never translated.
  'sections.doc.petition': { en: 'Petition', hi: 'याचिका' },
  'sections.doc.stay': { en: 'Stay application', hi: 'स्थगन आवेदन' },
  'sections.documents_label': { en: 'Document', hi: 'दस्तावेज़' },

  // The heading of a section card. The key is the title's own slug, so the definition keeps the English it prints and
  // this table only says how the heading reads on the screen. A title the table does not know is shown as it is.
  'sections.title.cause_title': { en: 'Cause title', hi: 'पक्षों का शीर्ष' },
  'sections.title.synopsis': { en: 'Synopsis', hi: 'संक्षेप' },
  'sections.title.list_of_dates': { en: 'List of dates', hi: 'तारीखों की सूची' },
  'sections.title.facts': { en: 'Facts', hi: 'तथ्य' },
  'sections.title.grounds': { en: 'Grounds', hi: 'आधार' },
  'sections.title.grounds_of_appeal': { en: 'Grounds of appeal', hi: 'अपील के आधार' },
  'sections.title.questions_of_law': { en: 'Questions of law', hi: 'विधि के प्रश्न' },
  'sections.title.para_wise_reply': { en: 'Para-wise reply to the writ petition', hi: 'रिट याचिका का पैरा-वार उत्तर' },
  'sections.title.prayer': { en: 'Prayer', hi: 'प्रार्थना' },
  'sections.title.affidavit': { en: 'Affidavit', hi: 'शपथपत्र' },
  'sections.title.verification': { en: 'Verification', hi: 'सत्यापन' },
  'sections.title.application': { en: 'Application', hi: 'आवेदन' },
  'sections.title.brief_facts': { en: 'Brief facts', hi: 'संक्षिप्त तथ्य' },
  'sections.title.prima_facie_case': { en: 'Prima facie case', hi: 'प्रथम दृष्टया मामला' },
  'sections.title.balance_of_convenience': { en: 'Balance of convenience', hi: 'सुविधा का संतुलन' },
  'sections.title.irreparable_injury': { en: 'Irreparable injury', hi: 'अपूरणीय क्षति' },
  'sections.title.urgency_and_ex_parte_relief': {
    en: 'Urgency and ex parte relief',
    hi: 'तात्कालिकता और एकपक्षीय राहत',
  },
  'sections.title.application_for_stay': { en: 'Application for stay', hi: 'स्थगन के लिए आवेदन' },
  'sections.title.affidavit_in_support': { en: 'Affidavit in support', hi: 'समर्थन में शपथपत्र' },
  'sections.title.closing_of_the_affidavit': { en: 'Closing of the affidavit', hi: 'शपथपत्र का समापन' },
  'sections.title.affidavit_in_support_of_the_stay_application': {
    en: 'Affidavit in support of the stay application',
    hi: 'स्थगन आवेदन के समर्थन में शपथपत्र',
  },
  'sections.title.affidavit_in_support_of_the_rejoinder': {
    en: 'Affidavit in support of the rejoinder',
    hi: 'पुनः उत्तर के समर्थन में शपथपत्र',
  },
  'sections.title.the_deponent_and_their_particulars': {
    en: 'The deponent and their particulars',
    hi: 'शपथकर्ता और उसका विवरण',
  },
  'sections.title.statement_of_the_deponent': { en: 'Statement of the deponent', hi: 'शपथकर्ता का कथन' },
  'sections.title.documents_relied_on': { en: 'Documents relied on', hi: 'जिन दस्तावेज़ों पर भरोसा है' },
  'sections.title.subject_of_the_notice': { en: 'Subject of the notice', hi: 'नोटिस का विषय' },
  'sections.title.body_of_the_notice': { en: 'Body of the notice', hi: 'नोटिस का मुख्य भाग' },
  'sections.title.reply_to_the_written_statement': { en: 'Reply to the written statement', hi: 'लिखित कथन का उत्तर' },
  'sections.title.reply_to_the_replication': { en: 'Reply to the replication', hi: 'प्रत्युत्तर का उत्तर' },
  'sections.title.preliminary_submissions': { en: 'Preliminary submissions', hi: 'प्रारंभिक प्रस्तुतियाँ' },
  'sections.title.para_wise_reply_to_the_writ_petition': {
    en: 'Para-wise reply to the writ petition',
    hi: 'रिट याचिका का पैरा-वार उत्तर',
  },
  'sections.title.appeal_particulars': { en: 'Appeal particulars', hi: 'अपील के विवरण' },
  // translator: check
  'sections.title.reply_to_the_preliminary_submissions': {
    en: 'Reply to the preliminary submissions',
    hi: 'प्रारंभिक प्रस्तुतियों का उत्तर',
  },
  // translator: check
  'sections.title.para_wise_reply_to_the_counter_affidavit': {
    en: 'Para-wise reply to the counter affidavit',
    hi: 'प्रति शपथपत्र का पैरा-वार उत्तर',
  },

  // The toolbar and an empty document.
  'sections.check_contradictions': { en: 'Check for contradictions', hi: 'अंतर्विरोध जाँचें' },
  'sections.contradictions_one': { en: '1 contradiction found', hi: '1 अंतर्विरोध मिला' },
  'sections.contradictions_many': { en: '{count} contradictions found', hi: '{count} अंतर्विरोध मिले' },
  'sections.contradictions_not_covered': {
    en: 'The check for contradictions reads only some sections of this draft. Read the other sections yourself.',
    hi: 'अंतर्विरोधों की जाँच इस मसौदे के केवल कुछ खंड पढ़ती है। बाकी खंड स्वयं पढ़ें।',
  },
  'sections.contradictions_none_read': {
    en: 'The check for contradictions reads none of the sections of this draft. Read the whole draft yourself.',
    hi: 'अंतर्विरोधों की जाँच इस मसौदे का कोई खंड नहीं पढ़ती। पूरा मसौदा स्वयं पढ़ें।',
  },
  'sections.contradictions_open': { en: 'See them in the questions in the Draft stage', hi: 'मसौदा चरण के प्रश्नों में देखें' },
  'sections.no_sections': { en: 'No sections in this document', hi: 'इस दस्तावेज़ में कोई खंड नहीं है' },

  // Why a drafted paragraph was left out before it reached the draft (grounding.ts). The question the app puts to the
  // advocate quotes the paragraph, so the question line itself is the advocate's data and reads as stored; these are
  // the words of the reason on its own, and the English is the very sentence grounding.ts asks with. An amount and a
  // date are two reasons, so each has its own line.
  'sections.grounding_reason.unsupported_amount': {
    en: 'It gave an amount that its facts do not carry.',
    hi: 'उसने ऐसी राशि दी जो उसके तथ्यों में नहीं है।',
  },
  'sections.grounding_reason.unsupported_date': {
    en: 'It gave a date that its facts do not carry.',
    hi: 'उसने ऐसी तिथि दी जो उसके तथ्यों में नहीं है।',
  },
  // The question beside a paragraph that was KEPT while a figure in it may or may not be money (grounding.ts). One
  // figure reads one line and several read the other; the English is the very sentence grounding.ts asks with, and the
  // figures named are the advocate's own words, so they are placed in and never translated. The panel reads the stored
  // sentence back through these two keys, which is how a Hindi screen asks the question in Hindi.
  'sections.doubtful_amount_one': {
    en: 'This paragraph says {figure}. Your facts do not show this figure. Please check it.',
    hi: 'इस अनुच्छेद में {figure} लिखा है। आपके तथ्यों में यह आंकड़ा नहीं है। कृपया इसे जाँच लें।',
  },
  'sections.doubtful_amount_many': {
    en: 'This paragraph says {figures}. Your facts do not show these figures. Please check it.',
    hi: 'इस अनुच्छेद में {figures} लिखे हैं। आपके तथ्यों में ये आंकड़े नहीं हैं। कृपया इन्हें जाँच लें।',
  },
  // The question about an extracted date row whose quote states another date (grounding.ts). The entry and the date
  // are the advocate's own words, placed in and never translated; the panel reads the stored sentence back, so a
  // Hindi screen asks it in Hindi.
  'sections.extracted_entry_date': {
    en: 'The extracted entry "{event}" gives the date {date}, which its quote does not state. Please confirm it or leave it out.',
    // translator: check
    hi: 'निकाली गई प्रविष्टि "{event}" में दी गई तिथि {date} उसके उद्धरण में नहीं है। कृपया इसकी पुष्टि करें या इसे छोड़ दें।',
  },
  // The question about a dated blank left for the advocate with the date typed for that field (grounding.ts). The
  // date is placed in as it was written and never translated; the panel reads the stored sentence back, so a Hindi
  // screen asks it in Hindi.
  'sections.dated_blank_typed_cheque': {
    en: 'You entered {date} as the date on the cheque. If this blank means that cheque, write it in.',
    // translator: check
    hi: 'आपने चेक की तिथि के रूप में {date} भरा है। यदि यह रिक्त स्थान उसी चेक के लिए है, तो उसे वहाँ लिखें।',
  },
  'sections.dated_blank_typed_return_memo': {
    en: 'You entered {date} as the date on the return memo. If this blank means that return memo, write it in.',
    // translator: check
    hi: 'आपने वापसी मेमो की तिथि के रूप में {date} भरा है। यदि यह रिक्त स्थान उसी वापसी मेमो के लिए है, तो उसे वहाँ लिखें।',
  },

  // One section card. A section is a खंड, a draft of one is a मसौदा, and a revision is a संस्करण.
  // translator: check
  'sections.drafting_now': { en: 'Drafting now. Keep this draft open until the answer arrives.', hi: 'मसौदा लिखा जा रहा है। जवाब आने तक यह मसौदा खुला रखें।' },
  'sections.stop_waiting': { en: 'Stop waiting', hi: 'इंतज़ार बंद करें' }, // translator: check
  'sections.drafting_named': { en: 'Drafting {section}. Keep this draft open until the answer arrives.', hi: '{section}: मसौदा लिखा जा रहा है। जवाब आने तक यह मसौदा खुला रखें।' },
  'sections.no_draft': { en: 'No draft yet', hi: 'अभी कोई मसौदा नहीं' },
  // A paragraph of the draft was left out by the checks: the card says which words and why, with a way to draft again.
  // translator: check
  'sections.left_out_paragraph': {
    en: 'Left out of the draft: "{text}". {reason}',
    hi: 'मसौदे से छोड़ा गया: "{text}"। {reason}',
  },
  'sections.left_out_reason.no_fact': {
    en: 'It gave no fact to stand on.',
    hi: 'उसने कोई ऐसा तथ्य नहीं दिया जिस पर वह टिक सके।',
  },
  'sections.left_out_reason.unknown_fact': {
    en: 'It relied on a fact that is not confirmed in this matter.',
    hi: 'वह किसी ऐसे तथ्य पर टिका था जिसकी इस मामले में पुष्टि नहीं है।',
  },
  'sections.left_out_reason.unsupported_date': {
    en: 'It gave a date that its facts do not carry.',
    hi: 'उसमें ऐसी तिथि दी गई जो उसके तथ्यों में नहीं है।',
  },
  'sections.left_out_reason.unsupported_amount': {
    en: 'It gave an amount that its facts do not carry.',
    hi: 'उसमें ऐसी राशि दी गई जो उसके तथ्यों में नहीं है।',
  },
  'sections.left_out_reason.unknown_token': {
    en: 'It used a placeholder that this matter does not define.',
    hi: 'उसमें ऐसा प्लेसहोल्डर था जिसे यह मामला परिभाषित नहीं करता।',
  },
  'sections.left_out_reason.citation_not_listed': {
    en: 'Its citation is not on the authorities list.',
    hi: 'उसका हवाला नज़ीरों की सूची में नहीं है।', // translator: check
  },
  'sections.left_out_reason.citation_marker': {
    en: 'Its citation could not be checked.',
    hi: 'उसका हवाला जाँचा नहीं जा सका।',
  },
  'sections.draft_again': { en: 'Draft again', hi: 'फिर से मसौदा बनाएँ' },
  // A counter affidavit paragraph a confirmed fact answers and the drafted rejoinder does not.
  'sections.counter_para_unanswered': {
    en: 'Counter paragraph {n} is not answered',
    hi: 'प्रति शपथपत्र के पैरा {n} का उत्तर नहीं दिया गया है',
  },
  // A rejoinder section with nothing to answer: the facts hold no preliminary submission.
  'sections.preliminary_nothing': {
    en: 'Your facts hold no preliminary submissions, so there is nothing to answer in this section.',
    hi: 'आपके तथ्यों में कोई प्रारंभिक प्रस्तुति नहीं है, इसलिए इस खंड में उत्तर देने को कुछ नहीं है।',
  },
  'sections.section_came_back_empty': {
    en: 'The draft came back with no text. Draft it again, or change the facts it must answer.',
    hi: 'मसौदा बिना किसी शब्द के लौटा। इसे फिर से तैयार करें, या जिन तथ्यों का उत्तर देना है उन्हें बदलें।',
  },
  // A section the model never writes (the cause title, the list of dates): the app fills it in from what was entered on
  // the Brief, so the card says where it comes from instead of saying there is no draft.
  'sections.app_fills_in': {
    en: 'The app fills this in from the Brief when the file is made.',
    hi: 'ऐप इसे फ़ाइल बनाते समय सार से भर देता है।',
  },
  // translator: check
  'sections.stale': { en: 'Stale', hi: 'पुराना' },
  // The reason a changed fact leaves in the record, which keeps it in English.
  // translator: check
  'sections.stale_fact': { en: 'a fact changed', hi: 'एक तथ्य बदला' },
  // The reason a changed interview answer leaves in the record, which keeps it in English.
  // translator: check
  'sections.stale_answer': { en: 'an answer changed', hi: 'उत्तर बदला' },
  // translator: check
  'sections.stale_basis': { en: 'a basis changed', hi: 'एक आधार बदला' },
  // translator: check
  'sections.stale_party': {
    en: 'a party named here was renamed, removed or moved to the other side: correct the name, then approve',
    hi: 'यहाँ लिखे किसी पक्षकार का नाम या पक्ष बदला गया, या उसे हटाया गया: नाम सुधारें, फिर स्वीकृत करें', // translator: check
  },
  // translator: check
  'sections.stale_while_drafted': {
    en: 'what this section was drafted from changed while it was drafted',
    hi: 'खंड तैयार होते समय वह सामग्री बदल गई जिससे वह बन रहा था',
  },
  // The reason a section goes stale when the case register words it rests on change. The record keeps the English.
  // translator: check
  'sections.stale_words_changed': {
    en: 'case register: the words this section rests on were changed',
    hi: 'केस रजिस्टर: जिन शब्दों पर यह खंड टिका है वे बदल दिए गए', // translator: check
  },
  // A rule-written verification whose facts, affidavit or basis changed after it was written: check it and draft again.
  'sections.stale_verification_source': {
    en: 'the facts, the affidavit or their basis changed after this verification was written: check it and draft it again',
    hi: 'यह सत्यापन लिखे जाने के बाद तथ्य, शपथपत्र या उनका आधार बदल गया: इसे जाँचें और दोबारा तैयार करें', // to confirm
  },
  'sections.revision': { en: 'Revision', hi: 'संस्करण' },
  // The number is the record's own and is written as it is.
  'sections.revision_number': { en: 'Revision {rev}', hi: 'संस्करण {rev}' },
  // A revision in force with fewer paragraphs than the one before: one line on the card with the count, beside the
  // Earlier versions button. Hindi wording to confirm.
  'sections.fewer_paragraphs_one': {
    en: 'The new version has 1 paragraph fewer than the one before.',
    hi: 'नए संस्करण में पिछले संस्करण से 1 अनुच्छेद कम है।', // to confirm
  },
  'sections.fewer_paragraphs_many': {
    en: 'The new version has {count} paragraphs fewer than the one before.',
    hi: 'नए संस्करण में पिछले संस्करण से {count} अनुच्छेद कम हैं।', // to confirm
  },
  'sections.revision_instruction': { en: 'Revision instruction', hi: 'संस्करण के लिए निर्देश' },
  // Piece PB1: the Dictate bar's name for a section's revision instruction box, prefixed with the section title as
  // the card shows it, so one screen's boxes are told apart.
  'sections.dictation_instruction': {
    en: '{section}: what to change',
    hi: '{section}: क्या बदलना है',
  },
  'sections.revise': { en: 'Revise', hi: 'संशोधित करें' },
  'sections.approve': { en: 'Approve', hi: 'स्वीकृत करें' },
  'sections.approved': { en: 'Approved', hi: 'स्वीकृत' },

  // The basis of a paragraph on oath. The stored values never change with the language.
  // translator: check
  'sections.basis': { en: 'Basis', hi: 'आधार' },
  // translator: check
  'sections.basis_not_set': { en: 'Not set', hi: 'तय नहीं' },
  // One choice for the whole draft (oneBasis.ts): used by every sworn paragraph that has no basis of its own, and the
  // verification words that choice produces stand beside it.
  // translator: check
  'sections.basis_draft': { en: 'Basis for the whole draft', hi: 'पूरे प्रारूप का आधार' },
  // translator: check
  'sections.basis_draft_hint': {
    en: 'Used for sworn paragraphs with no basis of their own.',
    hi: 'जिन शपथ पैराग्राफ़ों का अपना आधार नहीं है, उनके लिए।',
  },
  // translator: check
  'sections.basis_draft_paragraphs': {
    en: 'Paragraphs on the draft-wide basis',
    // translator: check
    hi: 'पूरे प्रारूप के आधार वाले पैराग्राफ़',
  },
  // translator: check
  'sections.basis_draft_confirm': {
    en: 'Confirm this with the deponent',
    // translator: check
    hi: 'शपथकर्ता से इसकी पुष्टि करें',
  },
  // One basis given to the paragraphs the advocate ticks in the same panel.
  'sections.basis_selected_title': {
    en: 'Give selected paragraphs one basis',
    // translator: check
    hi: 'चुने हुए पैराग्राफ़ों को एक आधार दें',
  },
  'sections.basis_selected_list': {
    en: 'Sworn paragraphs in this document',
    // translator: check
    hi: 'इस दस्तावेज़ के शपथ पैराग्राफ़',
  },
  'sections.basis_selected_choose': {
    en: 'Basis for the selected paragraphs',
    // translator: check
    hi: 'चुने हुए पैराग्राफ़ों का आधार',
  },
  'sections.basis_selected_apply': {
    en: 'Apply to selected paragraphs',
    // translator: check
    hi: 'चुने हुए पैराग्राफ़ों पर लागू करें',
  },
  'sections.basis_selected_not_set': {
    en: 'Marked not set; not changed here',
    // translator: check
    hi: 'अभी तय नहीं; यहाँ नहीं बदला जाएगा',
  },
  // translator: check
  'sections.basis_verification_words': {
    en: 'Verification will read: {words}',
    hi: 'सत्यापन में लिखा जाएगा: {words}',
  },
  // The predicate words the preview above places in the sentence, in the interface language. The printed clause
  // itself is English, so a Hindi screen shows the Hindi wording of the same predicate.
  // translator: check
  'sections.basis_verification.personal_knowledge': {
    en: 'are true to my personal knowledge',
    hi: 'मेरी निजी जानकारी के अनुसार सत्य हैं',
  },
  // translator: check
  'sections.basis_verification.records': { en: 'are true as per records', hi: 'अभिलेखों के अनुसार सत्य हैं' },
  // translator: check
  'sections.basis_verification.legal_advice': {
    en: 'are based on legal advice, which I believe to be true',
    hi: 'कानूनी सलाह पर आधारित हैं, जिन्हें मैं सत्य मानता हूँ',
  },
  // translator: check
  'sections.basis.personal_knowledge': { en: 'Personal knowledge', hi: 'निजी जानकारी' },
  // translator: check
  'sections.basis.records': { en: 'Records', hi: 'अभिलेख' },
  // translator: check
  'sections.basis.legal_advice': { en: 'Legal advice', hi: 'कानूनी सलाह' },
  // translator: check
  'sections.basis_choose': { en: 'Choose a basis', hi: 'आधार चुनें' },
  'sections.basis_set_all': { en: 'Set every paragraph that has no basis to', hi: 'जिन पैराग्राफ़ों का आधार तय नहीं है, उन सबका आधार रखें' },
  // The hint names the sworn text that reads the section (swornTextsReading), joined by the second key in the
  // interface language. It says why a basis is asked before the sworn text is generated.
  'sections.basis_hint': {
    en: 'Sworn on these paragraphs: {sworn}. Choose a basis for each before you generate it.',
    hi: 'इन पैराग्राफ़ों पर शपथ ली जाती है: {sworn}। उसे तैयार करने से पहले हर पैराग्राफ़ का आधार चुनें।',
  },
  'sections.list_and': { en: ' and ', hi: ' और ' },

  // The send preview. The masked body, the reason a send waits and the omitted passages come from elsewhere.
  'sections.preview.heading': { en: 'What will be sent', hi: 'क्या भेजा जाएगा' },
  // translator: check
  // Facts the advocate has not confirmed are left out of the request, on What will be sent and on the Draft stage.
  'sections.facts_left_one': { en: '1 fact is not confirmed and is left out', hi: '1 तथ्य पुष्ट नहीं है और छोड़ दिया गया है' },
  'sections.facts_left_many': { en: '{count} facts are not confirmed and are left out', hi: '{count} तथ्य पुष्ट नहीं हैं और छोड़ दिए गए हैं' },
  'sections.facts_left_link_one': { en: 'Review the fact', hi: 'वह तथ्य देखें' },
  'sections.facts_left_link_many': { en: 'Review the {count} facts', hi: 'वे {count} तथ्य देखें' },
  'sections.preview.masked_note': {
    en: 'Party names from the register are masked. Nothing is sent until you press Confirm and send.',
    // translator: check
    hi: 'रजिस्टर में लिखे पक्षकारों के नाम छिपे हुए हैं। जब तक आप पुष्टि करके भेजें न दबाएँ, कुछ नहीं भेजा जाता।',
  },
  'sections.preview.out_of_date': {
    en: 'The matter changed after this preview was made. Make the preview again before sending.',
    hi: 'यह पूर्वावलोकन बनने के बाद मामला बदल गया। भेजने से पहले पूर्वावलोकन फिर से बनाएँ।',
  },
  'sections.preview.body': { en: 'Body to be sent', hi: 'भेजा जाने वाला पाठ' },
  // The day in India the request carries in its own field, shown so the advocate sees what the model is told.
  'sections.preview.today': {
    en: 'Today’s date sent with this request: {date}.',
    // translator: check
    hi: 'इस अनुरोध के साथ भेजी गई आज की तिथि: {date}।',
  },
  // A Hindi draft asks the model for Hindi text, and the advocate is told so in plain words before it goes.
  'sections.preview.language_hi': {
    en: 'This request asks for the text in Hindi.',
    hi: 'यह अनुरोध पाठ हिंदी में लिखने के लिए कहता है।',
  },
  // A marked passage the request leaves out. One whole sentence per reason, so a language orders it its own way.
  'sections.preview.omitted_one': {
    en: '{count} marked passage is not included because {reason}.',
    hi: '{count} चिह्नित अंश शामिल नहीं है क्योंकि {reason}।',
  },
  'sections.preview.omitted_many': {
    en: '{count} marked passages are not included because {reason}.',
    hi: '{count} चिह्नित अंश शामिल नहीं हैं क्योंकि {reason}।',
  },
  'sections.preview.omitted_reason.changed': {
    en: 'its text changed after it was marked',
    hi: 'उसका पाठ चिह्नित करने के बाद बदल गया',
  },
  'sections.preview.omitted_reason.unreadable': {
    en: 'the judgment could not be read in this session',
    hi: 'इस सत्र में निर्णय पढ़ा नहीं जा सका',
  },
  'sections.preview.omitted_reason.unread': {
    en: 'it has not been read in this session. Open the Authorities stage to read it',
    hi: 'इसे इस सत्र में पढ़ा नहीं गया। इसे पढ़ने के लिए नज़ीरें चरण खोलें',
  },
  // translator: check
  'sections.preview.omitted_reason.not_permitted': {
    en: 'the terms of use do not allow its text to be sent to a model',
    hi: 'उपयोग की शर्तें उसका पाठ मॉडल को भेजने की अनुमति नहीं देतीं',
  },
  // translator: check
  'sections.preview.confirm': { en: 'Confirm and send', hi: 'पुष्टि करके भेजें' },
  // translator: check
  'sections.preview.make_again': { en: 'Make the preview again', hi: 'पूर्वावलोकन फिर बनाएँ' },
  // translator: check
  'sections.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  // translator: check
  'sections.draft_all.button': { en: 'Draft all', hi: 'सभी तैयार करें' },
  // translator: check
  'sections.draft_all.title': { en: 'Draft all sections', hi: 'सभी खंड तैयार करें' },
  // translator: check
  'sections.draft_all.sum': {
    en: '{count} sections will be drafted, one request each.',
    hi: '{count} खंड तैयार किए जाएँगे, हर एक के लिए एक अनुरोध।',
  },
  // translator: check
  'sections.draft_all.note_context': {
    en: 'Words from {sections} will be added before this section is sent.',
    hi: 'यह खंड भेजने से पहले {sections} के शब्द जोड़े जाएँगे।',
  },
  // translator: check
  'sections.draft_all.preview_note': {
    en: 'Later sections also carry text drafted earlier in the run and marked passages, so this sheet cannot show everything in advance.',
    hi: 'बाद के खंडों में इस चाल में पहले तैयार किया गया पाठ और चिह्नित अंश भी जुड़ते हैं, इसलिए यह पत्रक सब कुछ पहले से नहीं दिखा सकता।',
  },
  // translator: check
  'sections.draft_all.confirm': { en: 'Confirm and send all', hi: 'पुष्टि करके सभी भेजें' },
  // translator: check
  'sections.draft_all.stop': { en: 'Stop', hi: 'रोकें' },
  // translator: check
  'sections.draft_all.go_on': { en: 'Go on', hi: 'आगे बढ़ें' },
  // translator: check
  'sections.draft_all.progress': { en: '{done} of {total} done', hi: '{total} में से {done} पूरे' },
  // translator: check
  'sections.draft_all.stopped': {
    en: 'The run stopped. Finished sections are kept.',
    hi: 'चाल रुक गई। पूरे हुए खंड सुरक्षित हैं।',
  },
  // translator: check
  'sections.draft_all.failed': {
    en: 'The run stopped after a failed call. Finished sections are kept.',
    hi: 'एक असफल कॉल के बाद चाल रुक गई। पूरे हुए खंड सुरक्षित हैं।',
  },
  // translator: check
  'sections.draft_all.changed': {
    en: 'The request changed since the preview. Check it and press Confirm and send.',
    hi: 'पूर्वावलोकन के बाद अनुरोध बदल गया। उसे देखें और पुष्टि करके भेजें दबाएँ।',
  },
  // translator: check
  'sections.draft_all.context_new': {
    en: 'This body now carries text this run drafted for an earlier section. Check the body before it is sent, then press Go on.',
    hi: 'इस पाठ में अब इस चाल में पहले तैयार किए गए खंड का पाठ जुड़ा है। भेजने से पहले पाठ देखें, फिर आगे बढ़ें दबाएँ।',
  },
  // translator: check
  'sections.draft_all.tick_running': {
    en: 'You can tick this when the run has stopped.',
    hi: 'चाल रुकने पर आप इस पर निशान लगा सकते हैं।', // translator: check
  },
  // translator: check
  'sections.draft_all.tick_paused': {
    en: 'Press Go on. The list opens again and you can tick it there.',
    hi: 'आगे बढ़ें दबाएँ। सूची फिर से खुलेगी और आप वहाँ उस पर निशान लगा सकते हैं।', // translator: check
  },
  // translator: check
  'sections.draft_all.check_note': {
    en: 'A body stopped with a warning that needs a tick. Tick it in the list before going on.',
    hi: 'एक पाठ चेतावनी के साथ रुका है जिस पर निशान लगाना है। आगे बढ़ने से पहले सूची में उस पर निशान लगाएँ।',
  },
  // translator: check
  'sections.draft_all.check_message': {
    en: 'Some bodies have warnings that need a tick. Tick each body to send all of them; Confirm and send all is offered when every body is ticked.',
    hi: 'कुछ पाठों में ऐसी चेतावनियाँ हैं जिन पर निशान लगाना है। सभी भेजने के लिए हर पाठ पर निशान लगाएँ; हर पाठ पर निशान लगने पर पुष्टि करके सभी भेजें दिया जाता है।',
  },
  // translator: check
  'sections.draft_all.warnings_label': {
    en: 'Warnings for this body',
    hi: 'इस पाठ की चेतावनियाँ',
  },
  // translator: check
  'sections.draft_all.warning_visible_part': {
    en: 'Part of a registered name can still be read: {word}',
    hi: 'पंजीकृत नाम का एक भाग अभी पढ़ा जा सकता है: {word}',
  },
  // translator: check
  'sections.draft_all.warning_not_in_register': {
    en: 'This name is not in the register: {names}',
    hi: 'यह नाम पंजी में नहीं है: {names}',
  },
  // translator: check
  'sections.draft_all.open_section': {
    en: 'Open {section}',
    hi: '{section} खोलें',
  },
  // translator: check
  'sections.draft_all.names': {
    en: 'A name question or a new name came up. Answer it before going on.',
    hi: 'नाम का प्रश्न या नया नाम आया है। आगे बढ़ने से पहले उसका उत्तर दें।',
  },
  // translator: check
  'sections.draft_all.possible_name': {
    en: 'A new possible name came up in the next request: {names}. Check it before going on.',
    hi: 'अगले अनुरोध में एक नया संभावित नाम आया है: {names}। आगे बढ़ने से पहले उसे जाँचें।',
  },
  // translator: check
  'sections.draft_all.judgments_ask': {
    en: 'No judgment has a marked passage under Authorities yet. Only marked passages reach the Grounds request.',
    hi: 'अभी नज़ीरों में किसी निर्णय का चिह्नित अंश नहीं है। आधार अनुरोध तक केवल चिह्नित अंश पहुँचते हैं।',
  },
  // translator: check
  'sections.draft_all.add_judgments': { en: 'Add judgments', hi: 'निर्णय जोड़ें' },
  // translator: check
  'sections.draft_all.without_judgments': { en: 'Go on without', hi: 'बिना निर्णय आगे बढ़ें' },
  // translator: check
  'sections.draft_all.add_judgments_first': {
    en: 'Add a judgment and mark a passage under Authorities, then press Go on.',
    hi: 'नज़ीरों में एक निर्णय जोड़ें और अंश चिह्नित करें, फिर आगे बढ़ें दबाएँ।',
  },
  // translator: check
  'sections.draft_all.next_section': {
    en: 'Draft next section: {section}',
    hi: 'अगला खंड तैयार करें: {section}',
  },
  // translator: check
  'sections.draft_all.done': { en: 'All the chosen sections are drafted.', hi: 'चुने हुए सभी खंड तैयार हो गए।' },
  // translator: check
  'sections.draft_all.none': {
    en: 'Every section already has words.',
    hi: 'हर खंड में पहले से शब्द हैं।',
  },

  'sections.cheque_sum.question.part': {
    en: 'This notice demands Rs. {other}, but the cheque amount is Rs. {cheque}. Is a part payment endorsed on the cheque?',
    hi: 'इस नोटिस में रु. {other} की माँग है, जबकि चेक की राशि रु. {cheque} है। क्या चेक पर आंशिक भुगतान दर्ज है?', // translator: check
  },
  'sections.cheque_sum.question.extra': {
    en: 'The demand names Rs. {other}, and the cheque amount is Rs. {cheque}. What are the other sums?',
    hi: 'माँग में रु. {other} लिखा है और चेक की राशि रु. {cheque} है। बाकी राशियाँ किसकी हैं?', // translator: check
  },
  'sections.cheque_sum.question.repeat': {
    en: 'The demand names the cheque amount of Rs. {cheque} more than once (Rs. {other}). Is it demanded only once?',
    hi: 'माँग में चेक की राशि रु. {cheque} एक से अधिक बार लिखी है (रु. {other})। क्या इसकी माँग केवल एक बार है?', // translator: check
  },
  'sections.cheque_sum.label': { en: 'Sum demanded', hi: 'माँगी गई राशि', // translator: check
  },
  'sections.cheque_sum.no': { en: 'Not confirmed', hi: 'पुष्टि नहीं की', // translator: check
  },
  'sections.cheque_sum.yes.part': { en: 'Yes, a part payment is endorsed on this cheque and I demand the balance', hi: 'हाँ, इस चेक पर आंशिक भुगतान दर्ज है और मैं शेष राशि माँगता/माँगती हूँ', // translator: check
  },
  'sections.cheque_sum.yes.extra': { en: 'The other sums are interest, costs or details of the cheque amount, not a further part of it', hi: 'बाकी राशियाँ ब्याज, खर्च या चेक की राशि का ब्योरा हैं, उसका अतिरिक्त हिस्सा नहीं', // translator: check
  },
  'sections.cheque_sum.yes.repeat': { en: 'Yes, the same sum is only repeated and I demand it once', hi: 'हाँ, वही राशि केवल दोहराई गई है और मैं उसे एक ही बार माँगता/माँगती हूँ', // translator: check
  },
  'sections.notice_opening.question': {
    en: "Your text already has {parts}. Print Arzi's own lines too?",
    hi: 'आपके पाठ में पहले से {parts} है। क्या अर्ज़ी की अपनी पंक्तियाँ भी छापें?', // translator: check
  },
  'sections.notice_opening.part.date': { en: 'a date', hi: 'तारीख़', // translator: check
  },
  'sections.notice_opening.part.to': { en: 'a "To," line', hi: '"प्रति," पंक्ति', // translator: check
  },
  'sections.notice_opening.part.greeting': { en: 'a greeting', hi: 'संबोधन', // translator: check
  },
  'sections.notice_opening.part.opening': { en: 'an opening sentence', hi: 'आरंभिक वाक्य', // translator: check
  },
  'sections.notice_opening.keep': { en: 'Keep mine only', hi: 'केवल मेरा ही रखें', // translator: check
  },
  'sections.notice_opening.print': { en: "Print Arzi's line too", hi: 'अर्ज़ी की पंक्ति भी छापें', // translator: check
  },
}
