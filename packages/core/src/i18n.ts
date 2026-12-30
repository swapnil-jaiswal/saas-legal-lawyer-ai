// The interface string catalogue in English and Hindi (piece N-9-i18n-catalogue).
// One entry per key, both languages filled. Parameters are written {name} and are the same in both languages.
import type { TranslateFn, UiCatalogue } from './signaturesNext'
import { AREA_WORDS } from './i18n-areas/index'
import { CASE_DIARY_WORDS } from './caseDiaryMessages'
import type { DiaryKey } from './caseDiaryMessages'
import { CASE_DIARY_WORDS_HI } from './caseDiaryMessagesHi'

const BASE_WORDS: UiCatalogue = {
  // Work tracker: the filter row.
  'tracker.filter.doc_type': { en: 'Document type', hi: 'दस्तावेज़ का प्रकार' },
  'tracker.filter.court': { en: 'Court', hi: 'न्यायालय' },
  'tracker.filter.status': { en: 'Status', hi: 'स्थिति' },
  'tracker.filter.urgent_only': { en: 'Urgent only', hi: 'केवल अत्यावश्यक' },
  'tracker.filter.due_from': { en: 'Due from', hi: 'देय तिथि से' },
  'tracker.filter.due_to': { en: 'Due to', hi: 'देय तिथि तक' },
  'tracker.filter.due_backwards': {
    en: 'The first date is after the second one, so no draft can match. Change one of them.',
    hi: 'पहली तारीख दूसरी के बाद की है, इसलिए कोई मसौदा नहीं मिल सकता। इनमें से एक बदलें।',
  },
  'tracker.filter.any': { en: 'Any', hi: 'कोई भी' },
  'tracker.filter.clear': { en: 'Clear', hi: 'साफ़ करें' },

  // Work tracker: the table and the week.
  'tracker.col.title': { en: 'Draft', hi: 'मसौदा' },
  'tracker.col.doc_type': { en: 'Document type', hi: 'दस्तावेज़ का प्रकार' },
  'tracker.col.court': { en: 'Court', hi: 'न्यायालय' },
  'tracker.col.status': { en: 'Status', hi: 'स्थिति' },
  'tracker.col.due': { en: 'Due', hi: 'देय तिथि' },
  'tracker.col.next_date': { en: 'Next date', hi: 'अगली तिथि' },
  'tracker.col.order_note': { en: 'Order note', hi: 'आदेश का नोट' },
  'tracker.urgent': { en: 'Urgent', hi: 'अत्यावश्यक' },
  'tracker.overdue': { en: 'Overdue', hi: 'अतिदेय' },
  'tracker.no_drafts': { en: 'No drafts yet.', hi: 'अभी कोई मसौदा नहीं है।' },
  'tracker.this_week': { en: 'This week', hi: 'इस सप्ताह' },
  'tracker.week_of': { en: 'Week of {monday} to {sunday}', hi: '{monday} से {sunday} तक का सप्ताह' },
  'tracker.overdue_heading': { en: 'Overdue drafts', hi: 'अतिदेय मसौदे' },
  'tracker.nothing_this_day': { en: 'Nothing is due on this day.', hi: 'इस दिन कुछ भी देय नहीं है।' },
  'tracker.weekday.mon': { en: 'Mon', hi: 'सोम' },
  'tracker.weekday.tue': { en: 'Tue', hi: 'मंगल' },
  'tracker.weekday.wed': { en: 'Wed', hi: 'बुध' },
  'tracker.weekday.thu': { en: 'Thu', hi: 'गुरु' },
  'tracker.weekday.fri': { en: 'Fri', hi: 'शुक्र' },
  'tracker.weekday.sat': { en: 'Sat', hi: 'शनि' },
  'tracker.weekday.sun': { en: 'Sun', hi: 'रवि' },

  // Draft status.
  'status.in_progress': { en: 'In progress', hi: 'प्रगति में' },
  'status.ready': { en: 'Ready', hi: 'तैयार' },
  'status.filed': { en: 'Filed', hi: 'दायर' },
  'status.archived': { en: 'Archived', hi: 'संग्रहित' },

  // Document type.
  'doctype.label': { en: 'Document type', hi: 'दस्तावेज़ का प्रकार' },
  'doctype.unconfirmed': { en: 'Template not yet confirmed', hi: 'टेम्पलेट अभी पुष्ट नहीं' },
  'doctype.unconfirmed_hint': {
    en: 'Not yet confirmed: a trial paper. Read the text before you file.',
    hi: 'अभी पुष्ट नहीं: यह एक परीक्षण दस्तावेज़ है। दायर करने से पहले पाठ पढ़ें।',
  },
  'doctype.limitation_notice': {
    en: 'The app does not work out limitation. Check the limitation period and any delay yourself before you file.',
    hi: 'यह ऐप परिसीमा की गणना नहीं करता। दायर करने से पहले परिसीमा की अवधि और कोई भी देरी आप स्वयं जाँच लें।',
  },

  // The open draft of a document type: its dates and a type this build does not know.
  'doctype.dates_heading': { en: 'Dates this document type asks for', hi: 'इस दस्तावेज़ के प्रकार की तिथियाँ' },
  'doctype.unknown_readonly': {
    en: 'This draft is filed as {doc_type}, a document type this version of the app does not know. It is left exactly as it is: nothing here can edit it, and it cannot be exported.',
    hi: 'यह मसौदा {doc_type} के रूप में है, जिस दस्तावेज़ प्रकार को ऐप का यह संस्करण नहीं जानता। इसे जैसा है वैसा ही रखा गया है: यहाँ इसे संपादित नहीं किया जा सकता और इसे निर्यात भी नहीं किया जा सकता।',
  },

  // Date fields. A date is typed as YYYY-MM-DD and is never turned into a period.
  'date.not_a_date': { en: 'Write a real date as YYYY-MM-DD.', hi: 'असली तिथि YYYY-MM-DD के रूप में लिखें।' },
  'date.after_today': { en: 'This date is after today. Check it.', hi: 'यह तिथि आज के बाद की है। इसे जाँच लें।' },
  'date.required': { en: 'This date is needed.', hi: 'यह तिथि ज़रूरी है।' },
  // An offer beside an empty date field: a confirmed fact holds this date for the field, taken only on the press.
  'date.from_facts': { en: 'From your facts: {date}', hi: 'आपके तथ्यों से: {date}' },
  // translator: check
  'date.use_this_date': { en: 'Use this date', hi: 'यह तिथि इस्तेमाल करें' },

  // Settings: language.
  // translator: check
  'settings.try_on': { en: 'Trial features are on in this browser', hi: 'इस ब्राउज़र में परीक्षण सुविधाएँ चालू हैं' },
  // translator: check
  'settings.try_off': { en: 'Turn off', hi: 'बंद करें' },
  'settings.ui_language': { en: 'Interface language', hi: 'इंटरफ़ेस की भाषा' },
  'settings.court_formats': { en: 'Court formats (advanced)', hi: 'न्यायालय के प्रारूप (उन्नत)' }, // translator: check
  'settings.lang.en': { en: 'English', hi: 'English' },
  'settings.lang.hi': { en: 'हिन्दी', hi: 'हिन्दी' },
  'settings.draft_language': { en: 'Draft language', hi: 'मसौदे की भाषा' },
  'settings.devanagari_numerals': { en: 'Write numbers in Devanagari', hi: 'अंक देवनागरी में लिखें' },
  // The two choices above are defaults for the next new draft, and this says so in words.
  'settings.new_drafts_note': {
    en: 'The draft language and the numerals apply to new drafts. A draft keeps the language and the numerals it was made with, so changing these never alters a draft you already have.',
    hi: 'मसौदे की भाषा और अंक नए मसौदों पर लागू होते हैं। हर मसौदा उसी भाषा और उन्हीं अंकों के साथ रहता है जिनके साथ वह बना था, इसलिए इन्हें बदलने से आपके मौजूदा मसौदे नहीं बदलते।',
  },
  // Kept for the language-settings data contract: legacyFont.warningKey names this entry, though no screen shows it.
  'settings.legacy_font_warning': {
    en: 'Legacy fonts such as Shusha are not supported. Drafts are written in Unicode, which Word and the e-filing portal read.',
    hi: 'Shusha जैसे पुराने फ़ॉन्ट समर्थित नहीं हैं। मसौदे Unicode में लिखे जाते हैं, जिन्हें Word और ई-फाइलिंग पोर्टल पढ़ते हैं।',
  },

  // Order of law reports: the advocate's preferred order for a judgment with more than one citation.
  'settings.report_order': { en: 'Order of law reports', hi: 'विधि रिपोर्टों का क्रम' },
  'settings.report_order.note': {
    en: 'When a judgment has more than one citation, Arzi shows and prints them in this order.',
    hi: 'जब किसी निर्णय के एक से अधिक हवाले हों, तो अरज़ी उन्हें इसी क्रम में दिखाता है और छापता है।',
  },
  'settings.report_order.move_up': { en: 'Move {report} up', hi: '{report} को ऊपर ले जाएँ' },
  'settings.report_order.move_down': { en: 'Move {report} down', hi: '{report} को नीचे ले जाएँ' },
  'settings.report_order.neutral': { en: 'Neutral citation', hi: 'न्यूट्रल हवाला' },

  // My details: the advocate's own particulars, kept in this browser per account (settings/myDetails.ts).
  // translator: check
  'settings.my_details': { en: 'My details', hi: 'मेरे विवरण' },
  // translator: check
  'settings.my_details.note': {
    en: 'Your own name, enrolment number and place. Address for service and phone are kept here but are not yet used in papers. Kept in this browser; when a draft is made from them they are saved and synced with that draft, under your account only.',
    hi: 'आपका अपना नाम, नामांकन संख्या और स्थान। तामील का पता और फ़ोन यहाँ रखे जाते हैं, पर अभी मसौदों में उपयोग नहीं होते। ये इसी ब्राउज़र में रखे जाते हैं; इनसे बना मसौदा इन्हें अपने साथ सहेजता और सिंक करता है, केवल आपके खाते के अंतर्गत।',
  },
  // translator: check
  'settings.my_details.name': { en: "Advocate's name", hi: 'अधिवक्ता का नाम' },
  // translator: check
  'settings.my_details.enrolment': { en: 'Enrolment number', hi: 'नामांकन संख्या' },
  // translator: check
  'settings.my_details.address': { en: 'Address for service', hi: 'तामील का पता' },
  // translator: check
  'settings.my_details.place': { en: 'Place', hi: 'स्थान' },
  // translator: check
  'settings.my_details.phone': { en: 'Phone', hi: 'फ़ोन' },

  // A new draft takes the advocate's own details from My details; the form says so once and offers to keep what was
  // typed for the next draft without ever keeping it unasked.
  // translator: check
  'my_details.from': { en: 'From My details', hi: 'मेरे विवरण से' },
  // translator: check
  'my_details.offer': { en: 'Keep these for your next draft', hi: 'इन्हें अपने अगले मसौदे के लिए रखें' },
  // translator: check
  'my_details.keep': { en: 'Keep', hi: 'रखें' },
  // translator: check
  'my_details.not_now': { en: 'Not now', hi: 'अभी नहीं' },

  // The tab bar.
  'nav.drafts': { en: 'Drafts', hi: 'मसौदे' },
  'nav.due': { en: 'Dates due', hi: 'देय तिथियाँ' }, // translator: check
  'nav.backup': { en: 'Backup', hi: 'बैकअप' },
  'drafts.view.label': { en: 'View', hi: 'दृश्य' },

  // The drafts view: the version 1 row, the new-draft form and the switch between the list, the tracker and the week.
  'drafts.open_heading': { en: 'Open draft', hi: 'खुला मसौदा' },
  'drafts.delete': { en: 'Delete draft', hi: 'मसौदा हटाएँ' },
  // The open draft is the page the advocate works on. While a view is in front of it, a bar says it is still open,
  // and the draft's own page carries the one control that deletes it.
  'drafts.deleted_elsewhere': {
    en: 'This draft was deleted in another tab or on another device. It stays here until you go back to your drafts. If you change it, your version is kept as a new draft.',
    hi: 'यह ड्राफ़्ट किसी दूसरे टैब में या किसी दूसरे उपकरण पर हटा दिया गया। जब तक आप ड्राफ़्ट सूची पर वापस न जाएँ, यह यहाँ रहेगा। इसे बदलने पर आपका संस्करण नए ड्राफ़्ट के रूप में रखा जाएगा।', // translator: check
  },
  'drafts.still_open': { en: 'Still open: {title}', hi: 'मसौदा अभी खुला है: {title}' },
  'drafts.back_to_draft': { en: 'Back to the draft', hi: 'मसौदे पर वापस' },
  'drafts.delete_this': { en: 'Delete this draft', hi: 'यह मसौदा हटाएँ' },
  // The question is asked once, and nothing is deleted until it is answered.
  'drafts.delete_question': {
    en: 'Delete "{title}"? You cannot undo this here.',
    hi: '"{title}" को हटाएँ? यहाँ इसे वापस नहीं लाया जा सकता।',
  },
  'drafts.delete_keep': { en: 'Keep it', hi: 'इसे रखें' },
  'drafts.empty': { en: 'No drafts yet', hi: 'अभी कोई मसौदा नहीं है' },
  'drafts.field.status': { en: 'Status', hi: 'स्थिति' },
  'drafts.field.due_date': { en: 'Due date', hi: 'देय तिथि' },
  'drafts.field.urgent': { en: 'Urgent', hi: 'अत्यावश्यक' },
  'drafts.field.next_date': { en: 'Next date', hi: 'अगली तिथि' },
  'drafts.field.note': { en: 'Note', hi: 'नोट' },
  'drafts.form.title': { en: 'Title', hi: 'शीर्षक' },
  'drafts.form.paper_size': { en: 'Paper size', hi: 'पेपर का आकार' },
  'drafts.form.create': { en: 'Create draft', hi: 'मसौदा बनाएँ' },
  'drafts.form.title_required': {
    en: 'Enter a title before creating the draft.',
    hi: 'मसौदा बनाने से पहले शीर्षक लिखें।',
  },
  'drafts.loading': { en: 'Loading drafts…', hi: 'मसौदे खुल रहे हैं…' },
  'drafts.form.not_stored': {
    en: 'Your new draft could not be saved. Your title is still here. Try again.',
    hi: 'आपका नया मसौदा सहेजा नहीं जा सका। आपका शीर्षक यहीं है। फिर कोशिश करें।',
  },
  // Said beside the list of papers when the default set of the type prints on a size no radio of the list holds.
  'drafts.form.set_custom_paper': {
    en: 'The set "{set}" prints on your own paper size, {width} × {height} mm. Choose a paper below to print on a different one.',
    hi: 'सेट "{set}" आपके अपने काग़ज़ के आकार, {width} × {height} mm, पर छपता है। किसी दूसरे काग़ज़ पर छापने के लिए नीचे पेपर चुनें।',
  },
  'drafts.view.list': { en: 'List', hi: 'सूची' },
  'drafts.view.tracker': { en: 'Tracker', hi: 'ट्रैकर' },
  'drafts.view.week': { en: 'Week', hi: 'सप्ताह' },
  'drafts.filters_label': { en: 'Filters', hi: 'फ़िल्टर' },

  'nav.entry': { en: 'Entry', hi: 'प्रविष्टि' },
  'nav.sections': { en: 'Sections', hi: 'खंड' },
  'nav.authorities': { en: 'Authorities', hi: 'नज़ीरें' },
  'nav.export': { en: 'Export', hi: 'निर्यात' },
  'nav.settings': { en: 'Settings', hi: 'सेटिंग्स' },
}

// The Hindi half of the case diary words as catalogue entries: the words are read from that file, never copied, and
// the English side comes from the English half, so the pair of files stays the one source of both languages.
const DIARY_WORDS_HI: UiCatalogue = Object.fromEntries(Object.entries(CASE_DIARY_WORDS_HI)
  .map(([key, hi]) => [key, { en: CASE_DIARY_WORDS[key as DiaryKey].en, hi }]))

/** The words of every screen: the ones above and one file per area. */
export const UI_CATALOGUE: UiCatalogue = Object.assign({}, BASE_WORDS, ...Object.values(AREA_WORDS),
  // The case diary's own pair of files (stream S4A), so t() reads its keys without a copy of any word: the English
  // half already holds both languages, and the Hindi half says the Hindi for each key.
  CASE_DIARY_WORDS, DIARY_WORDS_HI) as UiCatalogue

// One {name} placeholder. Only lower_snake names count, as the contract says.
const PARAM = /\{([a-z_]+)\}/g

export const translate: TranslateFn = (lang, key, params) => {
  // Object.hasOwn keeps 'constructor' and '__proto__' out: they are the prototype's, not the catalogue's.
  if (!Object.hasOwn(UI_CATALOGUE, key)) return key
  const text = UI_CATALOGUE[key]?.[lang]
  if (typeof text !== 'string') return key
  if (!params) return text
  // One pass with a callback: a value that looks like {sunday} is inserted as written and never filled again.
  return text.replace(PARAM, (whole, name: string) => (Object.hasOwn(params, name) ? String(params[name]) : whole))
}
