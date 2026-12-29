// The words of the case name guard. Keys start with "case_names.". The English is plain text for a first-time advocate.
// The Hindi is best effort and is waiting for a practising advocate's check before it is shown to users; change any
// Hindi value the advocate corrects, but keep every key and every {placeholder}.
import type { UiCatalogue } from '../signaturesNext'

export const caseNamesWords: UiCatalogue = {
  'case_names.title': { en: 'Is this a person in your case?', hi: 'क्या यह आपके मुकदमे का कोई व्यक्ति है?' },
  'case_names.nothing_sent': {
    en: 'Nothing is sent until every word is answered.',
    hi: 'जब तक हर शब्द का उत्तर नहीं दिया जाता, तब तक कुछ भी नहीं भेजा जाता।',
  },
  'case_names.not_saved_device': {
    en: 'These answers could not be saved on this device. They are kept for this session only.',
    hi: 'ये जवाब इस डिवाइस पर सहेजे नहीं जा सके। ये केवल इस सत्र के लिए रखे गए हैं।',
  },
  'case_names.answer_first': {
    en: 'Nothing was sent. Answer the questions about the names in this paper first.',
    hi: 'कुछ भी नहीं भेजा गया। पहले इस दस्तावेज़ में नामों के बारे में सवालों के जवाब दें।',
  },
  'case_names.hide': { en: 'Hide in this case', hi: 'इस मुकदमे में छिपाएँ' },
  'case_names.leave': { en: 'Leave', hi: 'छोड़ें' },
  'case_names.hide_word': { en: 'Hide in this case: {word}', hi: 'इस मुकदमे में छिपाएँ: {word}' },
  'case_names.hide_paper': { en: 'Hide in this paper', hi: 'इस मसौदे में छिपाएँ' },
  'case_names.hide_paper_word': { en: 'Hide in this paper: {word}', hi: 'इस मसौदे में छिपाएँ: {word}' },
  'case_names.leave_word': { en: 'Leave {word}', hi: '{word} छोड़ें' },
  'case_names.hide_all': { en: 'Hide all', hi: 'सभी छिपाएँ' },
  'case_names.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'case_names.may_be_people': {
    en: 'This may be the name of: {people}',
    hi: 'यह इनका नाम हो सकता है: {people}',
  },
  'case_names.visible_party_note': {
    en: 'It is also a short name of {party}, a party named openly in this case.',
    hi: 'यह {party} का छोटा नाम भी है, जो इस मुकदमे में खुले नाम वाला पक्ष है।',
  },
  'case_names.shared_note': {
    en: 'Two or more people you hid have this word: {people}.',
    hi: 'यह शब्द आपके छिपाए दो या अधिक लोगों में समान है: {people}।',
  },
  'case_names.joined': {
    en: 'It also begins these longer words: {words}. Hide covers them in this paper only.',
    hi: 'यह इन लंबे शब्दों की शुरुआत भी है: {words}। छिपाने पर ये केवल इसी मसौदे में छिपेंगे।',
  },
  'case_names.hide_these_words': { en: 'Hide these words here', hi: 'ये शब्द यहाँ छिपाएँ' },
  'case_names.places_count': {
    en: 'This sentence has {count} places for this word.',
    hi: 'इस वाक्य में इस शब्द के {count} स्थान हैं।',
  },
  'case_names.refused_place': {
    en: 'The last check refused this place in the sentence: {piece}',
    hi: 'अंतिम जाँच ने वाक्य में इस स्थान को रोका: {piece}',
  },
  'case_names.copy_not_in_case': {
    en: 'Nothing was sent. This is a second copy of a paper in a case, so the names of the case cannot be checked here. Work in the paper that is in the case.',
    hi: 'कुछ नहीं भेजा गया। यह मुकदमे के एक मसौदे की दूसरी प्रति है, इसलिए मुकदमे के नाम यहाँ जाँचे नहीं जा सकते। मुकदमे में मौजूद मसौदे में ही काम करें।',
  },
  'case_names.place_stuck': {
    en: 'These words cannot be hidden as they stand here. Change them in the text and try again: {piece}',
    hi: 'ये शब्द यहाँ जैसे लिखे हैं, वैसे छिपाए नहीं जा सकते। मूल पाठ में इन्हें बदलकर फिर कोशिश करें: {piece}',
  },
  'case_names.place_stuck_judgment': {
    en: 'These words stand in a judgment and cannot be hidden there: {piece}. Take that judgment out of the draft, or check the other citations without it.',
    hi: 'ये शब्द एक निर्णय में हैं और वहाँ छिपाए नहीं जा सकते: {piece}। उस निर्णय को मसौदे से हटाएँ या उसके बिना बाकी उद्धरण जाँचें।',
  },
  'case_names.place_stuck_document': {
    en: 'These words stand in the document and cannot be hidden there: {piece}. That page cannot be read with this name in it.',
    hi: 'ये शब्द दस्तावेज़ में हैं और वहाँ छिपाए नहीं जा सकते: {piece}। इस नाम के साथ वह पृष्ठ पढ़ा नहीं जा सकता।',
  },
  'case_names.change_later': {
    en: 'If you choose Leave, you can still hide the word later in the case register, under "People and spellings".',
    hi: '"छोड़ें" चुनने पर भी आप यह शब्द बाद में मुकदमे के रजिस्टर में "लोग और वर्तनियाँ" के नीचे छिपा सकते हैं।',
  },
  'case_names.show_all': { en: 'Show all {count} sentences', hi: 'सभी {count} वाक्य दिखाएँ' },
  'case_names.read_all_first': {
    en: 'This word stands in {count} sentences. Read all of them before you choose Leave.',
    hi: 'यह शब्द {count} वाक्यों में है। "छोड़ें" चुनने से पहले सभी वाक्य पढ़ें।',
  },
  'case_names.answered_before': {
    en: 'You left this word before, but not in all of these sentences. Please answer again.',
    hi: 'आप यह शब्द पहले छोड़ चुके हैं, लेकिन इन सभी वाक्यों में नहीं। कृपया फिर जवाब दें।',
  },
  'case_names.show_fewer': { en: 'Show fewer', hi: 'कम दिखाएँ' },
  'case_names.spellings_for': { en: 'Spellings for {name}', hi: '{name} के नाम की वर्तनियाँ' },
  'case_names.proposed': { en: 'Proposed spellings', hi: 'सुझाई वर्तनियाँ' },
  'case_names.confirmed': { en: 'Confirmed', hi: 'पुष्टि की गई' },
  'case_names.confirmed_list': { en: 'Confirmed spellings', hi: 'पुष्ट वर्तनियाँ' },
  'case_names.confirm': { en: 'Confirm', hi: 'पुष्टि करें' },
  'case_names.confirm_word': { en: 'Confirm {spelling}', hi: '{spelling} की पुष्टि करें' },
  'case_names.add_spelling': { en: 'Add a spelling', hi: 'वर्तनी जोड़ें' },
  'case_names.add': { en: 'Add', hi: 'जोड़ें' },
  'case_names.single_words': { en: 'Single words', hi: 'अकेले शब्द' },
  'case_names.hide_wherever': { en: 'Hide wherever it stands alone', hi: 'जहाँ अकेला हो वहाँ छिपाएँ' },
  'case_names.ask_each': { en: 'Ask me in each paper', hi: 'हर मसौदे में मुझसे पूछें' },
  'case_names.kept_hidden': {
    en: 'A paper that already hides a word keeps hiding it, whatever you choose here.',
    hi: 'जो मसौदा किसी शब्द को पहले से छिपा रहा है, वह उसे छिपाता रहेगा, चाहे आप यहाँ कुछ भी चुनें।',
  },
  'case_names.not_looked_alone': { en: 'Not looked for alone', hi: 'अकेले नहीं खोजे जाते' },
  'case_names.answered_words': { en: 'Answered words', hi: 'उत्तर दिए गए शब्द' },
  'case_names.ask.again': { en: 'Ask again', hi: 'फिर पूछें' },
  'case_names.ask_again_word': { en: 'Ask again: {word}', hi: '{word}: फिर पूछें' },
  'case_names.left_in': { en: 'Left in {paper}', hi: '{paper} में छोड़ा' },
  'case_names.people_spellings': { en: 'People and spellings', hi: 'लोग और वर्तनियाँ' },
  'case_names.check': { en: 'Check the spellings', hi: 'वर्तनी जाँचें' },
  'case_names.notice_one': {
    en: 'One name of this case is not checked yet. Check its spellings, so that the app can find it.',
    hi: 'इस मुकदमे का एक नाम अभी जाँचा नहीं गया है। उसकी वर्तनी जाँचें, ताकि ऐप उसे ढूँढ सके।',
  },
  'case_names.notice_many': {
    en: '{count} names of this case are not checked yet. Check their spellings, so that the app can find them.',
    hi: 'इस मुकदमे के {count} नाम अभी जाँचे नहीं गए हैं। उनकी वर्तनी जाँचें, ताकि ऐप उन्हें ढूँढ सके।',
  },
  'case_names.mark_checked': { en: 'I have checked these spellings', hi: 'मैंने ये वर्तनियाँ जाँच ली हैं' },
  'case_names.mark_checked_of': {
    en: 'I have checked these spellings: {name}',
    hi: 'मैंने ये वर्तनियाँ जाँच ली हैं: {name}',
  },
  'case_names.checked': { en: 'Spellings checked', hi: 'वर्तनियाँ जाँची गईं' },
  'case_names.add_first': {
    en: 'Add the spelling you typed, or clear the box, before you finish the check.',
    hi: 'जाँच पूरी करने से पहले लिखी हुई वर्तनी जोड़ें या बॉक्स खाली करें।',
  },
  'case_names.not_found_line': {
    en: "A spelling that isn't listed here is not found.",
    hi: 'जो वर्तनी यहाँ नहीं दी है, वह नहीं खोजी जाती।',
  },
}
