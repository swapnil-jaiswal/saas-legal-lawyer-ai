// Backup and sign-in: the interface words of this area in English and Hindi. Every key starts with "backup.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const backupWords: UiCatalogue = {
  // Export a backup.
  'backup.export_heading': { en: 'Export a backup', hi: 'बैकअप निर्यात करें' },
  'backup.export_intro': {
    en: 'Save every draft to one encrypted file, so a cleared browser cannot lose your work.',
    hi: 'हर मसौदे को एक एन्क्रिप्टेड फ़ाइल में सहेजें, ताकि ब्राउज़र साफ़ होने पर भी आपका काम न खोए।',
  },
  'backup.password_label': { en: 'Password', hi: 'पासवर्ड' },
  // One key for one character and one for many: the number carries its own agreement.
  'backup.password_hint_one': { en: 'At least {count} character.', hi: 'कम से कम {count} अक्षर।' },
  'backup.password_hint_many': { en: 'At least {count} characters.', hi: 'कम से कम {count} अक्षर।' },
  'backup.confirm_password_label': { en: 'Confirm password', hi: 'पासवर्ड दोबारा लिखें' },
  'backup.export_button': { en: 'Export backup', hi: 'बैकअप निर्यात करें' },
  'backup.error_password_short_one': {
    en: 'Use a password of at least {count} character.',
    hi: 'कम से कम {count} अक्षर का पासवर्ड रखें।',
  },
  'backup.error_password_short_many': {
    en: 'Use a password of at least {count} characters.',
    hi: 'कम से कम {count} अक्षरों का पासवर्ड रखें।',
  },
  'backup.error_password_mismatch': { en: 'The two passwords do not match.', hi: 'दोनों पासवर्ड एक जैसे नहीं हैं।' },
  'backup.error_export_failed': {
    en: 'The backup could not be prepared. Try again.',
    hi: 'बैकअप तैयार नहीं हो सका। फिर कोशिश करें।',
  },
  'backup.export_ready': { en: 'Your backup is ready.', hi: 'आपका बैकअप तैयार है।' },
  // Drafts on this device that could not be read, so the file leaves them out. {count} is the number.
  // translator: check
  'backup.unreadable_one': {
    en: '{count} draft could not be read and is not in this file.',
    hi: '{count} मसौदा पढ़ा नहीं जा सका, इसलिए वह इस फ़ाइल में नहीं है।',
  },
  // translator: check
  'backup.unreadable_many': {
    en: '{count} drafts could not be read and are not in this file.',
    hi: '{count} मसौदे पढ़े नहीं जा सके, इसलिए वे इस फ़ाइल में नहीं हैं।',
  },
  // translator: check
  'backup.unreadable_named': { en: 'Not in this file: {titles}.', hi: 'इस फ़ाइल में नहीं हैं: {titles}।' },
  // translator: check
  'backup.unreadable_unknown': {
    en: 'Arzi couldn\'t check for damaged drafts on this device.',
    hi: 'Arzi इस डिवाइस पर खराब मसौदों की जाँच नहीं कर सका।',
  },
  'backup.download_link': { en: 'Download backup', hi: 'बैकअप डाउनलोड करें' },
  'backup.keep_password_note': {
    en: 'Keep the password somewhere safe. Without it the file cannot be opened.',
    hi: 'पासवर्ड कहीं सुरक्षित रखें। इसके बिना फ़ाइल नहीं खुलेगी।',
  },

  // Import a backup.
  'backup.import_heading': { en: 'Import a backup', hi: 'बैकअप आयात करें' },
  'backup.import_intro': {
    en: 'You are asked before anything is added. A draft changed in both places is kept as a second copy, so no work is lost.',
    hi: 'कुछ भी जोड़ने से पहले आपसे पूछा जाता है। जो मसौदा दोनों जगह बदला है, वह दूसरी प्रति के रूप में रखा जाता है, इसलिए कोई काम नहीं खोता।',
  },
  // The question before a restore. {file} is the advocate's own file name.
  'backup.import_question': {
    en: 'Add the drafts in {file} to this device? A draft that is already here is updated when the backup holds a newer save of it. If both were changed, yours is kept as a second copy. The registry defect checks and the order of law reports in the backup replace yours.',
    hi: '{file} के मसौदे इस डिवाइस में जोड़ें? जो मसौदा यहाँ पहले से है, वह तब बदला जाता है जब बैकअप में उसकी नई प्रति हो। यदि दोनों बदले हैं, तो आपका मसौदा दूसरी प्रति के रूप में रखा जाता है। बैकअप में सहेजी गई रजिस्ट्री दोषों की जाँचें और विधि रिपोर्टों का क्रम आपकी मौजूदा सेटिंग की जगह लेंगे।',
  },
  'backup.import_yes': { en: 'Yes, add these drafts', hi: 'हाँ, ये मसौदे जोड़ें' },
  'backup.import_cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'backup.file_label': { en: 'Backup file', hi: 'बैकअप फ़ाइल' },
  'backup.import_password_label': { en: 'Backup password', hi: 'बैकअप का पासवर्ड' },
  'backup.import_button': { en: 'Import backup', hi: 'बैकअप आयात करें' },
  'backup.error_no_file': { en: 'Choose a backup file first.', hi: 'पहले बैकअप फ़ाइल चुनें।' },
  'backup.error_no_password': { en: 'Enter the backup password.', hi: 'बैकअप का पासवर्ड लिखें।' },
  // A password that is right can still meet a file whose bytes were cut short: AES-GCM cannot tell the two
  // apart, so the sentence names both causes and offers a next step for each.
  'backup.error_wrong_password': {
    en: 'Wrong password. Check the password and try again. If the password is right, the file may be damaged, so try another copy of the backup.',
    hi: 'पासवर्ड ग़लत है। पासवर्ड जाँचकर फिर कोशिश करें। अगर पासवर्ड सही है तो फ़ाइल खराब हो सकती है, इसलिए बैकअप की दूसरी प्रति चुनें।',
  },
  // A file from a later app: the password is right and the file is sound, so the next step is an update.
  'backup.error_newer_version': {
    en: 'This backup was made by a newer version of Arzi. Update the app and try again.',
    hi: 'यह बैकअप Arzi के नए संस्करण से बना है। ऐप को अपडेट करके फिर कोशिश करें।',
  },
  // A file that names one id twice with two different drafts. Nothing on the device was written, and the sentence
  // names the drafts it is about: {titles} is built from the advocate's own draft titles.
  'backup.error_duplicate_drafts': {
    en: 'This file is damaged: two different drafts in it are marked as one draft. They are named {titles}. Nothing on this device was changed. Choose another backup file.',
    hi: 'यह फ़ाइल खराब है: इसमें दो अलग मसौदे एक ही मसौदा बताए गए हैं। उनके नाम {titles} हैं। इस डिवाइस पर कुछ नहीं बदला। कोई दूसरी बैकअप फ़ाइल चुनें।',
  },
  // A draft whose title the advocate never typed, named inside the sentence above.
  'backup.draft_without_title': { en: 'a draft with no name', hi: 'बिना नाम का मसौदा' },
  // Joins the titles of drafts a sentence names, in the language of the sentence.
  'backup.titles_and': { en: ' and ', hi: ' और ' },
  // A restored draft whose meta had no paper size prints on A4, the size the workspace uses for such a draft. The
  // sentence names every draft it happened to and says where the size can be changed.
  'backup.default_paper_note': {
    en: 'No paper size was saved for {titles}, so A4 was used. You can change the paper size on the Check and download stage.',
    hi: '{titles} के लिए पेपर का आकार सहेजा नहीं गया था, इसलिए A4 इस्तेमाल किया गया। आप पेपर का आकार जाँच और डाउनलोड चरण पर बदल सकते हैं।',
  },
  // A date in the file was not a real calendar date, so that one date was cleared on import. {titles} names the drafts.
  'backup.cleared_date_note': {
    en: 'A saved date for {titles} was not a real date, so it was cleared. You can set the date again on the Dates form.',
    hi: '{titles} की सहेजी गई तारीख असली तारीख नहीं थी, इसलिए उसे हटा दिया गया। आप तारीखें फ़ॉर्म पर तारीख फिर से भर सकते हैं।',
  },
  // A date left out of an exported file because it is not a real calendar date: the draft on this device keeps it.
  'backup.export_date_left_out_note': {
    en: 'A saved date for {titles} was not a real date, so it was left out of the backup file. The draft on this device is unchanged.',
    hi: '{titles} की सहेजी गई तारीख असली तारीख नहीं थी, इसलिए उसे बैकअप फ़ाइल में शामिल नहीं किया गया। इस डिवाइस पर मसौदा वैसा ही है।',
  },
  // A live draft on this device that the backup deletes later. The sentence names each one it removed; {count} and
  // {titles} are filled in by the panel.
  'backup.removed_one': {
    en: '{count} draft was removed because the backup holds a later deletion of it: {titles}.',
    hi: '{count} मसौदा हटा दिया गया, क्योंकि बैकअप में उसका बाद का हटाया जाना दर्ज है: {titles}।',
  },
  'backup.removed_many': {
    en: '{count} drafts were removed because the backup holds later deletions of them: {titles}.',
    hi: '{count} मसौदे हटा दिए गए, क्योंकि बैकअप में उनका बाद का हटाया जाना दर्ज है: {titles}।',
  },
  // The device settings in the file replaced different ones on this device. Said only when something changed.
  // translator: check
  'backup.checks_replaced': {
    en: 'Your registry defect checks were taken from the backup.',
    hi: 'रजिस्ट्री दोषों की जाँचें बैकअप से ली गईं।',
  },
  // translator: check
  'backup.report_order_replaced': {
    en: 'The order of law reports was taken from the backup.',
    hi: 'विधि रिपोर्टों का क्रम बैकअप से लिया गया।',
  },
  'backup.error_invalid_backup': {
    en: 'That file is not an Arzi backup. Choose a backup file and try again.',
    hi: 'यह फ़ाइल Arzi का बैकअप नहीं है। बैकअप फ़ाइल चुनकर फिर कोशिश करें।',
  },
  // A file that starts as an Arzi backup but is cut off or damaged inside: nothing on this device was written.
  'backup.error_damaged_backup': {
    en: 'This backup file is damaged or incomplete. The drafts on this device are unchanged. Try another copy of the backup.',
    hi: 'यह बैकअप फ़ाइल खराब या अधूरी है। इस डिवाइस पर आपके मसौदे वैसे ही हैं। बैकअप की दूसरी प्रति चुनकर कोशिश करें।',
  },
  'backup.error_import_failed': {
    en: 'The backup could not be imported. Check the file and the password.',
    hi: 'बैकअप आयात नहीं हो सका। फ़ाइल और पासवर्ड जाँचें।',
  },
  // What an import did. One draft and many are separate sentences, and so is a copy kept because both places differ.
  'backup.imported_one': { en: 'Imported {count} draft.', hi: '{count} मसौदा आयात हुआ।' },
  'backup.imported_many': { en: 'Imported {count} drafts.', hi: '{count} मसौदे आयात हुए।' },
  // Said under "Imported 0 drafts.": every draft in the backup is already on this device or older than the copy here.
  // translator: check
  'backup.nothing_changed': {
    en: 'Nothing on this device was changed: each draft in this backup is already here or older than the draft on this device.',
    hi: 'इस डिवाइस पर कुछ नहीं बदला: इस बैकअप का हर मसौदा इस डिवाइस पर पहले से है या यहाँ के मसौदे से पुराना है।',
  },
  'backup.conflict_one': {
    en: '{count} conflict copy was kept as a separate draft.',
    hi: 'टकराव वाली {count} प्रति अलग मसौदे के रूप में रखी गई।',
  },
  'backup.conflict_many': {
    en: '{count} conflict copies were kept as separate drafts.',
    hi: 'टकराव वाली {count} प्रतियाँ अलग मसौदों के रूप में रखी गईं।',
  },

  // Storage, the third part of the panel.
  'backup.storage_heading': { en: 'Storage', hi: 'भंडारण' },
  'backup.storage_granted': {
    en: 'Storage is protected. The browser will not clear your drafts to free space.',
    hi: 'भंडारण सुरक्षित है। जगह खाली करने के लिए ब्राउज़र आपके मसौदे नहीं मिटाएगा।',
  },
  'backup.storage_denied': {
    en: 'The browser can clear your drafts when space runs low. Ask it to keep them, and export a backup now and then.',
    hi: 'जगह कम होने पर ब्राउज़र आपके मसौदे मिटा सकता है। ब्राउज़र से इन्हें रखने के लिए कहें, और समय-समय पर बैकअप निर्यात करते रहें।',
  },
  'backup.storage_unsupported': {
    en: 'This browser cannot protect storage from cleanup. Export a backup regularly.',
    hi: 'यह ब्राउज़र भंडारण को सफ़ाई से नहीं बचा सकता। नियमित रूप से बैकअप निर्यात करें।',
  },
  'backup.storage_unknown': {
    en: 'The browser has not said yet whether it will keep your drafts. You can ask it to keep them.',
    hi: 'ब्राउज़र ने अभी नहीं बताया कि वह आपके मसौदे रखेगा या नहीं। आप उससे इन्हें रखने के लिए कह सकते हैं।',
  },
  'backup.request_storage_button': { en: 'Request persistent storage', hi: 'पक्का भंडारण माँगें' },

  // Sign-in. The message the screen is given is data and is shown as it comes.
  'backup.sign_in_heading': { en: 'Sign in to Arzi', hi: 'Arzi में साइन इन करें' },
  'backup.sign_in_checking': { en: 'Checking your session...', hi: 'आपका सत्र जाँचा जा रहा है...' },
  'backup.sign_in_use_approved_account': {
    en: 'Use the Google account the office has approved for you.',
    hi: 'वही Google खाता इस्तेमाल करें जो दफ़्तर ने आपके लिए मंज़ूर किया है।',
  },
  'backup.sign_in_not_allowed': {
    en: 'This account is not on the approved list. Ask the office to add it, then sign in again.',
    hi: 'यह खाता मंज़ूर सूची में नहीं है। दफ़्तर से इसे जोड़ने के लिए कहें, फिर दोबारा साइन इन करें।',
  },
  'backup.sign_in_other_account': {
    en: 'Sign in with another Google account.',
    hi: 'किसी दूसरे Google खाते से साइन इन करें।',
  },
  'backup.sign_in_sign_out': { en: 'Sign out', hi: 'साइन आउट' },
  'backup.sign_in_error': {
    en: 'Sign in did not finish. Please try again.',
    hi: 'साइन इन पूरा नहीं हुआ। कृपया फिर कोशिश करें।',
  },

  // One sign-in: the site's own buttons and the notices a return from Google can leave.
  'backup.sign_in_continue_google': { en: 'Continue with Google', hi: 'Google के साथ जारी रखें' },
  'backup.sign_in_drive_only_own': {
    en: 'Arzi can see and save only its own files in your Google Drive.',
    hi: 'Arzi आपके Google Drive में केवल अपनी ही फ़ाइलें देख और सहेज सकता है।',
  },
  'backup.sign_in_device_only': { en: 'Save on this device only', hi: 'केवल इसी डिवाइस पर सहेजें' },
  'backup.sign_in_use_another_account': {
    en: 'Use another Google account',
    hi: 'कोई दूसरा Google खाता इस्तेमाल करें',
  },
  'backup.page_about': { en: 'About Arzi', hi: 'Arzi के बारे में' },
  'backup.page_privacy': { en: 'Privacy policy', hi: 'गोपनीयता नीति' },
  'backup.sign_in_try_again': { en: 'Try again', hi: 'फिर कोशिश करें' },
  'backup.sign_in_notice_refused': {
    en: 'Google did not finish the sign-in. Try again.',
    hi: 'Google ने साइन इन पूरा नहीं किया। फिर कोशिश करें।',
  },
  'backup.sign_in_notice_mismatch': {
    en: 'That sign-in was too old or did not start here. Try again.',
    hi: 'वह साइन इन बहुत पुराना था या यहाँ से शुरू नहीं हुआ था। फिर कोशिश करें।',
  },
  'backup.sign_in_notice_unavailable': {
    en: 'The sign-in service could not be reached. Try again in a minute.',
    hi: 'साइन इन सेवा तक पहुँचा नहीं जा सका। एक मिनट में फिर कोशिश करें।',
  },
  'backup.sign_in_notice_storage_blocked': {
    en: "Your browser is blocking storage for this site, so Google's answer could not be matched. Allow site data for Arzi or leave private browsing, then try again.",
    hi: 'आपका ब्राउज़र इस साइट के लिए भंडारण रोक रहा है, इसलिए Google का उत्तर मिलान नहीं हो सका। Arzi के लिए साइट डेटा की अनुमति दें या निजी ब्राउज़िंग छोड़ें, फिर कोशिश करें।',
  },

  // Disconnect Google Drive in the settings page: the question stays in the page, never a browser dialog.
  'backup.disconnect_drive': { en: 'Disconnect Google Drive', hi: 'Google Drive डिस्कनेक्ट करें' },
  'backup.disconnect_confirm': {
    en: 'Arzi will stop saving to your Google Drive on every device, and Google will ask you to sign in again on each device. Drafts on this device stay here.',
    hi: 'Arzi हर डिवाइस पर आपके Google Drive में सहेजना बंद कर देगा, और Google हर डिवाइस पर आपसे फिर से साइन इन करने को कहेगा। इस डिवाइस के मसौदे यहीं रहेंगे।',
  },
  'backup.disconnect_button': { en: 'Disconnect', hi: 'डिस्कनेक्ट करें' },
  'backup.disconnect_keep': { en: 'Keep it', hi: 'रहने दें' },
  'backup.disconnect_working': { en: 'Disconnecting…', hi: 'डिस्कनेक्ट हो रहा है…' },
  'backup.disconnect_done': { en: 'Google Drive is disconnected.', hi: 'Google Drive डिस्कनेक्ट हो गया।' },
  'backup.disconnect_failed': {
    en: 'Google Drive could not be disconnected. Try again.',
    hi: 'Google Drive डिस्कनेक्ट नहीं हो सका। फिर कोशिश करें।',
  },
  // The same control for a session that chose "Save on this device only": it says Google and never Drive.
  'backup.disconnect_google': { en: 'Disconnect Google', hi: 'Google डिस्कनेक्ट करें' },
  'backup.disconnect_confirm_google': {
    en: 'Arzi will stop using your Google account on every device, and Google will ask you to sign in again on each device. Drafts on this device stay here.',
    hi: 'Arzi हर डिवाइस पर आपका Google खाता इस्तेमाल करना बंद कर देगा, और Google हर डिवाइस पर आपसे फिर से साइन इन करने को कहेगा। इस डिवाइस के मसौदे यहीं रहेंगे।',
  },
  'backup.disconnect_done_google': { en: 'Google is disconnected.', hi: 'Google डिस्कनेक्ट हो गया।' },
  'backup.disconnect_failed_google': {
    en: 'Google could not be disconnected. Try again.',
    hi: 'Google डिस्कनेक्ट नहीं हो सका। फिर कोशिश करें।',
  },
  'backup.disconnect_try_again': { en: 'Try again', hi: 'फिर कोशिश करें' },
  'backup.disconnect_nothing': {
    en: 'Nothing was found to withdraw here. You can remove Arzi in your Google Account under Security, third-party access.',
    hi: 'यहाँ वापस लेने के लिए कुछ नहीं मिला। आप Google खाते में सुरक्षा, तृतीय-पक्ष पहुँच के अंतर्गत Arzi हटा सकते हैं।',
  },
}
