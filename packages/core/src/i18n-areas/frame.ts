// Drafts list, due list, usage, sync and the page frame: the interface words of this area in English and Hindi. Every key starts with "frame.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const frameWords: UiCatalogue = {
  // The due list: how near a date is, said as one whole sentence. `days` is always two or more, so the noun does not
  // change with the count; a date today, tomorrow or already gone has a sentence of its own.
  'frame.due.overdue': { en: 'Overdue', hi: 'अतिदेय' },
  'frame.due.today': { en: 'Due today', hi: 'आज देय' },
  'frame.due.tomorrow': { en: 'Due tomorrow', hi: 'कल देय' },
  'frame.due.in_days': { en: 'Due in {days} days', hi: '{days} दिन में देय' },
  'frame.due.nothing': { en: 'Nothing due', hi: 'कुछ भी देय नहीं' },
  'frame.due.urgent': { en: 'Urgent', hi: 'अत्यावश्यक' },

  // The usage line. Hindi needs the noun of one for a count of one and the noun of many for any other count, so each
  // count has two keys and the screen picks one.
  'frame.usage.loading': { en: 'Loading usage…', hi: 'उपयोग लोड हो रहा है…' },
  'frame.usage.not_available': { en: 'Usage is not available yet.', hi: 'उपयोग अभी उपलब्ध नहीं है।' },
  'frame.usage.drafts_one': { en: '{used} of {limit} drafts used, {left} left', hi: '{limit} में से {used} मसौदा इस्तेमाल हुआ, {left} शेष' },
  'frame.usage.drafts_many': { en: '{used} of {limit} drafts used, {left} left', hi: '{limit} में से {used} मसौदे इस्तेमाल हुए, {left} शेष' },
  'frame.usage.summaries_one': { en: '{used} of {limit} summaries and reviews used', hi: '{limit} में से {used} सारांश और समीक्षा इस्तेमाल हुई' },
  'frame.usage.summaries_many': { en: '{used} of {limit} summaries and reviews used', hi: '{limit} में से {used} सारांश और समीक्षाएँ इस्तेमाल हुईं' },
  // A monthly limit of one: the English noun of one is used for that single allowed unit, while Hindi still follows
  // the number already used. The screen picks these two when the limit is one.
  'frame.usage.drafts_cap_one_used_one': { en: '{used} of {limit} draft used, {left} left', hi: '{limit} में से {used} मसौदा इस्तेमाल हुआ, {left} शेष' },
  'frame.usage.drafts_cap_one_used_other': { en: '{used} of {limit} draft used, {left} left', hi: '{limit} में से {used} मसौदे इस्तेमाल हुए, {left} शेष' },
  'frame.usage.summaries_cap_one_used_one': { en: '{used} of {limit} summary and review used', hi: '{limit} में से {used} सारांश और समीक्षा इस्तेमाल हुई' },
  'frame.usage.summaries_cap_one_used_other': { en: '{used} of {limit} summary and review used', hi: '{limit} में से {used} सारांश और समीक्षाएँ इस्तेमाल हुईं' },
  'frame.usage.drafts_at_limit': {
    en: 'Draft limit reached for this month. New drafts wait until next month.',
    hi: 'इस महीने मसौदों की सीमा पूरी हो गई है। नए मसौदे अगले महीने तक रुकेंगे।',
  },
  'frame.usage.summaries_at_limit': {
    en: 'Summary and review limit reached for this month.',
    hi: 'इस महीने सारांश और समीक्षाओं की सीमा पूरी हो गई है।',
  },
  // A monthly limit of zero means none at all: there is no month whose turn would allow it.
  'frame.usage.drafts_none': {
    en: 'Drafts are not allowed on this account.',
    hi: 'इस खाते पर मसौदे अनुमत नहीं हैं।',
  },
  'frame.usage.summaries_none': {
    en: 'Summaries and reviews are not allowed on this account.',
    hi: 'इस खाते पर सारांश और समीक्षाएँ अनुमत नहीं हैं।',
  },

  // Sync with Drive. {time} is a time as the clock shows it, not a word.
  'frame.sync.not_connected': {
    en: 'Google Drive is not connected. Drafts stay on this device until you connect.',
    hi: 'Google Drive जुड़ा नहीं है। जब तक आप नहीं जोड़ते, मसौदे इसी डिवाइस पर रहते हैं।',
  },
  'frame.sync.connect': { en: 'Connect Google Drive', hi: 'Google Drive जोड़ें' },
  // The lines syncSession.ts holds in English; showInLang finds them here by their English words.
  'frame.sync.different_account': {
    en: 'Google Drive is signed in with a different account.',
    hi: 'Google Drive किसी दूसरे खाते से जुड़ा है।',
  },
  'frame.sync.check_failed': {
    en: 'Google Drive could not be checked for this account. Try connecting again.',
    hi: 'इस खाते के लिए Google Drive की जाँच नहीं हो सकी। फिर से जोड़ने की कोशिश करें।',
  },
  'frame.sync.unreachable': {
    en: 'Google Drive could not be reached. Nothing on this device was changed.',
    hi: 'Google Drive तक नहीं पहुँचा जा सका। इस डिवाइस पर कुछ नहीं बदला।',
  },
  'frame.sync.failed_safe': {
    en: 'Sync failed. Your drafts are safe on this device.',
    hi: 'सिंक नहीं हो सका। आपके मसौदे इसी डिवाइस पर सुरक्षित हैं।',
  },
  // Drafts that did not arrive from Drive: nothing on this device can vouch for them.
  'frame.sync.unfetched': {
    en: 'Drafts from Google Drive not fetched yet. Press Sync now.',
    hi: 'Google Drive से मसौदे अभी नहीं आए। “अभी सिंक करें” दबाएँ।',
  },
  'frame.sync.unfetched_count': {
    en: 'Drafts not fetched from Google Drive: {count}. Press Sync now.',
    hi: 'Google Drive से न आ सके मसौदे: {count}। “अभी सिंक करें” दबाएँ।',
  },
  // A change typed for a draft that another device deleted.
  'frame.unsaved.kept': { en: '{label}, kept here so you can copy it:', hi: '{label}, यहाँ रखा गया है ताकि आप इसे कॉपी कर सकें:' },
  'frame.unsaved.field': { en: 'Your change, not saved', hi: 'आपका बदलाव, सहेजा नहीं गया' },
  'frame.sync.never': { en: 'Not synced yet', hi: 'अभी सिंक नहीं हुआ' },
  'frame.sync.last_synced': { en: 'Last synced {time}', hi: 'अंतिम सिंक {time}' },
  'frame.sync.failed': {
    en: 'Sync failed. Your drafts are safe on this device, try again.',
    hi: 'सिंक नहीं हो सका। आपके मसौदे इसी डिवाइस पर सुरक्षित हैं, फिर कोशिश करें।',
  },
  'frame.sync.offline': {
    en: 'Offline. Drafts will sync when the connection returns.',
    hi: 'ऑफ़लाइन। कनेक्शन लौटने पर मसौदे सिंक हो जाएँगे।',
  },
  'frame.sync.syncing': { en: 'Syncing…', hi: 'सिंक हो रहा है…' },
  'frame.sync.now': { en: 'Sync now', hi: 'अभी सिंक करें' },
  // One sign-in: the quiet line that says where drafts are saved. {time} is a time as the clock shows it.
  'frame.sync.line_checking': { en: 'Checking Google Drive', hi: 'Google Drive जाँचा जा रहा है' },
  'frame.sync.checking_drafts': {
    en: 'Checking Google Drive. Drafts from your other devices will appear here.',
    hi: 'Google Drive जाँचा जा रहा है। आपके दूसरे डिवाइसों के ड्राफ़्ट यहाँ दिखाई देंगे।',
  },
  'frame.sync.line_saved': { en: 'Saved to Drive {time}', hi: 'Google Drive में सहेजा गया {time}' },
  'frame.sync.line_saved_plain': { en: 'Saved to Drive', hi: 'Google Drive में सहेजा गया' },
  'frame.sync.line_saving': { en: 'Saving to Drive', hi: 'Google Drive में सहेजा जा रहा है' },
  'frame.sync.line_waiting': {
    en: 'Saved on this device, going to Drive',
    hi: 'इसी डिवाइस पर सहेजा गया, Google Drive में जा रहा है',
  },
  'frame.sync.line_offline': { en: 'Offline, will sync', hi: 'ऑफ़लाइन, सिंक होगा' },
  'frame.sync.line_device_only': { en: 'Saved on this device only', hi: 'केवल इसी डिवाइस पर सहेजा गया' },
  'frame.sync.line_failed': { en: 'Could not save to Drive', hi: 'Google Drive में सहेजा नहीं जा सका' },
  'frame.sync.try_again': { en: 'Try again', hi: 'फिर कोशिश करें' },

  // The frame around the page. The destinations in the navigation arrive as they are and are never translated here.
  // The navigation landmark keeps the name "Main": the app's own screens find it by that name in both languages.
  'frame.layout.menu': { en: 'Menu', hi: 'मेन्यू' },
  'frame.layout.sign_out': { en: 'Sign out', hi: 'साइन आउट' },
  // The quiet bar at the top of the page when the Google sign-in has ended and can't be renewed.
  'frame.sign_in_again.ended': {
    en: 'Your Google sign-in has ended. Your draft stays open.',
    hi: 'आपका Google साइन इन समाप्त हो गया है। आपका मसौदा खुला रहता है।',
  },
  'frame.sign_in_again.button': { en: 'Sign in again', hi: 'फिर से साइन इन करें' },
  'frame.sign_in_again.unsaved': {
    en: 'Your open draft could not be saved. Try again.',
    hi: 'आपका खुला मसौदा सहेजा नहीं जा सका। फिर कोशिश करें।',
  },
  // The line at the top of the page when a new version of the app is ready, beside the sign-in-again bar.
  'frame.new_version.ready': {
    en: 'A new version of Arzi is ready.',
    // translator: check
    hi: 'अरज़ी का नया संस्करण तैयार है।',
  },
  'frame.new_version.reload': {
    en: 'Reload',
    // translator: check
    hi: 'फिर से लोड करें',
  },
  'frame.new_version.later': {
    en: 'Later',
    // translator: check
    hi: 'बाद में',
  },
  'frame.new_version.unsaved': {
    en: 'The draft could not be saved, so the page was not reloaded.',
    // translator: check
    hi: 'मसौदा सहेजा नहीं जा सका, इसलिए पृष्ठ फिर से लोड नहीं किया गया।',
  },
  // Reload pressed while the new draft form holds typed words: they are saved nowhere, so Reload asks first.
  'frame.new_version.typed_heading': {
    en: 'Words typed in the new draft',
    // translator: check
    hi: 'नए मसौदे में लिखे शब्द',
  },
  'frame.new_version.typed': {
    en: 'A new draft has words typed in it. Reloading loses them.',
    // translator: check
    hi: 'एक नए मसौदे में शब्द लिखे हैं। फिर से लोड करने पर वे खो जाएँगे।',
  },
  'frame.new_version.reload_anyway': {
    en: 'Reload anyway',
    // translator: check
    hi: 'फिर भी फिर से लोड करें',
  },
  // Reload pressed while a Request more note is typed or its send is on its way: it is sent nowhere else.
  'frame.new_version.unsent_request': {
    en: 'A request for more has not been sent. Reloading loses it.',
    // translator: check
    hi: 'और माँगने का अनुरोध भेजा नहीं गया है। फिर से लोड करने पर वह खो जाएगा।',
  },
  // A change to a draft that was open in this tab could not be saved after the draft closed (the save and its
  // bounded retries all failed). {title} is the draft's own title, quoted.
  'frame.last_change_lost': {
    en: 'The last change to the draft {title} was not kept.',
    hi: '{title} मसौदे का आख़िरी बदलाव सहेजा नहीं गया।',
  },
  // The same sentence when the draft has no title: it does not prepend "the draft" to the no-name phrase.
  'frame.last_change_lost_no_title': {
    en: 'The last change to a draft with no name was not kept.',
    hi: 'बिना नाम के मसौदे का आख़िरी बदलाव सहेजा नहीं गया।',
  },
  // The line shown while "Sign out anyway" races the last save against its time limit.
  'frame.sign_out.signing_out': { en: 'Signing out…', hi: 'साइन आउट हो रहा है…' },
  // Sign out could not save the last change: Go back keeps the draft, Sign out anyway leaves without it.
  'frame.sign_out.unsaved': {
    en: 'Your last change could not be saved on this device. Go back to keep working, or sign out anyway and lose that change.',
    hi: 'आपका आख़िरी बदलाव इस डिवाइस पर सहेजा नहीं जा सका। काम जारी रखने के लिए वापस जाएँ, या फिर भी साइन आउट करें और वह बदलाव खो दें।',
  },
}
