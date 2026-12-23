// The words of the case register's name screens. Keys start with "case_names.". The English is
// plain text for a first-time advocate. The Hindi is best effort and is
// waiting for a practising advocate's check before it is shown to users; change any Hindi value the advocate corrects,
// but keep every key and every {placeholder}.
import type { UiCatalogue } from '../signaturesNext'

export const caseNamesWords: UiCatalogue = {
  // The list of people.
  'case_names.list.heading': { en: 'Names in this case', hi: 'इस मुकदमे के नाम' },
  'case_names.list.help': {
    en: 'Check how each name is spelt, once for the whole case. In every paper of the case, the app then hides these spellings or asks you about a single word.',
    hi: 'हर नाम की वर्तनी पूरे मुकदमे के लिए एक बार जाँचें। फिर मुकदमे के हर मसौदे में ऐप ये वर्तनियाँ छिपाता है या अकेले शब्द के बारे में आपसे पूछता है।',
  },
  'case_names.list.empty': {
    en: 'No name is hidden in this case yet. A name appears here when a paper of the case has a party or a hidden word.',
    hi: 'इस मुकदमे में अभी कोई नाम छिपाया नहीं गया है। जब मुकदमे के किसी मसौदे में कोई पक्ष या छिपाया गया शब्द होगा, तब नाम यहाँ दिखेगा।',
  },
  'case_names.list.progress': { en: '{done} of {total} names checked', hi: '{total} में से {done} नाम जाँचे गए' },
  'case_names.list.all_done': { en: 'Every name is checked.', hi: 'हर नाम जाँच लिया गया है।' },
  'case_names.status.checked': { en: 'Checked', hi: 'जाँचा गया' },
  'case_names.status.to_check': { en: 'Not checked yet', hi: 'अभी जाँचा नहीं गया' },
  'case_names.check': { en: 'Check the spellings', hi: 'वर्तनी जाँचें' },
  'case_names.check_of': { en: 'Check the spellings of {name}', hi: '{name} की वर्तनी जाँचें' },
  'case_names.change': { en: 'Change', hi: 'बदलें' },
  'case_names.change_of': { en: 'Change the spellings of {name}', hi: '{name} की वर्तनी बदलें' },

  // The notice in a paper.
  'case_names.notice.one': {
    en: 'One name of this case is not checked yet. Check its spellings, so that the app can find it.',
    hi: 'इस मुकदमे का एक नाम अभी जाँचा नहीं गया है। उसकी वर्तनी जाँचें, ताकि ऐप उसे ढूँढ सके।',
  },
  'case_names.notice.many': {
    en: '{count} names of this case are not checked yet. Check their spellings, so that the app can find them.',
    hi: 'इस मुकदमे के {count} नाम अभी जाँचे नहीं गए हैं। उनकी वर्तनी जाँचें, ताकि ऐप उन्हें ढूँढ सके।',
  },

  // One person's form.
  'case_names.form.heading': { en: 'Spellings of {name}', hi: '{name} की वर्तनी' },
  'case_names.form.help': {
    en: 'List every way this name is written in your papers, in English and in Hindi. A spelling that is not listed here is not found.',
    hi: 'आपके मसौदों में यह नाम जिस-जिस तरह लिखा जाता है, सब यहाँ लिखें, अंग्रेज़ी में भी और हिंदी में भी। जो वर्तनी यहाँ नहीं है, वह ढूँढी नहीं जाती।',
  },
  'case_names.form.stored': { en: 'Spellings already saved', hi: 'पहले से सहेजी गई वर्तनियाँ' },
  'case_names.form.proposed': { en: 'Is the name also written like this?', hi: 'क्या यह नाम ऐसे भी लिखा जाता है?' },
  'case_names.form.proposed_help': {
    en: 'These are only suggestions. Tick the right ones.',
    hi: 'ये केवल सुझाव हैं। जो सही हों, उन पर निशान लगाएँ।',
  },
  'case_names.form.add_label': { en: 'Another spelling', hi: 'एक और वर्तनी' },
  'case_names.form.add': { en: 'Add', hi: 'जोड़ें' },
  'case_names.form.added': { en: 'Spellings you are adding', hi: 'जो वर्तनियाँ आप जोड़ रहे हैं' },
  'case_names.form.remove': { en: 'Remove', hi: 'हटाएँ' },
  'case_names.form.remove_of': { en: 'Remove {spelling}', hi: '{spelling} हटाएँ' },
  'case_names.form.already': { en: 'This spelling is already in the list.', hi: 'यह वर्तनी सूची में पहले से है।' },
  'case_names.form.words': { en: 'When a single word stands alone', hi: 'जब कोई एक शब्द अकेला आए' },
  'case_names.form.words_help': {
    en: 'A spelling of two or more words is always hidden. A single word may also be an ordinary word, so choose for each one.',
    hi: 'दो या अधिक शब्दों की वर्तनी हमेशा छिपती है। अकेला शब्द कोई आम शब्द भी हो सकता है, इसलिए हर शब्द के लिए चुनें।',
  },
  'case_names.form.no_words': {
    en: 'No single word of this name is looked for alone.',
    hi: 'इस नाम का कोई भी शब्द अकेला नहीं ढूँढा जाता।',
  },
  'case_names.form.word_group': { en: 'When {word} stands alone', hi: 'जब {word} अकेला आए' },
  'case_names.form.hide': { en: 'Hide this word wherever it stands alone', hi: 'यह शब्द जहाँ भी अकेला आए, छिपाएँ' },
  'case_names.form.ask': { en: 'Ask me in each paper', hi: 'हर मसौदे में मुझसे पूछें' },
  'case_names.form.not_alone': { en: 'Not looked for alone: {words}', hi: 'अकेले नहीं ढूँढे जाते: {words}' },
  'case_names.form.confirm': { en: 'Confirm the spellings', hi: 'वर्तनी की पुष्टि करें' },
  'case_names.form.saving': { en: 'Saving…', hi: 'सहेजा जा रहा है…' },
  'case_names.form.not_saved': {
    en: 'The spellings are not saved. Your changes are still here. Try again.',
    hi: 'वर्तनियाँ सहेजी नहीं गईं। आपके बदलाव यहीं हैं। फिर कोशिश करें।',
  },
  'case_names.cancel': { en: 'Cancel', hi: 'रद्द करें' },

  // The question in a paper.
  'case_names.ask.heading': { en: 'Hide or leave these words?', hi: 'ये शब्द छिपाएँ या रहने दें?' },
  'case_names.ask.help': {
    en: 'Each word below may be a name in this case or an ordinary word. Nothing is sent until every word has an answer.',
    hi: 'नीचे का हर शब्द इस मुकदमे का कोई नाम हो सकता है या आम शब्द। जब तक हर शब्द का जवाब न हो, कुछ भी नहीं भेजा जाता।',
  },
  'case_names.ask.may_be': { en: 'May stand for {name}', hi: 'यह {name} के लिए हो सकता है' },
  'case_names.ask.shared': { en: 'More than one name has this word: {names}', hi: 'यह शब्द एक से अधिक नामों में है: {names}' },
  'case_names.ask.also_visible': {
    en: '{name}, whose name is shown openly, also uses this word.',
    hi: '{name} का नाम खुला दिखता है और उसमें भी यह शब्द है।',
  },
  'case_names.ask.joined': {
    en: 'This begins with {word}, which is already hidden.',
    hi: 'यह {word} से शुरू होता है, जो पहले से छिपाया जाता है।',
  },
  'case_names.ask.again': {
    en: 'You answered this before. A sentence is new or has changed, so please answer again.',
    hi: 'आप इसका जवाब दे चुके हैं। कोई वाक्य नया है या बदल गया है, इसलिए कृपया फिर जवाब दें।',
  },
  'case_names.ask.sentences_one': { en: 'In one sentence', hi: 'एक वाक्य में' },
  'case_names.ask.sentences_many': { en: 'In {count} sentences', hi: '{count} वाक्यों में' },
  'case_names.ask.group': { en: 'Hide or leave {word}?', hi: '{word} छिपाएँ या रहने दें?' },
  'case_names.ask.hide': { en: 'Hide in this paper', hi: 'इस मसौदे में छिपाएँ' },
  'case_names.ask.leave': { en: 'Leave in these sentences', hi: 'इन वाक्यों में रहने दें' },
  'case_names.ask.none': { en: 'No word needs your answer.', hi: 'किसी शब्द के लिए आपका जवाब नहीं चाहिए।' },
  'case_names.open_one': { en: 'One answer is still needed.', hi: 'अभी एक जवाब बाकी है।' },
  'case_names.open_many': { en: '{count} answers are still needed.', hi: 'अभी {count} जवाब बाकी हैं।' },
  'case_names.all_answered': { en: 'Every question is answered.', hi: 'हर सवाल का जवाब हो गया है।' },
  'case_names.continue': { en: 'Continue', hi: 'आगे बढ़ें' },
  'case_names.busy': { en: 'Working…', hi: 'काम चल रहा है…' },

  // A request that was held back.
  'case_names.places.heading': { en: 'A name can still be read', hi: 'कोई नाम अभी पढ़ा जा सकता है' },
  'case_names.places.help': {
    en: 'Nothing was sent. Choose what to do with each place below, then continue.',
    hi: 'कुछ भी नहीं भेजा गया। नीचे की हर जगह के लिए चुनें कि क्या करना है, फिर आगे बढ़ें।',
  },
  'case_names.places.none': { en: 'Nothing is left to choose here.', hi: 'यहाँ चुनने के लिए कुछ बाकी नहीं है।' },
  'case_names.places.not_own': {
    en: 'These words are not your own, so they are not changed. Hide all of it or leave it out.',
    hi: 'ये शब्द आपके अपने नहीं हैं, इसलिए इन्हें बदला नहीं जाता। पूरा हिस्सा छिपाएँ या इसे अनुरोध में शामिल न करें।',
  },
  'case_names.places.group': { en: 'What to do with this place: {where}', hi: 'इस जगह का क्या करें: {where}' },
  'case_names.places.hide_words': { en: 'Hide these words here', hi: 'यहाँ ये शब्द छिपाएँ' },
  'case_names.places.hide_value': { en: 'Hide this whole text', hi: 'यह पूरा पाठ छिपाएँ' },
  'case_names.places.leave_out': { en: 'Leave this out of the request', hi: 'इसे अनुरोध में शामिल न करें' },
}
