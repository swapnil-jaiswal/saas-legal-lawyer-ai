// Hidden names preview: the interface words of this area in English and Hindi. Every key starts with "masking.".
// The Hindi text waits for a check by a native speaker.
// The masked text, the party names, the words of a name and the names found in the text are data: they are never
// translated and never used as a key.
import type { UiCatalogue } from '../signaturesNext'

export const maskingWords: UiCatalogue = {
  // The screen.
  'masking.heading': { en: 'Masked text', hi: 'छिपाया गया पाठ' },
  'masking.intro': {
    en: 'This is the exact text that leaves the browser. Party names from the register are replaced by tokens and restored on the way back.',
    // translator: check
    hi: 'यह ठीक वही पाठ है जो ब्राउज़र से बाहर जाता है। रजिस्टर में लिखे पक्षकारों के नामों की जगह संकेत रखे जाते हैं और लौटते समय नाम फिर लगा दिए जाते हैं।',
  },
  'masking.confirm': { en: 'Confirm and send', hi: 'पुष्टि करें और भेजें' },
  'masking.refresh': { en: 'Refresh preview', hi: 'पूर्वावलोकन ताज़ा करें' },
  'masking.cancel': { en: 'Cancel', hi: 'रद्द करें' },

  // Names that would leave the browser unmasked.
  'masking.not_masked_title': { en: 'Names not masked', hi: 'नाम छिपे नहीं हैं' },
  'masking.not_masked_help': {
    en: 'These names would be sent as they are. Add each one to the register, then refresh the preview.',
    hi: 'ये नाम जैसे हैं वैसे ही भेजे जाएँगे। हर नाम रजिस्टर में जोड़ें, फिर पूर्वावलोकन ताज़ा करें।',
  },
  'masking.stale': {
    en: 'The register changed after this preview was made. Refresh the preview before sending.',
    hi: 'यह पूर्वावलोकन बनने के बाद रजिस्टर बदल गया। भेजने से पहले पूर्वावलोकन ताज़ा करें।',
  },

  // Numbers that look like a phone or an Aadhaar number. Each one is a whole sentence: a label and its warning.
  'masking.warnings_heading': { en: 'Check before sending', hi: 'भेजने से पहले जाँचें' },
  'masking.warnings_label': { en: 'Warnings', hi: 'चेतावनी' },
  'masking.warning.phone': {
    en: 'Phone number: It is not masked. Remove it from the text before sending.',
    hi: 'फ़ोन नंबर: यह छिपा नहीं है। भेजने से पहले इसे पाठ में से हटाएँ।',
  },
  'masking.warning.aadhaar_like': {
    en: 'Aadhaar-like number: It is not masked. Remove it from the text before sending.',
    hi: 'आधार जैसा नंबर: यह छिपा नहीं है। भेजने से पहले इसे पाठ में से हटाएँ।',
  },

  // While a part of a name or such a number can still be read, nothing is sent before the advocate ticks this.
  'masking.checked': { en: 'I have checked this', hi: 'मैंने इसे जाँच लिया है' },
  'masking.checked_help': {
    en: 'Part of a name or a number is still visible above. You can send once you tick this box.',
    hi: 'ऊपर किसी नाम का हिस्सा या कोई नंबर अभी दिख रहा है। इस बॉक्स पर निशान लगाने के बाद ही भेजा जा सकता है।',
  },

  // Names the text holds that the register does not.
  'masking.suggestions_heading': { en: 'Names found in the text', hi: 'पाठ में मिले नाम' },
  'masking.suggestions_help': {
    en: 'These names are not in the party register. Add the ones that are parties, so they are masked too.',
    hi: 'ये नाम पक्ष रजिस्टर में नहीं हैं। जो पक्ष हैं उन्हें जोड़ें, ताकि वे भी छिप जाएँ।',
  },
  'masking.add_to_register': { en: 'Add {name} to register', hi: '{name} को रजिस्टर में जोड़ें' },

  // A part of a party's name that can still be read. One word and more than one word are said apart, so the number
  // agrees with the words named.
  'masking.visible_one': {
    en: "Part of a party's name is still visible: {word}. Press Hide to add it as another name of that party.",
    hi: 'किसी पक्ष के नाम का एक हिस्सा अभी दिख रहा है: {word}। उसे उस पक्ष के दूसरे नाम के रूप में जोड़ने के लिए छिपाएँ दबाएँ।',
  },
  'masking.visible_many': {
    en: "Parts of a party's names are still visible: {words}. Press Hide to add each as another name of that party.",
    hi: 'किसी पक्ष के नामों के कुछ हिस्से अभी दिख रहे हैं: {words}। हर हिस्से को उस पक्ष के दूसरे नाम के रूप में जोड़ने के लिए छिपाएँ दबाएँ।',
  },
  'masking.hidden_all': { en: 'A visible part of a name was hidden.', hi: 'नाम का एक दिखता हिस्सा छिपा दिया गया।' },
  'masking.hide': { en: 'Hide', hi: 'छिपाएँ' },
  'masking.hide_word': { en: 'Hide {word}', hi: '{word} छिपाएँ' },
  'masking.hide_word_one_party': {
    en: 'Hide {word} for one party',
    hi: 'किसी एक पक्ष के लिए {word} छिपाएँ',
  },
  'masking.hidden_now': {
    en: '{word} is now hidden. The preview is made again below.',
    hi: '{word} अब छिपा दिया गया है। नीचे पूर्वावलोकन फिर से बनाया जाएगा।',
  },

  // Possible names left in the text of document answers and confirmed facts. Each word is labelled in words, never by
  // colour alone, and its Hide button puts it into the mask map for this request.
  'masking.possible_names_heading': { en: 'Possible names in your text', hi: 'आपके पाठ में संभावित नाम' },
  'masking.possible_names_help': {
    en: 'These words may be names. Press Hide to hide a word everywhere in this request. This list can miss a name, so still read your text before you send it.',
    hi: 'ये शब्द नाम हो सकते हैं। इस अनुरोध में हर जगह शब्द छिपाने के लिए छिपाएँ दबाएँ। इस सूची में कोई नाम छूट सकता है, इसलिए भेजने से पहले अपना पाठ पढ़ें।',
  },
  'masking.possible_name': { en: 'Possible name', hi: 'संभावित नाम' },
  // A party mark in the readable view that has no role word of its own: what the app knows, without the name. A number
  // no party holds says so; a party whose role is not chosen yet is named by that role.
  // translator: check
  'masking.hidden_not_in_parties': {
    en: 'Hidden name {n} (not in Parties)', hi: 'छिपा नाम {n} (पक्षकारों में नहीं)',
  },
  // translator: check
  'masking.hidden_party_role': { en: 'Hidden name {n} ({role})', hi: 'छिपा नाम {n} ({role})' },
  'masking.possible_names_more': { en: 'and {count} more', hi: 'और {count} अन्य' },

  // The person-name question on the sheet that shows what will be sent: one short list of capitalised words, each answered once for the draft.
  'masking.name_question': { en: "Is any of these a person's name?", hi: 'क्या इनमें से कोई किसी व्यक्ति का नाम है?' },
  // translator: check
  'masking.not_a_name': { en: 'Not a name', hi: 'नाम नहीं' },
  // translator: check
  'masking.not_a_name_word': { en: 'Not a name: {word}', hi: 'नाम नहीं: {word}' },
  // translator: check
  'masking.not_names_rest': { en: 'Not names for all the rest', hi: 'बाकी सभी नाम नहीं' },
  // translator: check
  'masking.name_question_waits': { en: 'Answer the question about names first.', hi: 'पहले नामों वाले प्रश्न का उत्तर दें।' },
  'masking.show_all_names': { en: 'Show all', hi: 'सभी दिखाएँ' },

  // A word or short phrase the advocate hides that is not a party: a school, an office, a village. It is masked like a
  // name, so it never reaches the model, and it is never drawn as a party.
  'masking.hide_another_heading': { en: 'Hide another word', hi: 'एक और शब्द छिपाएँ' },
  'masking.word_label': { en: 'Word or name to hide', hi: 'छिपाने के लिए शब्द या नाम' },
  'masking.hide_it': { en: 'Hide it', hi: 'इसे छिपाएँ' },
  'masking.hidden_ok': { en: '"{word}" is hidden now.', hi: '"{word}" अब छिपा दिया गया है।' },
  'masking.hidden_not_found': {
    en: 'It was not found in this text, but it will be hidden wherever it appears.',
    hi: 'यह इस पाठ में नहीं मिला, पर जहाँ भी आएगा वहाँ छिपा रहेगा।',
  },
  'masking.hidden_heading': { en: 'Words you hid', hi: 'आपने जो शब्द छिपाए' },
  'masking.show_again': { en: 'Show again', hi: 'फिर दिखाएँ' },
  'masking.show_word_again': { en: 'Show again: {name}', hi: 'फिर दिखाएँ: {name}' },

  // One sentence per reason a word cannot be hidden. The reason is said in full, never as a code.
  'masking.problem.too_short': {
    en: 'A word to hide needs at least two letters.',
    hi: 'छिपाने के लिए कम से कम दो अक्षर चाहिए।',
  },
  'masking.problem.common_word': {
    en: 'That is a common word and hiding it would hide it everywhere in your text.',
    hi: 'यह एक आम शब्द है और इसे छिपाने से यह आपके पाठ में हर जगह छिप जाएगा।',
  },
  'masking.problem.already_hidden': { en: 'That word is already hidden.', hi: 'यह शब्द पहले से छिपा हुआ है।' },
  'masking.problem.looks_like_code': {
    en: 'That looks like a number or a code, so hiding it would change figures in the text.',
    hi: 'यह किसी अंक या कोड जैसा दिखता है और इसे छिपाने से पाठ के आँकड़े बदल जाएँगे।',
  },

  // Places and offices the text names, which the model will read as typed until they are hidden.
  'masking.places_heading': { en: 'Places and offices found in the text', hi: 'पाठ में मिली जगहें और दफ़्तर' },
  'masking.places_help': {
    en: 'The model will see these as typed. Hide the ones that could point to your client.',
    hi: 'मॉडल इन्हें वैसे ही देखेगा जैसे ये लिखे हैं। जो जगहें आपके मुवक्किल की ओर इशारा कर सकती हैं उन्हें छिपाएँ।',
  },

  // One word that more than one party has. The party is never guessed at: the advocate chooses.
  'masking.which_party': { en: 'Which party has {word}', hi: '{word} किस पक्ष का है' },
  'masking.shared_word': {
    en: 'More than one party has the word {word}: {names}. Choose the party it belongs to.',
    hi: 'एक से अधिक पक्षों में {word} शब्द है: {names}। चुनें कि यह किस पक्ष का है।',
  },
  'masking.add_to_party': { en: 'Add to {name}', hi: '{name} में जोड़ें' },
  'masking.that_party': { en: 'that party', hi: 'उस पक्ष' },
}
