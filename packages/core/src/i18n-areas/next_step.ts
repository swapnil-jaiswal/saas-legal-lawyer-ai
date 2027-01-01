// Interface words of the one line "what to do next" (nextStep) and its one button. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const nextStepWords: UiCatalogue = {
  'next_step.first_visit': { en: 'Start with the order, notice or papers your case is about.', hi: 'उस आदेश, नोटिस या कागज़ों से शुरू करें जिन पर आपका मुक़दमा है।' }, // translator: check
  'next_step.btn_start_first': { en: 'Start your first draft', hi: 'अपना पहला मसौदा शुरू करें' }, // translator: check
  'next_step.both_sides': { en: 'Add both sides first, so that their names are hidden before anything is sent.', hi: 'पहले दोनों पक्ष लिखें, ताकि कुछ भी भेजे जाने से पहले उनके नाम छिपा दिए जाएँ।' }, // translator: check
  'next_step.btn_add_parties': { en: 'Add parties', hi: 'पक्ष जोड़ें' }, // translator: check
  'next_step.one_side': { en: 'Only one side added. The cause title needs both.', hi: 'केवल एक पक्ष लिखा है। वाद-शीर्षक के लिए दोनों चाहिए।' }, // translator: check
  'next_step.btn_add_other_side': { en: 'Add {side}', hi: '{side} जोड़ें' }, // translator: check
  'next_step.before_send': { en: 'Check exactly what the AI will receive, including any names still visible.', hi: 'ठीक-ठीक देखें कि AI को क्या मिलेगा, उन नामों सहित जो अभी दिख रहे हैं।' }, // translator: check
  'next_step.btn_review_sending': { en: 'Review before sending', hi: 'भेजने से पहले देखें' }, // translator: check
  'next_step.facts_one': { en: '1 fact is not confirmed and will be left out of the draft.', hi: '1 तथ्य की पुष्टि नहीं हुई है और वह मसौदे में नहीं आएगा।' }, // translator: check
  'next_step.facts_many': { en: '{n} facts are not confirmed and will be left out of the draft.', hi: '{n} तथ्यों की पुष्टि नहीं हुई है और वे मसौदे में नहीं आएँगे।' }, // translator: check
  'next_step.btn_review_facts_one': { en: 'Review the fact', hi: 'तथ्य देखें' }, // translator: check
  'next_step.btn_review_facts_many': { en: 'Review the {n} facts', hi: '{n} तथ्य देखें' }, // translator: check
  'next_step.dates_one': { en: '1 date is not confirmed and will be left out of the draft.', hi: '1 तिथि की पुष्टि नहीं हुई है और वह मसौदे में नहीं आएगी।' }, // translator: check
  'next_step.dates_many': { en: '{n} dates are not confirmed and will be left out of the draft.', hi: '{n} तिथियों की पुष्टि नहीं हुई है और वे मसौदे में नहीं आएँगी।' }, // translator: check
  'next_step.btn_review_dates_one': { en: 'Review the date', hi: 'तिथि देखें' }, // translator: check
  'next_step.btn_review_dates_many': { en: 'Review the {n} dates', hi: '{n} तिथियाँ देखें' }, // translator: check
  'next_step.questions_remedies': { en: 'You can draft without these. Check delay and other remedies before filing.', hi: 'आप इनके बिना भी मसौदा तैयार कर सकते हैं। दाख़िल करने से पहले विलंब और अन्य उपचार देख लें।' }, // translator: check
  'next_step.questions_plain': { en: 'You can draft without these. Check them before filing.', hi: 'आप इनके बिना भी मसौदा तैयार कर सकते हैं। दाख़िल करने से पहले इन्हें देख लें।' }, // translator: check
  'next_step.btn_answer_now': { en: 'Answer now', hi: 'अभी उत्तर दें' }, // translator: check
  'next_step.read_this_section': { en: 'Read this section, then approve it or ask for changes.', hi: 'इस भाग को पढ़ें, फिर स्वीकृत करें या बदलाव माँगें।' }, // translator: check
  'next_step.btn_read_approve': { en: 'Read and approve', hi: 'पढ़ें और स्वीकृत करें' }, // translator: check
  'next_step.authorities_add': { en: 'Next: add the judgments you rely on, then draft the {name}.', hi: 'आगे: जिन निर्णयों पर आप भरोसा करते हैं उन्हें जोड़ें, फिर {name} तैयार करें।' }, // translator: check
  'next_step.authorities_mark_one': { en: 'Next: mark the passage you rely on in 1 judgment, then draft the {name}.', hi: 'आगे: 1 निर्णय में जिस अंश पर आप भरोसा करते हैं उसे चिह्नित करें, फिर {name} तैयार करें।' }, // translator: check
  'next_step.authorities_mark_many': { en: 'Next: mark the passage you rely on in {n} judgments, then draft the {name}.', hi: 'आगे: {n} निर्णयों में जिस अंश पर आप भरोसा करते हैं उसे चिह्नित करें, फिर {name} तैयार करें।' }, // translator: check
  'next_step.mark_passage': { en: 'Only passages you mark are used. Select the words, then press Mark passage.', hi: 'केवल आपके चिह्नित अंश ही उपयोग होते हैं। शब्द चुनें, फिर Mark passage दबाएँ।' }, // translator: check
  'next_step.btn_open_judgment': { en: 'Open judgment', hi: 'निर्णय खोलें' }, // translator: check
  'next_step.marked_passage': { en: 'Marked. It is used only when you next draft or revise a section.', hi: 'चिह्नित हुआ। यह तभी उपयोग होगा जब आप अगला भाग बनाएँ या उसे फिर से तैयार करें।' }, // translator: check
  'next_step.btn_draft_grounds': { en: 'Draft Grounds', hi: 'आधार तैयार करें' }, // translator: check
  'next_step.btn_revise_grounds': { en: 'Revise Grounds', hi: 'आधार फिर से तैयार करें' }, // translator: check
  'next_step.btn_go_to_draft': { en: 'Go to Draft', hi: 'मसौदे पर जाएँ' }, // translator: check
  'next_step.basis': { en: 'Choose how the deponent knows each paragraph: {choices}.', hi: 'चुनें कि शपथकर्ता प्रत्येक अनुच्छेद कैसे जानता है: {choices}।' }, // translator: check
  'next_step.btn_choose_basis': { en: 'Choose the basis', hi: 'आधार चुनें' }, // translator: check
  'next_step.not_approved_one': { en: '1 section is not approved. Read it before you download.', hi: '1 भाग स्वीकृत नहीं है। डाउनलोड से पहले उसे पढ़ें।' }, // translator: check
  'next_step.not_approved_many': { en: '{n} sections are not approved. Read them before you download.', hi: '{n} भाग स्वीकृत नहीं हैं। डाउनलोड से पहले उन्हें पढ़ें।' }, // translator: check
  'next_step.btn_go_to_section': { en: 'Go to section', hi: 'भाग पर जाएँ' }, // translator: check
  'next_step.after_download': { en: 'In Word, press Ctrl+A, then F9 to update page numbers. Then read it through.', hi: 'Word में Ctrl+A दबाएँ, फिर पृष्ठ संख्याएँ बदलने के लिए F9। फिर पूरा पढ़ें।' }, // translator: check
  'next_step.btn_check_word': { en: 'Check my final Word file', hi: 'अपनी अंतिम Word फ़ाइल जाँचें' }, // translator: check
  'next_step.section': { en: 'Next: draft the {name}', hi: 'आगे: {name} तैयार करें' }, // translator: check
  'next_step.btn_draft_section': { en: 'Draft the {name}', hi: '{name} तैयार करें' }, // translator: check
  'next_step.blocked_one': { en: 'Next: fix {n} thing that stops the download', hi: 'आगे: डाउनलोड रोकने वाली {n} बात ठीक करें' }, // translator: check
  'next_step.blocked_many': { en: 'Next: fix {n} things that stop the download', hi: 'आगे: डाउनलोड रोकने वाली {n} बातें ठीक करें' }, // translator: check
  'next_step.btn_check_download': { en: 'Go to check and download', hi: 'जाँच और डाउनलोड पर जाएँ' }, // translator: check
  'next_step.download': { en: 'Next: download the Word file', hi: 'आगे: Word फ़ाइल डाउनलोड करें' }, // translator: check
  'next_step.btn_download': { en: 'Go to check and download', hi: 'जाँच और डाउनलोड पर जाएँ' }, // translator: check
  'next_step.go_authorities': { en: 'Go to Authorities', hi: 'नज़ीरें पर जाएँ' }, // translator: check
  'next_step.draft_without_judgments': { en: 'Draft without judgments', hi: 'निर्णयों के बिना तैयार करें' }, // translator: check
  'next_step.revise_grounds': { en: 'Revise Grounds using this passage', hi: 'इस अंश का उपयोग करके आधार फिर से तैयार करें' }, // translator: check
  'next_step.revise_grounds_instruction': { en: 'Use the marked passage from {title}.', hi: '{title} के चिह्नित अंश का उपयोग करें।' }, // translator: check
  'next_step.check_before_download': { en: 'Next: check before download', hi: 'आगे: डाउनलोड से पहले जाँचें' }, // translator: check
  'next_step.nothing': { en: 'Nothing left to do.', hi: 'अब कुछ बाकी नहीं है।' }, // translator: check
  'next_step.nothing_last': { en: 'Nothing left to do. Last download {date}', hi: 'अब कुछ बाकी नहीं है। पिछला डाउनलोड {date}' }, // translator: check
  'next_step.saved_today': { en: 'Saved today, {time}.', hi: 'आज {time} बजे सहेजा गया।' }, // translator: check
  'next_step.saved_yesterday': { en: 'Saved yesterday, {time}.', hi: 'कल {time} बजे सहेजा गया।' }, // translator: check
  'next_step.saved_on': { en: 'Saved on {date}, {time}.', hi: '{date} को {time} बजे सहेजा गया।' }, // translator: check
  'next_step.confirm_one_fact': { en: 'Confirm at least one fact in the "Check facts and dates" step.', hi: 'कम से कम एक तथ्य की पुष्टि "तथ्य और तारीखें जाँचें" चरण में करें।' }, // translator: check
  'next_step.btn_check_facts': { en: 'Check facts and dates', hi: 'तथ्य और तारीखें जाँचें' }, // translator: check
  'next_step.sample': { en: 'Sample', hi: 'नमूना' }, // translator: check
}
