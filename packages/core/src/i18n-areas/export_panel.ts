// Export panel: the interface words of this area in English and Hindi. Every key starts with "export_panel.".
// The Hindi text waits for a check by a native speaker.
// The words follow the ones i18n.ts and messagesHi.ts already use: निर्यात, प्रारूप, हवाला, अनुक्रमणिका, संस्करण, दायर,
// पुष्ट, रुका हुआ. Nothing here is a value: a document id, a file name, a path and a warning line are data.
import type { UiCatalogue } from '../signaturesNext'

export const exportPanelWords: UiCatalogue = {
  // The screen and its two choices.
  'export_panel.heading': { en: 'Export', hi: 'निर्यात' },
  'export_panel.document_label': { en: 'Document', hi: 'दस्तावेज़' },
  'export_panel.document.petition': { en: 'Petition', hi: 'याचिका' },
  'export_panel.document.stay': { en: 'Stay application', hi: 'स्थगन आवेदन' },
  'export_panel.paper_size': { en: 'Paper size', hi: 'पेपर का आकार' },

  // The checks before the file is written, and the word each check ends with.
  'export_panel.checks_heading': { en: 'Before the file is written', hi: 'फ़ाइल लिखने से पहले' },
  'export_panel.checks_label': { en: 'Export checks', hi: 'निर्यात की जाँचें' },
  'export_panel.status.pass': { en: 'Pass', hi: 'ठीक' },
  'export_panel.status.warn': { en: 'Warning', hi: 'चेतावनी' },
  'export_panel.status.block': { en: 'Blocked', hi: 'रुका हुआ' },

  // The name each list of places is read aloud as. The places themselves are labels from the matter, never words.
  'export_panel.places.citations': { en: 'Where each citation stands', hi: 'हर हवाले की स्थिति' },
  'export_panel.places.details_missing': { en: 'Case details still to fill in', hi: 'मुकदमे की जो जानकारी अभी भरनी है' },
  'export_panel.places.refs_missing': {
    en: 'Where a reference will print a blank line',
    hi: 'जहाँ संदर्भ की जगह खाली पंक्ति छपेगी',
  },
  'export_panel.places.token_unknown': { en: 'Where a name is missing', hi: 'जहाँ नाम छूट गया है' },
  'export_panel.places.placeholder_left': { en: 'Where a placeholder would print', hi: 'जहाँ रिक्त-चिह्न छपेगा' },
  'export_panel.places.dates_not_printed': { en: 'Dates that are not in the text', hi: 'जो तारीखें पाठ में नहीं हैं' },
  'export_panel.blocked_note': {
    en: 'The file cannot be written until the blocked items above are cleared. Nothing is saved while a check blocks.',
    hi: 'जब तक ऊपर बताई रुकी हुई चीज़ें पूरी नहीं होतीं, तब तक फ़ाइल नहीं लिखी जा सकती। जब तक कोई जाँच रुकी है, कुछ भी सहेजा नहीं जाता।',
  },

  // The values the format came with and nobody has checked yet.
  'export_panel.unconfirmed_heading': { en: 'Not confirmed', hi: 'पुष्ट नहीं' },
  'export_panel.template_revision': {
    en: '{template_name}, revision {template_revision}',
    hi: '{template_name}, संस्करण {template_revision}',
  },
  'export_panel.unconfirmed_note': {
    en: 'These values come from the format and have not been checked yet. The file prints them as they are.',
    hi: 'ये मान प्रारूप से आते हैं और अभी जाँचे नहीं गए हैं। फ़ाइल इन्हें जैसा है वैसा ही छापती है।',
  },
  'export_panel.unconfirmed_label': { en: 'Not confirmed values', hi: 'जो मान पुष्ट नहीं हैं' },

  // The index and the download.
  'export_panel.index_heading': { en: 'Index', hi: 'अनुक्रमणिका' },
  'export_panel.download_heading': { en: 'Download', hi: 'डाउनलोड' },
  'export_panel.backup_note': {
    en: 'Keep a backup first. The export lives in the browser until you move it, and a cleared browser loses it.',
    hi: 'पहले बैकअप रख लें। जब तक आप इसे कहीं और नहीं ले जाते, निर्यात ब्राउज़र में ही रहता है, और ब्राउज़र साफ़ होने पर वह मिट जाता है।',
  },
  'export_panel.backup_first': { en: 'Back up first', hi: 'पहले बैकअप लें' },
  'export_panel.file_name_label': { en: 'File name:', hi: 'फ़ाइल का नाम:' },
  'export_panel.download_button': { en: 'Download', hi: 'डाउनलोड करें' },
  'export_panel.last_export': { en: 'Last export: {when}', hi: 'पिछला निर्यात: {when}' },

  // What the written file still needs, one line per kind, counted. Two keys: English counts one time and many
  // times, and the pair stays so a language that marks the number on the verb has its own line for one.
  'export_panel.warnings_heading': {
    en: 'The file was written. It still needs this before you file it:',
    hi: 'फ़ाइल लिख दी गई। दायर करने से पहले यह अभी बाकी है:',
  },
  'export_panel.warnings_label': { en: 'Export warnings', hi: 'निर्यात की चेतावनियाँ' },
  'export_panel.warning_once': { en: '{text} This came up {count} time.', hi: '{text} यह {count} बार आया।' },
  'export_panel.warning_many': { en: '{text} This came up {count} times.', hi: '{text} यह {count} बार आया।' },
}
