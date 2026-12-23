// Reference papers in a case: the papers list, the coverage lines and the block on drafting. Every key starts with
// "reference_papers.". Planner-owned: a piece that needs another key asks the lead. Shown only with the switch on.
// The Hindi text is to be checked by a translator.
import type { UiCatalogue } from '../signaturesNext'

export const referencePapersWords: UiCatalogue = {
  // The papers list.
  'reference_papers.heading': { en: 'Reference papers', hi: 'संदर्भ काग़ज़ात' },
  'reference_papers.intro': {
    en: 'The file and the text read from it stay on this device. The list and the text you type are saved with the draft, also in your own Google Drive.',
    hi: 'फ़ाइल और उससे पढ़ा गया पाठ इसी डिवाइस पर रहता है। सूची और आपका टाइप किया पाठ मसौदे के साथ सहेजा जाता है, आपके अपने गूगल ड्राइव में भी।',
  },
  'reference_papers.add': { en: 'Add papers', hi: 'काग़ज़ात जोड़ें' },
  'reference_papers.add_hint': { en: 'A typed PDF, a Word file or a text file.', hi: 'टाइप की हुई पीडीएफ़, वर्ड फ़ाइल या टेक्स्ट फ़ाइल।' },
  'reference_papers.empty': { en: 'No reference papers in this case.', hi: 'इस मामले में कोई संदर्भ काग़ज़ नहीं है।' },
  'reference_papers.reading': { en: 'Reading {name}', hi: '{name} पढ़ी जा रही है' },
  'reference_papers.remove': { en: 'Remove {name}', hi: '{name} हटाएँ' },
  'reference_papers.remove_ask': {
    en: 'Remove {name} from this case? The text you typed for it is deleted too.',
    hi: 'इस मामले से {name} हटाएँ? इसके लिए आपका टाइप किया पाठ भी मिट जाएगा।',
  },
  'reference_papers.move_up': { en: 'Move {name} up', hi: '{name} ऊपर ले जाएँ' },
  'reference_papers.move_down': { en: 'Move {name} down', hi: '{name} नीचे ले जाएँ' },
  'reference_papers.replace': { en: 'Replace {name} with a better file', hi: '{name} की जगह बेहतर फ़ाइल लगाएँ' },
  'reference_papers.choose_again': { en: 'Choose {name} again', hi: '{name} फिर से चुनें' },
  'reference_papers.same_file': {
    en: '{name} was not added. The same file is already in this case as {existing}.',
    hi: '{name} नहीं जोड़ी गई। यही फ़ाइल इस मामले में {existing} नाम से पहले से है।',
  },
  'reference_papers.other_file': {
    en: '{name} is not the file that was added before. Use Replace if you want it in its place.',
    hi: '{name} वह फ़ाइल नहीं है जो पहले जोड़ी गई थी। इसे उसकी जगह रखना हो तो बदलने का बटन दबाएँ।',
  },
  'reference_papers.read_differently': {
    en: '{name} is the same file, but its pages are now read differently. Use the new reading and check your choices again.',
    hi: '{name} वही फ़ाइल है, पर उसके पृष्ठ अब अलग तरह से पढ़े गए हैं। पढ़ने का नया नतीजा अपनाएँ और अपने चुनाव फिर से जाँचें।',
  },
  'reference_papers.use_new_reading': { en: 'Use the new reading', hi: 'पढ़ने का नया नतीजा अपनाएँ' },
  'reference_papers.not_added': { en: '{name} was not added. {reason}', hi: '{name} नहीं जोड़ी गई। {reason}' },
  'reference_papers.no_pages': { en: 'The file has no pages.', hi: 'फ़ाइल में कोई पृष्ठ नहीं है।' },
  'reference_papers.held_damaged': {
    en: 'One stored paper is damaged and can\'t be used: {name}. It is kept as it is until you remove it.',
    hi: 'सहेजा हुआ एक काग़ज़ ख़राब है और काम में नहीं लिया जा सकता: {name}। जब तक आप इसे न हटाएँ, यह वैसा ही रखा जाएगा।',
  },
  'reference_papers.held_newer': {
    en: '{name} was saved by a newer version of the app. Reload the page to update. It is kept as it is.',
    hi: '{name} ऐप के नए संस्करण में सहेजी गई थी। अपडेट के लिए पृष्ठ फिर से लोड करें। यह वैसी ही रखी गई है।',
  },
  'reference_papers.no_name': { en: 'a paper without a name', hi: 'बिना नाम का काग़ज़' },

  // Coverage. {sent} counts the pages with the file's own text and the pages the advocate typed.
  'reference_papers.coverage_heading': { en: 'What will be used from each paper', hi: 'हर काग़ज़ से क्या लिया जाएगा' },
  'reference_papers.before_page': { en: '{sent} of {total} pages will be sent.', hi: '{total} में से {sent} पृष्ठ भेजे जाएँगे।' },
  'reference_papers.before_para': { en: '{sent} of {total} paragraphs will be sent.', hi: '{total} में से {sent} अनुच्छेद भेजे जाएँगे।' },
  'reference_papers.after_page': { en: '{sent} of {total} pages sent.', hi: '{total} में से {sent} पृष्ठ भेजे गए।' },
  'reference_papers.after_para': { en: '{sent} of {total} paragraphs sent.', hi: '{total} में से {sent} अनुच्छेद भेजे गए।' },
  'reference_papers.list_not_read': { en: 'Not read: {list}.', hi: 'नहीं पढ़े गए: {list}।' },
  'reference_papers.list_typed': { en: 'Typed in by you: {list}.', hi: 'आपके टाइप किए हुए: {list}।' },
  'reference_papers.list_not_needed': { en: 'Marked not needed: {list}.', hi: 'ज़रूरी नहीं माने गए: {list}।' },
  'reference_papers.list_left_out': { en: 'Left out by you: {list}.', hi: 'आपके छोड़े हुए: {list}।' },
  'reference_papers.list_and': { en: '{list} and {last}', hi: '{list} और {last}' },
  'reference_papers.list_range': { en: '{first} to {last}', hi: '{first} से {last}' },

  // The advocate's decisions on one page. {place} is "Page 12" or "Para 12" (reading.place.*).
  'reference_papers.type_in': { en: '{place}: type its text', hi: '{place}: इसका पाठ टाइप करें' },
  'reference_papers.typed_save': { en: 'Save the typed text', hi: 'टाइप किया पाठ सहेजें' },
  'reference_papers.typed_empty': { en: 'Type the text first or mark it not needed.', hi: 'पहले पाठ टाइप करें या इसे ज़रूरी नहीं चिह्नित करें।' },
  'reference_papers.mark_not_needed': { en: '{place}: not needed', hi: '{place}: ज़रूरी नहीं' },
  'reference_papers.leave_out': { en: '{place}: leave out', hi: '{place}: छोड़ दें' },
  'reference_papers.take_back': { en: '{place}: take this choice back', hi: '{place}: यह चुनाव वापस लें' },
  'reference_papers.take_back_typed': {
    en: 'Take this back? The text you typed for {place} is deleted.',
    hi: 'इसे वापस लें? {place} के लिए आपका टाइप किया पाठ मिट जाएगा।',
  },
  // translator: check
  'reference_papers.replace_typed': {
    en: 'Replace the text you typed for {place} with these words?',
    hi: '{place} के लिए आपके टाइप किए पाठ को इन शब्दों से बदलें?',
  },
  'reference_papers.set_aside': {
    en: 'The file was replaced. Check each earlier choice: use it again or delete it.',
    hi: 'फ़ाइल बदली गई है। पहले का हर चुनाव जाँचें: फिर से अपनाएँ या मिटाएँ।',
  },
  'reference_papers.use_again': { en: '{place}: use this choice again', hi: '{place}: यह चुनाव फिर से अपनाएँ' },
  'reference_papers.delete_choice': { en: '{place}: delete this choice', hi: '{place}: यह चुनाव मिटाएँ' },
  // Why a decision was refused. Hindi to be checked by a translator.
  'reference_papers.refusal_unknown_unit': { en: 'That page is not in this paper.', hi: 'वह पृष्ठ इस काग़ज़ में नहीं है।' },
  'reference_papers.refusal_unit_was_read': {
    en: 'This choice does not apply: the page has been read.',
    hi: 'यह चुनाव लागू नहीं होता: पृष्ठ पढ़ा जा चुका है।',
  },
  'reference_papers.refusal_unit_not_read': {
    en: 'This choice does not apply: the page was not read.',
    hi: 'यह चुनाव लागू नहीं होता: पृष्ठ पढ़ा नहीं गया था।',
  },
  'reference_papers.refusal_already_decided': {
    en: 'This page already has another choice. Take that choice back first.',
    hi: 'इस पृष्ठ पर पहले से दूसरा चुनाव है। पहले वह चुनाव वापस लें।',
  },

  // Why drafting waits.
  'reference_papers.block_heading': { en: 'Drafting waits for your reference papers', hi: 'मसौदा आपके संदर्भ काग़ज़ात की प्रतीक्षा में है' },
  'reference_papers.block_reading': { en: 'A paper is still being read.', hi: 'एक काग़ज़ अभी पढ़ा जा रहा है।' },
  'reference_papers.block_not_read': {
    en: '{name}: not read: {list}. Type the text, choose a better file or mark it not needed.',
    hi: '{name}: नहीं पढ़े गए: {list}। पाठ टाइप करें, बेहतर फ़ाइल चुनें या ज़रूरी नहीं चिह्नित करें।',
  },
  'reference_papers.block_set_aside': { en: '{name}: earlier choices to check: {count}.', hi: '{name}: जाँचने के लिए पहले के चुनाव: {count}।' },
  'reference_papers.block_file_needed': {
    en: '{name}: choose the file again on this device. Its text is not stored.',
    hi: '{name}: इस डिवाइस पर फ़ाइल फिर से चुनें। उसका पाठ सहेजा नहीं जाता।',
  },
  'reference_papers.block_held': { en: '{name}: this paper can\'t be used. Remove it or update the app.', hi: '{name}: यह काग़ज़ काम में नहीं लिया जा सकता। इसे हटाएँ या ऐप अपडेट करें।' },
  'reference_papers.block_show': { en: 'Show the papers', hi: 'काग़ज़ात दिखाएँ' },

  // translator: check
  'reference_papers.refusal_switched_off': {
    en: 'Reference papers are switched off. Turn them back on to save these words.',
    hi: 'संदर्भ काग़ज़ात बंद हैं। ये शब्द सहेजने के लिए इन्हें फिर से चालू करें।',
  },
  // translator: check
  'reference_papers.switched_off_not_added': {
    en: '{name} was not added. Reference papers were switched off while it was being read. Choose it again.',
    hi: '{name} नहीं जोड़ी गई। इसे पढ़े जाते समय संदर्भ काग़ज़ात बंद कर दिए गए थे। इसे फिर से चुनें।',
  },
  // translator: check
  'reference_papers.paper_removed_not_added': {
    en: '{name} was not added. The paper it was meant to replace was removed meanwhile.',
    hi: '{name} नहीं जोड़ी गई। जिस काग़ज़ की जगह इसे लगाना था, वह इस बीच हटा दिया गया था।',
  },
  // translator: check
  'reference_papers.too_many_pages': {
    en: 'This paper has {n} pages; the limit is {limit}.',
    hi: 'इस काग़ज़ में {n} पृष्ठ हैं; सीमा {limit} पृष्ठ है।',
  },
  // translator: check
  'reference_papers.refusal_earlier_file': {
    en: 'These words belong to the earlier file and cannot be saved to the file that replaced it.',
    hi: 'ये शब्द पहले की फ़ाइल के हैं और उस फ़ाइल में सहेजे नहीं जा सकते जिसने उसकी जगह ली है।',
  },
  // translator: check
  'reference_papers.typed_not_saved_earlier': {
    en: 'These words belong to the earlier file, so they were not saved. Keep editing to change them, or discard them.',
    hi: 'ये शब्द पहले की फ़ाइल के हैं, इसलिए सहेजे नहीं गए। बदलने के लिए संपादन जारी रखें या इन्हें छोड़ दें।',
  },
  'reference_papers.typed_not_saved_off': {
    en: 'Reference papers are switched off, so your typed words were not saved. They are kept while this draft is open and can be saved when reference papers are switched on again.',
    hi: 'संदर्भ काग़ज़ात बंद हैं, इसलिए आपके टाइप किए शब्द सहेजे नहीं गए। यह मसौदा खुला रहने तक वे रखे रहेंगे और संदर्भ काग़ज़ात फिर चालू होने पर सहेजे जा सकेंगे।',
  },
}
