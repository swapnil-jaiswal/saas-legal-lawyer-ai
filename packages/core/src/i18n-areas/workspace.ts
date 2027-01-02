// Workspace, app and their notices: the interface words of this area in English and Hindi. Every key starts with "workspace.".
// The Hindi text waits for a check by a native speaker.
// The English of every line is word for word what the screen said before it was translated. Nothing here is data: a
// draft title, a party name, a file name, a date, an annexure label and a value of the matter are never keys.
import type { UiCatalogue } from '../signaturesNext'

export const workspaceWords: UiCatalogue = {
  // The stage names of an open draft, and the names its links and headings go by.
  'workspace.label': { en: 'Workspace', hi: 'कार्यस्थान' },
  'workspace.tab.entry': { en: 'Brief', hi: 'सार' },
  'workspace.tab.preview': { en: 'Review masked text', hi: 'छिपाया गया पाठ देखें' },
  'workspace.tab.sections': { en: 'Draft', hi: 'मसौदा' },
  'workspace.tab.questions': { en: 'Draft', hi: 'मसौदा' },
  'workspace.tab.authorities': { en: 'Authorities', hi: 'नज़ीरें' },
  'workspace.tab.export': { en: 'Check and download', hi: 'जाँच और डाउनलोड' },

  // Closing a draft puts the drafts view back in front of the advocate, so the button
  // says where the press goes rather than what it does.
  'workspace.close': { en: 'Back to drafts', hi: 'मसौदों पर वापस' },
  'workspace.saving': { en: 'Saving…', hi: 'सहेजा जा रहा है…' },
  'workspace.opening': { en: 'Opening draft…', hi: 'मसौदा खुल रहा है…' },
  'workspace.load_failed': { en: 'This draft could not be read. Try again.', hi: 'यह मसौदा पढ़ा नहीं जा सका। फिर से कोशिश करें।' },
  'workspace.draft_missing': { en: 'This draft is no longer here.', hi: 'यह मसौदा अब यहाँ नहीं है।' },
  'workspace.close_unsaved': {
    en: 'Your last change was not saved. The draft is still open.',
    hi: 'आपका पिछला बदलाव सहेजा नहीं गया। मसौदा अभी भी खुला है।',
  },
  'workspace.try_again': { en: 'Try again', hi: 'फिर से कोशिश करें' },
  'workspace.close_without_saving': {
    en: 'Close without saving the last change',
    hi: 'पिछला बदलाव सहेजे बिना बंद करें',
  },
  'workspace.last_request_label': { en: 'Result of the last request', hi: 'पिछले अनुरोध का परिणाम' },

  // A draft this build cannot read, or whose type it does not know.
  'workspace.unreadable': {
    en: 'This draft was saved in a form this version cannot read. It is left exactly as it is and cannot be edited here. Update the app, or open another draft.',
    hi: 'यह मसौदा ऐसे रूप में सहेजा गया है जिसे ऐप का यह संस्करण पढ़ नहीं सकता। इसे जैसा है वैसा ही रखा गया है और यहाँ संपादित नहीं किया जा सकता। ऐप को अद्यतन करें, या कोई दूसरा मसौदा खोलें।',
  },
  'workspace.conflict_copy_kept': {
    en: 'The words you typed here that were not saved yet are kept in a draft of their own. Its title ends in "(conflict copy)".',
    hi: 'यहाँ आपने जो शब्द लिखे थे और जो अभी सहेजे नहीं गए थे, वे एक अलग मसौदे में रखे गए हैं। उसके शीर्षक के अंत में "(conflict copy)" है।',
  },
  'workspace.moved_to_copy': {
    en: 'This draft was deleted elsewhere. Your text was kept as a new draft, and you are working in that one.',
    hi: 'यह मसौदा कहीं और से हटा दिया गया। आपका पाठ एक नए मसौदे में रखा गया है, और आप उसी में काम कर रहे हैं।',
  },
  'workspace.changed_elsewhere': {
    en: 'This draft changed elsewhere. Your version was kept as a conflict copy, and you are now on the newer one.',
    hi: 'यह मसौदा कहीं और से बदल गया। आपका संस्करण टकराव की प्रतिलिपि के रूप में रखा गया है, और आप अब नए संस्करण पर हैं।',
  },

  // The names of the two documents a petition keeps. A name the definition itself carries is the type's own word.
  'workspace.document.petition': { en: 'Petition', hi: 'याचिका' },
  'workspace.document.stay': { en: 'Stay application', hi: 'स्थगन आवेदन' },

  // The questions panel of the Draft stage and the Authorities stage.
  'workspace.questions_heading': { en: 'Questions', hi: 'प्रश्न' },
  'workspace.check_citations': { en: 'Check citations', hi: 'हवाले जाँचें' },

  // The export of a draft whose type is not a version 1 document.
  'workspace.export.heading': { en: 'Export', hi: 'निर्यात' },
  'workspace.export.paper_size': { en: 'Paper size', hi: 'पेपर का आकार' },
  'workspace.export.checks_heading': { en: 'Before the file is written', hi: 'फ़ाइल लिखने से पहले' },
  'workspace.export.checks_label': { en: 'Export checks', hi: 'निर्यात की जाँचें' },
  'workspace.export.status.pass': { en: 'Pass', hi: 'ठीक' },
  'workspace.export.status.warn': { en: 'Warning', hi: 'चेतावनी' },
  'workspace.export.status.block': { en: 'Blocked', hi: 'रुका हुआ' },
  'workspace.export.blocked_note': {
    en: 'The file cannot be written until the blocked items above are cleared.',
    hi: 'जब तक ऊपर बताई रुकी हुई चीज़ें पूरी नहीं होतीं, तब तक फ़ाइल नहीं लिखी जा सकती।',
  },
  'workspace.export.file_name': { en: 'File name:', hi: 'फ़ाइल का नाम:' },
  'workspace.export.backup_first': { en: 'Back up first', hi: 'पहले बैकअप लें' },
  'workspace.export.download': { en: 'Download', hi: 'डाउनलोड करें' },
  'workspace.export.last_export': { en: 'Last export: {when}', hi: 'पिछला निर्यात: {when}' },
  'workspace.export.warnings_heading': {
    en: 'The file was written. It still needs this before you file it:',
    hi: 'फ़ाइल लिख दी गई। दायर करने से पहले यह अभी बाकी है:',
  },
  'workspace.export.warnings_label': { en: 'Export warnings', hi: 'निर्यात की चेतावनियाँ' },
  'workspace.export.warned_once': { en: '{text} This came up {count} time.', hi: '{text} यह {count} बार आया।' },
  'workspace.export.warned_many': { en: '{text} This came up {count} times.', hi: '{text} यह {count} बार आया।' },
  'workspace.export.backup_note': {
    en: 'Back up from the Backup view before you clear this browser. Nothing leaves this device.',
    hi: 'इस ब्राउज़र को साफ़ करने से पहले बैकअप दृश्य से बैकअप ले लें। कुछ भी इस डिवाइस से बाहर नहीं जाता।',
  },

  // What the drafting call answers, said on the workspace's own status line.
  // translator: check
  'workspace.msg.section_failed': { en: 'That section could not be drafted. Try again.', hi: 'वह खंड तैयार नहीं किया जा सका। फिर से कोशिश करें।' },
  // translator: check
  'workspace.msg.basis_missing_at': {
    en: 'A sworn paragraph has no basis yet: {places}. Choose a basis for each paragraph, then try again.',
    hi: 'शपथ वाले किसी अनुच्छेद का आधार अभी नहीं चुना गया है: {places}। हर अनुच्छेद का आधार चुनें, फिर दोबारा कोशिश करें।',
  },
  // translator: check
  'workspace.msg.basis_missing': {
    en: 'A sworn paragraph has no basis yet. Choose a basis for each paragraph of this section and, for the verification, of the facts and the affidavit. Then try again.',
    hi: 'शपथ वाले किसी अनुच्छेद का आधार अभी नहीं चुना गया है। इस खंड के हर अनुच्छेद का और सत्यापन के लिए तथ्यों तथा शपथपत्र के हर अनुच्छेद का आधार चुनें। फिर दोबारा कोशिश करें।',
  },
  // translator: check
  'workspace.msg.basis_missing_place': {
    en: '{section}, paragraph {n}',
    hi: '{section}, अनुच्छेद {n}',
  },
  // translator: check
  'workspace.msg.verification_hand_kept': {
    en: 'You changed this clause yourself, so it stays as it is. Check it against the paragraphs and correct it by hand.',
    hi: 'आपने यह वाक्य स्वयं बदला है, इसलिए यह जैसा है वैसा ही रहेगा। इसे अनुच्छेदों से मिलाकर देखें और हाथ से सुधारें।', // to confirm
  },
  // translator: check
  'workspace.msg.verification_basis_missing': {
    en: '{paragraph} has no basis yet. Choose a basis for every paragraph of the facts and the affidavit, then try again.',
    hi: '{paragraph} का आधार अभी नहीं चुना गया है। तथ्यों और शपथपत्र के हर अनुच्छेद का आधार चुनें, फिर दोबारा कोशिश करें।', // to confirm
  },
  // translator: check
  'workspace.msg.facts_not_read': {
    en: 'The facts could not be read out of the order and facts you entered. Try again.',
    hi: 'जो आदेश और तथ्य आपने लिखे थे, उनसे तथ्य पढ़े नहीं जा सके। फिर से कोशिश करें।',
  },
  'workspace.msg.no_register': {
    en: 'No party name is in the register yet, so no request can be sent.',
    hi: 'पक्ष रजिस्टर में अभी कोई नाम नहीं है, इसलिए कोई अनुरोध नहीं भेजा जा सकता।',
  },
  'workspace.msg.register_moved': {
    en: 'Nothing was sent. Names or hidden words were changed on another device, or this draft could not be read. Check the preview and send again.',
    hi: 'कुछ भी नहीं भेजा गया। किसी दूसरे उपकरण पर नाम या छिपाए गए शब्द बदले गए हैं, या यह ड्राफ़्ट पढ़ा नहीं जा सका। पूर्वावलोकन देखें और दोबारा भेजें।',
  },
  'workspace.msg.preview_out_of_date': {
    en: 'The matter or a marked passage changed after this preview was made. Make the preview again before sending.',
    hi: 'यह पूर्वावलोकन बनने के बाद मामला या कोई चिह्नित अंश बदल गया। भेजने से पहले पूर्वावलोकन फिर से बनाएँ।',
  },
  'workspace.msg.wait_for_extraction': {
    en: 'The facts are being read out of the order. Wait for that to finish, then send this section.',
    hi: 'आदेश से तथ्य पढ़े जा रहे हैं। उसके पूरा होने की प्रतीक्षा करें, फिर यह खंड भेजें।',
  },
  'workspace.msg.wait_for_section': {
    en: 'A section is being drafted. Wait for that to finish before the facts are read.',
    hi: 'एक खंड तैयार किया जा रहा है। तथ्य पढ़ने से पहले उसके पूरा होने की प्रतीक्षा करें।',
  },
  'workspace.msg.wait_to_send': {
    en: 'A section is being drafted. Wait for that to finish, then send this section.',
    hi: 'एक खंड तैयार किया जा रहा है। उसके पूरा होने की प्रतीक्षा करें, फिर यह खंड भेजें।',
  },
  'workspace.msg.section_drafted': { en: 'The section was drafted. Read it before you approve it.', hi: 'खंड तैयार हो गया। स्वीकृति देने से पहले उसे पढ़ लें।' },
  'workspace.msg.section_drafted_stale': {
    en: 'The section was drafted, but what it was drafted from changed meanwhile. Check it, or draft it again.',
    hi: 'खंड तैयार हुआ, पर इस बीच वह सामग्री बदल गई जिससे वह बना था। उसे जाँच लें, या फिर से तैयार करें।',
  },
  'workspace.msg.section_nothing_new': {
    en: 'Nothing new came back, so the section is as it was.',
    hi: 'कुछ नया नहीं आया, इसलिए खंड जैसा था वैसा ही है।',
  },
  'workspace.msg.confirm_fact_first': {
    en: 'Confirm at least one fact in the Brief step "Check facts and dates" first.',
    hi: 'पहले सार के “तथ्य और तारीखें जाँचें” चरण में कम से कम एक तथ्य की पुष्टि करें।',
  },
  'workspace.msg.open_entry_tab': { en: 'Open Check facts and dates', hi: '“तथ्य और तारीखें जाँचें” खोलें' },
  'workspace.msg.open_questions_tab': { en: 'Open the questions', hi: 'प्रश्न खोलें' },
  // Why every drafted paragraph was left out, on the Sections screen; each line sends the advocate to the question
  // that says the same in the questions panel of the Draft stage.
  'workspace.msg.left_out.no_fact': {
    en: 'A paragraph was left out because it gave no fact to stand on. See the questions in the Draft stage.',
    hi: 'एक अनुच्छेद छोड़ दिया गया क्योंकि उसने कोई ऐसा तथ्य नहीं दिया जिस पर वह टिक सके। मसौदा चरण के प्रश्न देखें।',
  },
  'workspace.msg.left_out.unknown_fact': {
    en: 'A paragraph was left out because it relied on a fact that is not confirmed in this matter. See the questions in the Draft stage.',
    hi: 'एक अनुच्छेद छोड़ दिया गया क्योंकि वह किसी ऐसे तथ्य पर आधारित था जिसकी इस मामले में पुष्टि नहीं है। मसौदा चरण के प्रश्न देखें।',
  },
  'workspace.msg.left_out.unsupported_date': {
    en: 'A paragraph was left out because it gave a date that your facts do not hold. See the questions in the Draft stage.',
    hi: 'एक अनुच्छेद छोड़ दिया गया क्योंकि उसमें ऐसी तिथि दी गई थी जो आपके तथ्यों में नहीं है। मसौदा चरण के प्रश्न देखें।',
  },
  'workspace.msg.left_out.unsupported_amount': {
    en: 'A paragraph was left out because it gave an amount that your facts do not hold. See the questions in the Draft stage.',
    hi: 'एक अनुच्छेद छोड़ दिया गया क्योंकि उसमें ऐसी राशि दी गई थी जो आपके तथ्यों में नहीं है। मसौदा चरण के प्रश्न देखें।',
  },
  'workspace.msg.left_out.unknown_token': {
    en: 'A paragraph was left out because it used a placeholder that this matter does not define. See the questions in the Draft stage.',
    hi: 'एक अनुच्छेद छोड़ दिया गया क्योंकि उसमें ऐसा प्लेसहोल्डर था जिसे यह मामला परिभाषित नहीं करता। मसौदा चरण के प्रश्न देखें।',
  },
  'workspace.msg.left_out.citation_not_listed': {
    en: 'A paragraph was left out because its citation is not on the authorities list. See the questions in the Draft stage.',
    hi: 'एक अनुच्छेद छोड़ दिया गया क्योंकि उसका हवाला नज़ीरों की सूची में नहीं है। मसौदा चरण के प्रश्न देखें।',
  },
  'workspace.msg.left_out.citation_marker': {
    en: 'A paragraph was left out because its citation could not be checked. See the questions in the Draft stage.',
    hi: 'एक अनुच्छेद छोड़ दिया गया क्योंकि उसके हवाले की जाँच नहीं हो सकी। मसौदा चरण के प्रश्न देखें।',
  },
  'workspace.msg.section_drafted_citation_one': {
    en: 'The section was drafted. 1 citation was taken out and the question waits in the Draft stage. Read it before you approve it.',
    hi: 'खंड तैयार हो गया। 1 हवाला हटाया गया और वह प्रश्न मसौदा चरण में है। स्वीकृति देने से पहले उसे पढ़ लें।',
  },
  'workspace.msg.section_drafted_citation_many': {
    en: 'The section was drafted. {count} citations were taken out and the questions wait in the Draft stage. Read it before you approve it.',
    hi: 'खंड तैयार हो गया। {count} हवाले हटाए गए और वे प्रश्न मसौदा चरण में हैं। स्वीकृति देने से पहले उसे पढ़ लें।',
  },
  'workspace.msg.section_drafted_stale_citation_one': {
    en: 'The section was drafted, but what it was drafted from changed meanwhile. 1 citation was taken out and the question waits in the Draft stage. Check it, or draft it again.',
    hi: 'खंड तैयार हुआ, पर इस बीच वह सामग्री बदल गई जिससे वह बना था। 1 हवाला हटाया गया और वह प्रश्न मसौदा चरण में है। उसे जाँच लें, या फिर से तैयार करें।',
  },
  'workspace.msg.section_drafted_stale_citation_many': {
    en: 'The section was drafted, but what it was drafted from changed meanwhile. {count} citations were taken out and the questions wait in the Draft stage. Check it, or draft it again.',
    hi: 'खंड तैयार हुआ, पर इस बीच वह सामग्री बदल गई जिससे वह बना था। {count} हवाले हटाए गए और वे प्रश्न मसौदा चरण में हैं। उसे जाँच लें, या फिर से तैयार करें।',
  },
  'workspace.export.citation_question_one': {
    en: 'A citation was taken out and its question is still open in the Draft stage. Add the judgment to the authorities list or take the reference out.',
    hi: 'एक हवाला हटाया गया और उसका प्रश्न अब भी मसौदा चरण में खुला है। निर्णय को नज़ीरों की सूची में जोड़ें या उसका उल्लेख हटाएँ।',
  },
  'workspace.export.citation_question_many': {
    en: '{count} citations were taken out and their questions are still open in the Draft stage. Add each judgment to the authorities list or take the reference out.',
    hi: '{count} हवाले हटाए गए और उनके प्रश्न अब भी मसौदा चरण में खुले हैं। हर निर्णय को नज़ीरों की सूची में जोड़ें या उसका उल्लेख हटाएँ।',
  },
  // The two ways to ask for another try, and the line that says the questions came back with no new draft. Each one is
  // a whole sentence, so they join under a line without being cut into words a language cannot follow.
  // What an extraction brought, counted from the answer itself.
  'workspace.msg.fact_one': { en: '1 fact', hi: '1 तथ्य' },
  'workspace.msg.facts_many': { en: '{count} facts', hi: '{count} तथ्य' },
  'workspace.msg.date_one': { en: '1 date', hi: '1 तिथि' },
  'workspace.msg.dates_many': { en: '{count} dates', hi: '{count} तिथियाँ' },
  'workspace.msg.added_both': { en: '{facts} and {dates} were added', hi: '{facts} और {dates} जोड़े गए' },
  'workspace.msg.added_one': { en: '{what} was added', hi: '{what} जोड़ा गया' },
  'workspace.msg.added_many': { en: '{what} were added', hi: '{what} जोड़े गए' },
  'workspace.msg.added_one_dates': { en: '{what} was added', hi: '{what} जोड़ी गई' },
  'workspace.msg.added_many_dates': { en: '{what} were added', hi: '{what} जोड़ी गईं' },
  'workspace.msg.check_one': {
    en: '{what}. Open Check facts and dates to check it.',
    hi: '{what}। जाँचने के लिए “तथ्य और तारीखें जाँचें” खोलें।',
  },
  'workspace.msg.check_many': {
    en: '{what}. Open Check facts and dates to check them.',
    hi: '{what}। जाँचने के लिए “तथ्य और तारीखें जाँचें” खोलें।',
  },
  'workspace.msg.try_again': { en: 'Try again.', hi: 'फिर से कोशिश करें।' },
  // The button on a section card reads "Draft this section" (stagesix_paper.draft_section); the sentence names it.
  'workspace.msg.try_generate': { en: 'Try Draft this section again.', hi: 'फिर से “यह खंड तैयार करें” दबाएँ।' },
  'workspace.msg.question_added_one': {
    en: '1 question was added to the questions in the Draft stage.',
    hi: 'मसौदा चरण के प्रश्नों में 1 प्रश्न जोड़ा गया।',
  },
  'workspace.msg.question_added_many': {
    en: '{count} questions were added to the questions in the Draft stage.',
    hi: 'मसौदा चरण के प्रश्नों में {count} प्रश्न जोड़े गए।',
  },
  'workspace.msg.answer_to_copy': {
    en: 'The answer was added to your conflict copy, because this draft now shows the other version.',
    hi: 'उत्तर आपकी टकराव प्रतिलिपि में जोड़ा गया, क्योंकि यह मसौदा अब दूसरा संस्करण दिखा रहा है।',
  },
  'workspace.msg.answer_gone': {
    en: 'The draft changed to another version while this was written, so the answer was not added.',
    hi: 'यह लिखे जाते समय मसौदा दूसरे संस्करण में बदल गया, इसलिए उत्तर नहीं जोड़ा गया।',
  },
  'workspace.msg.answer_not_written': {
    en: 'The answer could not be added to this draft, which is as it was. Try again.',
    hi: 'यह उत्तर इस मसौदे में नहीं जोड़ा जा सका, जो जैसा था वैसा ही है। फिर से कोशिश करें।',
  },
  'workspace.msg.extract_nothing_new': {
    en: 'No new facts or dates were added. Open Check facts and dates to check the text.',
    hi: 'कोई नया तथ्य या तिथि नहीं जोड़ी गई। पाठ जाँचने के लिए “तथ्य और तारीखें जाँचें” खोलें।',
  },

  // The authorities screen's own refusals.
  'workspace.msg.link_failed': { en: 'That link is not an Indian Kanoon judgment', hi: 'यह लिंक भारतीय कानून का निर्णय नहीं है' },
  'workspace.msg.doc_failed': { en: 'Lookup failed', hi: 'खोज विफल रही' },
  'workspace.msg.lookup_failed': { en: 'Lookup failed', hi: 'खोज विफल रही' },
  'workspace.msg.not_found': { en: 'That judgment was not found', hi: 'वह निर्णय नहीं मिला' },
  'workspace.msg.checks_failed': { en: 'The citation check could not be run. Try again.', hi: 'हवालों की जाँच नहीं चलाई जा सकी। फिर से कोशिश करें।' },
  'workspace.msg.already_running': {
    en: 'A check is already running. Wait for it to finish before starting another.',
    hi: 'एक जाँच पहले से चल रही है। दूसरी शुरू करने से पहले उसके पूरा होने की प्रतीक्षा करें।',
  },
  'workspace.msg.preview_failed': { en: 'The app could not prepare this claim to send.', hi: 'ऐप इस दावे को भेजने के लिए तैयार नहीं कर सका।' },
  'workspace.msg.preview_not_permitted': {
    en: 'The service permissions do not allow sending this passage to the model, so nothing would be sent.',
    hi: 'सेवा की अनुमतियाँ इस अंश को मॉडल तक भेजने की इजाज़त नहीं देतीं, इसलिए कुछ भी नहीं भेजा जाएगा।',
  },
  'workspace.msg.checking': {
    en: 'Checking the stored passages. This citation is decided once they are read.',
    hi: 'सहेजे गए अंश जाँचे जा रहे हैं। उनके पढ़े जाने पर ही इस हवाले का निर्णय होता है।',
  },
  'workspace.msg.passage_gone': {
    en: 'The passage this marker points at is no longer in the list of marked passages. Mark it again in the judgment to check this citation.',
    hi: 'जिस अंश की ओर यह चिह्न संकेत करता है वह अब चिह्नित अंशों की सूची में नहीं है। इस हवाले को जाँचने के लिए निर्णय में उसे फिर से चिह्नित करें।',
  },
  'workspace.msg.search_failed': { en: 'The search could not be made. Try again.', hi: 'खोज नहीं की जा सकी। फिर से कोशिश करें।' },

  // What autosave says when a write did not land.
  'workspace.msg.autosave_failed': {
    en: 'Your change was not saved. Your draft is as it was before. Try again.',
    hi: 'आपका बदलाव सहेजा नहीं गया। आपका मसौदा पहले जैसा ही है। फिर से कोशिश करें।',
  },
  'workspace.msg.autosave_copy_failed': {
    en: 'Your change was not saved: the conflict copy could not be written. This draft is as it was before. Try again.',
    hi: 'आपका बदलाव सहेजा नहीं गया: टकराव की प्रतिलिपि नहीं लिखी जा सकी। यह मसौदा पहले जैसा ही है। फिर से कोशिश करें।',
  },
  'workspace.msg.autosave_unreadable': {
    en: 'This draft was saved by a newer version of the app, so it cannot be opened here. It has not been changed.',
    hi: 'यह मसौदा ऐप के नए संस्करण ने सहेजा है, इसलिए यहाँ नहीं खोला जा सकता। इसे बदला नहीं गया है।',
  },
  // The draft moved on under this editor and words typed here still waited to be written: nothing was written and
  // nothing was taken up, so the words on screen stay exactly as typed until they are saved. What the save then does
  // with them depends on the change (written onto the record, one copy of their own, or a new draft), so the line
  // promises only what holds in every case: the words stay as typed and none of them is lost.
  'workspace.msg.autosave_elsewhere': {
    en: 'This draft was changed on another device. Your words stay as you typed them, and nothing you typed is lost.',
    hi: 'यह मसौदा किसी दूसरे उपकरण पर बदला गया। आपके शब्द जैसे लिखे थे वैसे ही रहेंगे, और आपका लिखा कुछ भी नहीं खोएगा।',
  },
  'workspace.msg.draft_gone': {
    en: 'This draft is no longer on this device, so it may have been deleted elsewhere. Your text was kept as a new draft, and you are now editing that copy.',
    hi: 'यह मसौदा अब इस डिवाइस पर नहीं है, इसलिए हो सकता है इसे कहीं और से हटाया गया हो। आपका पाठ एक नए मसौदे में रखा गया है, और अब आप उसी प्रतिलिपि को संपादित कर रहे हैं।',
  },
  'workspace.export.build_failed': {
    en: 'The file could not be put together. Check the draft and the template, then try again.',
    hi: 'फ़ाइल तैयार नहीं की जा सकी। मसौदा और प्रारूप जाँचें, फिर कोशिश करें।',
  },
  'workspace.export.index_blank': {
    en: 'The index leaves the page column blank, so nothing has to be updated in Word.',
    hi: 'अनुक्रमणिका में पृष्ठ वाला कॉलम खाली रहता है, इसलिए Word में कुछ भी अद्यतन नहीं करना पड़ता।',
  },

  // A contradiction the app found between a paragraph and the matter, said in the interface language. The values in
  // it — a date, an annexure label, a paragraph number, a role — are the matter's own and stay as they are.
  'workspace.contradiction.date_not_in_chronology': {
    en: 'This paragraph uses the date {date}, which the chronology does not list.',
    hi: 'यह अनुच्छेद {date} तिथि का प्रयोग करता है, जो तिथिक्रम में दर्ज नहीं है।',
  },
  'workspace.contradiction.party_role_mismatch': {
    en: 'This paragraph describes a party as the {claimed} but the register lists that party as the {registered}.',
    hi: 'यह अनुच्छेद एक पक्ष को {claimed} बताता है, पर रजिस्टर उस पक्ष को {registered} बताता है।',
  },
  'workspace.contradiction.annexure_unknown': {
    en: 'This paragraph calls the document {label}, which is not an annexure label under this template.',
    hi: 'यह अनुच्छेद उस दस्तावेज़ को {label} कहता है, जो इस प्रारूप में संलग्नक का चिह्न नहीं है।',
  },
  'workspace.contradiction.para_ref_unknown': {
    en: 'This paragraph refers to paragraph {ref}, which does not exist in the matter.',
    hi: 'यह अनुच्छेद अनुच्छेद {ref} का उल्लेख करता है, जो मामले में मौजूद नहीं है।',
  },
  'workspace.role.petitioner': { en: 'petitioner', hi: 'याचिकाकर्ता' },
  'workspace.role.respondent': { en: 'respondent', hi: 'प्रत्यर्थी' },
  'workspace.role.proforma_respondent': { en: 'proforma respondent', hi: 'प्रोफ़ॉर्मा प्रत्यर्थी' },
  'workspace.role.deponent': { en: 'deponent', hi: 'शपथकर्ता' },
  'workspace.role.other_person': { en: 'other person', hi: 'अन्य व्यक्ति' },

  // One line per annexure the report has something to say about. The label is the template's own and is a {label}.
  'workspace.annexure.not_attached': {
    en: '{label} is on the list, but no copy is attached. Attach a copy before the draft is downloaded.',
    hi: '{label} सूची में है, पर उसकी कोई प्रति संलग्न नहीं है। मसौदा डाउनलोड करने से पहले प्रति संलग्न करें।',
  },
  'workspace.annexure.scanned_not_read': {
    en: '{label} is attached as a scanned file, so its text could not be read. Check the page it belongs to by hand.',
    hi: '{label} स्कैन की गई फ़ाइल के रूप में संलग्न है, इसलिए उसका पाठ पढ़ा नहीं जा सका। जिस पृष्ठ का यह है उसे हाथ से जाँच लें।',
  },
  'workspace.annexure.referenced_not_listed': {
    en: 'The text refers to {label}, which is not on the annexure list. Add it to the list with its copy, or take the reference out of the text.',
    hi: 'पाठ में {label} का उल्लेख है, जो संलग्नक सूची में नहीं है। उसे उसकी प्रति के साथ सूची में जोड़ें, या पाठ से उसका उल्लेख हटा दें।',
  },
  'workspace.annexure.listed_not_referenced': {
    en: '{label} is on the annexure list, but no section refers to it. Refer to it in the text, or take it off the list.',
    hi: '{label} संलग्नक सूची में है, पर किसी खंड में उसका उल्लेख नहीं है। पाठ में उसका उल्लेख करें, या उसे सूची से हटा दें।',
  },

  // The app's own frame: the navigation landmark that every screen goes from page to page through, and its notices.
  'workspace.citation_unknown': { en: 'citation not on the list', hi: 'यह हवाला सूची में नहीं है' },
  // A party's stand-in mark still in double brackets in a stored paragraph: shown as words, never as raw code.
  'workspace.hidden_name': { en: 'Hidden name {n}', hi: 'छिपा नाम {n}', // translator: check
  },
  'workspace.nav.main': { en: 'Main', hi: 'मुख्य' },
  'workspace.app.usage_unavailable': {
    en: 'The relay cannot check your usage right now. Your drafts are safe on this device.',
    hi: 'रिले अभी आपका उपयोग नहीं जाँच सकता। आपके मसौदे इस डिवाइस पर सुरक्षित हैं।',
  },
  'workspace.app.part_of_backup_lost': {
    en: 'The backup was restored only in part: not every draft could be saved. The rest are on this device.',
    hi: 'बैकअप केवल आंशिक रूप से वापस आया: हर मसौदा सहेजा नहीं जा सका। बाकी इस डिवाइस पर हैं।',
  },
  'workspace.app.checking_account': { en: 'Checking your account…', hi: 'आपका खाता जाँचा जा रहा है…' },
  'workspace.app.account_unchecked': {
    en: 'Your account could not be checked with the office. Check the connection, then try again.',
    hi: 'कार्यालय से आपका खाता जाँचा नहीं जा सका। कनेक्शन जाँचें, फिर दोबारा कोशिश करें।',
  },
  'workspace.app.deleted_elsewhere': {
    en: 'This draft was deleted in another tab or on another device. Your change was not saved.',
    hi: 'यह मसौदा किसी दूसरे टैब में या किसी दूसरे उपकरण पर हटा दिया गया। आपका बदलाव सहेजा नहीं गया।', // translator: check
  },
  'workspace.app.first_draft_note': {
    en: 'Every output is a first draft. Read it through and check it before you rely on it.',
    hi: 'हर नतीजा एक पहला मसौदा है। उस पर भरोसा करने से पहले उसे पूरा पढ़ें और जाँच लें।',
  },
  'workspace.app.sign_in_heading': { en: 'Sign in to Arzi', hi: 'Arzi में साइन इन करें' },
  'workspace.app.google_sign_in_failed': {
    en: 'Google sign-in could not start. Check the connection and reload the page.',
    hi: 'Google से साइन इन शुरू नहीं हो सका। कनेक्शन जाँचें और पेज फिर से लोड करें।',
  },
  // The banner lines useDrafts keeps in English; the screen finds them by that line.
  'workspace.drafts.store_unavailable': {
    en: 'The drafts saved on this device could not be opened. Try again.',
    hi: 'इस डिवाइस पर सहेजे गए मसौदे खोले नहीं जा सके। फिर कोशिश करें।',
  },
  'workspace.drafts.list_unreadable': {
    en: 'The drafts on this device could not be read. Try again.',
    hi: 'इस डिवाइस के मसौदे पढ़े नहीं जा सके। फिर कोशिश करें।',
  },
  'workspace.drafts.new_draft_lost': {
    en: 'Your new draft could not be saved. Try again.',
    hi: 'आपका नया मसौदा सहेजा नहीं जा सका। फिर कोशिश करें।',
  },
  'workspace.drafts.delete_failed': {
    en: 'The draft could not be deleted. Try again.',
    hi: 'मसौदा हटाया नहीं जा सका। फिर कोशिश करें।',
  },
  'workspace.drafts.draft_changed': {
    en: 'This draft changed after you opened it. Look at the new version, then delete again.',
    hi: 'आपके खोलने के बाद यह मसौदा बदल गया। नया रूप देख लें, फिर दोबारा हटाएँ।',
  },
}
