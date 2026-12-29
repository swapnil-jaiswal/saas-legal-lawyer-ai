// The words of the case register. Keys start with "case_register.". The English is plain text for a first-time advocate.
// The Hindi is best effort and is waiting for a practising advocate's check before it is shown to users; change any
// Hindi value the advocate corrects, but keep every key and every {placeholder}.
// Owner after the contracts commit: piece W3; other pieces ask for a key and never add one.
import type { UiCatalogue } from '../signaturesNext'

export const caseRegisterWords: UiCatalogue = {
  'case_register.open': { en: 'Case register', hi: 'मुकदमे का रजिस्टर' },
  'case_register.add_to_case': { en: 'Add to a case', hi: 'किसी मुकदमे में जोड़ें' },
  'case_register.take_out': { en: 'Take out of this case', hi: 'इस मुकदमे से निकालें' },
  'case_register.take_out_undo': { en: 'Put back into this case', hi: 'इस मुकदमे में वापस रखें' },
  'case_register.join_confirm_one': {
    en: "Join '{paper}' to the case '{case}' with 1 paper",
    hi: "'{paper}' को मुकदमे '{case}' में जोड़ें, जिसमें 1 मसौदा है",
  },
  'case_register.join_confirm': {
    en: "Join '{paper}' to the case '{case}' with {count} papers",
    hi: "'{paper}' को मुकदमे '{case}' में जोड़ें, जिसमें {count} मसौदे हैं",
  },
  // The count beside a case in the join list: the same unit as the join button below.
  'case_register.paper_count_one': { en: '1 paper', hi: '1 मसौदा' },
  'case_register.paper_count_many': { en: '{count} papers', hi: '{count} मसौदे' },
  // translator: check
  'case_register.nothing_to_give': {
    en: 'This paper has no confirmed facts or dates to give.',
    hi: 'इस मसौदे में देने के लिए कोई पुष्ट तथ्य या तारीख नहीं है।',
  },
  'case_register.start_case': { en: 'Start a new case', hi: 'नया मुकदमा शुरू करें' },
  'case_register.case_name': { en: 'Name of the case', hi: 'मुकदमे का नाम' },
  'case_register.missing': {
    en: 'The register of this case is not on this device. Sync first.',
    hi: 'इस मुकदमे का रजिस्टर इस डिवाइस पर नहीं है। पहले सिंक करें।',
  },
  'case_register.last_synced': { en: 'Register last synced {when}', hi: 'रजिस्टर पिछली बार {when} को सिंक हुआ' },
  'case_register.add_to_register': { en: 'Add to case register', hi: 'मुकदमे के रजिस्टर में जोड़ें' },
  'case_register.new_entry': { en: 'New entry', hi: 'नई प्रविष्टि' },
  'case_register.new_version': { en: 'Change this entry', hi: 'यह प्रविष्टि बदलें' },
  'case_register.withdraw': { en: 'Take off the list', hi: 'सूची से हटाएँ' },
  'case_register.history': { en: 'Earlier versions', hi: 'पहले के रूप' },
  'case_register.save': { en: 'Save', hi: 'सहेजें' },
  'case_register.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'case_register.kind.fact': { en: 'Fact', hi: 'तथ्य' },
  'case_register.kind.date': { en: 'Date', hi: 'तारीख' },
  'case_register.kind.order': { en: 'Order', hi: 'आदेश' },
  'case_register.field.text': { en: 'Words', hi: 'शब्द' },
  'case_register.field.date': { en: 'Date', hi: 'तारीख' },
  'case_register.field.as_on': { en: 'True as on', hi: 'इस तारीख को सही' },
  'case_register.field.standing': { en: 'Standing', hi: 'स्थिति' },
  'case_register.field.document': { en: 'Source document', hi: 'स्रोत दस्तावेज़' },
  'case_register.field.paragraph': { en: 'Paragraph', hi: 'पैराग्राफ' },
  'case_register.field.page': { en: 'Page', hi: 'पृष्ठ' },
  'case_register.field.who': { en: 'By whom', hi: 'किसने' },
  'case_register.field.where': { en: 'Where', hi: 'कहाँ' },
  'case_register.field.court': { en: 'Court', hi: 'न्यायालय' },
  'case_register.field.reference': { en: 'Reference', hi: 'संदर्भ' },
  'case_register.field.reason': { en: 'Reason for the change', hi: 'बदलाव का कारण' },
  'case_register.standing.ours': { en: 'Our fact', hi: 'हमारा तथ्य' },
  'case_register.standing.admitted': { en: 'Admitted by the other side', hi: 'दूसरे पक्ष ने माना' },
  'case_register.standing.other_side_says': { en: 'The other side says', hi: 'दूसरा पक्ष कहता है' },
  'case_register.standing.disputed': { en: 'Disputed', hi: 'विवादित' },
  'case_register.reason.corrected': { en: 'The earlier words were wrong', hi: 'पहले के शब्द गलत थे' },
  'case_register.reason.later': { en: 'Things have changed since', hi: 'तब से स्थिति बदली है' },
  'case_register.reason.varied_by_order': { en: 'An order changed the position', hi: 'आदेश से स्थिति बदली' },
  'case_register.reason.withdrawn': { en: 'Taken off the list', hi: 'सूची से हटाया गया' },
  'case_register.order_state.in_force': { en: 'In force', hi: 'प्रभावी' },
  'case_register.order_state.stayed': { en: 'Stayed', hi: 'स्थगित' },
  'case_register.order_state.modified': { en: 'Modified', hi: 'संशोधित' },
  'case_register.order_state.set_aside': { en: 'Set aside', hi: 'अपास्त' },
  'case_register.approved_on': { en: 'Approved by you on {date}', hi: 'आपने {date} को मंज़ूर किया' },
  'case_register.source_paper': { en: 'From the paper {title}', hi: 'मसौदे {title} से' },
  'case_register.unreadable': { en: 'Cannot be read in full', hi: 'पूरा पढ़ा नहीं जा सकता' },
  'case_register.conflict': {
    en: 'Two devices changed this entry. Settle it first.',
    hi: 'दो डिवाइसों ने यह प्रविष्टि बदली। पहले इसे तय करें।',
  },
  'case_register.conflict_pick': { en: 'Use these words', hi: 'ये शब्द रखें' },
  'case_register.conflict_type': { en: 'Type other words', hi: 'दूसरे शब्द लिखें' },
  'case_register.look_alike': {
    en: 'This looks like an entry already in the register.',
    hi: 'यह रजिस्टर की एक प्रविष्टि जैसा दिखता है।',
  },
  'case_register.look_alike.same': { en: 'Same item', hi: 'वही बात' },
  'case_register.look_alike.version': { en: 'New version of it', hi: 'उसी का नया रूप' },
  'case_register.look_alike.new': { en: 'A different item', hi: 'अलग बात' },
  'case_register.names_found': {
    en: 'Hide these names in every paper of the case',
    hi: 'मुकदमे के हर मसौदे में ये नाम छिपाएँ',
  },
  'case_register.delete': { en: 'Delete this case', hi: 'यह मुकदमा मिटाएँ' },
  'case_register.delete_confirm': {
    en: "Delete the register of '{case}' with {entries} entries and unlink {papers} papers on all devices? The papers stay.",
    hi: "'{case}' का रजिस्टर मिटाएँ (प्रविष्टियाँ: {entries}) और सभी डिवाइसों पर मसौदे अलग करें (मसौदे: {papers})? मसौदे बने रहेंगे।",
  },
  'case_register.take_heading': { en: 'From the case register', hi: 'मुकदमे के रजिस्टर से' },
  'case_register.take_intro': {
    en: 'What you tick here will be used as a confirmed fact of this paper. A ticked date goes into the list of dates as it stands.',
    hi: 'यहाँ आप जिस पर निशान लगाएँगे वह इस मसौदे का पुष्ट तथ्य माना जाएगा। निशान लगी तारीख जैसी है वैसी तारीखों की सूची में जाएगी।',
  },
  'case_register.take_as_on': { en: 'True as on {date}. Is it still so?', hi: '{date} को सही था। क्या अब भी ऐसा है?' },
  'case_register.take_not_yet': { en: 'In this paper, not yet in the register', hi: 'इस मसौदे में है पर रजिस्टर में नहीं' },
  'case_register.take_order_impugned': {
    en: 'Use as the impugned order of this paper',
    hi: 'इसे इस मसौदे का आक्षेपित आदेश बनाएँ',
  },
  'case_register.take_order_date': { en: 'Use as a row in the list of dates', hi: 'इसे तारीखों की सूची में रखें' },
  'case_register.take_order_held': {
    en: 'This paper already has an order: {order}',
    hi: 'इस मसौदे में पहले से एक आदेश है: {order}',
  },
  'case_register.take_changed': {
    en: 'This entry has changed. Read the new words and tick it again.',
    hi: 'यह प्रविष्टि बदल गई है। नए शब्द पढ़कर फिर निशान लगाएँ।',
  },
  'case_register.refused.other_side_says': {
    en: 'The other side says this, so it cannot be taken as your fact.',
    hi: 'यह दूसरे पक्ष का कथन है इसलिए इसे अपना तथ्य नहीं बनाया जा सकता।',
  },
  'case_register.refused.disputed': {
    en: 'This point is disputed, so it cannot be taken as a fact.',
    hi: 'यह बात विवादित है इसलिए इसे तथ्य नहीं बनाया जा सकता।',
  },
  'case_register.refused.withdrawn': { en: 'This entry was taken off the list.', hi: 'यह प्रविष्टि सूची से हटाई गई है।' },
  'case_register.flags_heading': { en: 'Changed in the case register', hi: 'मुकदमे के रजिस्टर में बदला' },
  'case_register.flag.paper_words': { en: 'Words in this paper', hi: 'इस मसौदे के शब्द' },
  'case_register.flag.register_words': { en: 'Words in the register', hi: 'रजिस्टर के शब्द' },
  'case_register.flag.use_new': { en: 'Use the new words', hi: 'नए शब्द रखें' },
  'case_register.flag.keep': { en: "Keep this paper's words", hi: 'इस मसौदे के शब्द रखें' },
  'case_register.flag.add_new': { en: 'Add the new fact beside the old one', hi: 'नया तथ्य पुराने के साथ जोड़ें' },
  'case_register.flag.take_out': { en: 'Take this fact out of the paper', hi: 'यह तथ्य मसौदे से निकालें' },
  'case_register.flag.settle': { en: 'Open the register to settle it', hi: 'तय करने के लिए रजिस्टर खोलें' },
  'case_register.flag.filed': {
    en: 'This paper is filed. Consider whether a correction needs to be moved.',
    hi: 'यह मसौदा दाखिल हो चुका है। सोचें कि क्या सुधार की अर्जी देनी है।',
  },
  'case_register.own_words': { en: 'Also put this in the case register?', hi: 'क्या इसे मुकदमे के रजिस्टर में भी डालें?' },
  'case_register.own_words_no': { en: 'No', hi: 'नहीं' },
  'case_register.papers_heading': { en: 'Papers of this case', hi: 'इस मुकदमे के मसौदे' },
  'case_register.purpose': { en: 'What this paper is for', hi: 'यह मसौदा किसलिए है' },
  'case_register.relief': { en: 'Relief sought', hi: 'माँगी गई राहत' },
  'case_register.filed.as_it_stands': { en: 'Filed as it stands in Arzi', hi: 'जैसा अर्ज़ी में है वैसा ही दाखिल' },
  'case_register.filed.changed_after_download': { en: 'Changed after download', hi: 'डाउनलोड के बाद बदला गया' },
  'case_register.filed.not_set': { en: 'Not marked', hi: 'निशान नहीं लगा' },
  'case_register.paper.removed': { en: 'Removed', hi: 'हटाया गया' },
  'case_register.paper.taken_out': { en: 'No longer in this case', hi: 'अब इस मुकदमे में नहीं' },
  'case_register.paper.conflict_copy': { en: 'Conflict copy', hi: 'टकराव की प्रति' },
  'case_register.paper.holds_corrected': {
    en: 'Filed with words that were corrected later',
    hi: 'ऐसे शब्दों के साथ दाखिल जो बाद में सुधारे गए',
  },
  'case_register.error.not_saved': {
    en: 'The register could not be saved. Try again.',
    hi: 'रजिस्टर सहेजा नहीं जा सका। फिर कोशिश करें।',
  },
  // translator: check
  'case_register.error.not_read': {
    en: 'The register could not be read. Try again.',
    hi: 'रजिस्टर पढ़ा नहीं जा सका। फिर कोशिश करें।',
  },
  // translator: check
  'case_register.error.not_synced': {
    en: 'The register could not be synced. Try again.',
    hi: 'रजिस्टर सिंक नहीं हो सका। फिर कोशिश करें।',
  },
  // The register starts on this device alone; Drive sync follows when its answer comes.
  'case_register.start_without_drive': {
    en: 'Drive is not connected yet. The register starts on this device. Drive will follow.',
    hi: 'ड्राइव अभी जुड़ा नहीं है। रजिस्टर इसी डिवाइस पर शुरू होता है और ड्राइव बाद में जुड़ जाएगा।',
  },
  'case_register.error.entry_limit': {
    en: 'A case holds at most {max} entries. This one has {count}.',
    hi: 'एक मुकदमे में अधिकतम {max} प्रविष्टियाँ हो सकती हैं। इसमें {count} हैं।',
  },
  'case_register.error.empty': { en: 'Write the words of the entry.', hi: 'प्रविष्टि के शब्द लिखें।' },
  'case_register.error.no_reason': { en: 'Choose a reason for the change.', hi: 'बदलाव का कारण चुनें।' },
  'case_register.error.version_limit': {
    en: 'An entry holds at most {max} versions. This one has {count}.',
    hi: 'एक प्रविष्टि में अधिकतम {max} रूप हो सकते हैं। इसमें {count} हैं।',
  },
  // translator: check
  'case_register.error.unknown_entry': { en: 'This entry is no longer in the register.', hi: 'यह प्रविष्टि अब रजिस्टर में नहीं है।' },
  // translator: check
  'case_register.error.other_kind': {
    en: 'This change is for a different kind of entry.',
    hi: 'यह बदलाव दूसरी तरह की प्रविष्टि का है।',
  },
  // translator: check
  'case_register.error.deleted': { en: 'This case was deleted.', hi: 'यह मुकदमा मिटाया गया है।' },
  // translator: check
  'case_register.reason_needed': {
    en: 'A reason is needed to save a change.',
    hi: 'बदलाव सहेजने के लिए कारण ज़रूरी है।',
  },
  'case_register.error.no_standing': { en: 'Choose a standing.', hi: 'स्थिति चुनें।' },
  'case_register.error.no_source': { en: 'Say where this comes from.', hi: 'बताएँ कि यह कहाँ से है।' },
  'case_register.error.no_by_whom': { en: 'Say by whom and where.', hi: 'बताएँ कि किसने और कहाँ।' },
  // translator: check
  'case_register.not_restored_off': {
    en: 'This backup also holds a case register. It was not restored, because the case register is switched off. Keep the backup file.',
    hi: 'इस बैकअप में मुकदमे का रजिस्टर भी है। रजिस्टर बंद है, इसलिए उसे वापस नहीं लाया गया। बैकअप फ़ाइल सँभालकर रखें।',
  },
  // translator: check
  'case_register.not_freed': {
    en: 'The case was deleted. Papers that could not be changed and still name it: {count}. Open each one to join or start another case.',
    hi: 'मुकदमा हटा दिया गया। जो काग़ज़ बदले नहीं जा सके और अब भी इसे दिखाते हैं: {count}। दूसरा मुकदमा चुनने या शुरू करने के लिए हर एक को खोलें।',
  },
  // translator: check
  'case_register.start_unread': {
    en: 'The case register could not be read. What you tick will be copied without links to it.',
    hi: 'मुकदमे का रजिस्टर पढ़ा नहीं जा सका। आप जो चुनेंगे वह उससे जुड़े बिना कॉपी होगा।',
  },
  // translator: check
  'case_register.read_again': { en: 'Try again', hi: 'फिर कोशिश करें' },
  'case_register.stays_deleted': {
    en: 'Deleted case registers in the backup that stay deleted: {count}',
    hi: 'बैकअप के हटाए गए रजिस्टर जो हटे ही रहेंगे: {count}',
  },
  // translator: check
  'case_register.restored': {
    en: 'Restored {count} case registers from the backup',
    hi: 'बैकअप से वापस लाए गए रजिस्टर: {count}',
  },
  // translator: check
  'case_register.order_finality.final': { en: 'Final', hi: 'अंतिम' },
  // translator: check
  'case_register.order_finality.interim': { en: 'Interim', hi: 'अंतरिम' },
  // translator: check
  'case_register.order_finality.not_known': { en: 'Not known', hi: 'ज्ञात नहीं' },
  // translator: check
  'case_register.order_state.not_known': { en: 'Not known', hi: 'ज्ञात नहीं' },
  // translator: check
  'case_register.field.finality': { en: 'Final or interim', hi: 'अंतिम या अंतरिम' },
  // translator: check
  'case_register.field.order_state': { en: 'State of the order', hi: 'आदेश की स्थिति' },
  // translator: check
  'case_register.field.source_date': { en: 'Date of the paper', hi: 'मसौदे की तारीख' },
  // translator: check
  'case_register.flag.standing': {
    en: 'In the register this is now disputed or something the other side says.',
    hi: 'रजिस्टर में अब यह विवादित है या दूसरा पक्ष ऐसा कहता है।',
  },
  // translator: check
  'case_register.take_order_none': { en: 'Do not use in this paper', hi: 'इस मसौदे में उपयोग न करें' },
  // translator: check
  'case_register.settle_first': { en: 'Settle it first', hi: 'पहले इसे तय करें' },
  // translator: check
  'case_register.device.this': { en: 'This device', hi: 'यह डिवाइस' },
  // translator: check
  'case_register.device.other': { en: 'Another device', hi: 'दूसरा डिवाइस' },
  // translator: check
  'case_register.deleted': {
    en: 'This case was deleted. Its papers are still in your drafts and you can add them to another case.',
    hi: 'यह मुकदमा मिटाया गया है। इसके मसौदे अब भी आपके मसौदों में हैं और आप इन्हें किसी दूसरे मुकदमे में जोड़ सकते हैं।',
  },
  // translator: check
  'case_register.take_into_paper': { en: 'Put these into this paper', hi: 'इन्हें इस मसौदे में डालें' },
  // translator: check
  'case_register.back_to_paper': { en: 'Back to this paper', hi: 'इस मसौदे पर वापस' },
  // translator: check
  'case_register.send_unread': {
    en: 'The register of this case is still loading or could not be read, so nothing was sent. Try again.',
    hi: 'इस मुकदमे का रजिस्टर अभी पढ़ा जा रहा है या पढ़ा नहीं जा सका, इसलिए कुछ नहीं भेजा गया। फिर कोशिश करें।',
  },
  // translator: check
  'case_register.name_added': {
    en: 'A name from the case register was added to the hidden words of this paper: {names}',
    hi: 'मुकदमे के रजिस्टर का एक नाम इस मसौदे के छिपे शब्दों में जोड़ा गया: {names}',
  },
  // translator: check
  'case_register.name_not_saved': {
    en: 'A name from the case register could not be added to the hidden words of this paper, so nothing was sent. Try again.',
    hi: 'मुकदमे के रजिस्टर का एक नाम इस मसौदे के छिपे शब्दों में नहीं जोड़ा जा सका, इसलिए कुछ नहीं भेजा गया। फिर कोशिश करें।',
  },
}
