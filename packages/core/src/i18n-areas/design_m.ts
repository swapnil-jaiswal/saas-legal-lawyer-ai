// Interface words added by design piece M (stages 3 to 6). Every key holds English and Hindi.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designMWords: UiCatalogue = {
  'design_m.review_masked_text': { en: 'Check what will be sent', hi: 'जो भेजा जाएगा उसे जाँचें' },
  'design_m.add_party': { en: 'Add a party', hi: 'एक पक्षकार जोड़ें' },
  'design_m.party_register': { en: 'Party register', hi: 'पक्षकार रजिस्टर' },
  // Phone check and download: the red verdict panel names each blocker with its repair button, and the notes
  // card folds behind its count while the file is blocked.
  'design_m.blockers_label': { en: 'To fix before Download', hi: 'डाउनलोड से पहले ठीक करने की बातें' },
  'design_m.repair_in': { en: 'Repair in {tab}', hi: '{tab} में ठीक करें' },
  'design_m.optional_items_one': { en: '1 optional item', hi: '1 वैकल्पिक बात' },
  'design_m.optional_items_many': { en: '{count} optional items', hi: '{count} वैकल्पिक बातें' },

  // Phone round, piece B: the reading view, the paragraph editor and the citation marks in it.
  // The paper's way to the first section that waits for approval.
  'design_m.review_section': { en: 'Review {section}', hi: '{section} की समीक्षा करें' },
  // Approve pressed while a paragraph of that section is still open in its editor.
  'design_m.approve_wait_editor': {
    en: 'Save or cancel the paragraph you are changing before you approve {section}.',
    hi: '{section} स्वीकृत करने से पहले, जिस अनुच्छेद को आप बदल रहे हैं उसे सहेजें या रद्द करें।',
  },
  'design_m.go_to_open_paragraph': { en: 'Go to the paragraph', hi: 'अनुच्छेद पर जाएँ' },
  // Save found a citation mark of the stored paragraph gone or broken in the box.
  'design_m.cite_gone': {
    en: 'A citation in this paragraph is gone or broken: {name}. Nothing is saved until you choose.',
    hi: 'इस अनुच्छेद का एक उद्धरण हट गया है या टूट गया है: {name}। आपके चुनने तक कुछ सहेजा नहीं जाएगा।',
  },
  'design_m.cite_put_back': { en: 'Put it back', hi: 'वापस लगाएँ' },
  'design_m.cite_remove': { en: 'Remove citation', hi: 'उद्धरण हटाएँ' },
  'design_m.cite_put_back_done': {
    en: 'The citation is back in the box. Check where it stands, then save.',
    hi: 'उद्धरण बॉक्स में वापस लग गया है। देख लें कि वह सही जगह है, फिर सहेजें।',
  },
  'design_m.cites_in_paragraph': { en: 'Citations in this paragraph:', hi: 'इस अनुच्छेद के उद्धरण:' },
  // Review 16: Save checks the citations of the box and names each problem; it never changes the words itself.
  'design_m.cite_check': {
    en: 'Not saved. Check the citations in this paragraph:',
    hi: 'सहेजा नहीं गया। इस अनुच्छेद के उद्धरण जाँचें:',
  },
  'design_m.cite_problem_gone': {
    en: '{name}: its citation code is no longer whole in the box.',
    hi: '{name}: इसका उद्धरण कोड अब बॉक्स में पूरा नहीं है।',
  },
  'design_m.cite_problem_malformed': {
    en: 'Broken citation code: “{code}”.',
    hi: 'टूटा हुआ उद्धरण कोड: “{code}”।',
  },
  'design_m.cite_problem_malformed_named': {
    en: '{name}: broken citation code “{code}”.',
    hi: '{name}: टूटा हुआ उद्धरण कोड “{code}”।',
  },
  'design_m.cite_problem_unknown_passage': {
    en: '{name}: “{code}” is not a passage on the Authorities list.',
    hi: '{name}: “{code}” नज़ीरों की सूची का कोई अंश नहीं है।',
  },
  'design_m.cite_problem_unknown_authority': {
    en: '“{code}” names no authority on the Authorities list.',
    hi: '“{code}” नज़ीरों की सूची की किसी नज़ीर का नाम नहीं है।',
  },
  'design_m.cite_keep_editing': { en: 'Keep editing', hi: 'बदलाव जारी रखें' },
  'design_m.cite_undo_changes': { en: 'Undo my changes to this paragraph', hi: 'इस अनुच्छेद में मेरे बदलाव पलटें' },
  // Asked once before "Undo my changes to this paragraph" replaces the words (review 17).
  'design_m.cite_undo_ask': {
    en: 'Undo all your changes to this paragraph?',
    hi: 'इस अनुच्छेद में आपके सभी बदलाव पलटें?',
  },
  'design_m.cite_save_without': { en: 'Save without {name}', hi: '{name} के बिना सहेजें' },
  'design_m.cite_undone': {
    en: 'The paragraph is back as it was saved.',
    hi: 'अनुच्छेद वैसा ही वापस है जैसा सहेजा गया था।',
  },
  // The closed "More choices" fold of the new draft form: what the draft will be, in one quiet line.
  'design_m.more_choices_summary': { en: '{paper} · {language}', hi: '{paper} · भाषा: {language}' },
  // A search extract on a phone: three lines, then this word opens the rest, and this one folds it back.
  'design_m.more': { en: 'More', hi: 'और दिखाएँ' },
  'design_m.less': { en: 'Less', hi: 'कम दिखाएँ' },
  // The send sheet: a word typed into "Word or name to hide" and not yet hidden keeps Confirm and send off.
  'design_m.word_waits': {
    en: 'Hide this word or clear the box before sending.',
    hi: 'भेजने से पहले यह शब्द छिपाएँ या बॉक्स खाली करें।',
  },
  // Phone round, piece E: the case header's way back to Dates due, and one date line a row on Due.
  'design_m.back_due': { en: 'Dates due', hi: 'देय तिथियाँ' },
  'design_m.back_due_label': { en: 'Back to Dates due', hi: 'देय तिथियों पर वापस' },
  'design_m.due_work': { en: 'Work due {date}', hi: 'काम की अंतिम तारीख {date}' },
  'design_m.due_in_days': { en: 'in {days} days', hi: '{days} दिन में' },
  'design_m.due_today': { en: 'today', hi: 'आज' },
  'design_m.due_tomorrow': { en: 'tomorrow', hi: 'कल' },
  'design_m.dates_title': { en: 'Dates: {title}', hi: 'तारीखें: {title}' },
  'design_m.dates_save': { en: 'Save dates', hi: 'तारीखें सहेजें' },
  'design_m.dates_close': { en: 'Close', hi: 'बंद करें' },
  // A Due row whose last Dates write was not stored, and the sheet's way to let go of what was typed.
  'design_m.due_row_not_saved': { en: 'Not saved — open to try again', hi: 'सहेजा नहीं गया — फिर से कोशिश के लिए खोलें' },
  'design_m.dates_discard': { en: 'Discard changes', hi: 'बदलाव छोड़ दें' },
}
